#!/usr/bin/env node
// Checks the skills against the Agent Skills format and the repo's content rules.
//
//   node scripts/lint-skills.mjs
//
// Skill rules (every skills/<name>/SKILL.md):
// - YAML frontmatter with only the portable keys: name, description, license, compatibility, metadata, allowed-tools.
//   Other keys are a hard error in some clients.
// - name: 1-64 characters of a-z, 0-9 and single hyphens, equal to the folder name.
// - description: 1-1,024 characters. compatibility: at most 500. metadata: string values only.
// - The body (after the frontmatter) is under 500 lines; detail goes in references/.
//
// Content rules (skills/, shared/, evals/): this repository is public, so
// - no UUID except the documentation placeholders 00000000-0000-4000-8000-0000000000XX and the nil UUID;
// - no string that looks like an API key (32 or more letters and digits mixed).

import { existsSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";

export const ALLOWED_KEYS = ["name", "description", "license", "compatibility", "metadata", "allowed-tools"];
export const MAX_BODY_LINES = 500;
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const UUID = /\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b/g;
const PLACEHOLDER_UUID = /^00000000-0000-4000-8000-0000000000[0-9a-f]{2}$/;
// The API answers the nil UUID for "none" (for example a code's clientID); the references show it.
const NIL_UUID = "00000000-0000-0000-0000-000000000000";
const KEY_LIKE = /\b(?=[A-Za-z0-9]*[0-9])(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{32,}\b/g;
const SCANNED_DIRS = ["skills", "shared", "evals"];
const SCANNED_EXT = new Set([".md", ".ts", ".js", ".mjs", ".cjs", ".json", ".html", ".css", ".yaml", ".yml", ".txt"]);
const SKIPPED_DIRS = new Set(["node_modules", "test-results", "playwright-report", ".git"]);

/**
 * Splits a SKILL.md into frontmatter and body.
 * @param {string} text
 * @returns {{ frontmatter: string | null, body: string }}
 */
export function splitFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!match) return { frontmatter: null, body: text };
  return { frontmatter: match[1], body: text.slice(match[0].length) };
}

/**
 * Checks one SKILL.md.
 * @param {string} folder The skill's folder name.
 * @param {string} text The file's content.
 * @returns {string[]} Problems, empty when it passes.
 */
export function lintSkillFile(folder, text) {
  const where = `skills/${folder}/SKILL.md`;
  const problems = [];
  const { frontmatter, body } = splitFrontmatter(text);
  if (frontmatter === null) return [`${where}: no YAML frontmatter (--- at the top)`];
  let data;
  try {
    data = parseYaml(frontmatter);
  } catch (err) {
    return [`${where}: frontmatter is not valid YAML: ${err.message}`];
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return [`${where}: frontmatter must be a mapping`];

  for (const key of Object.keys(data)) {
    if (!ALLOWED_KEYS.includes(key)) {
      problems.push(`${where}: frontmatter key "${key}" is not portable (allowed: ${ALLOWED_KEYS.join(", ")})`);
    }
  }
  const { name, description, compatibility, metadata, license } = data;
  if (typeof name !== "string" || !name) {
    problems.push(`${where}: name is required`);
  } else {
    if (name.length > 64) problems.push(`${where}: name is longer than 64 characters`);
    if (!NAME.test(name)) problems.push(`${where}: name must be lowercase a-z, 0-9 and single hyphens`);
    if (name !== folder) problems.push(`${where}: name "${name}" must equal the folder name "${folder}"`);
  }
  if (typeof description !== "string" || !description.trim()) {
    problems.push(`${where}: description is required`);
  } else if (description.length > 1024) {
    problems.push(`${where}: description is ${description.length} characters (at most 1,024)`);
  }
  if (license !== undefined && typeof license !== "string") problems.push(`${where}: license must be a string`);
  if (compatibility !== undefined) {
    if (typeof compatibility !== "string" || !compatibility.trim()) {
      problems.push(`${where}: compatibility must be a non-empty string`);
    } else if (compatibility.length > 500) {
      problems.push(`${where}: compatibility is longer than 500 characters`);
    }
  }
  if (data["allowed-tools"] !== undefined && typeof data["allowed-tools"] !== "string") {
    problems.push(`${where}: allowed-tools must be a string`);
  }
  if (metadata !== undefined) {
    if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
      problems.push(`${where}: metadata must be a mapping`);
    } else {
      for (const [k, v] of Object.entries(metadata)) {
        if (typeof v !== "string") problems.push(`${where}: metadata.${k} must be a string`);
      }
    }
  }
  const bodyLines = body.split("\n").length;
  if (bodyLines >= MAX_BODY_LINES) {
    problems.push(`${where}: body is ${bodyLines} lines (keep it under ${MAX_BODY_LINES}; move detail to references/)`);
  }
  return problems;
}

/**
 * Finds UUIDs and key-like strings that must not be in a public repository.
 * @param {string} rel The file's path, for messages.
 * @param {string} text The file's content.
 * @returns {string[]} Problems.
 */
export function scanContent(rel, text) {
  const problems = [];
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    for (const m of line.matchAll(UUID)) {
      if (!PLACEHOLDER_UUID.test(m[0].toLowerCase()) && m[0] !== NIL_UUID) {
        problems.push(`${rel}:${i + 1}: UUID ${m[0]} (use a placeholder such as 00000000-0000-4000-8000-000000000001)`);
      }
    }
    for (const m of line.matchAll(KEY_LIKE)) {
      problems.push(`${rel}:${i + 1}: "${m[0].slice(0, 6)}…" looks like an API key or secret`);
    }
  });
  return problems;
}

/**
 * Lints the whole repository.
 * @param {string} root The repository root.
 * @returns {Promise<string[]>} Problems, empty when everything passes.
 */
export async function lintRepo(root) {
  const problems = [];
  const skillsDir = path.join(root, "skills");
  if (existsSync(skillsDir)) {
    for (const entry of await readdir(skillsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const file = path.join(skillsDir, entry.name, "SKILL.md");
      if (!existsSync(file)) {
        problems.push(`skills/${entry.name}: no SKILL.md`);
        continue;
      }
      problems.push(...lintSkillFile(entry.name, await readFile(file, "utf8")));
    }
  }
  for (const dir of SCANNED_DIRS) {
    for (const file of await listFiles(path.join(root, dir))) {
      const rel = path.relative(root, file).split(path.sep).join("/");
      problems.push(...scanContent(rel, await readFile(file, "utf8")));
    }
  }
  return problems;
}

/**
 * @param {string} dir
 * @returns {Promise<string[]>}
 */
async function listFiles(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name)) out.push(...(await listFiles(full)));
    } else if (SCANNED_EXT.has(path.extname(entry.name)) && (await stat(full)).size < 2_000_000) {
      if (entry.name === "package-lock.json") continue;
      out.push(full);
    }
  }
  return out;
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const problems = await lintRepo(root);
  for (const p of problems) console.error(p);
  if (problems.length) {
    console.error(`${problems.length} problem(s)`);
    process.exit(1);
  }
  console.log("skills lint passed");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
