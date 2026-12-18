#!/usr/bin/env node
// Serves a static booking site for the smoke test, the way a plain HTML site would be deployed:
// the site's files, the copy-in client at /bookla-client.js, and /config.js written from env
// (the small config file a static site's build would write).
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
const siteDir = path.resolve(process.env.SMOKE_SITE_DIR || path.join(here, "site"));
const clientJs = path.resolve(here, "../../shared/assets/bookla-client.js");
const port = Number(process.env.SMOKE_SITE_PORT ?? 4173);

const config = {
  region: process.env.BOOKLA_DEMO_REGION || "eu",
  companyId: process.env.BOOKLA_DEMO_COMPANY_ID || "",
  apiKey: process.env.BOOKLA_DEMO_API_KEY || "",
  ...(process.env.SMOKE_API_BASE_URL ? { baseUrl: process.env.SMOKE_API_BASE_URL } : {}),
  ...(process.env.BOOKLA_DEMO_SERVICE_ID ? { serviceId: process.env.BOOKLA_DEMO_SERVICE_ID } : {}),
};

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

http
  .createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/config.js") {
      res.writeHead(200, { "Content-Type": TYPES[".js"], "Cache-Control": "no-store" });
      res.end(`export default ${JSON.stringify(config)};\n`);
      return;
    }
    let file;
    if (url.pathname === "/bookla-client.js") {
      file = clientJs;
    } else {
      const rel = decodeURIComponent(url.pathname).replace(/\/$/, "/index.html");
      file = path.resolve(siteDir, "." + rel);
      if (!file.startsWith(siteDir + path.sep)) {
        res.writeHead(403).end();
        return;
      }
    }
    if (!existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
      return;
    }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(res);
  })
  .listen(port, "127.0.0.1", () => console.log(`site ${siteDir} at http://127.0.0.1:${port}/`));
