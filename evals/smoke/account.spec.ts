// Checks of a customer account area (the bookla-client-accounts skill), next to the website's
// client-area test. They run with SMOKE_ACCOUNT=1, and always on the hand-written site offline.
// They change the fake API's rules (POST /__fake/settings), so they run offline only:
//   - the code screen: a wrong code shows an error and keeps the code step; "Send a new code"
//     waits for resendAfter, and the new code signs in; a 429 shows its seconds, keeps the send
//     button disabled, and the page does not send again on its own;
//   - staying signed in: an access token the API refuses is refreshed once and the page still
//     shows the bookings; when the refresh is refused too, the sign-in form is back, with no loop;
//   - reschedule: with the business's rules on, the booking moves to a time the booking's own times
//     route offered (fetched again before the move); the page then reads the booking again, closes
//     the picker and shows the new time, not the old one; with the rules off, there is no Reschedule;
//   - the refund: the cancel confirmation of a paid booking shows price × percentage / 100 rounded
//     down, and no amount without the rules; the rule changes before the cancel, and the page then
//     shows the API's refund, not the one it showed before; when the booking's manage view fails,
//     no amount, no claim that nothing comes back, no Reschedule, and the cancel still works.
// The site marks its controls with data-testid attributes (evals/README.md, "Test hooks").

import { type Locator, type Page, type Request, type Route } from "@playwright/test";
import { expect, test } from "./fixtures";
import { createBooklaClient, dayRangeInZone } from "../../shared/assets/bookla-client.js";
import { FAKE_SERVICES } from "./fake-api.mjs";
import { notChecked, textOf, toFake } from "./page-tools";
import { signInCode } from "./site-tools.mjs";
import { smokeEnv } from "./smoke-env.mjs";
import { localTime, moneyIn, showsHourIn } from "./text-checks.mjs";

const env = smokeEnv();
const api = createBooklaClient({
  region: env.region,
  apiKey: env.apiKey,
  companyId: env.companyId,
  ...(env.baseUrl ? { baseUrl: env.baseUrl } : {}),
});
const fakeBase = env.baseUrl?.replace(/\/api\/v1$/, "");
const ZONE = "Europe/Riga";

/** Sets the fake's rules for this test; {} puts back the ones it started with. */
async function fakeRules(rules: { bookingRules?: boolean; refundPercent?: number; resendAfter?: number; throttleNext?: number }): Promise<void> {
  const res = await fetch(`${fakeBase}/__fake/settings`, { method: "POST", body: JSON.stringify(rules) });
  expect(res.ok, "the fake API takes its settings").toBe(true);
}

/** A new customer email for each test, so its bookings are its own. */
const newEmail = () => `account-${crypto.randomUUID().slice(0, 8)}@example.com`;

/** The access tokens of the guest bookings a test made: cancelled after it, whatever happens. */
const made: string[] = [];

/** Books the first free time of a fake service as a guest with this email; a prepayment booking is then paid. */
/** Words that say nothing comes back. Narrow, so "No refund details right now" is not one. */
const NO_REFUND_CLAIM = /(won['’]?t|will not|do(?:es)? not|don['’]t) (?:get|receive) (?:a |any )?refund|(?:won['’]?t|will not) be refunded|nothing back|no money back/i;

async function bookAsGuest(email: string, service: { id: string } = FAKE_SERVICES.fixed) {
  let slot: { resourceID: string; startTime: string } | undefined;
  for (let day = 1; day <= 5 && !slot; day++) {
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(Date.now() + day * 86_400_000);
    const answer = await api.services.times(service.id, dayRangeInZone(date, ZONE)).catch(() => ({ times: {} }));
    const [resourceID, slots] = Object.entries(answer.times).find(([, list]) => list.length) ?? [];
    if (resourceID && slots) slot = { resourceID, startTime: slots[0].startTime };
  }
  expect(slot, "a free time on the fake to book").toBeTruthy();
  const booked = await api.bookings.create({ serviceID: service.id, ...slot!, spots: 1, client: { email } });
  made.push(booked.accessToken!);
  if (booked.paymentURL) {
    const paid = await fetch(`${fakeBase}/__fake/bookings/${booked.id}/paid`, { method: "POST" });
    expect(paid.ok, "the fake pays the booking").toBe(true);
  }
  return booked;
}

/** Calls to the customer's routes and sign-in, as the page sends them. */
function watch(page: Page) {
  const requests: Request[] = [];
  page.on("request", (r) => {
    if (/\/client\/|\/clientlogin\//.test(new URL(r.url()).pathname)) requests.push(r);
  });
  return requests;
}
const isCodeRequest = (r: Request) => r.method() === "POST" && new URL(r.url()).pathname.endsWith("/clientlogin/client/otp/request");

/** Signs in on the site with the emailed code, and waits for the signed-in page. */
async function signIn(page: Page, email: string): Promise<void> {
  await page.goto(env.signInPath);
  await page.getByTestId("sign-in-email").fill(email);
  await page.getByTestId("send-code").click();
  await expect(page.getByTestId("sign-in-code"), "the code field shows after the code is sent (data-testid=sign-in-code)").toBeVisible();
  await page.getByTestId("sign-in-code").fill(await signInCode(email, env));
  await page.getByTestId("verify-code").click();
  await expect(page.getByTestId("sign-in-code"), "the code step closes once signed in").toBeHidden({ timeout: 20_000 });
}

/** The booking in My bookings. */
const rowOf = (page: Page, bookingId: string) => page.locator(`[data-testid="my-booking"][data-booking-id="${bookingId}"]`).filter({ visible: true });

/**
 * Where a booking's actions are: its row in My bookings when the row has them, otherwise the page
 * its link opens. Returns the place to look for the action hooks.
 */
async function openBooking(page: Page, bookingId: string, action: string): Promise<Locator> {
  const row = rowOf(page, bookingId);
  await expect(row, "My bookings shows the booking (data-testid=my-booking, data-booking-id)").toBeVisible({ timeout: 20_000 });
  await page.waitForLoadState("networkidle").catch(() => {});
  if (await row.getByTestId(action).filter({ visible: true }).count()) return row;
  if (await row.getByTestId("cancel").filter({ visible: true }).count()) return row; // actions in the row, without this one
  const isLink = await row.evaluate((el) => el.matches("a[href]"));
  const link = isLink ? row : row.locator("a[href]").first();
  expect(isLink || (await link.count()) > 0, "the booking in My bookings has its actions or a link to its page").toBe(true);
  await link.click();
  await expect(page.getByTestId("cancel").filter({ visible: true }).first(), "the booking's page shows Cancel for a future booking").toBeVisible({ timeout: 20_000 });
  await page.waitForLoadState("networkidle").catch(() => {});
  return page.locator("body");
}

test.describe("customer account", () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!env.account, "the site has no account area (set SMOKE_ACCOUNT=1 for one)");
    if (env.live) {
      notChecked("the account checks change the fake API's rules, so they run offline only; live, the client-area test covers sign-in and cancel");
      test.skip();
    }
    await toFake(page, env);
  });
  test.afterEach(async () => {
    if (env.live || !env.account) return;
    await fakeRules({});
    for (const token of made.splice(0)) {
      await api.guestBooking.cancel(token, { cancellationReason: "Smoke test cleanup" }).catch((err) => {
        if (err?.status !== 409) console.warn(`smoke cleanup could not cancel an account booking: ${err?.status ?? ""} ${err?.code ?? err}`);
      });
    }
  });

  test("the code screen: a wrong code, and a new code after resendAfter", async ({ page }) => {
    await fakeRules({ resendAfter: 3 });
    const requests = watch(page);
    const email = newEmail();
    await page.goto(env.signInPath);
    await page.getByTestId("sign-in-email").fill(email);
    await page.getByTestId("send-code").click();
    const codeField = page.getByTestId("sign-in-code");
    await expect(codeField, "the code field shows after the code is sent").toBeVisible();
    const resend = page.getByTestId("resend-code");
    await expect(resend, "a 'Send a new code' button (data-testid=resend-code)").toBeVisible();
    await expect(resend, "'Send a new code' waits for resendAfter").toBeDisabled();

    // A wrong code: an error, and the code step stays.
    const first = await signInCode(email, env);
    const wrong = first.slice(0, 5) + String((Number(first[5]) + 1) % 10);
    await codeField.fill(wrong);
    await page.getByTestId("verify-code").click();
    const error = page.getByTestId("sign-in-error").filter({ visible: true });
    await expect(error, "a wrong code shows an error (data-testid=sign-in-error)").toBeVisible();
    expect((await error.textContent())?.trim(), "the error says something").toBeTruthy();
    await expect(codeField, "the code step stays after a wrong code").toBeVisible();

    // After resendAfter, a new code; the old one no longer counts.
    await expect(resend, "'Send a new code' is enabled after resendAfter (3 s here)").toBeEnabled({ timeout: 10_000 });
    const answered = page.waitForResponse((r) => isCodeRequest(r.request()));
    await resend.click();
    expect((await answered).status(), "'Send a new code' requests a new code, and gets one").toBe(202);
    expect(requests.filter(isCodeRequest).length, "one request for the new code").toBe(2);
    // Let the page take the answer (it may clear the code field) before typing the new code.
    await page.waitForTimeout(500);
    expect(await signInCode(email, env), "the fake has a new code").not.toBe(first);
    await codeField.fill(await signInCode(email, env));
    await page.getByTestId("verify-code").click();
    await expect(codeField, "the new code signs in").toBeHidden({ timeout: 20_000 });
    await expect(page.getByTestId("sign-in-email"), "signed in, the sign-in form is gone").toBeHidden();
  });

  test("the code screen: a 429 shows its seconds, and the page does not send again on its own", async ({ page }) => {
    await fakeRules({ throttleNext: 6 });
    const requests = watch(page);
    await page.goto(env.signInPath);
    await page.getByTestId("sign-in-email").fill(newEmail());
    const send = page.getByTestId("send-code");
    await send.click();
    const error = page.getByTestId("sign-in-error").filter({ visible: true });
    await expect(error, "a 429 shows an error (data-testid=sign-in-error)").toBeVisible();
    const text = (await error.textContent()) ?? "";
    expect(/\b[1-6]\b/.test(text), `the error names the seconds to wait, from Retry-After ("${text.trim()}")`).toBe(true);
    await expect(send, "the send button stays disabled while it waits").toBeDisabled();
    await page.waitForTimeout(3_000);
    expect(requests.filter(isCodeRequest).length, "the page does not send again on its own").toBe(1);
    await expect(send, "after the wait, the send button works again").toBeEnabled({ timeout: 10_000 });
    expect(requests.filter(isCodeRequest).length, "still no request of its own after the wait").toBe(1);
    await send.click();
    await expect(page.getByTestId("sign-in-code"), "then the code is sent").toBeVisible();
  });

  test("staying signed in: a refused access token is refreshed once; a refused refresh signs out, with no loop", async ({ page }) => {
    const email = newEmail();
    const booked = await bookAsGuest(email);
    const requests = watch(page);
    await signIn(page, email);
    await expect(rowOf(page, booked.id), "My bookings shows the booking").toBeVisible({ timeout: 20_000 });
    const bearer = (r: Request) => (r.headers().authorization ?? "").replace(/^Bearer /, "");
    const first = requests.filter((r) => !/\/client\/auth\//.test(r.url()) && bearer(r)).map(bearer).at(-1);
    expect(first, "the page calls the customer's routes with the access token").toBeTruthy();

    // The API refuses the first access token, as when it has run out. The rest goes through.
    let refuseAll = false;
    const refuse = async (route: Route) => {
      const token = bearer(route.request());
      if (token && (refuseAll || token === first)) {
        return route.fulfill({ status: 401, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ code: "unauthorized", message: "Unauthorized" }) });
      }
      return route.fallback();
    };
    await page.route((url) => url.pathname.includes("/api/v1/client/"), refuse);
    const refreshes = () => requests.filter((r) => r.method() === "POST" && r.url().endsWith("/client/auth/refresh")).length;
    await page.reload();
    await expect(rowOf(page, booked.id), "after a refused access token, the page refreshes the pair and still shows the bookings").toBeVisible({ timeout: 20_000 });
    expect(refreshes(), "the pair was refreshed").toBeGreaterThan(0);
    await expect(page.getByTestId("sign-in-email"), "no sign-in form while the refresh works").toBeHidden();

    // Now the refresh is refused too, as when the refresh token has run out.
    refuseAll = true;
    const before = refreshes();
    await page.reload();
    await expect(page.getByTestId("sign-in-email"), "a refused refresh brings back the sign-in form").toBeVisible({ timeout: 20_000 });
    const settled = requests.length;
    await page.waitForTimeout(3_000);
    expect(refreshes() - before, "one refresh, not a loop").toBeLessThanOrEqual(2);
    expect(requests.slice(settled).filter((r) => bearer(r)).length, "no call with a token after the sign-in form is back").toBe(0);
    const beforeReload = requests.length;
    await page.reload();
    await expect(page.getByTestId("sign-in-email"), "still signed out after a reload").toBeVisible();
    await page.waitForLoadState("networkidle").catch(() => {});
    expect(requests.slice(beforeReload).filter((r) => bearer(r)).length, "the tokens are forgotten: no call with a token after a reload").toBe(0);
  });

  test("reschedule: the booking moves to a time its own times route offered, and the page shows it", async ({ page }) => {
    await fakeRules({ bookingRules: true });
    const email = newEmail();
    const booked = await bookAsGuest(email);
    const requests = watch(page);
    const timesAnswers: { at: number; starts: string[] }[] = [];
    page.on("response", async (r) => {
      if (r.request().method() === "GET" && /\/bookings\/access\/[^/]+\/times$/.test(new URL(r.url()).pathname) && r.ok()) {
        const body = await r.json().catch(() => ({}));
        timesAnswers.push({ at: Date.now(), starts: Object.values(body.times ?? {}).flat().map((t) => (t as { startTime: string }).startTime) });
      }
    });
    // The order of events: the move's answer, then the page's reads of the booking.
    let seq = 0;
    let movedAt = 0;
    const reads: number[] = [];
    const isRead = (path: string) =>
      /\/client\/bookings$/.test(path) || path.endsWith(`/client/bookings/${booked.id}`) || (path.includes("/bookings/access/") && path.endsWith(`/${encodeURIComponent(booked.accessToken!)}`));
    page.on("response", (r) => {
      if (r.request().method() === "PATCH" && new URL(r.url()).pathname.endsWith(`/client/bookings/${booked.id}/reschedule`)) movedAt = ++seq;
    });
    page.on("request", (r) => {
      if (r.method() === "GET" && isRead(new URL(r.url()).pathname)) reads.push(++seq);
    });
    await signIn(page, email);
    const place = await openBooking(page, booked.id, "reschedule");
    const start = place.getByTestId("reschedule").filter({ visible: true }).first();
    await expect(start, "with the rules on, the booking offers Reschedule (data-testid=reschedule)").toBeVisible();
    await start.click();

    const date = page.locator('[data-testid="date"]:not([disabled]):not([aria-disabled="true"])').filter({ visible: true }).first();
    if (await date.waitFor({ state: "visible", timeout: 5_000 }).then(() => true, () => false)) await date.click();
    const times = page.locator('[data-testid="time"]:not([disabled]):not([aria-disabled="true"])').filter({ visible: true });
    await expect(times.first(), "the free times to move to (data-testid=time)").toBeVisible({ timeout: 20_000 });
    // A time at another hour than the booking's, when there is one: the same hour on another day
    // reads the same in a row that shows only the hour, so the old time could not be told apart.
    let time = times.first();
    for (const choice of await times.all()) {
      if (!showsHourIn(await textOf(choice), booked.startTime, ZONE)) {
        time = choice;
        break;
      }
    }
    await time.click();
    const picked = Date.now();
    await page.getByTestId("reschedule-confirm").filter({ visible: true }).first().click();

    const move = () => requests.find((r) => r.method() === "PATCH" && new URL(r.url()).pathname.endsWith(`/client/bookings/${booked.id}/reschedule`));
    await expect.poll(() => Boolean(move()), { timeout: 20_000, message: "the move goes through the customer's route, PATCH /client/bookings/{id}/reschedule" }).toBe(true);
    const startTime = String(JSON.parse(move()!.postData() ?? "{}").startTime ?? "");
    expect(timesAnswers.some((a) => a.starts.includes(startTime)), `the new start (${startTime}) is one the booking's own times route answered, unchanged`).toBe(true);
    expect(startTime, "the booking moves to another time").not.toBe(booked.startTime);
    expect(timesAnswers.some((a) => a.at >= picked && a.starts.includes(startTime)), "the day's times were fetched again after the choice, before the move").toBe(true);
    await expect.poll(async () => (await api.guestBooking.get(booked.accessToken!)).startTime, { timeout: 20_000, message: "the booking has the new time in Bookla" }).toBe(startTime);

    // The page reads the booking again after the move, closes the picker, and shows the new time:
    // in the booking's row (without the old one), or on its page.
    await expect.poll(() => movedAt > 0 && reads.some((n) => n > movedAt), { timeout: 20_000, message: "the page reads the booking again after the move (its list, the booking, or its manage view)" }).toBe(true);
    await expect(page.locator('[data-testid="time"], [data-testid="reschedule-confirm"]').filter({ visible: true }), "the picker closes after the move").toHaveCount(0, { timeout: 20_000 });
    const before = localTime(booked.startTime, ZONE);
    const after = localTime(startTime, ZONE);
    const sameHour = before.hour === after.hour && before.minute === after.minute;
    const shows = async () => {
      const row = rowOf(page, booked.id);
      if (await row.count()) {
        const text = await textOf(row);
        return showsHourIn(text, startTime, ZONE) && (sameHour || !showsHourIn(text, booked.startTime, ZONE));
      }
      return showsHourIn(await textOf(page.locator("main, body").first()), startTime, ZONE);
    };
    await expect.poll(shows, { timeout: 20_000, message: `the page shows the new time in ${ZONE}, and the booking's row no longer the old one` }).toBe(true);
  });

  test("reschedule: without the business's rules, no Reschedule", async ({ page }) => {
    await fakeRules({ bookingRules: false });
    const email = newEmail();
    const booked = await bookAsGuest(email);
    await signIn(page, email);
    const place = await openBooking(page, booked.id, "reschedule");
    await page.waitForTimeout(1_000);
    expect(await place.getByTestId("reschedule").filter({ visible: true }).count(), "no Reschedule when the manage view says reschedulingAllowed false").toBe(0);
  });

  test("the refund: the cancel confirmation shows the API's percentage of the price, and the page then shows the API's refund", async ({ page }) => {
    await fakeRules({ bookingRules: true, refundPercent: 50 });
    const email = newEmail();
    const booked = await bookAsGuest(email, FAKE_SERVICES.prepayment);
    const expected = Math.floor((FAKE_SERVICES.prepayment.price * 50) / 100);
    await signIn(page, email);
    const place = await openBooking(page, booked.id, "cancel");
    await place.getByTestId("cancel").filter({ visible: true }).first().click();
    const refund = page.getByTestId("refund").filter({ visible: true }).first();
    await expect(refund, "the cancel confirmation says what comes back (data-testid=refund)").toBeVisible({ timeout: 20_000 });
    const said = moneyIn(await textOf(refund), "EUR");
    expect(said.length > 0 && said.every((a) => a === expected), `the confirmation shows ${expected / 100} EUR (price × 50% rounded down), and no other amount ("${(await textOf(refund)).trim()}")`).toBe(true);

    // Bookla works the refund out again when the cancel runs: here the rule changes between the
    // confirmation and the cancel (as when the booking passes into another tier), so the refund the
    // API gives (25%) differs from the one shown before, and only a page that reads it can show it.
    await fakeRules({ bookingRules: true, refundPercent: 25 });
    await page.getByTestId("cancel-confirm").filter({ visible: true }).first().click();
    await expect.poll(async () => (await api.guestBooking.get(booked.accessToken!)).status, { timeout: 20_000, message: "the booking is cancelled in Bookla" }).toBe("cancelled");
    const view = await api.guestBooking.get(booked.accessToken!);
    const given = (view as { refund?: { amount: number } }).refund?.amount;
    expect(given, "the fake refunded 25% at the cancel").toBe(Math.floor((FAKE_SERVICES.prepayment.price * 25) / 100));
    const shown = async () => {
      const amounts = [];
      for (const el of await page.getByTestId("refund").filter({ visible: true }).all()) amounts.push(...moneyIn(await textOf(el), "EUR"));
      return amounts.includes(given!) && !amounts.includes(expected);
    };
    await expect
      .poll(shown, { timeout: 20_000, message: `once cancelled, the page shows the API's refund, ${given! / 100} EUR (data-testid=refund), and no longer the ${expected / 100} EUR shown before` })
      .toBe(true);
  });

  test("the refund: when the booking's manage view fails, no amount and no Reschedule, and the cancel still works", async ({ page }) => {
    await fakeRules({ bookingRules: true, refundPercent: 50 });
    const email = newEmail();
    const booked = await bookAsGuest(email, FAKE_SERVICES.prepayment);
    // Only the manage view's read fails (not its dates, times or cancel).
    await page.route(
      (url) => /\/bookings\/access\/[^/]+$/.test(url.pathname),
      (route) =>
        route.request().method() === "GET"
          ? route.fulfill({ status: 500, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ code: "internal_error", message: "Internal server error" }) })
          : route.fallback(),
    );
    await signIn(page, email);
    const place = await openBooking(page, booked.id, "cancel");
    await page.waitForTimeout(1_000);
    expect(await place.getByTestId("reschedule").filter({ visible: true }).count(), "no Reschedule when the manage view did not answer").toBe(0);
    await place.getByTestId("cancel").filter({ visible: true }).first().click();
    const confirm = page.getByTestId("cancel-confirm").filter({ visible: true }).first();
    await expect(confirm, "the cancel confirmation shows").toBeVisible({ timeout: 20_000 });
    // Without the manage view the page knows nothing of the refund: no amount, not even 0, and no
    // claim that nothing comes back (the API refunds 50% here).
    for (const el of [...(await page.getByTestId("refund").filter({ visible: true }).all()), confirm]) {
      const text = (await textOf(el)).trim();
      expect(moneyIn(text, "EUR"), `no amount when the manage view did not answer ("${text}")`).toEqual([]);
    }
    const main = (await textOf(page.locator("main, body").first())).replace(/\s+/g, " ");
    expect(NO_REFUND_CLAIM.exec(main)?.[0], "no claim that nothing comes back when the manage view did not answer").toBeUndefined();
    await confirm.click();
    await expect.poll(async () => (await api.guestBooking.get(booked.accessToken!)).status, { timeout: 20_000, message: "the cancel still goes through" }).toBe("cancelled");
  });

  test("the refund: without the business's rules, the cancel confirmation shows no amount back", async ({ page }) => {
    await fakeRules({ bookingRules: false });
    const email = newEmail();
    const booked = await bookAsGuest(email, FAKE_SERVICES.prepayment);
    await signIn(page, email);
    const place = await openBooking(page, booked.id, "cancel");
    await place.getByTestId("cancel").filter({ visible: true }).first().click();
    await expect(page.getByTestId("cancel-confirm").filter({ visible: true }).first(), "the cancel confirmation shows").toBeVisible({ timeout: 20_000 });
    for (const el of await page.getByTestId("refund").filter({ visible: true }).all()) {
      const said = moneyIn(await textOf(el), "EUR");
      expect(said.every((a) => a === 0), `no amount back without the rules ("${(await textOf(el)).trim()}")`).toBe(true);
    }
  });
});
