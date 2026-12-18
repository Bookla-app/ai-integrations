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
 * @property {string} [serviceId] Book this service instead of the first fixed instant one.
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
  // A generated site calls the API its own config names, not the fake: it needs the demo company.
  if (!live && (env.SMOKE_SITE_DIR || env.SMOKE_SITE_URL)) {
    throw new Error("SMOKE_SITE_DIR and SMOKE_SITE_URL need the demo company: set BOOKLA_DEMO_REGION, BOOKLA_DEMO_COMPANY_ID and BOOKLA_DEMO_API_KEY");
  }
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

/**
 * The service the smoke test books: BOOKLA_DEMO_SERVICE_ID when set, otherwise the first fixed
 * service with the instant policy (no payment, no waiting for the business). The built-in site's
 * app.js applies the same rule.
 * @template {{ id: string, type: string, settings?: { bookingPolicy?: string } }} S
 * @param {S[]} services
 * @param {string} [serviceId]
 * @returns {S | undefined}
 */
export function smokeService(services, serviceId) {
  return services.find((s) =>
    serviceId ? s.id === serviceId : s.type === "fixed" && s.settings?.bookingPolicy === "instant",
  );
}
