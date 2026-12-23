#!/usr/bin/env node
// Packages each skill as a ZIP for upload into an AI app, and checks a release.
//
//   node scripts/package-skills.mjs [--out dist]                         one ZIP per skill, layout checked
//   node scripts/package-skills.mjs --tag skills-v0.1.0 --notes-file f   also: the tag, every version and the changelog agree
//
// A ZIP holds one top-level folder named after the skill, with SKILL.md in it (the layout the Claude app's
// skill upload asks for). The skills come from skills.manifest.json, which must list exactly the folders in
// skills/. Every run also checks that both plugin manifests and the metadata.version of every SKILL.md
// carry the version in skills.manifest.json (build-skills.mjs --check covers bookla-client.ts). With --tag,
// the tag must be skills-v<version>, and CHANGELOG.md must have a "## [<version>] — YYYY-MM-DD" section (not
// "Unreleased"), which is written to the notes file as the release notes. Needs the zip and unzip commands.

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { lstat, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { readManifest } from "./build-skills.mjs";
import { splitFrontmatter } from "./lint-skills.mjs";

export const TAG_PREFIX = "skills-v";
export const PLUGIN_MANIFESTS = [".claude-plugin/plugin.json", ".codex-plugin/plugin.json"];

/**
 * Checks the entries of one skill's ZIP.
 * @param {string[]} entries The paths in the ZIP, as `unzip -Z1` lists them.
 * @param {string} skill The skill's name.
 * @returns {string[]} Problems, empty when the layout is right.
 */
export function zipLayoutProblems(entries, skill) {
  const problems = [];
  if (entries.length === 0) return [`${skill}.zip: empty`];
  for (const entry of entries) {
    if (entry !== `${skill}/` && !entry.startsWith(`${skill}/`)) {
      problems.push(`${skill}.zip: "${entry}" is outside the top-level folder ${skill}/`);
    }
    if (entry.split("/").some((part) => part === ".." || part === ".DS_Store")) {
      problems.push(`${skill}.zip: "${entry}" must not be in the ZIP`);
    }
  }
  if (!entries.includes(`${skill}/SKILL.md`)) problems.push(`${skill}.zip: no ${skill}/SKILL.md`);
  return problems;
}

/**
 * Checks that every version in the repository, and the release tag when there is one, agree with
 * skills.manifest.json.
 * @param {{ tag?: string, manifestVersion: string, versions: Record<string, unknown> }} input
 *   versions: each file that carries the version (a plugin manifest, a SKILL.md) and the version it has.
 * @returns {string[]} Problems.
 */
export function releaseVersionProblems({ tag, manifestVersion, versions }) {
  const problems = [];
  if (tag === undefined) {
    // No tag: only the files.
  } else if (!tag.startsWith(TAG_PREFIX)) {
    problems.push(`tag "${tag}" must start with ${TAG_PREFIX}`);
  } else if (tag.slice(TAG_PREFIX.length) !== manifestVersion) {
    problems.push(`tag "${tag}" does not match skills.manifest.json version ${manifestVersion}`);
  }
  for (const [file, version] of Object.entries(versions)) {
    if (version !== manifestVersion) {
      problems.push(`${file}: version ${JSON.stringify(version)} does not match skills.manifest.json version ${manifestVersion}`);
    }
  }
  return problems;
}

/**
 * Finds the CHANGELOG.md section of one version. A section starts at "## [<version>]" and runs to the
 * next "## " heading.
 * @param {string} text The changelog.
 * @param {string} version
 * @returns {{ heading: string, body: string } | null} The heading line and the text under it (trimmed), or null.
 */
export function changelogSection(text, version) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.startsWith(`## [${version}]`));
  if (start === -1) return null;
  let end = lines.findIndex((line, i) => i > start && line.startsWith("## "));
  if (end === -1) end = lines.length;
  return { heading: lines[start], body: lines.slice(start + 1, end).join("\n").trim() };
}

/**
 * Checks that the changelog is ready for a release of one version.
 * @param {{ heading: string, body: string } | null} section What changelogSection found.
 * @param {string} version
 * @returns {string[]} Problems.
 */
export function changelogProblems(section, version) {
  if (section === null) return [`CHANGELOG.md has no "## [${version}]" section`];
  const problems = [];
  const dated = `## [${version}] — `;
  const date = section.heading.startsWith(dated) ? section.heading.slice(dated.length) : "";
  if (/unreleased/i.test(section.heading)) {
    problems.push(`CHANGELOG.md: "${section.heading}" still says Unreleased; write the release date`);
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
    problems.push(`CHANGELOG.md: "${section.heading}" must be "## [${version}] — YYYY-MM-DD", with the release date`);
  }
  if (!section.body) problems.push(`CHANGELOG.md: the ${version} section is empty`);
  return problems;
}

/**
 * Lists the files under a skill folder that a ZIP would follow out of the folder: symlinks.
 * @param {string} dir
 * @returns {Promise<string[]>}
 */
async function symlinksUnder(dir) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if ((await lstat(full)).isSymbolicLink()) found.push(full);
    else if (entry.isDirectory()) found.push(...(await symlinksUnder(full)));
  }
  return found;
}

/**
 * Builds and checks the ZIPs, and with a tag checks the release.
 * @param {{ root: string, out: string, tag?: string, notesFile?: string }} options
 * @returns {Promise<{ zips: string[], errors: string[] }>}
 */
export async function packageSkills({ root, out, tag, notesFile }) {
  const { manifest, errors } = await readManifest(root);
  if (errors.length) return { zips: [], errors };

  const skillsDir = path.join(root, "skills");
  const folders = (await readdir(skillsDir, { withFileTypes: true }))
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  const listed = Object.keys(manifest.skills).sort();
  for (const name of folders) if (!listed.includes(name)) errors.push(`skills/${name} is not in skills.manifest.json`);
  for (const name of listed) if (!folders.includes(name)) errors.push(`skills.manifest.json lists ${name}, which has no folder in skills/`);

  const versions = {};
  for (const file of PLUGIN_MANIFESTS) {
    try {
      versions[file] = JSON.parse(await readFile(path.join(root, file), "utf8")).version;
    } catch (err) {
      errors.push(`${file}: ${err.message}`);
    }
  }
  for (const skill of listed.filter((name) => folders.includes(name))) {
    const file = `skills/${skill}/SKILL.md`;
    try {
      const { frontmatter } = splitFrontmatter(await readFile(path.join(root, file), "utf8"));
      versions[`${file} metadata.version`] = frontmatter === null ? undefined : parseYaml(frontmatter)?.metadata?.version;
    } catch (err) {
      errors.push(`${file}: ${err.message}`);
    }
  }
  errors.push(...releaseVersionProblems({ tag, manifestVersion: manifest.version, versions }));

  if (tag !== undefined) {
    const changelog = existsSync(path.join(root, "CHANGELOG.md")) ? await readFile(path.join(root, "CHANGELOG.md"), "utf8") : "";
    const section = changelogSection(changelog, manifest.version);
    const changelogErrors = changelogProblems(section, manifest.version);
    errors.push(...changelogErrors);
    if (!changelogErrors.length && notesFile) await writeFile(notesFile, `${section.body}\n`);
  }
  if (errors.length) return { zips: [], errors };

  await mkdir(out, { recursive: true });
  const zips = [];
  for (const skill of listed) {
    const links = await symlinksUnder(path.join(skillsDir, skill));
    if (links.length) {
      errors.push(...links.map((l) => `${path.relative(root, l)}: symlinks are not packaged; copy the file instead`));
      continue;
    }
    const zip = path.join(out, `${skill}.zip`);
    await rm(zip, { force: true });
    execFileSync("zip", ["-r", "-X", "-q", zip, skill, "-x", "*.DS_Store"], { cwd: skillsDir });
    const entries = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).split("\n").filter(Boolean);
    errors.push(...zipLayoutProblems(entries, skill));
    zips.push(zip);
  }
  return { zips, errors };
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const args = process.argv.slice(2);
  const value = (flag) => {
    const i = args.indexOf(flag);
    if (i === -1) return undefined;
    if (!args[i + 1] || args[i + 1].startsWith("--")) throw new Error(`${flag} needs a value`);
    return args[i + 1];
  };
  const out = path.resolve(value("--out") ?? path.join(root, "dist"));
  const tag = value("--tag");
  const notesFile = value("--notes-file");
  if (notesFile && tag === undefined) throw new Error("--notes-file needs --tag");

  const { zips, errors } = await packageSkills({ root, out, tag, notesFile: notesFile && path.resolve(notesFile) });
  if (errors.length) {
    for (const e of errors) console.error(`✗ ${e}`);
    process.exit(1);
  }
  for (const z of zips) console.log(`✓ ${path.relative(process.cwd(), z)}`);
  if (tag !== undefined) console.log(`✓ ${tag}: versions and changelog agree`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
