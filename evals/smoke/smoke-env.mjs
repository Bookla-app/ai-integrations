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
 * @property {string} [baseUrl] Offline: the fake API. Live: BOOKLA_DEMO_BASE_URL when set (a company outside the
 *   production regions, such as the dev region), otherwise unset and the region's own address is used.
 * @property {string} [serviceId] Book this service instead of the first fixed instant one.
 * @property {boolean} expectPayment The service is paid online: expect the redirect to a paymentURL.
 * @property {string} [code] A code that applies to the booking: test the code field with it.
 * @property {string} badCode A code that does not exist, for the invalid-code check.
 * @property {boolean} generated A site an agent built (SMOKE_SITE_DIR or SMOKE_SITE_URL), not the hand-written one.
 * @property {string} email The guest email the smoke bookings use.
 * @property {number} sitePort
 * @property {number} fakePort
 * @property {string} siteUrl The site under test.
 * @property {boolean} servesSite False when SMOKE_SITE_URL points at a site started elsewhere.
 * @property {string} bookPath Where the booking test starts: the page with the booking flow.
 * @property {string} servicesPath The page that lists the services.
 * @property {boolean} website Run the website checks: the pages at phone and desktop width, and the
 *   accessibility check on the booking form. Always on the hand-written site; on a generated one,
 *   when SMOKE_WEBSITE=1, SMOKE_SERVICES_PATH or SMOKE_PAGES asks for them.
 * @property {boolean} servicesCheck Check the services page. As `website`, except on the hand-written
 *   site with BOOKLA_DEMO_SERVICE_ID, whose page then lists only that service.
 * @property {string[]} pages The pages checked at phone and desktop width.
 * @property {boolean} clientArea The site has a client area: run the sign-in test.
 * @property {string} signInPath The client area's sign-in page.
 * @property {string} [signInCodeCommand] Live: a command that prints the sign-in code emailed to SMOKE_SIGN_IN_EMAIL.
 * @property {boolean} account The site has a customer account area (bookla-client-accounts): run the
 *   account checks (the code screen, staying signed in, reschedule, the refund). Offline only.
 */

/** The hand-written site's pages, checked at phone and desktop width. */
export const BUILT_IN_PAGES = ["./", "manage.html", "success.html", "account.html"];

/**
 * A comma-separated list of paths, without blanks.
 * @param {string | undefined} list
 * @returns {string[]}
 */
const paths = (list) => String(list ?? "").split(",").map((p) => p.trim()).filter(Boolean);

/**
 * @param {Record<string, string | undefined>} [env]
 * @returns {SmokeEnv}
 */
export function smokeEnv(env = process.env) {
  const live = Boolean(env.BOOKLA_DEMO_API_KEY);
  const region = env.BOOKLA_DEMO_REGION || "eu";
  if (region !== "eu" && region !== "us") throw new Error('BOOKLA_DEMO_REGION must be "eu" or "us"');
  if (live && !env.BOOKLA_DEMO_COMPANY_ID) throw new Error("BOOKLA_DEMO_COMPANY_ID is required with BOOKLA_DEMO_API_KEY");
  const liveBase = env.BOOKLA_DEMO_BASE_URL || undefined;
  if (liveBase && !/^https?:\/\/[^/]+(\/.*)?\/api\/v1$/.test(liveBase)) {
    throw new Error("BOOKLA_DEMO_BASE_URL must be an http(s) address ending in /api/v1");
  }
  const sitePort = Number(env.SMOKE_SITE_PORT || 4173);
  const generated = Boolean(env.SMOKE_SITE_DIR || env.SMOKE_SITE_URL);
  const fakePort = Number(env.SMOKE_FAKE_API_PORT || 4174);
  // A booking-flow site (one page) runs the booking test alone; a website asks for its checks.
  const askedWebsite = env.SMOKE_WEBSITE === "1" || Boolean(env.SMOKE_SERVICES_PATH || env.SMOKE_PAGES);
  return {
    live,
    region,
    companyId: live ? String(env.BOOKLA_DEMO_COMPANY_ID) : FAKE_COMPANY_ID,
    apiKey: live ? String(env.BOOKLA_DEMO_API_KEY) : FAKE_API_KEY,
    baseUrl: live ? liveBase : `http://127.0.0.1:${fakePort}/api/v1`,
    serviceId: env.BOOKLA_DEMO_SERVICE_ID || undefined,
    expectPayment: env.SMOKE_EXPECT_PAYMENT === "1",
    code: env.SMOKE_CODE || undefined,
    badCode: env.SMOKE_BAD_CODE || "NO-SUCH-CODE-4821",
    generated,
    email: env.SMOKE_CLIENT_EMAIL || "smoke-test@example.com",
    sitePort,
    fakePort,
    siteUrl: env.SMOKE_SITE_URL || `http://127.0.0.1:${sitePort}/`,
    servesSite: !env.SMOKE_SITE_URL,
    bookPath: env.SMOKE_BOOK_PATH || "./",
    servicesPath: env.SMOKE_SERVICES_PATH || "./",
    website: generated ? askedWebsite : true,
    servicesCheck: generated ? askedWebsite : askedWebsite || !env.BOOKLA_DEMO_SERVICE_ID,
    pages: paths(env.SMOKE_PAGES).length ? paths(env.SMOKE_PAGES) : generated ? ["./"] : BUILT_IN_PAGES,
    // The hand-written site has a client area; offline it is always tested.
    clientArea: generated || live ? env.SMOKE_CLIENT_AREA === "1" : true,
    signInPath: env.SMOKE_SIGN_IN_PATH || "account.html",
    signInCodeCommand: env.SMOKE_SIGN_IN_CODE_COMMAND || undefined,
    // The hand-written site has the account pages too; offline they are always tested.
    account: generated || live ? env.SMOKE_ACCOUNT === "1" : true,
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

/**
 * The service the client-area test books as a guest: BOOKLA_DEMO_SERVICE_ID when it is a fixed
 * service, otherwise the first fixed service with the instant policy, otherwise the first fixed one.
 * Any other type would need the booking test's choices (a length, tickets, nights).
 * @template {{ id: string, type: string, settings?: { bookingPolicy?: string } }} S
 * @param {S[]} services
 * @param {string} [serviceId]
 * @returns {S | undefined}
 */
export function clientAreaService(services, serviceId) {
  const fixed = services.filter((s) => s.type === "fixed");
  return fixed.find((s) => s.id === serviceId) ?? fixed.find((s) => s.settings?.bookingPolicy === "instant") ?? fixed[0];
}
