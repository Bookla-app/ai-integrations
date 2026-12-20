// Checks of a whole booking website (the bookla-booking-website skill), next to the booking test:
//   - the services page lists the business's services by their Bookla names, and no other;
//   - every page renders at 375 and 1280 px with no sideways scrolling, and passes a basic
//     accessibility check (axe-core's WCAG 2.1 A and AA rules, no positive tabindex, a visible focus);
//   - the client area (SMOKE_CLIENT_AREA=1; always on the hand-written site offline) signs in with an
//     emailed code, shows a booking made as a guest with the same email, cancels it through the
//     customer's own route, and signs out.
// The site marks its controls with data-testid attributes (evals/README.md, "Test hooks").

import { expect, test, type Locator, type Page, type Request } from "@playwright/test";
import { createBooklaClient, dayRangeInZone } from "../../shared/assets/bookla-client.js";
import { AXE_PATH, signInCode } from "./site-tools.mjs";
import { smokeEnv, smokeService } from "./smoke-env.mjs";
import { serviceNameIn, showsHourIn } from "./text-checks.mjs";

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

test("the services page lists the business's services by their Bookla names, and no other", async ({ page }) => {
  await toFake(page);
  const names = (await api.services.list()).map((s) => s.name);
  expect(names.length, "the company lists no services").toBeGreaterThan(0);
  await page.goto(env.servicesPath);
  const items = page.getByTestId("service").filter({ visible: true });
  await expect(items.first(), `no service on ${env.servicesPath} (data-testid=service)`).toBeVisible();
  const texts: string[] = [];
  for (const item of await items.all()) texts.push(await textOf(item));
  for (const text of texts) {
    expect(serviceNameIn(text, names), `"${text.replace(/\s+/g, " ").trim()}" is not the name of a service the API lists`).toBeTruthy();
  }
  const shown = new Set(texts.map((text) => serviceNameIn(text, names)));
  for (const name of names) expect(shown.has(name), `the service "${name}" is not on ${env.servicesPath}`).toBe(true);
});

for (const path of env.pages) {
  for (const width of [375, 1280]) {
    test(`${path} at ${width} px: renders with no sideways scrolling and passes the basic accessibility check`, async ({ page }) => {
      await toFake(page);
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));
      await page.setViewportSize({ width, height: 900 });
      const response = await page.goto(path);
      expect(response?.status() ?? 0, `${path} answers`).toBeLessThan(400);
      await page.waitForLoadState("networkidle");

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${path} scrolls sideways at ${width} px`).toBeLessThanOrEqual(1);

      await page.addScriptTag({ path: AXE_PATH });
      const violations = await page.evaluate(async () => {
        // @ts-expect-error axe is the script added above.
        const result = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } });
        return (result.violations as Array<{ id: string; help: string; nodes: Array<{ target: string[] }> }>).map(
          (v) => `${v.id} (${v.help}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`,
        );
      });
      expect(violations, `accessibility problems on ${path} at ${width} px`).toEqual([]);

      // Focus order: no positive tabindex, which takes elements out of the reading order.
      const positive = await page.locator("[tabindex]").evaluateAll((els) => els.filter((el) => Number(el.getAttribute("tabindex")) > 0).map((el) => el.outerHTML.slice(0, 80)));
      expect(positive, "elements with a positive tabindex").toEqual([]);
      // A visible focus: each of the first stops of the Tab key shows an outline or a ring.
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press("Tab");
        const focus = await page.evaluate(() => {
          const el = document.activeElement;
          if (!el || el === document.body) return null;
          const style = getComputedStyle(el);
          const visible = (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== "none";
          return { visible, what: el.outerHTML.slice(0, 80) };
        });
        if (!focus) break;
        expect(focus.visible, `no visible focus on ${focus.what}`).toBe(true);
      }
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

    // A guest booking through the API. Offline the email is new each run and written in another
    // case than the one signed in with: Bookla finds the customer by email, ignoring case.
    const email = env.live ? env.email : `smoke-${crypto.randomUUID().slice(0, 8)}@example.com`;
    const service = smokeService(await api.services.list(), env.serviceId);
    expect(service, "no fixed service with the instant policy (or BOOKLA_DEMO_SERVICE_ID) to book").toBeTruthy();
    const zone = service!.timeZone!;
    let slot: { resourceID: string; startTime: string } | undefined;
    for (let day = 1; day <= 14 && !slot; day++) {
      const date = new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(Date.now() + day * 86_400_000);
      const answer = await api.services.times(service!.id, dayRangeInZone(date, zone)).catch(() => ({ times: {} }));
      const [resourceID, slots] = Object.entries(answer.times).find(([, list]) => list.length) ?? [];
      if (resourceID && slots) slot = { resourceID, startTime: slots[0].startTime };
    }
    expect(slot, "no free time in the next 14 days to book").toBeTruthy();
    const booked = await api.bookings.create({ serviceID: service!.id, ...slot!, spots: 1, client: { email: email.toUpperCase() } });
    made.push(booked.accessToken!);

    await page.goto(env.signInPath);
    await page.getByTestId("sign-in-email").fill(email);
    await page.getByTestId("send-code").click();
    await expect(page.getByTestId("sign-in-code"), "the code field shows after the code is sent (data-testid=sign-in-code)").toBeVisible();
    const code = await signInCode(email, env);
    expect(code, "the sign-in code is 6 digits").toMatch(/^\d{6}$/);
    await page.getByTestId("sign-in-code").fill(code);
    await page.getByTestId("verify-code").click();

    // My bookings shows the guest booking, with its service and its time in the company's zone.
    const row = page.locator(`[data-testid="my-booking"][data-booking-id="${booked.id}"]`).filter({ visible: true });
    await expect(row, "My bookings shows the guest booking (data-testid=my-booking, data-booking-id)").toBeVisible({ timeout: 20_000 });
    const rowText = await textOf(row);
    expect(serviceNameIn(rowText, [service!.name]), `the booking shows its service's name ("${rowText.trim()}")`).toBe(service!.name);
    expect(showsHourIn(rowText, booked.startTime, zone), `the booking shows its time in ${zone} ("${rowText.trim()}")`).toBe(true);

    // Cancel: in the list, or on the booking's own page.
    const inRow = row.getByTestId("cancel");
    if (!(await inRow.isVisible())) {
      // The booking's own page: the row may be the link itself, or hold one.
      const isLink = await row.evaluate((el) => el.matches("a[href]"));
      const link = isLink ? row : row.locator("a[href]").first();
      expect(isLink || (await link.count()) > 0, "the booking in My bookings has a cancel button or a link to its page").toBe(true);
      await link.click();
    }
    const cancel = (await inRow.isVisible()) ? inRow : page.getByTestId("cancel").filter({ visible: true }).first();
    await cancel.click();
    const confirm = page.getByTestId("cancel-confirm").filter({ visible: true }).first();
    const cancelled = page.getByTestId("status").filter({ visible: true, hasText: /cancel/i }).first();
    await expect(confirm.or(cancelled).first(), "a cancel confirmation or the cancelled status").toBeVisible();
    if (await confirm.isVisible()) await confirm.click();
    await expect(cancelled, "the booking shows as cancelled (data-testid=status)").toBeVisible({ timeout: 20_000 });
    expect((await api.guestBooking.get(booked.accessToken!)).status).toBe("cancelled");
    const sent = requests.filter((r) => new URL(r.url()).pathname.endsWith(`/client/bookings/${booked.id}/cancel`));
    expect(sent.length, "the cancel went through the customer's route, POST /client/bookings/{id}/cancel").toBeGreaterThan(0);

    // Sign out, then the sign-in form is back, also on a new load.
    const signOut = page.getByTestId("sign-out").filter({ visible: true }).first();
    if (!(await signOut.isVisible())) await page.goto(env.signInPath);
    await page.getByTestId("sign-out").filter({ visible: true }).first().click();
    await expect.poll(() => requests.some((r) => r.method() === "POST" && new URL(r.url()).pathname.endsWith("/client/auth/logout")), { message: "sign-out calls POST /client/auth/logout" }).toBe(true);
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
