// The booking smoke test. It opens the site, books a free slot as a guest, checks the
// confirmation, then cancels through the booking's guest access token and checks, through the
// API, that the booking really is cancelled.
//
// The site marks its controls with data-testid attributes (the contract in evals/README.md):
//   service (on the element that shows each service's name), date and time (service and date are
//   optional: a one-service site may skip them), email, next (optional, on any button that moves
//   to the next step), book, confirmation, manage-link (optional), and cancel, cancel-confirm
//   (optional) and status on the manage page. By service type: duration (flexible), spots
//   (group), ticket (ticket), nights or checkout (days). Optional: first-name, last-name, phone,
//   terms, price; for a code case code, code-apply and code-error.
// When the site has no manage page, the test cancels through the API with the access token.
//
// Offline (no demo key) it runs one test per service of the fake API: every type, a prepayment
// service (paid on the fake checkout) and a code. With the demo company, or a site an agent built,
// it runs one test: BOOKLA_DEMO_SERVICE_ID (else the first fixed service with the instant
// policy), SMOKE_EXPECT_PAYMENT=1 for a service that is paid online, SMOKE_CODE for a code case.

import { expect, test, type Locator, type Page } from "@playwright/test";
import { createBooklaClient, formatMoney } from "../../shared/assets/bookla-client.js";
import { FAKE_CODE, FAKE_SERVICES } from "./fake-api.mjs";
import { smokeEnv, smokeService } from "./smoke-env.mjs";

const env = smokeEnv();
const api = createBooklaClient({
  region: env.region,
  apiKey: env.apiKey,
  companyId: env.companyId,
  ...(env.baseUrl ? { baseUrl: env.baseUrl } : {}),
});

type Case = { name: string; serviceId?: string; payment?: boolean; code?: string };
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Seen = { body?: Json; status: number; answer?: Json; text: string };

const DAY = 86_400_000;
const single = Boolean(env.live || env.generated || env.serviceId || env.code || env.expectPayment);
const cases: Case[] = single
  ? [{ name: env.serviceId ? `service ${env.serviceId}` : "the default service", serviceId: env.serviceId, payment: env.expectPayment, code: env.code }]
  : [
      { name: "fixed", serviceId: FAKE_SERVICES.fixed.id },
      { name: "flexible", serviceId: FAKE_SERVICES.flexible.id },
      { name: "group", serviceId: FAKE_SERVICES.group.id },
      { name: "ticket", serviceId: FAKE_SERVICES.ticket.id },
      { name: "days", serviceId: FAKE_SERVICES.days.id },
      { name: "prepayment", serviceId: FAKE_SERVICES.prepayment.id, payment: true },
      { name: "code", serviceId: FAKE_SERVICES.fixed.id, code: FAKE_CODE },
    ];

/**
 * An element of this hook the customer can use: on screen and not disabled. A wizard may keep the
 * steps it has finished in the page, hidden, so hidden matches never count.
 */
const enabled = (page: Page, testId: string): Locator =>
  page.locator(`[data-testid="${testId}"]:not([disabled]):not([aria-disabled="true"])`).filter({ visible: true });

/** The first element of this hook that is on screen. */
const shown = (page: Page, testId: string): Locator => page.getByTestId(testId).filter({ visible: true }).first();

/** Sets a number field: an input (typed, then left so a change handler runs) or a select. */
async function setNumber(field: Locator, value: number): Promise<void> {
  if ((await field.evaluate((el) => el.tagName)) === "SELECT") {
    await field.selectOption(String(value));
  } else {
    await field.fill(String(value));
    await field.blur();
  }
}

/** The highest value a number field offers: max or aria-valuemax, or a select's highest option. */
const maxOf = (field: Locator): Promise<number | null> =>
  field.evaluate((el) => {
    if (el instanceof HTMLSelectElement) return Math.max(...[...el.options].map((o) => Number(o.value)).filter(Number.isFinite));
    const max = el.getAttribute("max") ?? el.getAttribute("aria-valuemax");
    return max === null || max === "" ? null : Number(max);
  });

/** The digits of a shown price, to compare across locales ("€40.00", "40,00 €" and "40 €" alike). */
const digits = (text: string): string => text.replace(/\D/g, "").replace(/^0+/, "");
function samePrice(text: string, amount: number, currency?: string): boolean {
  const options = [digits(formatMoney(amount, currency, "en-US"))];
  if (amount % 100 === 0) options.push(String(amount / 100));
  return options.includes(digits(text));
}

/** What the test chose for the service's type, checked against the booking afterwards. */
type Chosen = { duration?: boolean; spots?: number; tickets?: number; nights?: number; spotsMax?: number | null };

/**
 * The choices a service type needs before its times (ux-rules.md): a second length for flexible,
 * 2 places for group, 2 + 1 tickets for ticket, 2 nights for days. A group's places field may
 * also come after the time; a stay may be chosen with check-out days instead of nights.
 */
async function makeChoices(page: Page, type: string, chosen: Chosen, final = false): Promise<void> {
  const next = enabled(page, "next").first();
  const later = enabled(page, "date").first().or(enabled(page, "time").first());
  if (type === "flexible" && !chosen.duration) {
    const options = page.getByTestId("duration").filter({ visible: true });
    await waitFor(page, options.first(), next, "a flexible service needs a length picker (data-testid=duration)");
    if ((await options.first().evaluate((el) => el.tagName)) === "SELECT") {
      await options.first().selectOption({ index: 1 });
    } else {
      await expect(enabled(page, "duration"), "at least two lengths to choose from").not.toHaveCount(1);
      await enabled(page, "duration").nth(1).click();
    }
    chosen.duration = true;
  }
  if (type === "ticket" && chosen.tickets === undefined) {
    const fields = page.getByTestId("ticket").filter({ visible: true });
    await waitFor(page, fields.first(), next, "a ticket service needs a quantity field per ticket type (data-testid=ticket)");
    const count = await fields.count();
    await setNumber(fields.nth(0), 2);
    if (count > 1) await setNumber(fields.nth(1), 1);
    for (let i = 2; i < count; i++) await setNumber(fields.nth(i), 0);
    chosen.tickets = count > 1 ? 3 : 2;
  }
  if (type === "group" && chosen.spots === undefined) {
    const field = shown(page, "spots");
    if (final) await expect(field, "a group service needs a places field (data-testid=spots)").toBeVisible();
    else await expect(field.or(later).or(next).first()).toBeVisible();
    if (await field.isVisible()) {
      await setNumber(field, 2);
      chosen.spots = 2;
    }
  }
  if (type === "days" && chosen.nights === undefined) {
    const field = shown(page, "nights");
    await expect(field.or(later).or(next).first()).toBeVisible();
    if (await field.isVisible()) {
      await setNumber(field, 2);
      chosen.nights = 2;
    }
  }
}

/** Waits for an element, clicking an enabled "next" (at most 4 times) while it is not on screen. */
async function waitFor(page: Page, target: Locator, next: Locator, message: string): Promise<void> {
  for (let tries = 0; tries < 4; tries++) {
    await expect(target.or(next).first(), message).toBeVisible();
    if (await target.isVisible()) return;
    await next.click();
  }
  await expect(target, message).toBeVisible();
}

/**
 * Walks the pickers: service and date are optional (a one-service site may show days or times at
 * once), so each step waits until either its own picker or a later one is on screen. A site may put
 * a "next" button between steps: when no picker is on screen but an enabled "next" is, it is
 * clicked. The service is the one whose text holds the target's name; the date and time are the
 * first enabled ones. A stay (`days`) may have no time step, or check-out days after the date.
 */
async function pickSlot(page: Page, service: { name: string; type: string }, chosen: Chosen): Promise<void> {
  const isStay = service.type === "days";
  const after = (page: Page) => shown(page, "email").or(shown(page, "book")).or(enabled(page, "checkout").first());
  const steps: Array<[string, Locator]> = [
    ["service", enabled(page, "service").filter({ hasText: service.name })],
    ["date", enabled(page, "date")],
    ["time", enabled(page, "time")],
  ];
  const next = enabled(page, "next").first();
  for (const [i, [step, own]] of steps.entries()) {
    let any = own.first();
    for (const [, later] of steps.slice(i + 1)) any = any.or(later.first());
    if (isStay && step !== "service") any = any.or(after(page));
    for (let tries = 0; tries < 4; tries++) {
      await expect(any.or(next).first(), `waiting for the ${step} step, a later one or "next"`).toBeVisible();
      if (await any.first().isVisible()) break;
      await next.click();
    }
    await expect(any.first(), `waiting for the ${step} step or a later one`).toBeVisible();
    if (step === "time" && isStay) {
      if (await enabled(page, "checkout").first().isVisible()) {
        await enabled(page, "checkout").first().click();
        await expect(own.first().or(after(page)).or(next).first()).toBeVisible();
      }
      if (await own.first().isVisible()) await own.first().click();
    } else if (step === "time" || (await own.first().isVisible())) {
      await own.first().click();
    }
    if (step === "service") await makeChoices(page, service.type, chosen);
  }
}

/** Fills the details (and the places field, if it comes late) and clicks "next" until the book button shows. */
async function reachBook(page: Page, type: string, chosen: Chosen): Promise<void> {
  const email = shown(page, "email");
  const book = shown(page, "book");
  const next = enabled(page, "next").first();
  const optional: Array<[string, string]> = [
    ["first-name", "Smoke"],
    ["last-name", "Test"],
    ["phone", "+15555550100"],
  ];
  let filled = false;
  for (let step = 0; step < 6; step++) {
    await expect(email.or(book).or(next).first()).toBeVisible();
    if (!filled && (await email.isVisible())) {
      await email.fill(env.email);
      filled = true;
    }
    for (const [hook, value] of optional) {
      const field = shown(page, hook);
      if ((await field.isVisible()) && !(await field.inputValue())) await field.fill(value);
    }
    const terms = shown(page, "terms");
    if (await terms.isVisible()) await terms.check();
    if (type === "group" && chosen.spots === undefined && (await shown(page, "spots").isVisible())) await makeChoices(page, type, chosen);
    if (await book.isVisible()) break;
    if (await next.isVisible()) await next.click();
  }
  expect(filled, "no email field before the book button").toBe(true);
  await expect(book).toBeVisible();
  if (type === "group") {
    await makeChoices(page, type, chosen, true);
    const field = shown(page, "spots");
    chosen.spotsMax = (await field.isVisible()) ? await maxOf(field) : null;
  }
}

/** The access token from the manage link: a fragment, a `token` query value or the last path part. */
function tokenFromLink(href: string, base: string): string | undefined {
  const url = new URL(href, base);
  if (url.hash.length > 1) return decodeURIComponent(url.hash.slice(1));
  const query = url.searchParams.get("token") ?? url.searchParams.get("accessToken");
  if (query) return query;
  const last = url.pathname.split("/").filter(Boolean).pop();
  return last ? decodeURIComponent(last) : undefined;
}

/** Every booking the site created in this test (a buggy site may create more than one). */
let createdBookings: Array<{ accessToken: string; id?: string }> = [];
/** The token the test checks and cancels: the first booking's, or the manage link's. */
let accessToken: string | undefined;
let bookingId: string | undefined;
const cancelledTokens = new Set<string>();

test.afterEach(async () => {
  // Never leave a smoke booking on the demo company.
  const left = [...createdBookings];
  if (accessToken && !left.some((b) => b.accessToken === accessToken)) left.push({ accessToken, id: bookingId });
  for (const booking of left) {
    if (cancelledTokens.has(booking.accessToken)) continue;
    await api.guestBooking.cancel(booking.accessToken, { cancellationReason: "Smoke test cleanup" }).catch((err) => {
      if (err?.status === 409) return; // already cancelled
      // The id only, never the token: cancel this booking by hand.
      console.warn(`smoke cleanup could not cancel booking ${booking.id ?? "(id unknown)"}: ${err?.status ?? ""} ${err?.code ?? err}`);
    });
  }
  createdBookings = [];
  accessToken = undefined;
  bookingId = undefined;
  cancelledTokens.clear();
  if (!env.live) {
    // Offline, the fake API can say what is left: nothing may stay booked.
    const left = await (await fetch(`${env.baseUrl?.replace(/\/api\/v1$/, "")}/__fake/bookings`)).json();
    expect(left.filter((b: { status: string }) => b.status !== "cancelled"), "bookings the test left behind").toEqual([]);
  }
});

const BOOKLA_HOST = /^(eu|us)\.bookla\.com$/;

/**
 * Watches the site's Bookla calls from the browser: the times requests, the code checks and the
 * creates, with their answers. Offline, calls to eu.bookla.com or us.bookla.com go to the fake API
 * instead, so a site built against the real hosts runs offline too. A create's answer is read
 * before the page sees it: a site that leaves for a paymentURL makes it unreadable afterwards, and
 * the token would be lost to the cleanup.
 */
async function watchApi(page: Page) {
  const seen = { times: [] as Seen[], codeChecks: [] as Array<Seen & { code: string }>, creates: [] as Seen[] };
  let markCreated: (created: Seen) => void = () => {};
  const created = new Promise<Seen>((resolve) => (markCreated = resolve));
  await page.route(
    (url) => url.pathname.includes("/api/v1/"),
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname.slice(url.pathname.indexOf("/api/v1/") + "/api/v1".length);
      const toFake = !env.live && BOOKLA_HOST.test(url.hostname);
      const kind =
        request.method() !== "POST" ? undefined
        : path === "/client/bookings" ? "create"
        : /^\/client\/codes\/[^/]+\/validate$/.test(path) ? "code"
        : /^\/client\/companies\/[^/]+\/services\/[^/]+\/times$/.test(path) ? "times"
        : undefined;
      if (!toFake && !kind) return route.fallback();
      const response = await route.fetch(toFake ? { url: `${env.baseUrl}${path}${url.search}` } : undefined);
      const text = await response.text();
      if (kind) {
        let body: Json | undefined;
        let answer: Json | undefined;
        try {
          body = request.postDataJSON();
        } catch {
          body = undefined;
        }
        try {
          answer = JSON.parse(text);
        } catch {
          answer = undefined;
        }
        const entry: Seen = { body, status: response.status(), answer, text };
        if (kind === "times") seen.times.push(entry);
        if (kind === "code") seen.codeChecks.push({ ...entry, code: decodeURIComponent(path.split("/")[3]) });
        if (kind === "create") {
          seen.creates.push(entry);
          // Keep the token before any check, so the cleanup can cancel even when a check fails.
          // Only an answer with a token counts: a second, refused create must not hide the first.
          if (answer?.accessToken) {
            createdBookings.push({ accessToken: answer.accessToken, id: answer.id });
            accessToken ??= answer.accessToken;
            bookingId ??= answer.id;
          }
          markCreated(entry);
        }
      }
      // The body is passed as text, so the upstream encoding and length no longer apply.
      const headers = { ...response.headers() };
      for (const name of ["content-encoding", "content-length", "transfer-encoding"]) delete headers[name];
      await route.fulfill({ status: response.status(), headers, body: text });
    },
  );
  return { seen, created };
}

for (const kase of cases) {
  test(`${kase.name}: books as a guest, then cancels through the access token`, async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    const service = smokeService(await api.services.list(), kase.serviceId);
    expect(service, kase.serviceId ? `service ${kase.serviceId} is not listed` : "no fixed service with the instant policy").toBeTruthy();
    const { type, name } = service!;
    const currency = service!.settings?.currency;
    const { seen, created } = await watchApi(page);
    const chosen: Chosen = {};

    await page.goto("./");
    await pickSlot(page, { name, type }, chosen);
    await reachBook(page, type, chosen);

    let codePrice: number | undefined;
    if (kase.code) {
      // The valid code changes the shown price to the API's. Then an invalid one shows an error,
      // and stays in the field while booking: the site must not send it.
      const field = shown(page, "code");
      await expect(field, "no code field (data-testid=code)").toBeVisible();
      await field.fill(kase.code);
      await shown(page, "code-apply").click();
      await expect.poll(() => seen.codeChecks.some((c) => c.code === kase.code), "the code is checked through the API").toBe(true);
      const check = seen.codeChecks.filter((c) => c.code === kase.code).at(-1)!;
      expect(check.answer?.canApply, `the code check: ${check.text}`).toBe(true);
      codePrice = check.answer!.price;
      await expect(page.getByTestId("code-error").filter({ visible: true })).toHaveCount(0);
      const price = shown(page, "price");
      if (await price.isVisible()) {
        await expect.poll(async () => samePrice((await price.textContent()) ?? "", codePrice!, currency), "the shown price is the code check's").toBe(true);
      }
      await field.fill(env.badCode);
      await shown(page, "code-apply").click();
      await expect(shown(page, "code-error"), "an invalid code shows an error (data-testid=code-error)").toBeVisible();
    }
    const priceShown = (await shown(page, "price").isVisible()) ? await shown(page, "price").textContent() : null;

    const confirmation = page.getByTestId("confirmation").filter({ visible: true }).first();
    await shown(page, "book").click();
    const answer = await Promise.race([
      created,
      confirmation.waitFor({ timeout: 20_000 }).then(
        () => undefined,
        () => undefined,
      ),
    ]);
    if (answer) {
      expect(answer.status, answer.text).toBe(200);
      if (kase.payment) expect(answer.answer?.paymentURL, "a prepayment booking answers with a paymentURL").toBeTruthy();
      else expect(answer.answer?.paymentURL ?? "", "the smoke service must need no payment").toBe("");
    }

    let paidOffline = false;
    if (kase.payment) {
      expect(answer, "the booking request was not seen in the browser, so the payment redirect can't be checked").toBeTruthy();
      const paymentURL = new URL(answer!.answer!.paymentURL);
      await page.waitForURL((url) => url.origin === paymentURL.origin && url.pathname === paymentURL.pathname, { timeout: 20_000 });
      if (env.live) {
        // A real checkout is not paid by the test: the return page is a check for the person running the case.
        test.info().annotations.push({ type: "payment", description: "redirected to the payment page; not paid (live)" });
      } else {
        await page.getByTestId("fake-pay").click();
        paidOffline = true;
      }
    }

    let href: string | null = null;
    if (!kase.payment || paidOffline) {
      await expect(confirmation).toBeVisible({ timeout: 45_000 });
      await expect(confirmation).toContainText(paidOffline ? /confirmed/i : /confirmed|awaiting|pending|received/i, { timeout: 45_000 });
      const link = page.getByTestId("manage-link").filter({ visible: true }).first();
      href = (await link.isVisible().catch(() => false)) ? await link.getAttribute("href") : null;
      accessToken ??= href ? tokenFromLink(href, page.url()) : undefined;
    }
    expect(accessToken, "no access token: neither the create answer nor a manage link had one").toBeTruthy();
    const token = accessToken as string;

    const booked = await api.guestBooking.get(token);
    bookingId ??= booked.id;
    expect(paidOffline ? ["confirmed"] : ["confirmed", "pending"]).toContain(booked.status);

    // The type's choices reached the booking, and the prices shown are the API's.
    const request = seen.creates.find((c) => c.answer?.accessToken === token)?.body;
    const lastTimes = seen.times.filter((t) => t.status === 200).at(-1);
    const slot = request && seen.times.flatMap((t) => (t.answer?.times?.[request.resourceID] ?? []) as Json[]).filter((s) => s.startTime === request.startTime).at(-1);
    if (type === "flexible") {
      if (lastTimes) expect(booked.duration, "the booking has the length the times were fetched for").toBe(lastTimes.body?.duration);
      expect(booked.duration, "the chosen length is not the service's default").not.toBe(service!.settings?.duration);
    }
    if (type === "group") {
      expect(booked.spots, "the booking has the places chosen").toBe(chosen.spots);
      if (slot && chosen.spotsMax !== null && chosen.spotsMax !== undefined) {
        expect(chosen.spotsMax, "the places field stops at the chosen time's places left").toBeLessThanOrEqual(slot.spotsAvailable);
      }
    }
    if (type === "ticket") {
      expect(booked.spots, "spots is the total of tickets").toBe(chosen.tickets);
      if (request) expect(Object.values(request.tickets ?? {}).reduce((a: number, b) => a + Number(b), 0)).toBe(request.spots);
      if (slot) expect(booked.price, "the booking's price is the times answer's for these tickets").toBe(slot.price?.amount);
    }
    if (type === "days") {
      const nights = Number(/^P(\d+)D$/.exec(booked.duration)?.[1]);
      expect(nights, `a stay books P<nights>D, got ${booked.duration}`).toBeGreaterThan(0);
      if (chosen.nights) expect(nights).toBe(chosen.nights);
      if (lastTimes?.body) {
        const window = Date.parse(lastTimes.body.to) - Date.parse(lastTimes.body.from);
        expect(window, "the stay is checked as one window of nights × 24 hours").toBe(nights * DAY);
      }
    }
    if (kase.code) {
      expect(seen.creates.every((c) => c.body?.code !== env.badCode), "the invalid code was sent with the booking").toBe(true);
      // After the invalid code, the site may keep the valid one applied or drop it; either way the
      // price booked is the API's for what was sent.
      if (request?.code === kase.code) expect(booked.price, "the booking's price is the code check's").toBe(codePrice);
      else if (request) expect(request.code ?? "", "only a code that applies is sent").toBe("");
    }
    if (priceShown) expect(samePrice(priceShown, booked.price, currency), `the price shown before booking (${priceShown}) is the booked ${booked.price}`).toBe(true);

    if (href) {
      await page.goto(new URL(href, page.url()).toString());
      await expect(page.getByTestId("cancel")).toBeVisible();
      await page.getByTestId("cancel").click();
      // A confirmation step is optional: wait for it or for the cancelled status.
      const confirm = page.getByTestId("cancel-confirm");
      const shownCancelled = page.getByTestId("status").filter({ hasText: /cancel/i });
      await expect(confirm.or(shownCancelled).first()).toBeVisible();
      if (await confirm.isVisible()) await confirm.click();
      await expect(shownCancelled).toBeVisible();
    } else {
      await api.guestBooking.cancel(token, { cancellationReason: "Smoke test" });
    }

    const after = await api.guestBooking.get(token);
    expect(after.status).toBe("cancelled");
    cancelledTokens.add(token);
    expect(consoleErrors, "uncaught errors on the page").toEqual([]);
  });
}
