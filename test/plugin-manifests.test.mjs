// The install routes read fixed files at the repo root: the Claude Code plugin and marketplace
// (.claude-plugin/), the Codex plugin and marketplace (.codex-plugin/, .agents/plugins/) and the README's
// install table. A wrong field shows up only when someone installs, so these tests pin the shape the
// tools were tested with (Claude Code 2.1.346 `claude plugin validate --strict`, Codex 0.179.0
// `codex plugin marketplace add` and `codex plugin add`), the one skills version, and the README promises.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const json = (rel) => JSON.parse(readFileSync(path.join(repo, rel), "utf8"));
const text = (rel) => readFileSync(path.join(repo, rel), "utf8");
const skillFolders = () =>
  readdirSync(path.join(repo, "skills"), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

const PLUGIN = "bookla";
const MARKETPLACE = "bookla";
const MCP_URL = "https://mcp.bookla.com/mcp";

test("the Claude Code plugin is the repo root, with the skills and the hosted merchant MCP server", () => {
  const plugin = json(".claude-plugin/plugin.json");
  assert.equal(plugin.name, PLUGIN);
  assert.equal(plugin.license, "MIT");
  assert.equal(plugin.skills, undefined, "skills/ is found by default; a skills field would add to it");
  assert.deepEqual(Object.keys(plugin.mcpServers), ["bookla"]);
  assert.deepEqual(plugin.mcpServers.bookla, { type: "http", url: MCP_URL });

  const market = json(".claude-plugin/marketplace.json");
  assert.equal(market.name, MARKETPLACE);
  assert.equal(typeof market.owner?.name, "string");
  assert.equal(market.plugins.length, 1);
  const [entry] = market.plugins;
  assert.equal(entry.name, PLUGIN);
  assert.equal(entry.source, "./");
  // Claude Code's docs: set the version in plugin.json or in the entry, never both.
  assert.equal(entry.version, undefined);
});

test("the Codex plugin carries the skills only, from a marketplace Codex 0.179 installs", () => {
  const plugin = json(".codex-plugin/plugin.json");
  assert.equal(plugin.name, PLUGIN);
  assert.equal(plugin.skills, "./skills/");
  // Codex reads mcpServers from a plugin manifest, and its sign-in to the hosted server is untested.
  assert.equal(plugin.mcpServers, undefined);
  assert.equal(plugin.apps, undefined);

  const market = json(".agents/plugins/marketplace.json");
  assert.equal(market.name, MARKETPLACE);
  assert.equal(typeof market.interface?.displayName, "string");
  assert.equal(market.plugins.length, 1);
  const [entry] = market.plugins;
  assert.equal(entry.name, PLUGIN);
  assert.deepEqual(entry.source, { source: "local", path: "./" });
  assert.ok(["AVAILABLE", "INSTALLED_BY_DEFAULT"].includes(entry.policy?.installation));
  assert.ok(["ON_INSTALL", "ON_USE"].includes(entry.policy?.authentication));
  assert.equal(typeof entry.category, "string");
});

test("one version: skills.manifest.json, both plugin manifests and every SKILL.md agree", () => {
  const version = json("skills.manifest.json").version;
  assert.equal(json(".claude-plugin/plugin.json").version, version);
  assert.equal(json(".codex-plugin/plugin.json").version, version);
  for (const skill of skillFolders()) {
    assert.match(text(`skills/${skill}/SKILL.md`), new RegExp(`^  version: "${version.replaceAll(".", "\\.")}"$`, "m"), skill);
  }
  assert.match(text("CHANGELOG.md"), new RegExp(`^## \\[${version.replaceAll(".", "\\.")}\\]`, "m"));
});

test("the README's skills table has one row per skill, each saying whether it needs the merchant connector", () => {
  const readme = text("README.md");
  const section = readme.slice(readme.indexOf("## Bookla skills"), readme.indexOf("### Install"));
  const rows = section.split("\n").filter((line) => /^\| `bookla-[a-z-]+` \|/.test(line));
  const named = rows.map((row) => /^\| `([a-z-]+)`/.exec(row)[1]).sort();
  assert.deepEqual(named, skillFolders());
  for (const row of rows) {
    const needs = row.split("|").at(-2);
    assert.match(needs, /merchant connector|No connector/, `row without the connector answer: ${row}`);
  }
  const connector = rows.filter((row) => !/No connector/.test(row.split("|").at(-2)));
  assert.deepEqual(
    connector.map((row) => /^\| `([a-z-]+)`/.exec(row)[1]),
    ["bookla-setup-business"],
    "only the setup skill uses the merchant connector",
  );
});

test("the README's install and update commands name this repo, marketplace and plugin", () => {
  const readme = text("README.md");
  for (const command of [
    "npx skills add Bookla-app/ai-integrations",
    `claude plugin marketplace add Bookla-app/ai-integrations`,
    `claude plugin install ${PLUGIN}@${MARKETPLACE}`,
    `codex plugin marketplace add Bookla-app/ai-integrations`,
    `codex plugin add ${PLUGIN}@${MARKETPLACE}`,
    "npx skills update",
    `claude plugin marketplace update ${MARKETPLACE}`,
    `claude plugin update ${PLUGIN}@${MARKETPLACE}`,
    `codex plugin marketplace upgrade ${MARKETPLACE}`,
    `plugin:${PLUGIN}:bookla`,
  ]) {
    assert.ok(readme.includes(command), `README lacks: ${command}`);
  }
  assert.ok(
    skillFolders().some((skill) => readme.includes(`releases/latest/download/${skill}.zip`)),
    "README links no skill ZIP of the latest release",
  );
});

/** Collapses <placeholders> and whitespace, so a docs prompt and its eval case's prompt compare. */
const normalise = (prompt) => prompt.replace(/<[^>]+>/g, "<…>").replace(/\s+/g, " ").trim();

/** Every ```text block under "## Prompt" in the eval cases, normalised. */
function evalPrompts() {
  const prompts = new Set();
  const casesDir = path.join(repo, "evals/cases");
  for (const skill of readdirSync(casesDir, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    for (const file of readdirSync(path.join(casesDir, skill.name)).filter((f) => f.endsWith(".md"))) {
      const body = readFileSync(path.join(casesDir, skill.name, file), "utf8");
      const section = /^## Prompt\n([\s\S]*?)(?=^## )/m.exec(body)?.[1] ?? "";
      for (const m of section.matchAll(/```text\n([\s\S]*?)```/g)) prompts.add(normalise(m[1]));
    }
  }
  return prompts;
}

test("every example prompt in the README is an eval case's prompt", () => {
  const readme = text("README.md");
  const section = readme.slice(readme.indexOf("### Try it"), readme.indexOf("### Update"));
  const examples = [...section.matchAll(/^- `([^`]+)`/gm)].map((m) => m[1]);
  assert.equal(examples.length, 3);
  // A prompt quoted anywhere else in the README, as *"…"*, is an example prompt too.
  const quoted = [...readme.matchAll(/\*"([^"]+)"\*/g)].map((m) => m[1]);
  const prompts = evalPrompts();
  for (const example of [...examples, ...quoted]) {
    assert.ok(prompts.has(normalise(example)), `no eval case has the prompt: ${example}`);
  }
});
