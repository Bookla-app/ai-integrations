#!/usr/bin/env node
// Serves a static booking site for the smoke test, the way a plain HTML site would be deployed.
//
// The built-in site (./site) gets two files added: the copy-in client at /bookla-client.js and
// /config.js written from env (the small config file a static site's build would write). A
// generated site that has its own config.js or bookla-client.js is served as it is: its own
// files win. Paths without a file extension that match no file get index.html, as single-page
// apps expect.
//
//   SMOKE_SITE_DIR=<dir> node serve.mjs   default: ./site, the hand-written page
//   SMOKE_SITE_PORT                        default: 4173
//   BOOKLA_DEMO_REGION, BOOKLA_DEMO_COMPANY_ID, BOOKLA_DEMO_API_KEY, BOOKLA_DEMO_SERVICE_ID
//   SMOKE_API_BASE_URL                     the fake API, when the smoke test runs offline

import { createReadStream, existsSync, statSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const BUILT_IN_SITE = path.join(here, "site");
const CLIENT_JS = path.resolve(here, "../../shared/assets/bookla-client.js");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

/** @param {string} file */
const isFile = (file) => existsSync(file) && statSync(file).isFile();

/**
 * Creates the site server (not yet listening).
 * @param {{ siteDir: string, config: object }} options
 * @returns {http.Server}
 */
export function createSiteServer({ siteDir, config }) {
  const root = path.resolve(siteDir);
  return http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    let rel;
    try {
      rel = decodeURIComponent(url.pathname).replace(/\/$/, "/index.html");
    } catch {
      res.writeHead(400).end();
      return;
    }
    let file = path.resolve(root, "." + rel);
    if (!file.startsWith(root + path.sep)) {
      res.writeHead(403).end();
      return;
    }
    // The site's own files win; the two added files fill in only what it lacks.
    if (!isFile(file) && url.pathname === "/config.js") {
      res.writeHead(200, { "Content-Type": TYPES[".js"], "Cache-Control": "no-store" });
      res.end(`export default ${JSON.stringify(config)};\n`);
      return;
    }
    if (!isFile(file) && url.pathname === "/bookla-client.js") file = CLIENT_JS;
    if (!isFile(file) && !path.extname(rel)) file = path.join(root, "index.html");
    if (!isFile(file)) {
      res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
      return;
    }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(res);
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const siteDir = path.resolve(process.env.SMOKE_SITE_DIR || BUILT_IN_SITE);
  const port = Number(process.env.SMOKE_SITE_PORT ?? 4173);
  const config = {
    region: process.env.BOOKLA_DEMO_REGION || "eu",
    companyId: process.env.BOOKLA_DEMO_COMPANY_ID || "",
    apiKey: process.env.BOOKLA_DEMO_API_KEY || "",
    ...(process.env.SMOKE_API_BASE_URL ? { baseUrl: process.env.SMOKE_API_BASE_URL } : {}),
    ...(process.env.BOOKLA_DEMO_SERVICE_ID ? { serviceId: process.env.BOOKLA_DEMO_SERVICE_ID } : {}),
  };
  createSiteServer({ siteDir, config }).listen(port, "127.0.0.1", () =>
    console.log(`site ${siteDir} at http://127.0.0.1:${port}/`),
  );
}
