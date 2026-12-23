/**
 * The smoke tests' `test`. A failed live test writes no page snapshot: Playwright takes one when a test
 * fails, and adds one to a failed locator check's error, both into error-context.md, and either could
 * hold the emailed sign-in code typed into its field or a booking's manage link. Live runs keep no
 * screenshot or trace either (playwright.config.ts).
 */
import { test as base } from "@playwright/test";
import { skipPageSnapshots } from "./site-tools.mjs";
import { smokeEnv } from "./smoke-env.mjs";

const live = smokeEnv().live;

export const test = base.extend<{ noLiveSnapshots: void }>({
  noLiveSnapshots: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use, testInfo) => {
      if (live) skipPageSnapshots();
      await use();
      // A failed check's snapshot rides on its error; drop it before Playwright writes the file.
      if (live) for (const error of testInfo.errors) delete (error as { errorContext?: string }).errorContext;
    },
    { auto: true },
  ],
});

export { expect } from "@playwright/test";
