import { defineConfig, devices } from "@playwright/test";
import { smokeEnv } from "./smoke-env.mjs";

const env = smokeEnv();

// The site under test: the hand-written page by default, SMOKE_SITE_DIR for a generated static
// site, or SMOKE_SITE_URL for a site started elsewhere (for example a Next.js dev server).
// Offline, the fake API runs too, and the spec sends a site's calls to eu/us.bookla.com there.
const servers = [];
if (!env.live) {
  servers.push({
    command: "node fake-api.mjs",
    url: `http://127.0.0.1:${env.fakePort}/health`,
    reuseExistingServer: false,
    env: {
      ...process.env,
      SMOKE_FAKE_API_PORT: String(env.fakePort),
      // Where the fake checkout sends the customer back: the site's return page.
      SMOKE_FAKE_RETURN_URL: process.env.SMOKE_FAKE_RETURN_URL || new URL("success.html", env.siteUrl).toString(),
    },
  });
}
if (env.servesSite) {
  servers.push({
    command: "node serve.mjs",
    url: env.siteUrl,
    reuseExistingServer: false,
    env: {
      ...process.env,
      SMOKE_SITE_PORT: String(env.sitePort),
      BOOKLA_DEMO_REGION: env.region,
      BOOKLA_DEMO_COMPANY_ID: env.companyId,
      BOOKLA_DEMO_API_KEY: env.apiKey,
      ...(env.serviceId ? { BOOKLA_DEMO_SERVICE_ID: env.serviceId } : {}),
      ...(env.baseUrl ? { SMOKE_API_BASE_URL: env.baseUrl } : {}),
    },
  });
}

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  // One booking at a time: the demo company's free slots are shared.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: env.siteUrl,
    // The browser runs far from the companies' zones: a page that builds day windows or formats
    // times in the browser's zone, not the company's, shows the wrong day's times and fails.
    timezoneId: "America/Los_Angeles",
    // Live runs keep no trace (it would hold the demo company's key) and no screenshot (it could show
    // the sign-in code or a manage link); fixtures.ts drops their page snapshots.
    trace: env.live ? "off" : "retain-on-failure",
    screenshot: env.live ? "off" : "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: servers,
});
