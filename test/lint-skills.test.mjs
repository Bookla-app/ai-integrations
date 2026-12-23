// Tests of scripts/lint-skills.mjs.
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { lintRepo, lintSkillFile, scanContent } from "../scripts/lint-skills.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dirs = [];
after(async () => Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true }))));

const skill = (frontmatter, body = "# Title\n") => `---\n${frontmatter}\n---\n${body}`;
const good = 'name: bookla-booking-site\ndescription: "Builds a booking site. Use when asked for a booking page."';

test("a portable SKILL.md passes", () => {
  assert.deepEqual(lintSkillFile("bookla-booking-site", skill(good)), []);
  const full = `${good}\nlicense: MIT\ncompatibility: Needs network access to the Bookla API.\nmetadata:\n  version: "0.1.0"\nallowed-tools: Read Write`;
  assert.deepEqual(lintSkillFile("bookla-booking-site", skill(full)), []);
});

test("a non-portable frontmatter key fails", () => {
  const problems = lintSkillFile("bookla-booking-site", skill(`${good}\nwhen_to_use: Always`));
  assert.equal(problems.length, 1);
  assert.match(problems[0], /key "when_to_use" is not portable/);
});

test("the name must match the folder and the naming rules", () => {
  assert.match(lintSkillFile("other", skill(good)).join("\n"), /must equal the folder name "other"/);
  const upper = lintSkillFile("Bookla", skill("name: Bookla\ndescription: x"));
  assert.match(upper.join("\n"), /lowercase/);
  const long = "a".repeat(65);
  assert.match(lintSkillFile(long, skill(`name: ${long}\ndescription: x`)).join("\n"), /longer than 64/);
  assert.match(lintSkillFile("a--b", skill("name: a--b\ndescription: x")).join("\n"), /single hyphens/);
});

test("description is required and at most 1,024 characters", () => {
  assert.match(lintSkillFile("x", skill("name: x")).join("\n"), /description is required/);
  const long = `name: x\ndescription: ${"d".repeat(1025)}`;
  assert.match(lintSkillFile("x", skill(long)).join("\n"), /1025 characters/);
  assert.deepEqual(lintSkillFile("x", skill(`name: x\ndescription: ${"d".repeat(1024)}`)), []);
});

test("metadata values must be strings", () => {
  assert.match(lintSkillFile("x", skill("name: x\ndescription: y\nmetadata:\n  version: 1")).join("\n"), /metadata\.version/);
});

test("missing or broken frontmatter fails", () => {
  assert.match(lintSkillFile("x", "# No frontmatter\n").join("\n"), /no YAML frontmatter/);
  assert.match(lintSkillFile("x", "---\nname: [x\n---\n").join("\n"), /not valid YAML/);
});

test("the body must stay under 500 lines", () => {
  const body499 = "line\n".repeat(498);
  assert.deepEqual(lintSkillFile("x", skill("name: x\ndescription: y", body499)), []);
  const body500 = "line\n".repeat(499);
  assert.match(lintSkillFile("x", skill("name: x\ndescription: y", body500)).join("\n"), /body is 500 lines/);
});

test("only placeholder UUIDs are allowed", () => {
  assert.deepEqual(scanContent("a.md", "id 00000000-0000-4000-8000-000000000001 and 00000000-0000-4000-8000-0000000000a2"), []);
  // Built at run time, so the repository itself holds no UUID but placeholders.
  const other = ["12345678", "9abc", "4def", "8123", "456789abcdef"].join("-");
  const problems = scanContent("a.md", `company ${other}`);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /^a\.md:1: UUID 12345678-9abc/);
});

test("key-like strings are flagged", () => {
  assert.equal(scanContent("a.md", "key: Zx81kQ2LmN0pR7sT4uV6wX9yA3bC5dE1fG").length, 1);
  assert.deepEqual(scanContent("a.md", "aVeryLongIdentifierWithoutAnyDigitsAtAllHere"), []);
  assert.deepEqual(scanContent("a.md", "12345678901234567890123456789012345"), []);
});

test("compatibility must be a non-empty string of at most 500 characters; allowed-tools a string", () => {
  assert.match(lintSkillFile("x", skill('name: x\ndescription: y\ncompatibility: ""')).join("\n"), /compatibility must be a non-empty string/);
  assert.match(lintSkillFile("x", skill(`name: x\ndescription: y\ncompatibility: ${"c".repeat(501)}`)).join("\n"), /compatibility is longer than 500/);
  assert.deepEqual(lintSkillFile("x", skill(`name: x\ndescription: y\ncompatibility: ${"c".repeat(500)}`)), []);
  assert.match(lintSkillFile("x", skill("name: x\ndescription: y\nallowed-tools:\n  - Read")).join("\n"), /allowed-tools must be a string/);
});

test("the nil UUID is allowed: the API answers it for \"none\"", () => {
  assert.deepEqual(scanContent("a.md", '"clientID": "00000000-0000-0000-0000-000000000000"'), []);
});

test("lintRepo scans shared/ and evals/, skips node_modules, and needs a SKILL.md per skill folder", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bookla-lint-"));
  dirs.push(root);
  const uuid = ["12345678", "9abc", "4def", "8123", "456789abcdef"].join("-");
  const keyLike = "a1B2c3D4e5".repeat(4);
  await mkdir(path.join(root, "skills/good"), { recursive: true });
  await writeFile(path.join(root, "skills/good/SKILL.md"), skill("name: good\ndescription: A test skill."));
  await mkdir(path.join(root, "skills/a"), { recursive: true });
  await mkdir(path.join(root, "shared/references"), { recursive: true });
  await writeFile(path.join(root, "shared/references/r.md"), `id ${uuid}\n`);
  await mkdir(path.join(root, "evals/smoke/node_modules/pkg"), { recursive: true });
  await writeFile(path.join(root, "evals/smoke/node_modules/pkg/index.js"), `const id = "${uuid}";\n`);
  await writeFile(path.join(root, "evals/smoke/config.mjs"), `export const key = "${keyLike}";\n`);
  const problems = await lintRepo(root);
  assert.ok(problems.some((p) => p === "skills/a: no SKILL.md"), problems.join("\n"));
  assert.ok(problems.some((p) => p.startsWith(`shared/references/r.md:1: UUID ${uuid}`)), problems.join("\n"));
  assert.ok(problems.some((p) => p.startsWith("evals/smoke/config.mjs:1:")), problems.join("\n"));
  assert.ok(!problems.some((p) => p.includes("node_modules")), problems.join("\n"));
  assert.equal(problems.length, 3, problems.join("\n"));
});

test("the repository passes its own lint", async () => {
  assert.deepEqual(await lintRepo(repo), []);
});
