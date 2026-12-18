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
//   terms, price; for a code case code, code-apply, code-error and price.
// When the site has no manage page, the test cancels through the API with the access token.
//
// Offline (no demo key) it runs one test per service of the fake API: every type, a prepayment
// service (paid on the fake checkout), and a valid and an invalid code. With the demo company, or
// a site an agent built, it runs one test: BOOKLA_DEMO_SERVICE_ID (else the first fixed service
// with the instant policy), SMOKE_EXPECT_PAYMENT=1 for a service that is paid online; SMOKE_CODE
// makes it two, one with that code and one with an invalid code.

import { expect, test, type Locator, type Page } from "@playwright/test";
import { createBooklaClient, formatMoney, parseDuration } from "../../shared/assets/bookla-client.js";
import { FAKE_CODE, FAKE_SERVICES } from "./fake-api.mjs";
import { smokeEnv, smokeService } from "./smoke-env.mjs";

const env = smokeEnv();
const api = createBooklaClient({
  region: env.region,
  apiKey: env.apiKey,
  companyId: env.companyId,
  ...(env.baseUrl ? { baseUrl: env.baseUrl } : {}),
});

type Case = { name: string; serviceId?: string; payment?: boolean; code?: "valid" | "invalid" };
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Seen = { body?: Json; status: number; answer?: Json; text: string };
/** What the test knows of the service it books. */
type Service = { id: string; name: string; type: string; timeZone: string; defaultLength: number };

const DAY = 86_400_000;
const validCode = env.code ?? FAKE_CODE;
const single = Boolean(env.live || env.generated || env.serviceId || env.code || env.expectPayment);
const label = env.serviceId ? `service ${env.serviceId}` : "the default service";
const one = { serviceId: env.serviceId, payment: env.expectPayment };
const cases: Case[] = single
  ? env.code
    ? [
        { name: `${label}, a valid code`, ...one, code: "valid" },
        { name: `${label}, an invalid code`, ...one, code: "invalid" },
      ]
    : [{ name: label, ...one }]
  : [
      { name: "fixed", serviceId: FAKE_SERVICES.fixed.id },
      { name: "flexible", serviceId: FAKE_SERVICES.flexible.id },
      { name: "group", serviceId: FAKE_SERVICES.group.id },
      { name: "ticket", serviceId: FAKE_SERVICES.ticket.id },
      { name: "days", serviceId: FAKE_SERVICES.days.id },
      { name: "prepayment", serviceId: FAKE_SERVICES.prepayment.id, payment: true },
      { name: "code", serviceId: FAKE_SERVICES.fixed.id, code: "valid" },
      { name: "invalid code", serviceId: FAKE_SERVICES.fixed.id, code: "invalid" },
    ];

/** The field a service type needs before its times (ux-rules.md), if any. */
const TYPE_HOOK: Record<string, string> = { flexible: "duration", group: "spots", ticket: "ticket", days: "nights" };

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

/** Milliseconds of an ISO 8601 duration (any form: PT2H, PT120M), or NaN. */
function msOf(duration: unknown): number {
  try {
    const seconds = parseDuration(String(duration ?? "")).totalSeconds;
    return seconds === null ? NaN : seconds * 1000;
  } catch {
    return NaN;
  }
}

/** The local hour and minute of a moment in a time zone. */
function localTime(iso: string, timeZone: string): { hour: number; minute: string; second: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", hour: "numeric", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  return { hour: Number(parts.hour), minute: parts.minute, second: parts.second };
}

/** Whether a moment is midnight in a time zone: the start of a day built with dayRangeInZone. */
function isMidnightIn(iso: string, timeZone: string): boolean {
  const t = localTime(iso, timeZone);
  return t.hour === 0 && t.minute === "00" && t.second === "00";
}

/** Whether a shown time ("09:00", "9:00 AM", "9 AM", "09.00") is this moment's hour in the zone. */
function showsHourIn(text: string, iso: string, timeZone: string): boolean {
  const { hour, minute } = localTime(iso, timeZone);
  return [hour, hour % 12 || 12].some((h) => new RegExp(`(^|\\D)0?${h}([:.h]${minute}|\\s?(am|pm|a\\.m\\.|p\\.m\\.))`, "i").test(text));
}

/** The zone as the skill names it (its city: Europe/Riga is Riga), or its ID. */
const zoneName = (timeZone: string): RegExp => {
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escape(timeZone.split("/").pop()!.replaceAll("_", " "))}|${escape(timeZone)}`);
};

/** What the test chose and saw, checked against the booking afterwards. */
type Chosen = {
  /** The length the site asked Bookla for after a length was chosen, when not the default (ms). */
  length?: number;
  lengthDone?: boolean;
  spots?: number;
  /** The places field is still on screen at the book button: it must then stop at the places left. */
  spotsLate?: boolean;
  spotsMax?: number | null;
  tickets?: number;
  nights?: number;
  /** The text of the time clicked. */
  timeText?: string;
};
type Watched = Awaited<ReturnType<typeof watchApi>>["seen"];

/** Waits until the site has asked for times again (a new times answer), at most a few seconds. */
const timesAsked = (seen: Watched, before: number): Promise<unknown> =>
  expect.poll(() => seen.times.length, { timeout: 5_000 }).toBeGreaterThan(before).catch(() => undefined);

/**
 * The choices a service type needs before its times (ux-rules.md): a length other than the
 * default for flexible, 2 places for group, 2 + 1 tickets for ticket, 2 nights for days. A group's
 * places field may also come after the time; a stay may be chosen with check-out days instead.
 */
async function makeChoices(page: Page, service: Service, chosen: Chosen, seen: Watched, final = false): Promise<void> {
  const { type } = service;
  const next = enabled(page, "next").first();
  const later = enabled(page, "date").first().or(enabled(page, "time").first());
  if (type === "flexible" && !chosen.lengthDone) {
    const options = page.getByTestId("duration").filter({ visible: true });
    await waitFor(page, options.first(), next, "a flexible service needs a length picker (data-testid=duration)");
    const select = (await options.first().evaluate((el) => el.tagName)) === "SELECT";
    // A select's real options (not a placeholder), or the length buttons.
    const values = select
      ? await options.first().evaluate((el) => [...(el as HTMLSelectElement).options].filter((o) => !o.disabled && o.value !== "").map((o) => o.value))
      : [];
    const count = select ? values.length : await enabled(page, "duration").count();
    expect(count, "at least two lengths to choose from").toBeGreaterThan(1);
    const choose = (i: number) => (select ? options.first().selectOption(values[i]) : enabled(page, "duration").nth(i).click());
    // Each length in turn, until the site asks Bookla for one that is not the service's default
    // (the skill fetches the dates and times again when the length changes). The booking must
    // then have that length.
    let asked = false;
    for (let i = 0; i < count && chosen.length === undefined; i++) {
      const before = seen.lengths.length;
      await choose(i);
      await expect.poll(() => seen.lengths.length, { timeout: 3_000 }).toBeGreaterThan(before).catch(() => undefined);
      if (seen.lengths.length > before) {
        asked = true;
        if (seen.lengths.at(-1) !== service.defaultLength) chosen.length = seen.lengths.at(-1);
      }
    }
    if (chosen.length === undefined) {
      expect(asked, "every length chosen asked Bookla for the service's default length").toBe(false);
      // The site asks for the length only later: take the second one, and check the booking against the times.
      await choose(1);
    }
    chosen.lengthDone = true;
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
 * Walks the pickers: service and date are optional (a one-service site may show its type's
 * choices, days or times at once), so each step waits until either its own picker or a later one
 * is on screen. A site may put a "next" button between steps: when no picker is on screen but an
 * enabled "next" is, it is clicked. The service is the one whose text holds the target's name; the
 * date and time are the first enabled ones. A stay (`days`) may have no time step, or check-out
 * days after the date: after each stay choice the test waits for the site to ask for the stay.
 */
async function pickSlot(page: Page, service: Service, chosen: Chosen, seen: Watched): Promise<void> {
  const isStay = service.type === "days";
  const after = (page: Page) => shown(page, "email").or(shown(page, "book")).or(enabled(page, "checkout").first());
  const typeHook = TYPE_HOOK[service.type] ? enabled(page, TYPE_HOOK[service.type]).first() : undefined;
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
    if (step === "service" && typeHook) any = any.or(typeHook);
    for (let tries = 0; tries < 4; tries++) {
      await expect(any.or(next).first(), `waiting for the ${step} step, a later one or "next"`).toBeVisible();
      if (await any.first().isVisible()) break;
      await next.click();
    }
    await expect(any.first(), `waiting for the ${step} step or a later one`).toBeVisible();
    if (step === "time" && isStay) {
      if (await enabled(page, "checkout").first().isVisible()) {
        const before = seen.times.length;
        await enabled(page, "checkout").first().click();
        await timesAsked(seen, before);
      }
      // The stay was offered: a site may show it as a time to pick. Give it a moment to appear.
      const last = seen.times.at(-1);
      if (last?.status === 200 && Object.values(last.answer?.times ?? {}).some((slots) => (slots as Json[]).length)) {
        await own.first().waitFor({ state: "visible", timeout: 5_000 }).catch(() => undefined);
      }
      if (await own.first().isVisible()) await own.first().click();
    } else if (step === "time") {
      // Rule 1: times in the company's zone, and the zone named near them.
      await expect(page.getByText(zoneName(service.timeZone)).filter({ visible: true }).first(), `the times name the company's zone (${service.timeZone})`).toBeVisible();
      chosen.timeText = (await own.first().textContent()) ?? "";
      await own.first().click();
    } else if (await own.first().isVisible()) {
      const before = seen.times.length;
      await own.first().click();
      if (step === "date" && isStay) await timesAsked(seen, before);
    }
    if (step === "service") await makeChoices(page, service, chosen, seen);
  }
}

/** Fills the details (and the places field, if it comes late) and clicks "next" until the book button shows. */
async function reachBook(page: Page, service: Service, chosen: Chosen, seen: Watched): Promise<void> {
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
    if (service.type === "group" && chosen.spots === undefined && (await shown(page, "spots").isVisible())) await makeChoices(page, service, chosen, seen);
    if (await book.isVisible()) break;
    if (await next.isVisible()) await next.click();
  }
  expect(filled, "no email field before the book button").toBe(true);
  await expect(book).toBeVisible();
  if (service.type === "group") {
    await makeChoices(page, service, chosen, seen, true);
    const field = shown(page, "spots");
    chosen.spotsLate = await field.isVisible();
    chosen.spotsMax = chosen.spotsLate ? await maxOf(field) : null;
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
 * Watches the site's Bookla calls from the browser: the dates and times requests, the code checks
 * and the creates, with their answers. Offline, calls to eu.bookla.com or us.bookla.com go to the
 * fake API instead, so a site built against the real hosts runs offline too. A create's answer is
 * read before the page sees it: a site that leaves for a paymentURL makes it unreadable afterwards,
 * and the token would be lost to the cleanup.
 */
async function watchApi(page: Page) {
  const seen = {
    times: [] as Seen[],
    codeChecks: [] as Array<Seen & { code: string }>,
    creates: [] as Seen[],
    /** The length (ms) of every dates or times request that sent one, in order. */
    lengths: [] as number[],
  };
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
        : /^\/client\/companies\/[^/]+\/services\/[^/]+\/dates$/.test(path) ? "dates"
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
        if ((kind === "times" || kind === "dates") && body?.duration) seen.lengths.push(msOf(body.duration));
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

    const listed = smokeService(await api.services.list(), kase.serviceId);
    expect(listed, kase.serviceId ? `service ${kase.serviceId} is not listed` : "no fixed service with the instant policy").toBeTruthy();
    expect(listed!.timeZone, "the service has no timeZone, so the zone checks cannot run").toBeTruthy();
    const service: Service = {
      id: listed!.id,
      name: listed!.name,
      type: listed!.type,
      timeZone: listed!.timeZone!,
      defaultLength: msOf(listed!.settings?.duration),
    };
    const { type } = service;
    const currency = listed!.settings?.currency;
    const { seen, created } = await watchApi(page);
    const chosen: Chosen = {};

    await page.goto("./");
    await pickSlot(page, service, chosen, seen);
    await reachBook(page, service, chosen, seen);

    let codePrice: number | undefined;
    if (kase.code) {
      const field = shown(page, "code");
      await expect(field, "no code field (data-testid=code)").toBeVisible();
      const code = kase.code === "valid" ? validCode : env.badCode;
      await field.fill(code);
      await shown(page, "code-apply").click();
      await expect.poll(() => seen.codeChecks.some((c) => c.code === code), "the code is checked through the API").toBe(true);
      const check = seen.codeChecks.filter((c) => c.code === code).at(-1)!;
      if (kase.code === "valid") {
        // The valid code changes the shown price to the API's, and is sent with the booking.
        expect(check.answer?.canApply, `the code check: ${check.text}`).toBe(true);
        codePrice = check.answer!.price;
        await expect(page.getByTestId("code-error").filter({ visible: true })).toHaveCount(0);
        const price = shown(page, "price");
        await expect(price, "a code case needs the total price shown (data-testid=price)").toBeVisible();
        await expect.poll(async () => samePrice((await price.textContent()) ?? "", codePrice!, currency), "the shown price is the code check's").toBe(true);
      } else {
        // An invalid code shows an error, stays in the field while booking, and is never sent.
        expect(check.answer?.canApply, `the code check: ${check.text}`).toBe(false);
        await expect(shown(page, "code-error"), "an invalid code shows an error (data-testid=code-error)").toBeVisible();
      }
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
    // A site wired to another service of the same type fails here.
    expect((booked as Json).serviceID, "the booking is for the service the test chose").toBe(service.id);

    // Rule 4: the resource and start time come from a times answer, never built in the page.
    const request = seen.creates.find((c) => c.answer?.accessToken === token)?.body;
    if (!request) {
      test.info().annotations.push({ type: "skipped", description: "the booking request was not seen in the browser: the slot, zone, per-type and code-request checks did not run" });
    }
    const listsSlot = (t: Seen) => t.status === 200 && ((t.answer?.times?.[request?.resourceID] ?? []) as Json[]).some((s) => s.startTime === request?.startTime);
    const slotTimes = request ? seen.times.filter(listsSlot).at(-1) : undefined;
    if (request) expect(slotTimes, "the booked resource and start time come from a times answer").toBeTruthy();
    const slot = slotTimes && ((slotTimes.answer!.times[request!.resourceID] as Json[]).find((s) => s.startTime === request!.startTime) as Json);
    // Rule 1: the times were asked from midnight in the company's zone (the browser runs in
    // another zone), and the time chosen shows the company's hour.
    if (slotTimes?.body?.from) {
      expect(isMidnightIn(slotTimes.body.from, service.timeZone), `the times window starts at midnight in ${service.timeZone}, not at ${slotTimes.body.from}`).toBe(true);
    }
    if (type !== "days" && request && chosen.timeText !== undefined) {
      expect(showsHourIn(chosen.timeText, request.startTime, service.timeZone), `the time chosen ("${chosen.timeText.trim()}") shows ${request.startTime} in ${service.timeZone}`).toBe(true);
    }

    // The type's choices reached the booking, and the prices shown are the API's.
    if (type === "flexible") {
      if (slotTimes) expect(msOf(booked.duration), `the booking has the length its time was listed for (${slotTimes.body?.duration})`).toBe(msOf(slotTimes.body?.duration));
      if (chosen.length !== undefined) expect(msOf(booked.duration), "the booking has the length chosen, not the service's default").toBe(chosen.length);
      else test.info().annotations.push({ type: "flexible", description: "the site asked for no length while choosing one, so a non-default length was not proven" });
    }
    if (type === "group") {
      expect(booked.spots, "the booking has the places chosen").toBe(chosen.spots);
      if (chosen.spotsLate) {
        // Still editable after the time: it must stop at that time's places left.
        expect(chosen.spotsMax, "the places field shown after the time has no maximum (max, aria-valuemax or a select)").not.toBeNull();
        if (slot) expect(chosen.spotsMax!, "the places field stops at the chosen time's places left").toBeLessThanOrEqual(slot.spotsAvailable);
      } else if (slotTimes) {
        // Chosen before the times: every time listed already has room for them.
        expect(slotTimes.body?.spots, "the times were asked for the places chosen").toBe(chosen.spots);
      }
    }
    if (type === "ticket") {
      expect(booked.spots, "spots is the total of tickets").toBe(chosen.tickets);
      if (request) expect(Object.values(request.tickets ?? {}).reduce((a: number, b) => a + Number(b), 0)).toBe(request.spots);
      if (slot) expect(booked.price, "the booking's price is the times answer's for these tickets").toBe(slot.price?.amount);
    }
    if (type === "days" && request) {
      // The booking answers the stay with check-in and check-out applied (P1DT20H), so the nights
      // are the request's.
      const nights = msOf(request.duration) / DAY;
      expect(Number.isInteger(nights) && nights > 0, `a stay books P<nights>D, sent ${request.duration}`).toBe(true);
      if (chosen.nights) expect(nights, "the stay has the nights chosen").toBe(chosen.nights);
      if (slotTimes?.body) {
        const window = Date.parse(slotTimes.body.to) - Date.parse(slotTimes.body.from);
        expect(window, "the stay is checked as one window of nights × 24 hours").toBe(nights * DAY);
      }
    }
    if (kase.code === "valid") {
      if (request) expect(request.code, "the valid code is sent with the booking").toBe(validCode);
      expect(booked.price, "the booking's price is the code check's").toBe(codePrice);
    }
    if (kase.code === "invalid") {
      expect(seen.creates.every((c) => c.body?.code !== env.badCode), "the invalid code was sent with the booking").toBe(true);
      if (request) expect(request.code ?? "", "only a code that applies is sent").toBe("");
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
