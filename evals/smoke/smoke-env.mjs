// Resolves where the smoke test books: the demo company when its key is in the environment,
// otherwise the local fake API (offline mode). Used by the Playwright config, the spec and the
// live client script, so all three agree.
import { FAKE_API_KEY, FAKE_COMPANY_ID } from "./fake-api.mjs";

/**
 * @typedef {object} SmokeEnv
 * @property {boolean} live True when booking against the demo company.
 * @property {"eu" | "us"} region
 * @property {string} companyId
 * @property {string} apiKey
 * @property {string} [baseUrl] Set offline: the fake API.
 * @property {string} [serviceId] Book this service instead of the first free fixed one.
 * @property {string} email The guest email the smoke bookings use.
 * @property {number} sitePort
 * @property {number} fakePort
 * @property {string} siteUrl The site under test.
 * @property {boolean} servesSite False when SMOKE_SITE_URL points at a site started elsewhere.
 */

/**
 * @param {Record<string, string | undefined>} [env]
 * @returns {SmokeEnv}
 */
export function smokeEnv(env = process.env) {
  const live = Boolean(env.BOOKLA_DEMO_API_KEY);
  const region = env.BOOKLA_DEMO_REGION || "eu";
  if (region !== "eu" && region !== "us") throw new Error('BOOKLA_DEMO_REGION must be "eu" or "us"');
  if (live && !env.BOOKLA_DEMO_COMPANY_ID) throw new Error("BOOKLA_DEMO_COMPANY_ID is required with BOOKLA_DEMO_API_KEY");
  const sitePort = Number(env.SMOKE_SITE_PORT || 4173);
  const fakePort = Number(env.SMOKE_FAKE_API_PORT || 4174);
  return {
    live,
    region,
    companyId: live ? String(env.BOOKLA_DEMO_COMPANY_ID) : FAKE_COMPANY_ID,
    apiKey: live ? String(env.BOOKLA_DEMO_API_KEY) : FAKE_API_KEY,
    baseUrl: live ? undefined : `http://127.0.0.1:${fakePort}/api/v1`,
    serviceId: env.BOOKLA_DEMO_SERVICE_ID || undefined,
    email: env.SMOKE_CLIENT_EMAIL || "smoke-test@example.com",
    sitePort,
    fakePort,
    siteUrl: env.SMOKE_SITE_URL || `http://127.0.0.1:${sitePort}/`,
    servesSite: !env.SMOKE_SITE_URL,
  };
}
