#!/usr/bin/env node
// Checks that every API route the skills mention exists in the public OpenAPI spec with that method.
//
//   node scripts/check-endpoints.mjs                   against https://docs.bookla.com (the public spec)
//   node scripts/check-endpoints.mjs --spec <file|url> against another copy, for example a local swagger.yaml
//
// Routes come from two places:
// - fenced ```http blocks in shared/references/*.md and skills/**/*.md, one "METHOD /api/v1/path" per line
//   (a "?query" is ignored; blank lines and lines starting with # are skipped; anything else is an error);
// - the ENDPOINTS table of the copy-in client (shared/assets/bookla-client.js, built from the .ts).
// It also checks that the references and the client cover the same routes, apart from SERVER_ONLY ones.

import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse as parseYaml } from "yaml";

export const PUBLIC_SPEC_URL = "https://docs.bookla.com/redocusaurus/plugin-redoc-0.yaml";
export const API_PREFIX = "/api/v1";
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const LINE = /^(GET|POST|PUT|PATCH|DELETE)\s+(\/\S*)$/;

/** Routes the references describe that must never be in the browser client, with the reason. */
export const SERVER_ONLY = new Map([
  ["POST /client/auth/login", "the backend exchange: it takes the backend API key, which must stay on a server"],
]);

/**
 * Normalises a path for comparison: no prefix, no query, no trailing slash, every {param} as {}.
 * @param {string} p A path such as /api/v1/client/companies/{companyID}/services?x=1
 * @returns {string} For example /client/companies/{}/services
 */
export function normalizePath(p) {
  let out = p.split("?")[0].split("#")[0];
  if (out.startsWith(API_PREFIX + "/")) out = out.slice(API_PREFIX.length);
  out = out.replace(/\{[^}/]+\}/g, "{}").replace(/:[A-Za-z_]\w*/g, "{}");
  if (out.length > 1) out = out.replace(/\/+$/, "");
  return out;
}

/**
 * Reads the routes listed in ```http blocks of one Markdown file.
 * @param {string} text The file's content.
 * @param {string} file The file's path, for messages.
 * @returns {{ endpoints: { key: string, method: string, path: string, where: string }[], errors: string[] }}
 */
export function extractHttpEndpoints(text, file) {
  const endpoints = [];
  const errors = [];
  const lines = text.split("\n");
  let inHttp = false;
  let fence = "";
  lines.forEach((raw, i) => {
    const line = raw.trim();
    const where = `${file}:${i + 1}`;
    const open = /^(`{3,}|~{3,})\s*([\w-]*)/.exec(line);
    if (!inHttp && !fence && open) {
      fence = open[1];
      inHttp = open[2] === "http";
      return;
    }
    if (fence && line.startsWith(fence) && line.slice(fence.length).trim() === "") {
      fence = "";
      inHttp = false;
      return;
    }
    if (!inHttp || line === "" || line.startsWith("#")) return;
    const m = LINE.exec(line);
    if (!m) {
      errors.push(`${where}: an http block holds only "METHOD /api/v1/path" lines, found: ${line}`);
      return;
    }
    if (!m[2].startsWith(API_PREFIX + "/")) {
      errors.push(`${where}: paths start with ${API_PREFIX}/, found: ${m[2]}`);
      return;
    }
    endpoints.push({ key: `${m[1]} ${normalizePath(m[2])}`, method: m[1], path: m[2], where });
  });
  if (fence) errors.push(`${file}: a code block is not closed`);
  return { endpoints, errors };
}

/**
 * The routes of an OpenAPI 2 or 3 document.
 * @param {any} spec The parsed spec.
 * @returns {Set<string>} "METHOD /normalised/path" entries.
 */
export function specEndpoints(spec) {
  if (!spec || typeof spec !== "object" || !spec.paths || typeof spec.paths !== "object") {
    throw new Error("the spec has no paths");
  }
  const base = typeof spec.basePath === "string" ? spec.basePath.replace(/\/+$/, "") : "";
  const out = new Set();
  for (const [p, ops] of Object.entries(spec.paths)) {
    for (const method of Object.keys(ops ?? {})) {
      const upper = method.toUpperCase();
      if (METHODS.includes(upper)) out.add(`${upper} ${normalizePath(base + p)}`);
    }
  }
  return out;
}

/**
 * Loads a spec from a file or a URL.
 * @param {string} source A path or an http(s) URL.
 * @returns {Promise<any>} The parsed spec.
 */
export async function loadSpec(source) {
  let text;
  if (/^https?:\/\//i.test(source)) {
    const res = await fetch(source, { headers: { Accept: "application/yaml, application/json, */*" } });
    if (!res.ok) throw new Error(`GET ${source}: HTTP ${res.status}`);
    text = await res.text();
  } else {
    text = await readFile(source, "utf8");
  }
  return parseYaml(text, { maxAliasCount: -1 });
}

/**
 * Reads the client's route table.
 * @param {string} root The repository root.
 * @returns {Promise<{ key: string, method: string, path: string, where: string }[]>}
 */
export async function clientEndpoints(root) {
  const file = path.join(root, "shared/assets/bookla-client.js");
  const mod = await import(`${pathToFileURL(file).href}?t=${Date.now()}`);
  return Object.entries(mod.ENDPOINTS).map(([name, [method, p]]) => ({
    key: `${method} ${normalizePath(p)}`,
    method,
    path: p,
    where: `shared/assets/bookla-client.ts ENDPOINTS["${name}"]`,
  }));
}

/**
 * Collects the routes of every Markdown file the skills ship.
 * @param {string} root The repository root.
 * @returns {Promise<{ endpoints: { key: string, method: string, path: string, where: string }[], errors: string[] }>}
 */
export async function referenceEndpoints(root) {
  const files = [
    ...(await listMarkdown(path.join(root, "shared/references"))),
    ...(await listMarkdown(path.join(root, "skills"))),
  ];
  const endpoints = [];
  const errors = [];
  for (const file of files) {
    const rel = path.relative(root, file).split(path.sep).join("/");
    const found = extractHttpEndpoints(await readFile(file, "utf8"), rel);
    endpoints.push(...found.endpoints);
    errors.push(...found.errors);
  }
  return { endpoints, errors };
}

/**
 * Runs every check.
 * @param {{ root: string, spec: any }} options
 * @returns {Promise<{ problems: string[], counts: { references: number, client: number, spec: number } }>}
 */
export async function checkEndpoints({ root, spec }) {
  const known = specEndpoints(spec);
  const refs = await referenceEndpoints(root);
  const client = await clientEndpoints(root);
  const problems = [...refs.errors];

  for (const e of [...refs.endpoints, ...client]) {
    if (!known.has(e.key)) problems.push(`${e.where}: ${e.method} ${e.path} is not in the OpenAPI spec`);
  }
  const clientKeys = new Set(client.map((e) => e.key));
  const refKeys = new Set(refs.endpoints.map((e) => e.key));
  const reported = new Set();
  for (const e of refs.endpoints) {
    if (clientKeys.has(e.key) || SERVER_ONLY.has(e.key) || reported.has(e.key)) continue;
    reported.add(e.key);
    problems.push(`${e.where}: ${e.method} ${e.path} has no method in the client (add one, or list it in SERVER_ONLY)`);
  }
  for (const e of client) {
    if (!refKeys.has(e.key)) problems.push(`${e.where}: ${e.method} ${e.path} is not in any reference's http block`);
  }
  for (const key of SERVER_ONLY.keys()) {
    if (clientKeys.has(key)) problems.push(`shared/assets/bookla-client.ts: ${key} is server-only and must not be in the client`);
  }
  return {
    problems,
    counts: { references: refKeys.size, client: clientKeys.size, spec: known.size },
  };
}

/**
 * @param {string} dir
 * @returns {Promise<string[]>}
 */
async function listMarkdown(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listMarkdown(full)));
    else if (entry.name.endsWith(".md")) out.push(full);
  }
  return out.sort();
}

async function main() {
  const args = process.argv.slice(2);
  const i = args.indexOf("--spec");
  const source = i >= 0 ? args[i + 1] : process.env.BOOKLA_OPENAPI_SPEC || PUBLIC_SPEC_URL;
  if (!source) {
    console.error("usage: node scripts/check-endpoints.mjs [--spec <file|url>]");
    process.exit(2);
  }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const spec = await loadSpec(source);
  const { problems, counts } = await checkEndpoints({ root, spec });
  console.log(`spec: ${source} (${counts.spec} routes); references: ${counts.references} routes; client: ${counts.client} routes`);
  for (const p of problems) console.error(p);
  if (problems.length) {
    console.error(`${problems.length} problem(s)`);
    process.exit(1);
  }
  console.log("every route is in the spec, and the references and the client agree");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message ?? err);
    process.exit(1);
  });
}
