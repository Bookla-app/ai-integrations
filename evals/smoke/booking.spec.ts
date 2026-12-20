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
// Offline, a prepayment service also runs the other ends of a payment on the fake checkout: paid
// but confirmed late (the return page says it is still processing), declined (the failure page
// offers "Try again", then says the booking was not completed once its deadline passes), and left
// (the cancel page's "Try again" goes back to the payment page, which then pays).

import { type Locator, type Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { createBooklaClient, formatMoney } from "../../shared/assets/bookla-client.js";
import { FAKE_CODE, FAKE_SERVICES } from "./fake-api.mjs";
import { lengthOrder, msOf, readLength, type LengthOption } from "./lengths.mjs";
import { expectAccessible } from "./page-checks";
import { smokeEnv, smokeService } from "./smoke-env.mjs";
import { localTime, NOT_COMPLETED, PROCESSING, saysConfirmed, showsHourIn } from "./text-checks.mjs";

const env = smokeEnv();
const api = createBooklaClient({
  region: env.region,
  apiKey: env.apiKey,
  companyId: env.companyId,
  ...(env.baseUrl ? { baseUrl: env.baseUrl } : {}),
});

/** How the fake checkout ends a payment: paid, paid but confirmed late, declined, or left. */
type Outcome = "paid" | "late" | "declined" | "cancelled";
type Case = { name: string; serviceId?: string; payment?: boolean; outcome?: Outcome; code?: "valid" | "invalid" };
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Seen = { body?: Json; status: number; answer?: Json; text: string };
/** What the test knows of the service it books. */
type Service = { id: string; name: string; type: string; timeZone: string; defaultLength: number };

const DAY = 86_400_000;
const validCode = env.code ?? FAKE_CODE;
const single = Boolean(env.live || env.generated || env.serviceId || env.code || env.expectPayment);
const label = env.serviceId ? `service ${env.serviceId}` : "the default service";
const one = { serviceId: env.serviceId, payment: env.expectPayment };
/** Offline, a paid service also runs the payment's other ends. */
const outcomes = (name: string, serviceId?: string): Case[] =>
  env.live
    ? []
    : [
        { name: `${name}, confirmed late`, serviceId, payment: true, outcome: "late" },
        { name: `${name}, declined`, serviceId, payment: true, outcome: "declined" },
        { name: `${name}, payment left`, serviceId, payment: true, outcome: "cancelled" },
      ];
const cases: Case[] = single
  ? env.code
    ? [
        { name: `${label}, a valid code`, ...one, code: "valid" },
        { name: `${label}, an invalid code`, ...one, code: "invalid" },
      ]
    : [{ name: label, ...one }, ...(env.expectPayment ? outcomes(label, env.serviceId) : [])]
  : [
      { name: "fixed", serviceId: FAKE_SERVICES.fixed.id },
      { name: "flexible", serviceId: FAKE_SERVICES.flexible.id },
      { name: "group", serviceId: FAKE_SERVICES.group.id },
      { name: "ticket", serviceId: FAKE_SERVICES.ticket.id },
      { name: "days", serviceId: FAKE_SERVICES.days.id },
      { name: "prepayment", serviceId: FAKE_SERVICES.prepayment.id, payment: true },
      ...outcomes("prepayment", FAKE_SERVICES.prepayment.id),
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

/** A check that could not run: an annotation, and a line the list reporter prints. */
function notChecked(note: string): void {
  test.info().annotations.push({ type: "not checked", description: note });
  console.warn(`SMOKE NOT CHECKED: ${note}`);
}

/** Whether a moment is midnight in a time zone: the start of a day built with dayRangeInZone. */
function isMidnightIn(iso: string, timeZone: string): boolean {
  const t = localTime(iso, timeZone);
  return t.hour === 0 && t.minute === "00" && t.second === "00";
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
  /** When the site asks for the length only later: the option chosen, and the length it reads as (ms, or NaN). */
  lateLabel?: string;
  lateLength?: number;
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
    const hooks = page.locator('[data-testid="duration"]').filter({ visible: true });
    await waitFor(page, hooks.first(), next, "a flexible service needs a length picker (data-testid=duration)");
    const select = (await hooks.first().evaluate((el) => el.tagName)) === "SELECT";
    // What each option shows: value, other data-* values, text (or its label's), selected before, disabled.
    const items: LengthOption[] = select
      ? await hooks.first().evaluate((el) => {
          const s = el as HTMLSelectElement;
          return [...s.options]
            .filter((o) => o.value !== "")
            .map((o) => ({ value: o.value, data: Object.values(o.dataset) as string[], text: o.text, initial: s.value === o.value, disabled: o.disabled }));
        })
      : await hooks.evaluateAll((els) =>
          els.map((el) => {
            const input = el as HTMLInputElement;
            const data = Object.entries((el as HTMLElement).dataset).filter(([k]) => k !== "testid").map(([, v]) => v as string);
            const label = input.labels?.[0]?.textContent ?? "";
            const text = ((el as HTMLElement).innerText || label || el.getAttribute("aria-label") || "").trim();
            const initial = el.getAttribute("aria-pressed") === "true" || el.getAttribute("aria-checked") === "true" || el.getAttribute("aria-selected") === "true" || input.checked === true;
            const disabled = input.disabled === true || el.getAttribute("aria-disabled") === "true";
            return { value: input.value ?? el.getAttribute("value") ?? undefined, data, text, initial, disabled };
          }),
        );
    const order = lengthOrder(items, service.defaultLength);
    expect(order.length, "at least two lengths to choose from").toBeGreaterThan(1);
    const choose = async (i: number) => {
      if (select) return void (await hooks.first().selectOption(items[i].value!));
      const option = hooks.nth(i);
      const kind = await option.evaluate((el) => (el as HTMLInputElement).type);
      if (kind === "radio" || kind === "checkbox") await option.check();
      else await option.click();
    };
    // Each length in turn, until the site asks Bookla for one that is not the service's default
    // and Bookla answers it (the skill fetches the dates and times again when the length changes).
    // The booking must then have that length.
    let asked = false;
    for (const i of order) {
      const before = seen.lengths.length;
      await choose(i);
      await expect.poll(() => seen.lengths.length, { timeout: 3_000 }).toBeGreaterThan(before).catch(() => undefined);
      const sent = seen.lengths.slice(before);
      if (!sent.length) continue;
      asked = true;
      const last = sent.at(-1)!;
      await expect.poll(() => last.status, { timeout: 30_000 }).toBeDefined().catch(() => undefined);
      if (last.status === 200 && last.ms !== service.defaultLength) {
        chosen.length = last.ms;
        break;
      }
    }
    if (chosen.length === undefined) {
      expect(asked, "every length chosen asked Bookla for the service's default length, or was refused").toBe(false);
      // The site asks for the length only later, with the dates or the times. Choose the first in
      // the order: a readable length that is not the default, the first option or the one selected
      // before, when there is one. The booking must then have it (checked at the end) when the
      // option's length can be read.
      await choose(order[0]);
      chosen.lateLabel = (items[order[0]].text || items[order[0]].value || "").trim();
      chosen.lateLength = readLength(items[order[0]]);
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
  const choiceMade = () =>
    service.type === "flexible" ? Boolean(chosen.lengthDone)
    : service.type === "group" ? chosen.spots !== undefined
    : service.type === "ticket" ? chosen.tickets !== undefined
    : service.type === "days" ? chosen.nights !== undefined
    : true;
  for (const [i, [step, own]] of steps.entries()) {
    let any = own.first();
    for (const [, later] of steps.slice(i + 1)) any = any.or(later.first());
    if (isStay && step !== "service") any = any.or(after(page));
    if (step === "service" && typeHook) any = any.or(typeHook);
    for (let tries = 0; tries < 6; tries++) {
      await expect(any.or(next).first(), `waiting for the ${step} step, a later one or "next"`).toBeVisible();
      if (await any.first().isVisible()) break;
      // The type's choice on a step of its own, one "next" away (a wizard): make it before moving on.
      if (typeHook && !choiceMade() && (await typeHook.isVisible())) {
        await makeChoices(page, service, chosen, seen);
        continue;
      }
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

/**
 * Types the case's code and applies it, and checks the answer: a valid code must apply with no
 * error shown, an invalid one must show code-error. Returns the code check's price for a valid code.
 */
async function applyCode(page: Page, kase: Case, seen: Watched): Promise<number | undefined> {
  const code = kase.code === "valid" ? validCode : env.badCode;
  await shown(page, "code").fill(code);
  await shown(page, "code-apply").click();
  await expect.poll(() => seen.codeChecks.some((c) => c.code === code), "the code is checked through the API").toBe(true);
  const check = seen.codeChecks.filter((c) => c.code === code).at(-1)!;
  if (kase.code === "valid") {
    expect(check.answer?.canApply, `the code check: ${check.text}`).toBe(true);
    await expect(page.getByTestId("code-error").filter({ visible: true })).toHaveCount(0);
    return check.answer!.price;
  }
  // An invalid code shows an error, stays in the field while booking, and is never sent.
  expect(check.answer?.canApply, `the code check: ${check.text}`).toBe(false);
  await expect(shown(page, "code-error"), "an invalid code shows an error (data-testid=code-error)").toBeVisible();
  return undefined;
}

/**
 * Fills the details (and the places field, if it comes late), applies the case's code where its
 * field first shows (an extras step may come before the details), and clicks "next" until the
 * book button shows. Returns the valid code's price.
 */
async function reachBook(page: Page, service: Service, chosen: Chosen, seen: Watched, kase: Case): Promise<number | undefined> {
  let codeApplied = false;
  let codePrice: number | undefined;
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
    if (kase.code && !codeApplied && (await shown(page, "code").isVisible())) {
      codePrice = await applyCode(page, kase, seen);
      codeApplied = true;
    }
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
  if (kase.code && !codeApplied) {
    await expect(shown(page, "code"), "no code field (data-testid=code)").toBeVisible();
    codePrice = await applyCode(page, kase, seen);
  }
  return codePrice;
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
    // Offline, the fake API can say what is left: nothing may stay booked (a failed booking holds no time).
    const left = await (await fetch(`${env.baseUrl?.replace(/\/api\/v1$/, "")}/__fake/bookings`)).json();
    expect(left.filter((b: { status: string }) => b.status !== "cancelled" && b.status !== "failed"), "bookings the test left behind").toEqual([]);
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
    /** The length (ms) of every dates or times request that sent one, recorded when sent, with its answer's status. */
    lengths: [] as Array<{ ms: number; status?: number }>,
  };
  let markCreated: (created: Seen) => void = () => {};
  const created = new Promise<Seen>((resolve) => (markCreated = resolve));
  let markSent: () => void = () => {};
  const sent = new Promise<void>((resolve) => (markSent = resolve));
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
      let body: Json | undefined;
      try {
        body = kind ? request.postDataJSON() : undefined;
      } catch {
        body = undefined;
      }
      // A length is recorded when it is asked for, so a slow answer still counts as asked.
      const length = (kind === "times" || kind === "dates") && body?.duration ? { ms: msOf(body.duration), status: undefined as number | undefined } : undefined;
      if (length) seen.lengths.push(length);
      if (kind === "create") markSent();
      const response = await route.fetch(toFake ? { url: `${env.baseUrl}${path}${url.search}` } : undefined);
      const text = await response.text();
      if (length) length.status = response.status();
      if (kind) {
        let answer: Json | undefined;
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
  return { seen, created, sent };
}

/**
 * Ends the payment on the fake checkout as the case says and checks the return page's states. True
 * when the payment ended paid after all (the cancel page's "Try again" led to paying).
 */
async function returnStates(page: Page, outcome: Outcome, created: Json): Promise<boolean> {
  const status = page.getByTestId("status").filter({ visible: true }).first();
  const statusText = async () => ((await status.isVisible()) ? ((await status.textContent()) ?? "") : "");
  const tryAgain = page.getByTestId("try-again").filter({ visible: true }).first();
  // Nothing on the page may say confirmed while the booking is not: a title can contradict the status.
  const pageSaysConfirmed = async () => saysConfirmed(await page.locator("body").innerText());
  const fakeBase = env.baseUrl!.replace(/\/api\/v1$/, "");
  if (outcome === "late") {
    // Paid, but the provider tells Bookla only much later: after its checks (up to about 30 s) the
    // success page must say the payment is still being processed, never confirmed or failed.
    const reads: number[] = [];
    page.on("request", (r) => {
      if (r.method() === "GET" && /\/bookings\/access\//.test(new URL(r.url()).pathname)) reads.push(Date.now());
    });
    const landed = Date.now();
    await page.getByTestId("fake-pay-late").click();
    const stillProcessing = async () => {
      const text = await statusText();
      return PROCESSING.test(text) && !NOT_COMPLETED.test(text) && !(await pageSaysConfirmed());
    };
    await expect.poll(stillProcessing, { timeout: 50_000, message: "the success page says the payment is still being processed (data-testid=status)" }).toBe(true);
    // The page may say so while it is still checking, so the test waits 60 s after landing. By then
    // its checks must be over, the last read of the booking 15 s or more ago (the skill says it checks
    // for about 30 s), and it must still say the payment is being processed.
    await page.waitForTimeout(Math.max(0, landed + 60_000 - Date.now()));
    const quiet = Date.now() - (reads.at(-1) ?? landed);
    expect(quiet, "the success page stops checking the booking within about 45 s of landing").toBeGreaterThanOrEqual(15_000);
    expect(await stillProcessing(), `once its checks are over, the success page still says the payment is being processed ("${await statusText()}")`).toBe(true);
    expect((await api.guestBooking.get(created.accessToken)).status).toBe("pending");
    return false;
  }
  if (outcome === "declined") {
    // Declined: the booking stays pending until its deadline, so the failure page offers "Try again".
    await page.getByTestId("fake-decline").click();
    await expect(tryAgain, "the failure page offers Try again while the booking can still be paid (data-testid=try-again)").toBeVisible({ timeout: 20_000 });
    expect(await pageSaysConfirmed(), "the failure page does not say confirmed").toBe(false);
    // "Try again" goes back to the same payment page; then the customer comes back to the failure page.
    const failurePage = page.url();
    const paymentURL = new URL(created.paymentURL);
    await tryAgain.click();
    await page.waitForURL((url) => url.origin === paymentURL.origin && url.pathname === paymentURL.pathname, { timeout: 20_000 });
    await page.goto(failurePage);
    // The deadline passes: Bookla releases the time and the booking is failed.
    const expired = await fetch(`${fakeBase}/__fake/bookings/${created.id}/expire`, { method: "POST" });
    expect(expired.status).toBe(200);
    // A page still checking may see the deadline itself, and may then forget the booking, so that a
    // reload finds nothing: either it shows the failed booking on its own, or a reload shows it. "On
    // its own" needs both the words and no Try again left: before the deadline a failure page says
    // "didn't go through" too.
    const saysNotCompleted = async () => NOT_COMPLETED.test(await statusText());
    const tryAgainLeft = page.getByTestId("try-again").filter({ visible: true });
    const showsFailed = async () => (await saysNotCompleted()) && (await tryAgainLeft.count()) === 0;
    const onItsOwn = await expect.poll(showsFailed, { timeout: 8_000 }).toBe(true).then(() => true, () => false);
    if (!onItsOwn) {
      await page.reload();
      await expect.poll(saysNotCompleted, { timeout: 20_000, message: "after the deadline, the page says the booking was not completed (data-testid=status)" }).toBe(true);
    }
    await expect(tryAgainLeft, "no Try again once the booking is failed").toHaveCount(0);
    expect(await pageSaysConfirmed(), "the page does not say confirmed once the booking is failed").toBe(false);
    expect((await api.guestBooking.get(created.accessToken)).status).toBe("failed");
    return false;
  }
  // Left the payment page: the cancel page's "Try again" goes back to the same payment page.
  await page.getByTestId("fake-leave").click();
  await expect(tryAgain, "the cancel page offers Try again (data-testid=try-again)").toBeVisible({ timeout: 20_000 });
  expect(await pageSaysConfirmed(), "the cancel page does not say confirmed").toBe(false);
  await tryAgain.click();
  const paymentURL = new URL(created.paymentURL);
  await page.waitForURL((url) => url.origin === paymentURL.origin && url.pathname === paymentURL.pathname, { timeout: 20_000 });
  await page.getByTestId("fake-pay").click();
  return true;
}

for (const kase of cases) {
  test(`${kase.name}: books as a guest, then cancels through the access token`, async ({ page }) => {
    // The late payment waits out the return page's own 30 seconds of checks.
    if (kase.outcome === "late") test.setTimeout(120_000);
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
    if (type === "flexible") expect(Number.isFinite(service.defaultLength), "a flexible service needs settings.duration, its default length").toBe(true);
    const currency = listed!.settings?.currency;
    const { seen, created, sent } = await watchApi(page);
    const chosen: Chosen = {};

    await page.goto(env.bookPath);
    await pickSlot(page, service, chosen, seen);
    const codePrice = await reachBook(page, service, chosen, seen, kase);
    if (kase.code === "valid") {
      // The valid code changes the shown price to the API's.
      const price = shown(page, "price");
      await expect(price, "a code case needs the total price shown (data-testid=price)").toBeVisible();
      await expect.poll(async () => samePrice((await price.textContent()) ?? "", codePrice!, currency), "the shown price is the code check's").toBe(true);
    }
    const priceShown = (await shown(page, "price").isVisible()) ? await shown(page, "price").textContent() : null;
    // A website's booking form passes the same checks as its pages (fields with labels, no sideways scroll).
    if (env.website) await expectAccessible(page, "the booking form");

    const confirmation = page.getByTestId("confirmation").filter({ visible: true }).first();
    const book = shown(page, "book");
    const codeField = shown(page, "code");
    const codeLeft = async () => kase.code === "invalid" && (await codeField.isVisible()) && Boolean(await codeField.inputValue());
    // Rule 5 lets a page refuse to book while a refused code is in the field ("apply or clear it"):
    // by disabling the book button, or by refusing the click. Then the test clears the field, as a
    // customer would, and books. Every create is still checked for the code below.
    if (kase.code === "invalid" && !(await expect(book).toBeEnabled({ timeout: 3_000 }).then(() => true, () => false)) && (await codeLeft())) {
      await codeField.fill("");
    }
    await book.click();
    if (kase.code === "invalid") {
      // Sent, not answered: a slow answer must not make the test book twice.
      const went = await Promise.race([sent.then(() => true), confirmation.waitFor({ timeout: 5_000 }).then(() => true, () => false)]);
      if (!went && (await codeLeft())) {
        await codeField.fill("");
        await book.click();
      }
    }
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
    // A payment that did not end paid: the return page's states were checked, and the booking stays
    // pending or failed. The cleanup cancels it.
    let unpaid = false;
    if (kase.payment) {
      expect(answer, "the booking request was not seen in the browser, so the payment redirect can't be checked").toBeTruthy();
      const paymentURL = new URL(answer!.answer!.paymentURL);
      await page.waitForURL((url) => url.origin === paymentURL.origin && url.pathname === paymentURL.pathname, { timeout: 20_000 });
      if (env.live) {
        // A real checkout is not paid by the test: the return page is a check for the person running the case.
        test.info().annotations.push({ type: "payment", description: "redirected to the payment page; not paid (live)" });
      } else if (!kase.outcome || kase.outcome === "paid") {
        await page.getByTestId("fake-pay").click();
        paidOffline = true;
      } else {
        paidOffline = await returnStates(page, kase.outcome, answer!.answer!);
        unpaid = !paidOffline;
      }
    }
    if (unpaid) {
      expect(consoleErrors, "uncaught errors on the page").toEqual([]);
      return;
    }

    let href: string | null = null;
    if (!kase.payment || paidOffline) {
      await expect(confirmation).toBeVisible({ timeout: 45_000 });
      if (paidOffline) {
        // The return page shows confirmed once Bookla has confirmed the payment: its status (or,
        // without one, the confirmation) must say so, not "will be confirmed" while it waits.
        const status = page.getByTestId("status").filter({ visible: true }).first();
        const text = async () => ((await status.isVisible()) ? await status.textContent() : await confirmation.textContent());
        await expect.poll(async () => saysConfirmed(await text()), { timeout: 45_000, message: "the return page shows the booking confirmed" }).toBe(true);
      } else {
        await expect(confirmation).toContainText(/confirmed|awaiting|pending|received/i, { timeout: 45_000 });
      }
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
      notChecked("the booking request was not seen in the browser: the slot, zone, per-type and code-request checks did not run, so this run does not pass them");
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
      const length = msOf(booked.duration);
      if (slotTimes) expect(length, `the booking has the length its time was listed for (${slotTimes.body?.duration})`).toBe(msOf(slotTimes.body?.duration));
      if (chosen.length !== undefined) {
        expect(length, "the booking has the length chosen, not the service's default").toBe(chosen.length);
      } else {
        // The site asked for the length only after the choice: the booking must have it. Only an
        // option whose length can be read tells what it is: without one, even the default may be
        // the right length.
        if (Number.isFinite(chosen.lateLength)) {
          expect(length, `the booking has the length chosen ("${chosen.lateLabel}")`).toBe(chosen.lateLength);
        } else {
          notChecked(`the length option chosen ("${chosen.lateLabel}") has no length the test can read, so the booking's length was not checked: give each length option data-duration with its ISO 8601 length (such as PT1H30M)`);
        }
      }
    }
    if (type === "group") {
      expect(booked.spots, "the booking has the places chosen").toBe(chosen.spots);
      if (chosen.spotsLate) {
        // Still editable after the time: it must stop at that time's places left.
        expect(chosen.spotsMax, "the places field shown after the time has no maximum (max, aria-valuemax or a select)").not.toBeNull();
        if (slot) {
          expect(chosen.spotsMax!, "the places field stops at the chosen time's places left").toBeLessThanOrEqual(slot.spotsAvailable);
          // With no place booked, the places left are the capacity, and a field capped at the
          // capacity would pass too.
          if (slot.totalSpots !== undefined && slot.spotsAvailable >= slot.totalSpots) {
            notChecked("the chosen time had no place booked, so the places cap was not told from the capacity: book one place at that time first");
          }
        }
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
