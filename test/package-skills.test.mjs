// Tests of scripts/package-skills.mjs: the ZIP layout the Claude app's skill upload needs, and the
// release checks (tag, versions, changelog). The packaging tests build real ZIPs with the zip command.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cp, mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  changelogProblems,
  changelogSection,
  packageSkills,
  releaseVersionProblems,
  zipLayoutProblems,
} from "../scripts/package-skills.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dirs = [];
after(async () => Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true }))));

async function tempDir() {
  const dir = await mkdtemp(path.join(tmpdir(), "bookla-package-"));
  dirs.push(dir);
  return dir;
}

test("a ZIP with the skill folder at the top and SKILL.md in it passes", () => {
  assert.deepEqual(zipLayoutProblems(["s/", "s/SKILL.md", "s/references/", "s/references/a.md"], "s"), []);
  assert.deepEqual(zipLayoutProblems(["s/SKILL.md"], "s"), []);
});

test("SKILL.md at the top, another folder, a missing SKILL.md or a .DS_Store fail", () => {
  assert.match(zipLayoutProblems(["SKILL.md", "references/a.md"], "s").join("\n"), /outside the top-level folder s\//);
  assert.match(zipLayoutProblems(["s/SKILL.md", "other/x.md"], "s").join("\n"), /"other\/x\.md" is outside/);
  assert.match(zipLayoutProblems(["s/", "s/references/a.md"], "s").join("\n"), /no s\/SKILL\.md/);
  assert.match(zipLayoutProblems(["s/SKILL.md", "s/.DS_Store"], "s").join("\n"), /must not be in the ZIP/);
  assert.match(zipLayoutProblems(["skill/SKILL.md"], "s").join("\n"), /outside/, "a prefix of the name is not the folder");
  assert.match(zipLayoutProblems([], "s").join("\n"), /empty/);
});

test("the tag must be skills-v<version>, and every version must match", () => {
  const ok = { tag: "skills-v1.2.0", manifestVersion: "1.2.0", versions: { a: "1.2.0", b: "1.2.0" } };
  assert.deepEqual(releaseVersionProblems(ok), []);
  assert.match(releaseVersionProblems({ ...ok, tag: "v1.2.0" }).join("\n"), /must start with skills-v/);
  assert.match(releaseVersionProblems({ ...ok, tag: "skills-v1.2.1" }).join("\n"), /does not match skills\.manifest\.json version 1\.2\.0/);
  assert.match(releaseVersionProblems({ ...ok, versions: { a: "1.2.0", b: "1.1.0" } }).join("\n"), /^b: version "1\.1\.0"/);
  assert.match(releaseVersionProblems({ ...ok, versions: { a: undefined } }).join("\n"), /^a: version undefined/);
  // Without a tag, only the files are checked.
  assert.deepEqual(releaseVersionProblems({ manifestVersion: "1.2.0", versions: { a: "1.2.0" } }), []);
  assert.equal(releaseVersionProblems({ manifestVersion: "1.2.0", versions: { a: "1.1.0" } }).length, 1);
});

test("the changelog section is found, and must be dated and not empty", () => {
  const log = "# Changelog\n\nIntro.\n\n## [1.2.0] — 2027-01-10\n\n- New skill.\n\n## [1.1.0] — 2026-12-30\n\n- Old.\n";
  assert.deepEqual(changelogSection(log, "1.2.0"), { heading: "## [1.2.0] — 2027-01-10", body: "- New skill." });
  assert.equal(changelogSection(log, "1.1.0")?.body, "- Old.");
  assert.equal(changelogSection(log, "1.3.0"), null);
  assert.deepEqual(changelogProblems(changelogSection(log, "1.2.0"), "1.2.0"), []);
  assert.match(changelogProblems(null, "1.3.0").join("\n"), /no "## \[1\.3\.0\]" section/);
  const unreleased = "## [1.2.0] — Unreleased\n\n- New.\n";
  assert.match(changelogProblems(changelogSection(unreleased, "1.2.0"), "1.2.0").join("\n"), /still says Unreleased/);
  const empty = "## [1.2.0] — 2027-01-10\n\n## [1.1.0] — 2026-12-30\n- Old.\n";
  assert.match(changelogProblems(changelogSection(empty, "1.2.0"), "1.2.0").join("\n"), /section is empty/);
  for (const heading of ["## [1.2.0]", "## [1.2.0] — TBD", "## [1.2.0] — not yet", "## [1.2.0] - 2027-01-10", "## [1.2.0] — 2027-1-10", "## [1.2.0] — 2027-01-10 (draft)", "## [1.2.0] — 2027-13-45"]) {
    const problems = changelogProblems(changelogSection(`${heading}\n\n- New.\n`, "1.2.0"), "1.2.0");
    assert.match(problems.join("\n"), /must be "## \[1\.2\.0\] — YYYY-MM-DD"/, heading);
  }
});

/** A copy of the repo's skills, shared files, manifest, plugin manifests and changelog, to package and break. */
async function fixture() {
  const root = await tempDir();
  for (const rel of ["skills", "shared", "skills.manifest.json", ".claude-plugin", ".codex-plugin", "CHANGELOG.md"]) {
    await cp(path.join(repo, rel), path.join(root, rel), { recursive: true });
  }
  return root;
}

const dated = async (root) => {
  const file = path.join(root, "CHANGELOG.md");
  await writeFile(file, (await readFile(file, "utf8")).replace(/^(## \[[^\]]+\]) — Unreleased/m, "$1 — 2027-01-10"));
};

test("the repo's skills package into one ZIP each, with the skill folder at the top", async () => {
  const root = await fixture();
  const out = await tempDir();
  const { zips, errors } = await packageSkills({ root, out });
  assert.deepEqual(errors, []);
  const names = zips.map((z) => path.basename(z)).sort();
  const skills = Object.keys(JSON.parse(await readFile(path.join(repo, "skills.manifest.json"), "utf8")).skills).sort();
  assert.deepEqual(names, skills.map((s) => `${s}.zip`));
  for (const skill of skills) {
    const entries = execFileSync("unzip", ["-Z1", path.join(out, `${skill}.zip`)], { encoding: "utf8" }).split("\n").filter(Boolean);
    assert.ok(entries.includes(`${skill}/SKILL.md`));
    assert.ok(entries.every((e) => e.startsWith(`${skill}/`)));
  }
});

test("a release tag passes when the versions match and the changelog is dated, and writes the notes", async () => {
  const root = await fixture();
  await dated(root);
  const version = JSON.parse(await readFile(path.join(root, "skills.manifest.json"), "utf8")).version;
  const notesFile = path.join(await tempDir(), "notes.md");
  const { errors } = await packageSkills({ root, out: await tempDir(), tag: `skills-v${version}`, notesFile });
  assert.deepEqual(errors, []);
  assert.match(await readFile(notesFile, "utf8"), /bookla-booking-flow/);
});

test("a release is refused for a wrong tag, an undated changelog or a plugin version left behind", async () => {
  const root = await fixture();
  const version = JSON.parse(await readFile(path.join(root, "skills.manifest.json"), "utf8")).version;
  let result = await packageSkills({ root, out: await tempDir(), tag: `skills-v${version}` });
  assert.match(result.errors.join("\n"), /still says Unreleased/);
  assert.deepEqual(result.zips, []);

  await dated(root);
  result = await packageSkills({ root, out: await tempDir(), tag: "skills-v9.9.9" });
  assert.match(result.errors.join("\n"), /does not match skills\.manifest\.json/);

  const codex = path.join(root, ".codex-plugin/plugin.json");
  await writeFile(codex, JSON.stringify({ ...JSON.parse(await readFile(codex, "utf8")), version: "0.0.1" }));
  result = await packageSkills({ root, out: await tempDir(), tag: `skills-v${version}` });
  assert.match(result.errors.join("\n"), /\.codex-plugin\/plugin\.json: version "0\.0\.1"/);
});

test("a SKILL.md left at an old metadata.version is refused, with or without a tag", async () => {
  const root = await fixture();
  await dated(root);
  const version = JSON.parse(await readFile(path.join(root, "skills.manifest.json"), "utf8")).version;
  const skill = path.join(root, "skills/bookla-booking-flow/SKILL.md");
  const text = await readFile(skill, "utf8");
  assert.ok(text.includes(`version: "${version}"`), "the fixture's SKILL.md carries the version");
  await writeFile(skill, text.replace(`version: "${version}"`, 'version: "0.0.9"'));
  for (const tag of [undefined, `skills-v${version}`]) {
    const result = await packageSkills({ root, out: await tempDir(), tag });
    assert.match(result.errors.join("\n"), /skills\/bookla-booking-flow\/SKILL\.md metadata\.version: version "0\.0\.9" does not match/);
    assert.deepEqual(result.zips, []);
  }
});

test("a skill folder missing from the manifest, or a symlink in a skill, is refused", async () => {
  const root = await fixture();
  await mkdir(path.join(root, "skills/bookla-extra"));
  await writeFile(path.join(root, "skills/bookla-extra/SKILL.md"), "---\nname: bookla-extra\ndescription: x\n---\n");
  let result = await packageSkills({ root, out: await tempDir() });
  assert.match(result.errors.join("\n"), /skills\/bookla-extra is not in skills\.manifest\.json/);

  const other = await fixture();
  await symlink("../../README.md", path.join(other, "skills/bookla-booking-flow/README.md"));
  result = await packageSkills({ root: other, out: await tempDir() });
  assert.match(result.errors.join("\n"), /bookla-booking-flow\/README\.md: symlinks are not packaged/);
});
