// Tests of scripts/check-endpoints.mjs.
import assert from "node:assert/strict";
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  checkEndpoints,
  extractHttpEndpoints,
  loadSpec,
  normalizePath,
  specEndpoints,
} from "../scripts/check-endpoints.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dirs = [];
after(async () => Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true }))));

const SPEC = {
  swagger: "2.0",
  basePath: "/api/v1",
  paths: {
    "/client/companies/{company_id}/services": { get: {} },
    "/client/bookings": { post: {}, get: {} },
    "/client/bookings/{booking_id}/cancel": { post: {}, parameters: [] },
  },
};

/** A fixture repo with a tiny client table and one reference. */
async function fixture(reference) {
  const root = await mkdtemp(path.join(tmpdir(), "bookla-endpoints-"));
  dirs.push(root);
  await mkdir(path.join(root, "shared/references"), { recursive: true });
  await mkdir(path.join(root, "shared/assets"), { recursive: true });
  await writeFile(
    path.join(root, "shared/assets/bookla-client.js"),
    `export const ENDPOINTS = {
  "services.list": ["GET", "/client/companies/{companyID}/services", "key"],
  "bookings.create": ["POST", "/client/bookings", "keyOrToken"],
};\n`,
  );
  await writeFile(path.join(root, "shared/references/a.md"), reference);
  await writeFile(path.join(root, "package.json"), '{ "type": "module" }\n');
  return root;
}

const okReference = "# A\n\n```http\nGET /api/v1/client/companies/{companyID}/services\nPOST /api/v1/client/bookings\n```\n";

test("normalizePath drops the prefix, the query and parameter names", () => {
  assert.equal(normalizePath("/api/v1/client/companies/{companyID}/services?x=1"), "/client/companies/{}/services");
  assert.equal(normalizePath("/client/companies/:companyID/services/"), "/client/companies/{}/services");
});

test("http blocks are read line by line; other blocks are ignored", () => {
  const text = [
    "```json",
    "GET /api/v1/not/an/endpoint",
    "```",
    "```http",
    "# a comment",
    "",
    "GET /api/v1/client/bookings?limit=10",
    "PATCH /api/v1/client/bookings/{bookingID}/reschedule",
    "```",
  ].join("\n");
  const { endpoints, errors } = extractHttpEndpoints(text, "a.md");
  assert.deepEqual(errors, []);
  assert.deepEqual(
    endpoints.map((e) => [e.key, e.where]),
    [
      ["GET /client/bookings", "a.md:7"],
      ["PATCH /client/bookings/{}/reschedule", "a.md:8"],
    ],
  );
});

test("a malformed line in an http block is an error", () => {
  const { errors } = extractHttpEndpoints("```http\nGET /client/bookings\nFETCH /api/v1/x\n```\n```http\n", "a.md");
  assert.equal(errors.length, 3);
  assert.match(errors[0], /start with \/api\/v1/);
  assert.match(errors[1], /only "METHOD \/api\/v1\/path" lines/);
  assert.match(errors[2], /not closed/);
});

test("specEndpoints reads Swagger 2 with basePath and OpenAPI 3", () => {
  const two = specEndpoints(SPEC);
  assert.ok(two.has("GET /client/companies/{}/services"));
  assert.ok(two.has("POST /client/bookings/{}/cancel"));
  assert.equal(two.size, 4);
  const three = specEndpoints({ openapi: "3.0.0", paths: { "/api/v1/client/profile": { get: {} } } });
  assert.deepEqual([...three], ["GET /client/profile"]);
  assert.throws(() => specEndpoints({}), /no paths/);
});

test("matching references and client pass", async () => {
  const root = await fixture(okReference);
  const { problems, counts } = await checkEndpoints({ root, spec: SPEC });
  assert.deepEqual(problems, []);
  assert.deepEqual(counts, { references: 2, client: 2, spec: 4 });
});

test("a misspelled path fails", async () => {
  const root = await fixture(okReference.replace("/services", "/servics"));
  const { problems } = await checkEndpoints({ root, spec: SPEC });
  assert.ok(
    problems.some((p) => p.startsWith("shared/references/a.md:4: GET /api/v1/client/companies/{companyID}/servics is not in the OpenAPI spec")),
    problems.join("\n"),
  );
});

test("a wrong method fails", async () => {
  const root = await fixture(okReference.replace("POST /api/v1/client/bookings", "PUT /api/v1/client/bookings"));
  const { problems } = await checkEndpoints({ root, spec: SPEC });
  assert.ok(problems.some((p) => /PUT \/api\/v1\/client\/bookings is not in the OpenAPI spec/.test(p)));
});

test("a route the client lacks, or a client route no reference shows, fails", async () => {
  const root = await fixture("```http\nGET /api/v1/client/companies/{companyID}/services\nGET /api/v1/client/bookings\n```\n");
  const { problems } = await checkEndpoints({ root, spec: SPEC });
  assert.ok(problems.some((p) => /GET \/api\/v1\/client\/bookings has no method in the client/.test(p)), problems.join("\n"));
  assert.ok(problems.some((p) => /POST \/client\/bookings is not in any reference/.test(p)));
});

test("an http block in a skill's own SKILL.md is checked too", async () => {
  const root = await fixture(okReference);
  await mkdir(path.join(root, "skills/x"), { recursive: true });
  await writeFile(path.join(root, "skills/x/SKILL.md"), "---\nname: x\n---\n\n```http\nGET /api/v1/client/nowhere\n```\n");
  const { problems } = await checkEndpoints({ root, spec: SPEC });
  assert.ok(problems.some((p) => p.startsWith("skills/x/SKILL.md:6: GET /api/v1/client/nowhere is not in the OpenAPI spec")), problems.join("\n"));
});

test("server-only routes may be in references but not in the client", async () => {
  const spec = { ...SPEC, paths: { ...SPEC.paths, "/client/auth/login": { post: {} } } };
  const root = await fixture(`${okReference}\n\`\`\`http\nPOST /api/v1/client/auth/login\n\`\`\`\n`);
  assert.deepEqual((await checkEndpoints({ root, spec })).problems, []);
  const js = path.join(root, "shared/assets/bookla-client.js");
  await writeFile(js, (await readFile(js, "utf8")).replace("};", '  "auth.login": ["POST", "/client/auth/login", "key"],\n};'));
  const { problems } = await checkEndpoints({ root, spec });
  assert.ok(problems.some((p) => /server-only and must not be in the client/.test(p)), problems.join("\n"));
});

test("loadSpec reads YAML and JSON files", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bookla-spec-"));
  dirs.push(root);
  await writeFile(path.join(root, "s.json"), JSON.stringify(SPEC));
  await writeFile(path.join(root, "s.yaml"), "swagger: '2.0'\npaths:\n  /client/profile:\n    get: {}\n");
  assert.equal(specEndpoints(await loadSpec(path.join(root, "s.json"))).size, 4);
  assert.deepEqual([...specEndpoints(await loadSpec(path.join(root, "s.yaml")))], ["GET /client/profile"]);
});

// A local copy of the spec (BOOKLA_OPENAPI_SPEC=<file>) runs the real references through the check.
const docsSpec = process.env.BOOKLA_OPENAPI_SPEC ?? "";
const noSpec = !(docsSpec && !/^https?:/.test(docsSpec) && existsSync(docsSpec)) && "set BOOKLA_OPENAPI_SPEC to a spec file";
test("the repository's references and client match the spec", { skip: noSpec }, async () => {
  const { problems, counts } = await checkEndpoints({ root: repo, spec: await loadSpec(docsSpec) });
  assert.deepEqual(problems, []);
  assert.ok(counts.references >= counts.client);
});

test("a misspelled path in a copy of the real references fails", { skip: noSpec }, async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bookla-real-"));
  dirs.push(root);
  await cp(path.join(repo, "shared"), path.join(root, "shared"), { recursive: true });
  await cp(path.join(repo, "package.json"), path.join(root, "package.json"));
  const file = path.join(root, "shared/references/bookings.md");
  await writeFile(file, (await readFile(file, "utf8")).replace("POST /api/v1/client/bookings/bulk", "POST /api/v1/client/booking/bulk"));
  const { problems } = await checkEndpoints({ root, spec: await loadSpec(docsSpec) });
  assert.ok(problems.some((p) => /client\/booking\/bulk is not in the OpenAPI spec/.test(p)), problems.join("\n"));
});
