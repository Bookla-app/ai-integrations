// The booking smoke test. It opens the site, books a free slot as a guest, checks the
// confirmation, then cancels through the booking's guest access token and checks, through the
// API, that the booking really is cancelled.
//
// The site marks its controls with data-testid attributes (the contract in evals/README.md):
//   service (on the element that shows each service's name), date and time (service and date are
//   optional: a one-service site may skip them), email, next (optional, on any button that moves
//   to the next step), book, confirmation, manage-link (optional), and cancel, cancel-confirm
//   (optional) and status on the manage page.
// When the site has no manage page, the test cancels through the API with the access token.
//
// The service to book is found through the API (BOOKLA_DEMO_SERVICE_ID, else the first fixed
// service with the instant policy), and the test clicks the service element that shows its name.

import { expect, test, type Locator, type Page } from "@playwright/test";
import { createBooklaClient } from "../../shared/assets/bookla-client.js";
import { smokeEnv, smokeService } from "./smoke-env.mjs";

const env = smokeEnv();
const api = createBooklaClient({
  region: env.region,
  apiKey: env.apiKey,
  companyId: env.companyId,
  ...(env.baseUrl ? { baseUrl: env.baseUrl } : {}),
});

/**
 * An element of this hook the customer can use: on screen and not disabled. A wizard may keep the
 * steps it has finished in the page, hidden, so hidden matches never count.
 */
const enabled = (page: Page, testId: string): Locator =>
  page.locator(`[data-testid="${testId}"]:not([disabled]):not([aria-disabled="true"])`).filter({ visible: true });

/** The first element of this hook that is on screen. */
const shown = (page: Page, testId: string): Locator => page.getByTestId(testId).filter({ visible: true }).first();

/**
 * Walks the pickers: service and date are optional (a one-service site may show days or times at
 * once), so each step waits until either its own picker or a later one is on screen. A site may put
 * a "next" button between steps: when no picker is on screen but an enabled "next" is, it is
 * clicked. The service is the one whose text holds the target's name; the date and time are the
 * first enabled ones.
 */
async function pickSlot(page: Page, serviceName: string): Promise<void> {
  const steps: Array<[string, Locator]> = [
    ["service", enabled(page, "service").filter({ hasText: serviceName })],
    ["date", enabled(page, "date")],
    ["time", enabled(page, "time")],
  ];
  const next = enabled(page, "next").first();
  for (const [i, [step, own]] of steps.entries()) {
    let any = own.first();
    for (const [, later] of steps.slice(i + 1)) any = any.or(later.first());
    for (let tries = 0; tries < 4; tries++) {
      await expect(any.or(next).first(), `waiting for the ${step} step, a later one or "next"`).toBeVisible();
      if (await any.first().isVisible()) break;
      await next.click();
    }
    await expect(any.first(), `waiting for the ${step} step or a later one`).toBeVisible();
    if (step === "time" || (await own.first().isVisible())) await own.first().click();
  }
}

/** Fills the email and clicks "next" until the book button shows. */
async function reachBook(page: Page): Promise<void> {
  const email = shown(page, "email");
  const book = shown(page, "book");
  const next = enabled(page, "next").first();
  let filled = false;
  for (let step = 0; step < 6; step++) {
    await expect(email.or(book).or(next).first()).toBeVisible();
    if (!filled && (await email.isVisible())) {
      await email.fill(env.email);
      filled = true;
    }
    if (await book.isVisible()) break;
    if (await next.isVisible()) await next.click();
  }
  expect(filled, "no email field before the book button").toBe(true);
  await expect(book).toBeVisible();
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

test("books a free slot as a guest, then cancels it through the access token", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("pageerror", (err) => consoleErrors.push(err.message));

  const service = smokeService(await api.services.list(), env.serviceId);
  expect(service, env.serviceId ? `service ${env.serviceId} is not listed` : "no fixed service with the instant policy").toBeTruthy();

  // The site may call the API from the browser (the usual case) or from its own server. A browser
  // call is intercepted so its answer is read before the page sees it: a site that leaves for a
  // paymentURL makes the answer unreadable afterwards, and the token would be lost to the cleanup.
  type Created = { status: number; text: string; booking?: { id?: string; accessToken?: string; paymentURL?: string } };
  let markCreated: (created: Created) => void = () => {};
  const created = new Promise<Created>((resolve) => (markCreated = resolve));
  await page.route(
    (url) => url.pathname.endsWith("/api/v1/client/bookings"),
    async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      const response = await route.fetch();
      const text = await response.text();
      let booking: Created["booking"];
      try {
        booking = JSON.parse(text);
      } catch {
        booking = undefined;
      }
      // Keep the token before any check, so the cleanup can cancel even when a check fails. Only
      // an answer with a token counts: a second, refused create must not hide the first booking.
      if (booking?.accessToken) {
        createdBookings.push({ accessToken: booking.accessToken, id: booking.id });
        accessToken ??= booking.accessToken;
        bookingId ??= booking.id;
      }
      markCreated({ status: response.status(), text, booking });
      await route.fulfill({ response, body: text });
    },
  );

  await page.goto("./");
  await pickSlot(page, service!.name);
  await reachBook(page);

  const confirmation = page.getByTestId("confirmation");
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
    expect(answer.booking?.paymentURL ?? "", "the smoke service must need no payment").toBe("");
  }

  const link = page.getByTestId("manage-link");
  await expect(confirmation).toBeVisible();
  const hasLink = await link.isVisible().catch(() => false);
  const href = hasLink ? await link.getAttribute("href") : null;
  accessToken ??= href ? tokenFromLink(href, page.url()) : undefined;
  await expect(confirmation).toContainText(/confirmed|awaiting|pending|received/i);
  expect(accessToken, "no access token: neither the create answer nor a manage link had one").toBeTruthy();
  const token = accessToken as string;

  const booked = await api.guestBooking.get(token);
  bookingId ??= booked.id;
  expect(["confirmed", "pending"]).toContain(booked.status);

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
