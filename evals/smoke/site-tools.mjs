// Node helpers of the smoke tests, kept out of the specs and fixtures.ts so they need no Node types.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

/** axe-core's browser script, added to each page the page check opens. */
export const AXE_PATH = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

/**
 * The sign-in code emailed to an address. Offline, the fake API gives it. Live, the command in
 * SMOKE_SIGN_IN_CODE_COMMAND prints it: it gets the address as SMOKE_SIGN_IN_EMAIL, waits for the
 * newest sign-in email in the test inbox, and prints the 6-digit code.
 * @param {string} email
 * @param {{ live: boolean, baseUrl?: string, signInCodeCommand?: string }} env
 * @returns {Promise<string>}
 */
export async function signInCode(email, env) {
  if (env.live) {
    if (!env.signInCodeCommand) throw new Error("SMOKE_SIGN_IN_CODE_COMMAND is not set");
    return execFileSync("sh", ["-c", env.signInCodeCommand], {
      env: { ...process.env, SMOKE_SIGN_IN_EMAIL: email },
      encoding: "utf8",
      timeout: 120_000,
    }).trim();
  }
  const fake = String(env.baseUrl).replace(/\/api\/v1$/, "");
  const answer = await fetch(`${fake}/__fake/sign-in-code?email=${encodeURIComponent(email)}`);
  if (!answer.ok) throw new Error(`the fake has no sign-in code for this email (${answer.status}): the site did not request one`);
  return (await answer.json()).code;
}

/**
 * Playwright then takes no page snapshot of a failed test for error-context.md (it reads this in the
 * worker when the test ends). Live runs call it: a snapshot could hold a sign-in code or a manage link.
 */
export function skipPageSnapshots() {
  process.env.PLAYWRIGHT_NO_COPY_PROMPT = "1";
}
