// The booking smoke test. It opens the site, books a free slot as a guest, checks the
// confirmation, then cancels through the booking's guest access token and checks, through the
// API, that the booking really is cancelled.
//
// The site marks its controls with data-testid attributes (the contract in evals/README.md):
//   service, date (optional when the site has one service or shows times directly), time, email,
//   book, confirmation, manage-link (optional), cancel and cancel-confirm (on the manage page).
// When the site has no manage page, the test cancels through the API with the access token.

import { expect, test, type Page, type Response } from "@playwright/test";
import { createBooklaClient } from "../../shared/assets/bookla-client.js";
import { smokeEnv } from "./smoke-env.mjs";

const env = smokeEnv();
const api = createBooklaClient({
  region: env.region,
  apiKey: env.apiKey,
  companyId: env.companyId,
  ...(env.baseUrl ? { baseUrl: env.baseUrl } : {}),
});

/**
 * Walks the pickers: service and date are optional (a one-service site may show days or times at
 * once), so each step waits until either its own picker or a later one is on screen.
 */
async function pickSlot(page: Page): Promise<void> {
  const steps = ["service", "date", "time"];
  for (const [i, step] of steps.entries()) {
    const own = page.getByTestId(step).first();
    let any = own;
    for (const later of steps.slice(i + 1)) any = any.or(page.getByTestId(later).first());
    await expect(any.first()).toBeVisible();
    if (step === "time" || (await own.isVisible())) await own.click();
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

const isCreate = (res: Response) =>
  res.request().method() === "POST" && new URL(res.url()).pathname.endsWith("/api/v1/client/bookings");

let accessToken: string | undefined;
let cancelled = false;

test.afterEach(async () => {
  // Never leave a smoke booking on the demo company.
  if (accessToken && !cancelled) await api.guestBooking.cancel(accessToken).catch(() => undefined);
  accessToken = undefined;
  cancelled = false;
});

test("books a free slot as a guest, then cancels it through the access token", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("pageerror", (err) => consoleErrors.push(err.message));

  await page.goto("./");
  await pickSlot(page);
  await page.getByTestId("email").fill(env.email);

  // The site may call the API from the browser (the usual case) or from its own server.
  const created = page.waitForResponse(isCreate, { timeout: 20_000 }).catch(() => undefined);
  await page.getByTestId("book").click();
  const response = await created;
  if (response) {
    expect(response.status(), await response.text()).toBe(200);
    const booking = await response.json();
    expect(booking.paymentURL ?? "", "the smoke service must need no payment").toBe("");
    accessToken = booking.accessToken;
  }

  const confirmation = page.getByTestId("confirmation");
  await expect(confirmation).toBeVisible();
  await expect(confirmation).toContainText(/confirmed|awaiting|pending|received/i);

  const link = page.getByTestId("manage-link");
  const hasLink = await link.isVisible().catch(() => false);
  const href = hasLink ? await link.getAttribute("href") : null;
  accessToken ??= href ? tokenFromLink(href, page.url()) : undefined;
  expect(accessToken, "no access token: neither the create answer nor a manage link had one").toBeTruthy();
  const token = accessToken as string;

  const booked = await api.guestBooking.get(token);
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
  cancelled = true;
  expect(consoleErrors, "uncaught errors on the page").toEqual([]);
});
