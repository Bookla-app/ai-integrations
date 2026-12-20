// Checks of a whole booking website (the bookla-booking-website skill), next to the booking test.
// They run on the hand-written site, and on a generated one when SMOKE_WEBSITE=1, SMOKE_SERVICES_PATH
// or SMOKE_PAGES asks for them, so a one-page booking-flow site runs the booking test alone:
//   - the services page lists the business's services by their Bookla names, each once, and no other;
//   - every page renders at 375 and 1280 px with no sideways scrolling, and passes a basic
//     accessibility check (axe-core's WCAG 2.1 A and AA rules, no positive tabindex, a visible focus);
//   - the client area (SMOKE_CLIENT_AREA=1; always on the hand-written site offline) signs in with an
//     emailed code, shows a booking made as a guest with that email, cancels it through the
//     customer's own route, and signs out on the server.
// The site marks its controls with data-testid attributes (evals/README.md, "Test hooks").

import { type Locator, type Page, type Request } from "@playwright/test";
import { expect, test } from "./fixtures";
import { createBooklaClient, dayRangeInZone } from "../../shared/assets/bookla-client.js";
import { accessibilityProblems, expectAccessible, focusProblems, sidewaysScroll } from "./page-checks";
import { signInCode } from "./site-tools.mjs";
import { clientAreaService, smokeEnv } from "./smoke-env.mjs";
import { serviceNameIn, serviceNamedBy, showsHourIn } from "./text-checks.mjs";

const env = smokeEnv();
const api = createBooklaClient({
  region: env.region,
  apiKey: env.apiKey,
  companyId: env.companyId,
  ...(env.baseUrl ? { baseUrl: env.baseUrl } : {}),
});
const BOOKLA_HOST = /^(eu|us)\.bookla\.com$/;
const fakeBase = env.baseUrl?.replace(/\/api\/v1$/, "");

/** Offline, the site's calls to eu.bookla.com or us.bookla.com go to the fake API, as in the booking test. */
async function toFake(page: Page): Promise<void> {
  if (env.live) return;
  await page.route(
    (url) => BOOKLA_HOST.test(url.hostname),
    async (route) => {
      const url = new URL(route.request().url());
      const response = await route.fetch({ url: `${fakeBase}${url.pathname}${url.search}` });
      const headers = { ...response.headers() };
      const body = await response.body();
      for (const name of ["content-encoding", "content-length", "transfer-encoding"]) delete headers[name];
      await route.fulfill({ status: response.status(), headers, body });
    },
  );
}

/**
 * An element's words, one line per text node. textContent runs the text of neighbouring elements
 * together ("Smoke test massage" then "Mon, 21 Dec" reads "massageMon"), so a name could not be
 * found whole in a card that shows more than the name.
 */
function wordsIn(el: Element): string {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) parts.push(node.textContent ?? "");
  return parts.join("\n");
}
const textOf = (target: Locator): Promise<string> => target.evaluate(wordsIn);

/** A check that could not run: an annotation, and a line the list reporter prints. */
function notChecked(note: string): void {
  test.info().annotations.push({ type: "not checked", description: note });
  console.warn(`SMOKE NOT CHECKED: ${note}`);
}

test("the services page lists the business's services by their Bookla names, each once, and no other", async ({ page }) => {
  test.skip(!env.servicesCheck, env.website ? "the hand-written page lists only BOOKLA_DEMO_SERVICE_ID's service" : "not a website: set SMOKE_SERVICES_PATH, SMOKE_PAGES or SMOKE_WEBSITE=1");
  await toFake(page);
  const names = (await api.services.list()).map((s) => s.name);
  expect(names.length, "the company lists no services").toBeGreaterThan(0);
  await page.goto(env.servicesPath);
  await page.waitForLoadState("networkidle");
  const items = page.getByTestId("service").filter({ visible: true });
  await expect(items.first(), `no service on ${env.servicesPath} (data-testid=service)`).toBeVisible();
  const texts: string[] = [];
  for (const item of await items.all()) texts.push(await textOf(item));
  // Each item is exactly one service's name (the hooks put `service` on the name), and each
  // service the API lists is on the page once.
  const named = texts.map((text) => serviceNamedBy(text, names));
  texts.forEach((text, i) => {
    expect(named[i], `"${text.replace(/\s+/g, " ").trim()}" is not exactly the name of one service the API lists`).toBeTruthy();
  });
  for (const name of names) {
    expect(named.filter((n) => n === name).length, `the service "${name}" is on ${env.servicesPath} once`).toBe(1);
  }
});

for (const path of env.pages) {
  for (const width of [375, 1280]) {
    test(`${path} at ${width} px: renders with no sideways scrolling and passes the basic accessibility check`, async ({ page }) => {
      test.skip(!env.website, "not a website: set SMOKE_PAGES, SMOKE_SERVICES_PATH or SMOKE_WEBSITE=1");
      await toFake(page);
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));
      await page.setViewportSize({ width, height: 900 });
      const response = await page.goto(path);
      expect(response?.status() ?? 0, `${path} answers`).toBeLessThan(400);
      await page.waitForLoadState("networkidle");

      expect(await sidewaysScroll(page), `${path} scrolls sideways at ${width} px`).toBeLessThanOrEqual(1);
      expect(await accessibilityProblems(page), `accessibility problems on ${path} at ${width} px`).toEqual([]);

      // Focus order: no positive tabindex, which takes elements out of the reading order.
      const positive = await page.locator("[tabindex]").evaluateAll((els) => els.filter((el) => Number(el.getAttribute("tabindex")) > 0).map((el) => el.outerHTML.slice(0, 80)));
      expect(positive, "elements with a positive tabindex").toEqual([]);
      // A visible focus: each of the first stops of the Tab key looks different focused.
      expect(await focusProblems(page), `Tab stops on ${path} at ${width} px with no visible focus`).toEqual([]);
      expect(errors, "uncaught errors on the page").toEqual([]);
    });
  }
}

test.describe("client area", () => {
  /** Guest bookings this test made through the API: cancelled after it, whatever happens. */
  const made: string[] = [];
  test.afterEach(async () => {
    for (const token of made.splice(0)) {
      await api.guestBooking.cancel(token, { cancellationReason: "Smoke test cleanup" }).catch((err) => {
        if (err?.status !== 409) console.warn(`smoke cleanup could not cancel a client-area booking: ${err?.status ?? ""} ${err?.code ?? err}`);
      });
    }
  });

  test("signs in with an emailed code, sees the booking made as a guest with that email, cancels it and signs out", async ({ page }) => {
    test.skip(!env.clientArea, "the site has no client area (set SMOKE_CLIENT_AREA=1 for one)");
    if (env.live && (!env.signInCodeCommand || /@example\.com$/i.test(env.email))) {
      notChecked("live sign-in needs SMOKE_CLIENT_EMAIL (a test inbox) and SMOKE_SIGN_IN_CODE_COMMAND (prints the code emailed to it)");
      test.skip();
    }
    await toFake(page);
    const requests: Request[] = [];
    page.on("request", (r) => requests.push(r));
    const logouts: number[] = [];
    page.on("response", (r) => {
      if (r.request().method() === "POST" && new URL(r.url()).pathname.endsWith("/client/auth/logout")) logouts.push(r.status());
    });

    // A guest booking through the API. Guest checkout matches the email exactly and sign-in picks the
    // customer's oldest record, so live it uses the test inbox's address exactly as given, as every
    // earlier run did. Offline the email is new each run, so its only record may be in capitals:
    // sign-in still finds it, ignoring case.
    const email = env.live ? env.email : `smoke-${crypto.randomUUID().slice(0, 8)}@example.com`;
    const service = clientAreaService(await api.services.list(), env.serviceId);
    expect(service, "no fixed service to book").toBeTruthy();
    const zone = service!.timeZone!;
    let slot: { resourceID: string; startTime: string } | undefined;
    for (let day = 1; day <= 14 && !slot; day++) {
      const date = new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(Date.now() + day * 86_400_000);
      const answer = await api.services.times(service!.id, dayRangeInZone(date, zone)).catch(() => ({ times: {} }));
      const [resourceID, slots] = Object.entries(answer.times).find(([, list]) => list.length) ?? [];
      if (resourceID && slots) slot = { resourceID, startTime: slots[0].startTime };
    }
    expect(slot, "no free time in the next 14 days to book").toBeTruthy();
    const booked = await api.bookings.create({ serviceID: service!.id, ...slot!, spots: 1, client: { email: env.live ? email : email.toUpperCase() } });
    made.push(booked.accessToken!);

    await page.goto(env.signInPath);
    await page.getByTestId("sign-in-email").fill(email);
    await page.getByTestId("send-code").click();
    await expect(page.getByTestId("sign-in-code"), "the code field shows after the code is sent (data-testid=sign-in-code)").toBeVisible();
    const code = await signInCode(email, env);
    expect(/^\d{6}$/.test(code), "the sign-in code command prints 6 digits").toBe(true);
    await page.getByTestId("sign-in-code").fill(code);
    await page.getByTestId("verify-code").click();

    // My bookings shows the guest booking, with its service and its time in the company's zone.
    const row = page.locator(`[data-testid="my-booking"][data-booking-id="${booked.id}"]`).filter({ visible: true });
    await expect(row, "My bookings shows the guest booking (data-testid=my-booking, data-booking-id)").toBeVisible({ timeout: 20_000 });
    const rowText = await textOf(row);
    expect(serviceNameIn(rowText, [service!.name]), `the booking shows its service's name ("${rowText.trim()}")`).toBe(service!.name);
    expect(showsHourIn(rowText, booked.startTime, zone), `the booking shows its time in ${zone} ("${rowText.trim()}")`).toBe(true);
    await page.waitForLoadState("networkidle");
    await expectAccessible(page, "My bookings");
    const accessToken = requests
      .filter((r) => new URL(r.url()).pathname.includes("/client/") && /^Bearer /.test(r.headers().authorization ?? ""))
      .map((r) => r.headers().authorization.slice(7))
      .at(-1);

    // Cancel: in the list, or on the booking's own page.
    const inRow = row.getByTestId("cancel");
    if (!(await inRow.isVisible())) {
      // The booking's own page: the row may be the link itself, or hold one.
      const isLink = await row.evaluate((el) => el.matches("a[href]"));
      const link = isLink ? row : row.locator("a[href]").first();
      expect(isLink || (await link.count()) > 0, "the booking in My bookings has a cancel button or a link to its page").toBe(true);
      await link.click();
    }
    const inList = await inRow.isVisible();
    const cancel = inList ? inRow : page.getByTestId("cancel").filter({ visible: true }).first();
    // This booking's status: in its row, or on its own page (another booking's row, cancelled in an
    // earlier run, does not count).
    const statusOfIt = inList
      ? row.getByTestId("status")
      : page.locator(`[data-testid="status"]:not([data-testid="my-booking"]:not([data-booking-id="${booked.id}"]) [data-testid="status"])`);
    const saysCancelled = statusOfIt.filter({ visible: true, hasText: /cancel+ed/i }).first();
    const cancelSent = () => requests.some((r) => r.method() === "POST" && new URL(r.url()).pathname.endsWith(`/client/bookings/${booked.id}/cancel`));
    await cancel.click();
    // The confirmation may take a moment to show (a dialog, a page of its own); a site without one
    // cancels at once.
    const confirm = page.getByTestId("cancel-confirm").filter({ visible: true }).first();
    await expect
      .poll(async () => (await confirm.isVisible()) || cancelSent() || (await saysCancelled.isVisible()), { timeout: 20_000, message: "a cancel confirmation (data-testid=cancel-confirm), or the cancel itself" })
      .toBe(true);
    if (await confirm.isVisible()) await confirm.click();
    // Cancelled through the customer's route, and in Bookla: the request and the answer may take a moment.
    await expect.poll(cancelSent, { timeout: 20_000, message: "the cancel went through the customer's route, POST /client/bookings/{id}/cancel" }).toBe(true);
    await expect.poll(async () => (await api.guestBooking.get(booked.accessToken!)).status, { timeout: 20_000, message: "the booking is cancelled in Bookla" }).toBe("cancelled");
    // Then the page says so for this booking, or no longer shows it (My bookings may move a cancelled
    // booking to a tab or section for past and cancelled ones). It fails while the booking still shows
    // with another status, or with none, also once the page is quiet (not a moment between renders).
    const shownStatus = statusOfIt.filter({ visible: true });
    const settled = async () => (await saysCancelled.isVisible()) || (!(await row.isVisible()) && (await shownStatus.count()) === 0);
    const statusNow = async () => (await shownStatus.allTextContents()).map((t) => t.trim()).join(" | ");
    await expect.poll(settled, { timeout: 20_000, message: "the booking shows as cancelled (data-testid=status), or no longer shows" }).toBe(true);
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(1_000);
    expect(await settled(), `the booking shows as cancelled (data-testid=status), or no longer shows ("${await statusNow()}")`).toBe(true);

    // Sign out: on this page, or else on the sign-in page or a page in SMOKE_PAGES (a profile page,
    // say), the first that shows it. The server ends the session, and the sign-in form is back on a
    // new load.
    const signOut = page.getByTestId("sign-out").filter({ visible: true }).first();
    let found = await signOut.isVisible();
    for (const path of [...new Set([env.signInPath, ...env.pages])]) {
      if (found) break;
      await page.goto(path);
      found = await signOut.waitFor({ state: "visible", timeout: 3_000 }).then(() => true, () => false);
    }
    expect(found, "a sign-out button (data-testid=sign-out) on the signed-in page, the sign-in page or a page in SMOKE_PAGES").toBe(true);
    await signOut.click();
    await expect.poll(() => logouts.length, { timeout: 20_000, message: "sign-out calls POST /client/auth/logout" }).toBeGreaterThan(0);
    expect(logouts.some((status) => status >= 200 && status < 300), `the server ended the session (POST /client/auth/logout answered ${logouts.join(", ")})`).toBe(true);
    if (!env.live && accessToken) {
      // Offline the fake ends the access token with the session, as it should be after a sign-out.
      const after = await fetch(`${env.baseUrl}/client/profile`, { headers: { Authorization: `Bearer ${accessToken}` } });
      expect(after.status, "the signed-out access token no longer works").toBe(401);
    }
    await page.goto(env.signInPath);
    await expect(page.getByTestId("sign-in-email"), "signed out, the sign-in form shows again").toBeVisible();

    // One credential per request: never the key and a token together.
    const both = requests.filter((r) => BOOKLA_HOST.test(new URL(r.url()).hostname) || r.url().includes("/api/v1/")).filter((r) => {
      const h = r.headers();
      return h["x-api-key"] && h.authorization;
    });
    expect(both.map((r) => r.url()), "requests that carried both the key and a token").toEqual([]);
  });
});
