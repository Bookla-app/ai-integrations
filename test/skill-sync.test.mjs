// The booking rules and the verify scripts live in bookla-booking-flow's SKILL.md. The website,
// customer-accounts and memberships skills carry the same text, because each skill is installed on its own and an
// agent reads only the skill it loaded. These tests keep the copies identical: fix both, or the check fails.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (skill) => readFileSync(path.join(repo, "skills", skill, "SKILL.md"), "utf8");
const FLOW = "bookla-booking-flow";
const COPIES = ["bookla-booking-website", "bookla-client-accounts", "bookla-memberships-gift-cards"];

/**
 * The text of a `## ` section, from its heading to the next `## ` heading.
 * @param {string} text
 * @param {string} heading
 */
function section(text, heading) {
  const start = text.indexOf(`\n## ${heading}\n`);
  if (start < 0) return undefined;
  const end = text.indexOf("\n## ", start + 1);
  return text.slice(start + 1, end < 0 ? undefined : end).trimEnd();
}

/**
 * The fenced bash blocks of a SKILL.md, with their indentation.
 * @param {string} text
 */
const bashBlocks = (text) => [...text.matchAll(/^( *)```bash\n[\s\S]*?^\1```$/gm)].map((m) => m[0]);

test("the helpers find a section and the bash blocks", () => {
  const text = "# T\n\n## A\none\n\n## B\ntwo\n\n   ```bash\n   echo hi\n   ```\n";
  assert.equal(section(text, "A"), "## A\none");
  assert.equal(section(text, "C"), undefined);
  assert.deepEqual(bashBlocks(text), ["   ```bash\n   echo hi\n   ```"]);
});

for (const copy of COPIES) {
  test(`${copy} has the same hard rules as ${FLOW}`, () => {
    const rules = section(read(FLOW), "Hard rules");
    assert.ok(rules && rules.split("\n").length > 10, `${FLOW} has no Hard rules section`);
    assert.equal(section(read(copy), "Hard rules"), rules);
  });

  test(`${copy} has every verify script of ${FLOW}, unchanged`, () => {
    const scripts = bashBlocks(read(FLOW));
    assert.equal(scripts.length, 3, `${FLOW} should have its three verify scripts`);
    const mine = bashBlocks(read(copy));
    for (const script of scripts) assert.ok(mine.includes(script), `${copy} lacks or changed:\n${script.split("\n").slice(0, 4).join("\n")}`);
  });
}
