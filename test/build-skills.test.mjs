// Tests of scripts/build-skills.mjs and the JS emitter, on throw-away fixture repositories.
import assert from "node:assert/strict";
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSkills, CLIENT_JS, CLIENT_TS } from "../scripts/build-skills.mjs";
import { emitClientJs } from "../scripts/lib/emit-client.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dirs = [];
after(async () => Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true }))));

/** A fixture repo: the real client, two references, one skill using them. */
async function fixture({ skills } = {}) {
  const root = await mkdtemp(path.join(tmpdir(), "bookla-skills-"));
  dirs.push(root);
  await mkdir(path.join(root, "shared/references"), { recursive: true });
  await mkdir(path.join(root, "shared/assets"), { recursive: true });
  await cp(path.join(repo, CLIENT_TS), path.join(root, CLIENT_TS));
  await writeFile(path.join(root, "shared/references/api-basics.md"), "# Basics\n");
  await writeFile(path.join(root, "shared/references/bookings.md"), "# Bookings\n");
  const version = JSON.parse(await readFile(path.join(repo, "skills.manifest.json"), "utf8")).version;
  const manifest = {
    version,
    skills: skills ?? {
      "bookla-booking-site": { references: ["api-basics.md"], assets: ["bookla-client.ts", "bookla-client.js"] },
    },
  };
  await writeFile(path.join(root, "skills.manifest.json"), JSON.stringify(manifest, null, 2));
  for (const name of Object.keys(manifest.skills)) {
    await mkdir(path.join(root, "skills", name), { recursive: true });
    await writeFile(path.join(root, "skills", name, "SKILL.md"), `---\nname: ${name}\ndescription: Test.\n---\n`);
  }
  return root;
}

test("build writes the .js and every copy; check then passes", async () => {
  const root = await fixture();
  const first = await buildSkills({ root });
  assert.deepEqual(first.errors, []);
  assert.deepEqual(first.changed.sort(), [
    CLIENT_JS,
    "skills/bookla-booking-site/assets/bookla-client.js",
    "skills/bookla-booking-site/assets/bookla-client.ts",
    "skills/bookla-booking-site/references/api-basics.md",
  ]);
  const copy = await readFile(path.join(root, "skills/bookla-booking-site/assets/bookla-client.js"), "utf8");
  assert.equal(copy, await readFile(path.join(root, CLIENT_JS), "utf8"));
  const check = await buildSkills({ root, check: true });
  assert.deepEqual(check, { changed: [], errors: [] });
});

test("check fails on a hand-edited copy and writes nothing", async () => {
  const root = await fixture();
  await buildSkills({ root });
  const copy = path.join(root, "skills/bookla-booking-site/references/api-basics.md");
  await writeFile(copy, "# Basics\n\nEdited by hand.\n");
  const check = await buildSkills({ root, check: true });
  assert.deepEqual(check.changed, ["skills/bookla-booking-site/references/api-basics.md"]);
  assert.equal(await readFile(copy, "utf8"), "# Basics\n\nEdited by hand.\n");
  await buildSkills({ root });
  assert.deepEqual(await buildSkills({ root, check: true }), { changed: [], errors: [] });
});

test("check fails on a hand-edited bookla-client.js", async () => {
  const root = await fixture();
  await buildSkills({ root });
  const js = path.join(root, CLIENT_JS);
  await writeFile(js, (await readFile(js, "utf8")).replace("REFRESH_MARGIN_MS = 30000", "REFRESH_MARGIN_MS = 1"));
  const check = await buildSkills({ root, check: true });
  assert.ok(check.changed.includes(CLIENT_JS));
});

test("check fails on a missing copy", async () => {
  const root = await fixture();
  await buildSkills({ root });
  await rm(path.join(root, "skills/bookla-booking-site/assets/bookla-client.ts"));
  const check = await buildSkills({ root, check: true });
  assert.deepEqual(check.changed, ["skills/bookla-booking-site/assets/bookla-client.ts"]);
});

test("a stale copy the manifest no longer lists is an error", async () => {
  const root = await fixture();
  await buildSkills({ root });
  await writeFile(path.join(root, "skills/bookla-booking-site/references/bookings.md"), "# Bookings\n");
  const check = await buildSkills({ root, check: true });
  assert.equal(check.errors.length, 1);
  assert.match(check.errors[0], /bookings\.md is a copy .* that the manifest does not list/);
});

test("manifest problems are reported", async () => {
  const root = await fixture({
    skills: { "Bad_Name": { references: ["missing.md", "api-basics.md", "api-basics.md"], scripts: [] } },
  });
  const { errors } = await buildSkills({ root, check: true });
  assert.ok(errors.some((e) => /"Bad_Name" is not a valid skill name/.test(e)), errors.join("\n"));
  assert.ok(errors.some((e) => /missing\.md does not exist/.test(e)));
  assert.ok(errors.some((e) => /lists api-basics\.md twice/.test(e)));
  assert.ok(errors.some((e) => /unknown key "scripts"/.test(e)));
});

test("a skill in the manifest without SKILL.md is an error", async () => {
  const root = await fixture();
  await rm(path.join(root, "skills/bookla-booking-site/SKILL.md"));
  const { errors } = await buildSkills({ root, check: true });
  assert.ok(errors.some((e) => /SKILL\.md is missing/.test(e)));
});

test("a skill folder the manifest does not list is an error", async () => {
  const root = await fixture();
  await mkdir(path.join(root, "skills/bookla-extra"), { recursive: true });
  await writeFile(path.join(root, "skills/bookla-extra/SKILL.md"), "---\nname: bookla-extra\ndescription: x\n---\n");
  const { errors } = await buildSkills({ root, check: true });
  assert.ok(errors.some((e) => e.startsWith("skills/bookla-extra/ is not in skills.manifest.json")), errors.join("\n"));
  const plain = await fixture();
  assert.deepEqual((await buildSkills({ root: plain, check: false })).errors, []);
});

test("the client's version must match the manifest", async () => {
  const root = await fixture();
  const manifestPath = path.join(root, "skills.manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  manifest.version = "9.9.9";
  await writeFile(manifestPath, JSON.stringify(manifest));
  const { errors } = await buildSkills({ root, check: true });
  assert.ok(errors.some((e) => /must match skills\.manifest\.json version 9\.9\.9/.test(e)), errors.join("\n"));
});

test("the repository's own build is up to date", async () => {
  assert.deepEqual(await buildSkills({ root: repo, check: true }), { changed: [], errors: [] });
});

test("the emitter writes JSDoc types and keeps the header first", () => {
  const js = emitClientJs(
    [
      "/*! Header */",
      "/** A region. */",
      'export type Region = "eu" | "us";',
      "/** Options. */",
      "export interface Options {",
      "  /** Where. */",
      "  region: Region;",
      "  key?: string;",
      "}",
      "/**",
      " * Adds.",
      " * @param a First.",
      " * @returns The sum.",
      " */",
      "export function add(a: number, b: number = 1): number {",
      "  return a + b;",
      "}",
      "export const TABLE = { x: 1 } as const;",
      "",
    ].join("\n"),
  );
  assert.match(js, /^\/\*! Header \*\/\n\/\/ Generated from bookla-client\.ts/);
  assert.match(js, /@typedef \{"eu" \| "us"\} Region/);
  assert.match(js, /@typedef \{object\} Options\n \* @property \{Region\} region Where\.\n \* @property \{string\} \[key\]/);
  assert.match(js, /@param \{number\} a First\.\n \* @param \{number\} \[b\]\n \* @returns \{number\} The sum\./);
  assert.match(js, /export const TABLE = \/\*\* @type \{const\} \*\/ \(\{ x: 1 \}\);/);
  assert.doesNotMatch(js, /interface|: number/);
});

test("the emitter refuses what it cannot express", () => {
  assert.throws(() => emitClientJs("interface A { x: string }\ninterface B extends A { y: string }\n"), /extends/);
  assert.throws(() => emitClientJs("export const x = y!;\n"), /use "as" casts/);
  assert.throws(() => emitClientJs("export function f({ a }: { a: string }) { return a; }\n"), /destructured/);
  assert.throws(() => emitClientJs("export const f = (a) => a;\nexport function g(a: string, b) { return a + b; }\n"), /has no type/);
});
