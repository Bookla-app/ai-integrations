#!/usr/bin/env node
// Builds the skills' shared files.
//
//   node scripts/build-skills.mjs          write shared/assets/bookla-client.js and every copy under skills/
//   node scripts/build-skills.mjs --check  write nothing; exit 1 if any of those files differs from the build
//
// skills.manifest.json says which shared files each skill gets:
//   { "version": "0.1.0", "skills": { "<skill>": { "references": ["api-basics.md"], "assets": ["bookla-client.ts"] } } }
// References are copied from shared/references/ to skills/<skill>/references/, assets from shared/assets/ to
// skills/<skill>/assets/. Copies are byte-for-byte, so edit the file under shared/ and run the build.

import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { emitClientJs } from "./lib/emit-client.mjs";

export const CLIENT_TS = "shared/assets/bookla-client.ts";
export const CLIENT_JS = "shared/assets/bookla-client.js";
const KINDS = { references: "shared/references", assets: "shared/assets" };
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * Whether a shared file is written by the build (and so need not exist before it runs).
 * @param {string} rel A path relative to the repository root.
 */
const isBuildOutput = (rel) => rel === CLIENT_JS;

/**
 * Reads and checks skills.manifest.json.
 * @param {string} root The repository root.
 * @returns {Promise<{ manifest: { version: string, skills: Record<string, { references?: string[], assets?: string[] }> }, errors: string[] }>}
 */
export async function readManifest(root) {
  const errors = [];
  const file = path.join(root, "skills.manifest.json");
  let manifest;
  try {
    manifest = JSON.parse(await readFile(file, "utf8"));
  } catch (err) {
    return { manifest: { version: "", skills: {} }, errors: [`skills.manifest.json: ${err.message}`] };
  }
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return { manifest: { version: "", skills: {} }, errors: ["skills.manifest.json: must be an object"] };
  }
  for (const key of Object.keys(manifest)) {
    if (key !== "version" && key !== "skills") errors.push(`skills.manifest.json: unknown key "${key}"`);
  }
  if (typeof manifest.version !== "string" || !SEMVER.test(manifest.version)) {
    errors.push("skills.manifest.json: version must be a semver string such as 0.1.0");
  }
  if (!manifest.skills || typeof manifest.skills !== "object" || Array.isArray(manifest.skills)) {
    errors.push("skills.manifest.json: skills must be an object");
    manifest.skills = {};
  }
  for (const [skill, entry] of Object.entries(manifest.skills)) {
    if (!SKILL_NAME.test(skill)) errors.push(`skills.manifest.json: "${skill}" is not a valid skill name`);
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      errors.push(`skills.manifest.json: skills.${skill} must be an object`);
      continue;
    }
    for (const key of Object.keys(entry)) {
      if (!(key in KINDS)) errors.push(`skills.manifest.json: skills.${skill} has unknown key "${key}"`);
    }
    for (const kind of Object.keys(KINDS)) {
      const list = entry[kind] ?? [];
      if (!Array.isArray(list)) {
        errors.push(`skills.manifest.json: skills.${skill}.${kind} must be an array`);
        continue;
      }
      const seen = new Set();
      for (const name of list) {
        if (typeof name !== "string" || !FILE_NAME.test(name)) {
          errors.push(`skills.manifest.json: skills.${skill}.${kind} has a bad file name: ${JSON.stringify(name)}`);
        } else if (seen.has(name)) {
          errors.push(`skills.manifest.json: skills.${skill}.${kind} lists ${name} twice`);
        } else if (!isBuildOutput(`${KINDS[kind]}/${name}`) && !existsSync(path.join(root, KINDS[kind], name))) {
          errors.push(`skills.manifest.json: skills.${skill}.${kind}: ${KINDS[kind]}/${name} does not exist`);
        }
        seen.add(name);
      }
    }
  }
  return { manifest, errors };
}

/**
 * Works out every file the build owns and what it should contain.
 * @param {string} root The repository root.
 * @returns {Promise<{ files: Map<string, string>, errors: string[] }>} Paths relative to root, and problems found.
 */
export async function planBuild(root) {
  const { manifest, errors } = await readManifest(root);
  const files = new Map();

  const tsPath = path.join(root, CLIENT_TS);
  if (!existsSync(tsPath)) {
    errors.push(`${CLIENT_TS} is missing`);
    return { files, errors };
  }
  const ts = await readFile(tsPath, "utf8");
  if (manifest.version) {
    if (!ts.includes(`Version ${manifest.version}.`) || !ts.includes(`BOOKLA_CLIENT_VERSION = "${manifest.version}"`)) {
      errors.push(
        `${CLIENT_TS}: the header ("Version ${manifest.version}.") and BOOKLA_CLIENT_VERSION must match skills.manifest.json version ${manifest.version}`,
      );
    }
  }
  try {
    files.set(CLIENT_JS, emitClientJs(ts));
  } catch (err) {
    errors.push(`${CLIENT_TS}: ${err.message}`);
    return { files, errors };
  }

  const sharedNames = {};
  for (const [kind, dir] of Object.entries(KINDS)) {
    sharedNames[kind] = existsSync(path.join(root, dir)) ? new Set(await readdir(path.join(root, dir))) : new Set();
  }

  for (const [skill, entry] of Object.entries(manifest.skills)) {
    if (!existsSync(path.join(root, "skills", skill, "SKILL.md"))) {
      errors.push(`skills/${skill}/SKILL.md is missing (the skill is in skills.manifest.json)`);
    }
    for (const kind of Object.keys(KINDS)) {
      const listed = new Set(Array.isArray(entry?.[kind]) ? entry[kind] : []);
      for (const name of listed) {
        const rel = `${KINDS[kind]}/${name}`;
        const content = rel === CLIENT_JS ? files.get(CLIENT_JS) : await readFileIfPresent(path.join(root, rel));
        if (content !== undefined) files.set(`skills/${skill}/${kind}/${name}`, content);
      }
      // A file named like a shared one but not listed is a stale copy.
      const dir = path.join(root, "skills", skill, kind);
      if (existsSync(dir)) {
        for (const name of await readdir(dir)) {
          if (sharedNames[kind].has(name) && !listed.has(name)) {
            errors.push(`skills/${skill}/${kind}/${name} is a copy of ${KINDS[kind]}/${name} that the manifest does not list: delete it or add it to skills.manifest.json`);
          }
        }
      }
    }
  }
  // A skill folder the manifest does not list would ship unbuilt and unchecked.
  const skillsDir = path.join(root, "skills");
  if (existsSync(skillsDir)) {
    for (const entry of await readdir(skillsDir, { withFileTypes: true })) {
      if (entry.isDirectory() && !Object.hasOwn(manifest.skills, entry.name)) {
        errors.push(`skills/${entry.name}/ is not in skills.manifest.json: add it there or delete the folder`);
      }
    }
  }
  return { files, errors };
}

/**
 * Runs the build.
 * @param {{ root: string, check?: boolean }} options With check, nothing is written.
 * @returns {Promise<{ changed: string[], errors: string[] }>} The files that differ (check) or were written, and problems.
 */
export async function buildSkills({ root, check = false }) {
  const { files, errors } = await planBuild(root);
  const changed = [];
  for (const [rel, content] of files) {
    const target = path.join(root, rel);
    const current = await readFileIfPresent(target);
    if (current === content) continue;
    changed.push(rel);
    if (!check) {
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, content);
    }
  }
  return { changed, errors };
}

/**
 * @param {string} file
 * @returns {Promise<string | undefined>}
 */
async function readFileIfPresent(file) {
  try {
    return await readFile(file, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") return undefined;
    throw err;
  }
}

async function main() {
  const check = process.argv.includes("--check");
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const { changed, errors } = await buildSkills({ root, check });
  for (const e of errors) console.error(`error: ${e}`);
  if (check) {
    for (const rel of changed) console.error(`out of date: ${rel} (edit the source under shared/, then run: node scripts/build-skills.mjs)`);
    if (errors.length || changed.length) process.exit(1);
    console.log("skills build is up to date");
  } else {
    for (const rel of changed) console.log(`wrote ${rel}`);
    if (errors.length) process.exit(1);
    console.log(changed.length ? `built ${changed.length} file(s)` : "nothing to build");
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
