// Tests of the smoke harness's Node parts: the live client script against the fake API, and the
// fake API's own rules (so the browser smoke test can trust it to refuse what the real API refuses).
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { FAKE_API_KEY, FAKE_CODE, FAKE_COMPANY_ID, FAKE_SERVICES, startFakeApi } from "../evals/smoke/fake-api.mjs";
import { bookAndCancel } from "../evals/smoke/live-client.mjs";
import { BUILT_IN_SITE, createSiteServer } from "../evals/smoke/serve.mjs";
import { clientAreaService, smokeEnv, smokeService } from "../evals/smoke/smoke-env.mjs";
import { cancelConfirmText } from "../evals/smoke/site/cancel-text.js";
import { moneyIn } from "../evals/smoke/text-checks.mjs";
import { formatMoney } from "../shared/assets/bookla-client.js";

const SERVICE_ID = "00000000-0000-4000-8000-000000000010";
const json = { "x-api-key": FAKE_API_KEY, "Content-Type": "application/json" };
const dirs = [];
after(async () => Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true }))));

/** Starts a server on a free port and returns its base URL and a closer. */
async function listen(server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { base: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) };
}

/** Books the first free time on a fake and returns the access token. */
async function bookOn(fake) {
  const slots = await fetch(`${fake.url}/client/companies/${FAKE_COMPANY_ID}/services/${SERVICE_ID}/times`, {
    method: "POST",
    headers: json,
    body: JSON.stringify({ from: "2000-01-01T00:00:00Z", to: "2100-01-01T00:00:00Z" }),
  }).then((r) => r.json());
  const [resourceID, list] = Object.entries(slots.times)[0];
  const res = await fetch(`${fake.url}/client/bookings`, {
    method: "POST",
    headers: json,
    body: JSON.stringify({ companyID: FAKE_COMPANY_ID, serviceID: SERVICE_ID, resourceID, startTime: list[0].startTime, spots: 1, client: { email: "smoke-test@example.com" } }),
  });
  assert.equal(res.status, 200);
  return res.json();
}

let api;
before(async () => {
  api = await startFakeApi();
});
after(async () => api.close());

const services = () => `${api.url}/client/companies/${FAKE_COMPANY_ID}/services`;

test("the live client script lists, books and cancels through the client", async () => {
  const lines = [];
  const result = await bookAndCancel({
    region: "eu",
    apiKey: FAKE_API_KEY,
    companyId: FAKE_COMPANY_ID,
    baseUrl: api.url,
    email: "smoke-test@example.com",
    log: (line) => lines.push(line),
  });
  assert.equal(result.status, "cancelled");
  assert.match(lines.join("\n"), /services: 6[\s\S]*booked [\s\S]*cancelled/);
  const guestCalls = api.requests.filter((r) => r.path.includes("/bookings/access/"));
  assert.ok(guestCalls.length >= 3);
  assert.ok(guestCalls.every((r) => !r.key && !r.bearer), "guest routes must carry no credential");
});

test("the fake API refuses a wrong key, two credentials and a credential on a guest route", async () => {
  assert.equal((await fetch(services(), { headers: { "x-api-key": "wrong" } })).status, 401);
  assert.equal((await fetch(services(), { headers: { "x-api-key": FAKE_API_KEY } })).status, 200);
  const both = await fetch(services(), { headers: { "x-api-key": FAKE_API_KEY, Authorization: "Bearer x" } });
  assert.equal(both.status, 400);
  const guest = await fetch(`${api.url}/public/companies/${FAKE_COMPANY_ID}/bookings/access/abc`, {
    headers: { "x-api-key": FAKE_API_KEY },
  });
  assert.equal(guest.status, 400);
});

test("a taken time answers 409 no_times_available", async () => {
  const slots = await fetch(`${services()}/00000000-0000-4000-8000-000000000010/times`, {
    method: "POST",
    headers: { "x-api-key": FAKE_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ from: "2000-01-01T00:00:00Z", to: "2100-01-01T00:00:00Z" }),
  }).then((r) => r.json());
  const [resourceID, list] = Object.entries(slots.times)[0];
  const body = JSON.stringify({
    companyID: FAKE_COMPANY_ID,
    serviceID: "00000000-0000-4000-8000-000000000010",
    resourceID,
    startTime: list[0].startTime,
    spots: 1,
    client: { email: "smoke-test@example.com" },
  });
  const create = () =>
    fetch(`${api.url}/client/bookings`, {
      method: "POST",
      headers: { "x-api-key": FAKE_API_KEY, "Content-Type": "application/json" },
      body,
    });
  assert.equal((await create()).status, 200);
  const second = await create();
  assert.equal(second.status, 409);
  assert.equal((await second.json()).code, "no_times_available");
});

test("smokeEnv books on the fake API unless the demo key is set", () => {
  const offline = smokeEnv({});
  assert.equal(offline.live, false);
  assert.equal(offline.apiKey, FAKE_API_KEY);
  assert.equal(offline.baseUrl, "http://127.0.0.1:4174/api/v1");
  const live = smokeEnv({ BOOKLA_DEMO_API_KEY: "k", BOOKLA_DEMO_COMPANY_ID: "c", BOOKLA_DEMO_REGION: "us" });
  assert.deepEqual([live.live, live.region, live.apiKey, live.baseUrl], [true, "us", "k", undefined]);
  assert.throws(() => smokeEnv({ BOOKLA_DEMO_API_KEY: "k" }), /BOOKLA_DEMO_COMPANY_ID is required/);
  assert.throws(() => smokeEnv({ BOOKLA_DEMO_REGION: "eu-west" }), /must be "eu" or "us"/);
});

test("smokeEnv: a live run outside the production regions takes BOOKLA_DEMO_BASE_URL", () => {
  const demo = { BOOKLA_DEMO_API_KEY: "k", BOOKLA_DEMO_COMPANY_ID: "c" };
  const dev = smokeEnv({ ...demo, BOOKLA_DEMO_BASE_URL: "https://api.dev.example/api/v1" });
  assert.deepEqual([dev.live, dev.baseUrl], [true, "https://api.dev.example/api/v1"]);
  // Offline it is ignored: the fake API answers.
  assert.equal(smokeEnv({ BOOKLA_DEMO_BASE_URL: "https://api.dev.example/api/v1" }).baseUrl, "http://127.0.0.1:4174/api/v1");
  assert.throws(() => smokeEnv({ ...demo, BOOKLA_DEMO_BASE_URL: "https://api.dev.example" }), /ending in \/api\/v1/);
  assert.throws(() => smokeEnv({ ...demo, BOOKLA_DEMO_BASE_URL: "api.dev.example/api/v1" }), /ending in \/api\/v1/);
});

test("smokeEnv: a generated site also runs offline, and the case settings are read", () => {
  // Offline, the spec sends a generated site's calls to eu/us.bookla.com to the fake API.
  const offline = smokeEnv({ SMOKE_SITE_DIR: "/tmp/site" });
  assert.deepEqual([offline.live, offline.generated, offline.servesSite], [false, true, true]);
  assert.equal(smokeEnv({ SMOKE_SITE_URL: "http://localhost:3000/" }).servesSite, false);
  const live = smokeEnv({ BOOKLA_DEMO_API_KEY: "k", BOOKLA_DEMO_COMPANY_ID: "c", SMOKE_SITE_URL: "http://localhost:3000/" });
  assert.deepEqual([live.live, live.generated, live.servesSite], [true, true, false]);
  const plain = smokeEnv({});
  assert.deepEqual([plain.generated, plain.expectPayment, plain.code], [false, false, undefined]);
  assert.equal(plain.badCode, "NO-SUCH-CODE-4821");
  const kase = smokeEnv({ SMOKE_EXPECT_PAYMENT: "1", SMOKE_CODE: "SUMMER20", SMOKE_BAD_CODE: "NOPE" });
  assert.deepEqual([kase.expectPayment, kase.code, kase.badCode], [true, "SUMMER20", "NOPE"]);
});

test("smokeService: the configured service, else the first fixed service with the instant policy", () => {
  const list = [
    { id: "a", type: "fixed", settings: { bookingPolicy: "prepayment" } },
    { id: "b", type: "fixed", settings: { bookingPolicy: "confirmation" } },
    { id: "c", type: "group", settings: { bookingPolicy: "instant" } },
    { id: "d", type: "fixed", settings: {} },
    { id: "e", type: "fixed", settings: { bookingPolicy: "instant" } },
  ];
  assert.equal(smokeService(list)?.id, "e");
  assert.equal(smokeService(list, "b")?.id, "b");
  assert.equal(smokeService(list, "zzz"), undefined);
  assert.equal(smokeService(list.slice(0, 4)), undefined);
});

test("the fake answers the flags as without the Booking Rules plugin, and the guest cancel still works", async () => {
  const fake = await startFakeApi();
  try {
    const booking = await bookOn(fake);
    assert.equal(booking.status, "confirmed");
    const guest = `${fake.url}/public/companies/${FAKE_COMPANY_ID}/bookings/access/${encodeURIComponent(booking.accessToken)}`;
    const shown = await fetch(guest).then((r) => r.json());
    assert.deepEqual([shown.reschedulingAllowed, shown.cancellationAllowed], [false, false]);
    assert.equal(shown.accessToken, undefined);
    const cancel = await fetch(`${guest}/cancel`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(cancel.status, 200);
    const left = await fetch(`${fake.url.replace(/\/api\/v1$/, "")}/__fake/bookings`).then((r) => r.json());
    assert.deepEqual(left.map((b) => [b.id, b.status]), [[booking.id, "cancelled"]]);
    assert.ok(left.every((b) => Object.keys(b).sort().join() === "id,startTime,status"), "no tokens in the listing");
  } finally {
    await fake.close();
  }
});

test("the fake's modes: Booking Rules on gives the flags; the confirmation policy books pending", async () => {
  const withRules = await startFakeApi({ bookingRules: true });
  const confirmation = await startFakeApi({ policy: "confirmation" });
  try {
    const a = await bookOn(withRules);
    const shown = await fetch(`${withRules.url}/public/companies/${FAKE_COMPANY_ID}/bookings/access/${encodeURIComponent(a.accessToken)}`).then((r) => r.json());
    assert.deepEqual([shown.reschedulingAllowed, shown.cancellationAllowed], [true, true]);
    const b = await bookOn(confirmation);
    assert.deepEqual([b.status, b.bookingPolicy], ["pending", "confirmation"]);
    const list = await fetch(`${confirmation.url}/client/companies/${FAKE_COMPANY_ID}/services`, { headers: json }).then((r) => r.json());
    assert.equal(list[0].settings.bookingPolicy, "confirmation");
  } finally {
    await withRules.close();
    await confirmation.close();
  }
});

test("the fake answers an empty times window with 404, as some real windows do", async () => {
  const res = await fetch(`${api.url}/client/companies/${FAKE_COMPANY_ID}/services/${SERVICE_ID}/times`, {
    method: "POST",
    headers: json,
    body: JSON.stringify({ from: "2000-01-01T00:00:00Z", to: "2000-01-02T00:00:00Z" }),
  });
  assert.equal(res.status, 404);
  assert.equal((await res.json()).code, "no_record_found");
});

test("the live client script takes a 404 day as no free times and moves on to the next day", async () => {
  const fake = await startFakeApi();
  let timesCalls = 0;
  // A proxy that answers the first times request with the real API's 404.
  const proxy = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    if (req.url.endsWith("/times") && timesCalls++ === 0) {
      res.writeHead(404, { "Content-Type": "application/json" }).end('{"code":"no_record_found","message":"No available times found"}');
      return;
    }
    const answer = await fetch(`${fake.url.replace(/\/api\/v1$/, "")}${req.url}`, {
      method: req.method,
      headers: Object.fromEntries(Object.entries(req.headers).filter(([k]) => !["host", "content-length", "connection"].includes(k))),
      body: chunks.length ? Buffer.concat(chunks) : undefined,
    });
    res.writeHead(answer.status, { "Content-Type": "application/json" }).end(await answer.text());
  });
  const { base, close } = await listen(proxy);
  try {
    const lines = [];
    const result = await bookAndCancel({ region: "eu", apiKey: FAKE_API_KEY, companyId: FAKE_COMPANY_ID, baseUrl: `${base}/api/v1`, email: "smoke-test@example.com", log: (l) => lines.push(l) });
    assert.equal(result.status, "cancelled");
    assert.match(lines.join("\n"), /none \(404\)/);
    assert.ok(timesCalls >= 2);
  } finally {
    await close();
    await fake.close();
  }
});

test("the site server: the site's own config.js and client win; the built-in site gets ours; SPA fallback", async () => {
  const site = await mkdtemp(path.join(tmpdir(), "bookla-site-"));
  dirs.push(site);
  await writeFile(path.join(site, "index.html"), "<p>generated</p>");
  await writeFile(path.join(site, "config.js"), "export default { own: true };\n");
  await mkdir(path.join(site, "assets"));
  await writeFile(path.join(site, "assets/app.css"), "p{}");
  const config = { region: "eu", apiKey: "k", companyId: "c" };
  const own = await listen(createSiteServer({ siteDir: site, config }));
  const builtIn = await listen(createSiteServer({ siteDir: BUILT_IN_SITE, config }));
  try {
    assert.match(await fetch(`${own.base}/config.js`).then((r) => r.text()), /own: true/);
    assert.match(await fetch(`${builtIn.base}/config.js`).then((r) => r.text()), /"apiKey":"k"/);
    assert.match(await fetch(`${own.base}/bookla-client.js`).then((r) => r.text()), /createBooklaClient/);
    await writeFile(path.join(site, "bookla-client.js"), "// the site's own\n");
    assert.equal(await fetch(`${own.base}/bookla-client.js`).then((r) => r.text()), "// the site's own\n");
    const spa = await fetch(`${own.base}/manage/abc`);
    assert.equal(spa.status, 200);
    assert.equal(await spa.text(), "<p>generated</p>");
    assert.equal((await fetch(`${own.base}/assets/missing.css`)).status, 404);
    assert.equal((await fetch(`${own.base}/assets/app.css`)).status, 200);
    assert.equal((await fetch(`${own.base}/..%2f..%2fetc%2fpasswd`)).status, 403);
  } finally {
    await own.close();
    await builtIn.close();
  }
});

test("the manage page's cancel question: refund rounded down, only for paid prepayment bookings", () => {
  const money = (amount, currency) => formatMoney(amount, currency, "en-US");
  const paid = { status: "confirmed", bookingPolicy: "prepayment", price: 4999, currency: "EUR", cancellationAllowed: true, cancellationRefundPercentage: 50 };
  // Bookla refunds int(price) * percent / 100: 4999 at 50% is 2499, not 2500.
  assert.equal(cancelConfirmText(paid, money), "Cancel this booking? You'll get €24.99 back (50%).");
  assert.equal(cancelConfirmText({ ...paid, cancellationRefundPercentage: 100 }, money), "Cancel this booking? You'll get €49.99 back (100%).");
  assert.equal(cancelConfirmText({ ...paid, cancellationRefundPercentage: 0 }, money), "Cancel this booking? You won't get a refund.");
  // No Booking Rules plugin: the flag is false and nothing comes back, whatever the percentage says.
  assert.equal(cancelConfirmText({ ...paid, cancellationAllowed: false }, money), "Cancel this booking? You won't get a refund.");
  // Nothing was paid online: no money is mentioned.
  for (const bookingPolicy of ["deposit", "instant", "confirmation"]) {
    assert.equal(cancelConfirmText({ ...paid, bookingPolicy }, money), "Cancel this booking? This can't be undone.");
  }
  assert.equal(cancelConfirmText({ ...paid, price: 0 }, money), "Cancel this booking? This can't be undone.");
  // A prepayment booking still waiting for its payment has not been paid: no refund talk.
  assert.equal(cancelConfirmText({ ...paid, status: "pending", cancellationAllowed: false }, money), "Cancel this booking? This can't be undone.");
  // A service without a currency: the amount is shown without a symbol.
  assert.equal(cancelConfirmText({ ...paid, currency: undefined }, money), "Cancel this booking? You'll get 24.99 back (50%).");
});

// The fake's services of every type, so the smoke test's per-type checks are proven offline.
const post = (fake, path, body) =>
  fetch(`${fake.url}${path}`, { method: "POST", headers: json, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));
const timesOf = (fake, service, body) =>
  post(fake, `/client/companies/${FAKE_COMPANY_ID}/services/${service.id}/times`, { from: "2000-01-01T00:00:00Z", to: "2100-01-01T00:00:00Z", ...body });
const book = (fake, service, body) =>
  post(fake, "/client/bookings", { companyID: FAKE_COMPANY_ID, serviceID: service.id, resourceID: "00000000-0000-4000-8000-000000000020", client: { email: "smoke-test@example.com" }, ...body });
const firstSlot = (answer) => Object.values(answer.body.times)[0][0];

test("the fake lists one service of each type, and the fixed instant one first", async () => {
  const list = await fetch(services(), { headers: json }).then((r) => r.json());
  assert.deepEqual(list.map((s) => s.type), ["fixed", "fixed", "flexible", "group", "ticket", "days"]);
  assert.equal(smokeService(list)?.id, FAKE_SERVICES.fixed.id);
  assert.equal(list.find((s) => s.id === FAKE_SERVICES.prepayment.id).settings.bookingPolicy, "prepayment");
});

test("flexible: each length has its price, an unpriced one answers 409, and the booking keeps the length", async () => {
  const fake = await startFakeApi();
  try {
    const s = FAKE_SERVICES.flexible;
    // Like the real API, a times request it cannot read is a 500.
    const noLength = await timesOf(fake, s, {});
    assert.deepEqual([noLength.status, noLength.body.code], [500, "duration_required"]);
    const badLength = await timesOf(fake, s, { duration: "2 hours" });
    assert.deepEqual([badLength.status, badLength.body.code], [500, "invalid_duration"]);
    assert.equal((await timesOf(fake, s, { duration: "PT3H" })).body.code, "flexible_unhandled_duration");
    // The dates are not priced, as in the real API: an unpriced length still lists its days, and a
    // dates request with no length is a 500.
    const datesOf = (body) => post(fake, `/client/companies/${FAKE_COMPANY_ID}/services/${s.id}/dates`, { from: new Date().toISOString(), to: new Date(Date.now() + 7 * 86_400_000).toISOString(), ...body });
    const unpriced = await datesOf({ duration: "PT3H" });
    assert.equal(unpriced.status, 200);
    assert.ok(Object.values(unpriced.body.dates).flat().length > 0, "an unpriced length still lists days");
    assert.equal((await datesOf({})).status, 500);
    const slot = firstSlot(await timesOf(fake, s, { duration: "PT2H" }));
    assert.deepEqual([slot.duration, slot.price.amount, slot.price.comparedAmount], ["PT2H", 5000, 5000]);
    const booked = await book(fake, s, { startTime: slot.startTime, spots: 1, duration: "PT2H" });
    assert.deepEqual([booked.status, booked.body.duration, booked.body.price], [200, "PT2H", 5000]);
    // Any ISO 8601 form of a length is read, and answered in the API's own form.
    const minutes = firstSlot(await timesOf(fake, s, { duration: "PT120M" }));
    assert.deepEqual([minutes.duration, minutes.price.amount], ["PT2H", 5000]);
    const other = (await timesOf(fake, s, { duration: "PT60M" })).body.times["00000000-0000-4000-8000-000000000020"][1];
    const inMinutes = await book(fake, s, { startTime: other.startTime, spots: 1, duration: "PT60M" });
    assert.deepEqual([inMinutes.status, inMinutes.body.duration, inMinutes.body.price], [200, "PT1H", 3000]);
  } finally {
    await fake.close();
  }
});

test("group: the price is per place, places left fall after a booking, and more than left is refused", async () => {
  const fake = await startFakeApi();
  try {
    const s = FAKE_SERVICES.group;
    // Times and dates need the places, as in the real API (500 without them).
    for (const body of [{}, { spots: 0 }]) {
      const answer = await timesOf(fake, s, body);
      assert.deepEqual([answer.status, answer.body.code], [500, "spots_required"]);
      const dates = await post(fake, `/client/companies/${FAKE_COMPANY_ID}/services/${s.id}/dates`, { from: new Date().toISOString(), to: new Date(Date.now() + 7 * 86_400_000).toISOString(), ...body });
      assert.equal(dates.status, 500);
    }
    // One place of each class is already taken, so the places left are below the capacity.
    const slot = firstSlot(await timesOf(fake, s, { spots: 2 }));
    assert.deepEqual([slot.price.amount, slot.spotsAvailable, slot.totalSpots, slot.bookedSpots], [3000, 4, 5, 1]);
    assert.equal((await book(fake, s, { startTime: slot.startTime, spots: 2 })).body.spots, 2);
    const after = (await timesOf(fake, s, { spots: 1 })).body.times["00000000-0000-4000-8000-000000000020"].find((x) => x.startTime === slot.startTime);
    assert.equal(after.spotsAvailable, 2);
    assert.equal((await book(fake, s, { startTime: slot.startTime, spots: 3 })).status, 409);
  } finally {
    await fake.close();
  }
});

test("ticket: the price is the API's (10% off three or more tickets), and spots must be their total", async () => {
  const fake = await startFakeApi();
  try {
    const s = FAKE_SERVICES.ticket;
    const tickets = { "00000000-0000-4000-8000-000000000031": 2, "00000000-0000-4000-8000-000000000032": 1 };
    const noTickets = await timesOf(fake, s, {});
    assert.deepEqual([noTickets.status, noTickets.body.code], [500, "tickets_required"]);
    // Two tickets: the sum of their prices.
    const two = firstSlot(await timesOf(fake, s, { tickets: { "00000000-0000-4000-8000-000000000031": 1, "00000000-0000-4000-8000-000000000032": 1 } }));
    assert.deepEqual([two.price.amount, two.price.comparedAmount], [3000, 3000]);
    // Three: a ticket-volume discount, so the total is not the ticket prices multiplied and added up.
    const slot = firstSlot(await timesOf(fake, s, { tickets }));
    assert.deepEqual([slot.price.amount, slot.price.comparedAmount], [4500, 5000]);
    assert.equal(slot.ticketPrices["00000000-0000-4000-8000-000000000031"].amount, 2000);
    assert.equal((await book(fake, s, { startTime: slot.startTime, tickets, spots: 2 })).status, 400);
    const booked = await book(fake, s, { startTime: slot.startTime, tickets, spots: 3 });
    assert.deepEqual([booked.status, booked.body.spots, booked.body.price], [200, 3, 4500]);
  } finally {
    await fake.close();
  }
});

test("days: a stay answers only for whole days from a local midnight, overlaps are not free, check-in and check-out are applied", async () => {
  const fake = await startFakeApi();
  try {
    const s = FAKE_SERVICES.days;
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Riga" }).format(Date.now() + 2 * 86400_000);
    const { dayRangeInZone } = await import("../shared/assets/bookla-client.js");
    const { from, to } = dayRangeInZone(day, "Europe/Riga");
    const twoNights = new Date(Date.parse(from) + 2 * 86400_000).toISOString().replace(".000Z", "Z");
    // A one-day window from dayRangeInZone ends at 23:59:59: not whole days, so not a stay.
    assert.equal((await timesOf(fake, s, { from, to })).status, 404);
    const stay = firstSlot(await timesOf(fake, s, { from, to: twoNights }));
    assert.deepEqual([stay.startTime, stay.duration, stay.price.amount], [from, "P2D", 16000]);
    const booked = await book(fake, s, { startTime: stay.startTime, spots: 1, duration: "P2D" });
    assert.equal(booked.status, 200);
    assert.equal(Date.parse(booked.body.startTime) - Date.parse(from), 15 * 3600_000);
    assert.equal(Date.parse(booked.body.endTime) - Date.parse(from), 2 * 86400_000 + 11 * 3600_000);
    // As the real API answers it: two nights from 15:00 to 11:00.
    assert.equal(booked.body.duration, "P1DT20H");
    const guest = await fetch(`${fake.url}/public/companies/${FAKE_COMPANY_ID}/bookings/access/${encodeURIComponent(booked.body.accessToken)}`).then((r) => r.json());
    assert.equal(guest.duration, "P1DT20H");
    const nextDay = new Date(Date.parse(from) + 86400_000).toISOString().replace(".000Z", "Z");
    const overlap = await timesOf(fake, s, { from: nextDay, to: new Date(Date.parse(nextDay) + 86400_000).toISOString().replace(".000Z", "Z") });
    assert.equal(overlap.status, 404);
    // The dates are the window's UTC days, today and past days included: only a hint.
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
    const dates = await post(fake, `/client/companies/${FAKE_COMPANY_ID}/services/${s.id}/dates`, { from: `${yesterday}T00:00:00Z`, to: `${today}T23:59:59Z` });
    assert.deepEqual(dates.body.dates["00000000-0000-4000-8000-000000000020"], [yesterday, today]);
  } finally {
    await fake.close();
  }
});

test("codes: the fake code applies, an unknown one is canApply false, and a booking ignores a code that does not apply", async () => {
  const fake = await startFakeApi();
  try {
    const s = FAKE_SERVICES.fixed;
    const slot = firstSlot(await timesOf(fake, s, {}));
    const request = { companyID: FAKE_COMPANY_ID, serviceID: s.id, resourceID: "00000000-0000-4000-8000-000000000020", startTime: slot.startTime, spots: 1 };
    const good = await post(fake, `/client/codes/${FAKE_CODE}/validate`, request);
    assert.deepEqual([good.status, good.body.canApply, good.body.price], [200, true, 3600]);
    const unknown = await post(fake, "/client/codes/smoke10/validate", request);
    // As the real API answers it: an empty answer, price 0, so a page must look at canApply.
    assert.deepEqual([unknown.status, unknown.body.canApply, unknown.body.price, unknown.body.pluginResponse], [200, false, 0, null]);
    const ignored = await book(fake, s, { startTime: slot.startTime, spots: 1, code: "NOPE" });
    assert.equal(ignored.body.price, 4000);
    const other = (await timesOf(fake, s, {})).body.times["00000000-0000-4000-8000-000000000020"][0];
    assert.equal((await book(fake, s, { startTime: other.startTime, spots: 1, code: FAKE_CODE })).body.price, 3600);
  } finally {
    await fake.close();
  }
});

test("prepayment: pending with a paymentURL; the fake checkout confirms after a moment and sends the customer back", async () => {
  const fake = await startFakeApi({ returnUrl: "http://127.0.0.1:1/success.html" });
  try {
    const s = FAKE_SERVICES.prepayment;
    const slot = firstSlot(await timesOf(fake, s, {}));
    const booked = (await book(fake, s, { startTime: slot.startTime, spots: 1 })).body;
    assert.equal(booked.status, "pending");
    assert.match(booked.paymentURL, /\/__fake\/pay\//);
    const page = await fetch(booked.paymentURL).then((r) => r.text());
    assert.match(page, /data-testid="fake-pay"/);
    const paid = await fetch(`${booked.paymentURL}/paid`, { redirect: "manual" });
    assert.equal(paid.status, 302);
    assert.equal(paid.headers.get("location"), "http://127.0.0.1:1/success.html?result=success");
    const guest = `${fake.url}/public/companies/${FAKE_COMPANY_ID}/bookings/access/${encodeURIComponent(booked.accessToken)}`;
    const pending = await fetch(guest).then((r) => r.json());
    assert.equal(pending.status, "pending");
    assert.equal(pending.paymentExpiresAt, booked.paymentExpiresAt);
    await new Promise((resolve) => setTimeout(resolve, 2600));
    const confirmed = await fetch(guest).then((r) => r.json());
    assert.equal(confirmed.status, "confirmed");
    // Once it is not pending, the real API answers no payment deadline.
    assert.equal(confirmed.paymentExpiresAt, undefined);
    const left = await fetch(`${booked.paymentURL}/cancel`, { redirect: "manual" });
    assert.match(left.headers.get("location"), /result=cancelled/);
  } finally {
    await fake.close();
  }
});

test("prepayment outcomes: a late confirmation stays pending, a declined card and a left page go to their own addresses, and an expired booking is failed", async () => {
  const fake = await startFakeApi({ returnUrl: "http://127.0.0.1:1/ok.html", failedUrl: "http://127.0.0.1:1/failed.html", cancelUrl: "http://127.0.0.1:1/left.html" });
  try {
    const s = FAKE_SERVICES.prepayment;
    const slots = Object.values((await timesOf(fake, s, {})).body.times)[0];
    const late = (await book(fake, s, { startTime: slots[0].startTime, spots: 1 })).body;
    const guest = (b) => fetch(`${fake.url}/public/companies/${FAKE_COMPANY_ID}/bookings/access/${encodeURIComponent(b.accessToken)}`).then((r) => r.json());
    const page = await fetch(late.paymentURL).then((r) => r.text());
    for (const hook of ["fake-pay-late", "fake-decline", "fake-leave"]) assert.match(page, new RegExp(`data-testid="${hook}"`));
    const back = await fetch(`${late.paymentURL}/late`, { redirect: "manual" });
    assert.equal(back.headers.get("location"), "http://127.0.0.1:1/ok.html?result=success");
    await new Promise((resolve) => setTimeout(resolve, 2600));
    assert.equal((await guest(late)).status, "pending");

    const declined = (await book(fake, s, { startTime: slots[1].startTime, spots: 1 })).body;
    assert.equal((await fetch(`${declined.paymentURL}/declined`, { redirect: "manual" })).headers.get("location"), "http://127.0.0.1:1/failed.html");
    assert.equal((await fetch(`${declined.paymentURL}/cancel`, { redirect: "manual" })).headers.get("location"), "http://127.0.0.1:1/left.html");
    assert.equal((await guest(declined)).status, "pending");
    const expired = await fetch(`${fake.url.replace(/\/api\/v1$/, "")}/__fake/bookings/${declined.id}/expire`, { method: "POST" }).then((r) => r.json());
    assert.equal(expired.status, "failed");
    const failed = await guest(declined);
    assert.equal(failed.status, "failed");
    assert.equal(failed.paymentExpiresAt, undefined);
  } finally {
    await fake.close();
  }
});

/** The fake's sign-in steps: request a code, read it from the fake, verify it. */
async function signIn(fake, email) {
  const base = `/companies/${FAKE_COMPANY_ID}/plugins/clientlogin/client/otp`;
  const requested = await post(fake, `${base}/request`, { email });
  assert.deepEqual([requested.status, requested.body], [202, { sent: true, expiresIn: 600, resendAfter: 60 }]);
  const { code } = await fetch(`${fake.url.replace(/\/api\/v1$/, "")}/__fake/sign-in-code?email=${encodeURIComponent(email)}`).then((r) => r.json());
  assert.match(code, /^\d{6}$/);
  const verified = await post(fake, `${base}/verify`, { email, code });
  assert.equal(verified.status, 200);
  return verified.body;
}
const asCustomer = (fake, path, token, init = {}) =>
  fetch(`${fake.url}${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}) } }).then(async (r) => ({ status: r.status, body: r.status === 204 ? undefined : await r.json() }));

test("sign-in: a code signs the customer in, wrong and malformed codes are refused, and one code a minute", async () => {
  const fake = await startFakeApi();
  try {
    const base = `/companies/${FAKE_COMPANY_ID}/plugins/clientlogin/client/otp`;
    assert.equal((await post(fake, `${base}/request`, { email: "not-an-email" })).body.code, "invalid_email");
    await post(fake, `${base}/request`, { email: "jane@example.com" });
    const again = await fetch(`${fake.url}${base}/request`, { method: "POST", headers: json, body: JSON.stringify({ email: "Jane@Example.com" }) });
    assert.equal(again.status, 429);
    assert.ok(Number(again.headers.get("retry-after")) > 0);
    assert.equal((await post(fake, `${base}/verify`, { email: "jane@example.com", code: "12345" })).body.code, "invalid_code_format");
    const { code } = await fetch(`${fake.url.replace(/\/api\/v1$/, "")}/__fake/sign-in-code?email=jane%40example.com`).then((r) => r.json());
    const wrong = code === "000000" ? "000001" : "000000";
    const refused = await post(fake, `${base}/verify`, { email: "jane@example.com", code: wrong });
    assert.deepEqual([refused.status, refused.body.code], [401, "invalid_code"]);
    const pair = await post(fake, `${base}/verify`, { email: "JANE@example.com", code });
    assert.equal(pair.status, 200);
    assert.ok(pair.body.accessToken && pair.body.refreshToken && pair.body.expiresIn === 86400);
    // The code works once.
    assert.equal((await post(fake, `${base}/verify`, { email: "jane@example.com", code })).status, 401);
    // The Client Login plugin off.
    const off = await startFakeApi({ clientLogin: false });
    try {
      assert.deepEqual(Object.values(await post(off, `${base}/request`, { email: "jane@example.com" })).map((v) => v.code ?? v), [403, "plugin_not_enabled"]);
    } finally {
      await off.close();
    }
  } finally {
    await fake.close();
  }
});

test("customer routes: a guest booking with the email of the customer's record is theirs; cancel, profile, refresh and sign-out", async () => {
  const fake = await startFakeApi();
  try {
    const s = FAKE_SERVICES.fixed;
    const slots = Object.values((await timesOf(fake, s, {})).body.times)[0];
    const mine = (await book(fake, s, { startTime: slots[0].startTime, spots: 1, client: { email: "Jane.Doe@Example.com", firstName: "Jane" } })).body;
    await book(fake, s, { startTime: slots[1].startTime, spots: 1, client: { email: "someone@example.com" } });
    const tokens = await signIn(fake, "jane.doe@example.com");

    // The key alone, or the key with the token, is refused on the customer's routes.
    assert.equal((await fetch(`${fake.url}/client/bookings`, { headers: json })).status, 401);
    assert.equal((await fetch(`${fake.url}/client/bookings`, { headers: { ...json, Authorization: `Bearer ${tokens.accessToken}` } })).status, 400);

    const list = await asCustomer(fake, "/client/bookings", tokens.accessToken);
    assert.equal(list.status, 200);
    assert.deepEqual([list.body.total, list.body.bookings.map((b) => b.id)], [1, [mine.id]]);
    assert.equal(list.body.bookings[0].accessToken, mine.accessToken, "like the real list, each booking carries its manage token");
    assert.equal((await asCustomer(fake, `/client/bookings/${mine.id}`, tokens.accessToken)).body.serviceID, s.id);
    const profile = await asCustomer(fake, "/client/profile", tokens.accessToken);
    assert.deepEqual([profile.body.email, profile.body.firstName], ["Jane.Doe@Example.com", "Jane"]);
    assert.deepEqual((await asCustomer(fake, "/client/payments", tokens.accessToken)).body.transactions, []);

    const cancelled = await asCustomer(fake, `/client/bookings/${mine.id}/cancel`, tokens.accessToken, { method: "POST", body: "{}" });
    assert.deepEqual([cancelled.status, cancelled.body.status], [200, "cancelled"]);
    assert.equal((await asCustomer(fake, `/client/bookings/${mine.id}/cancel`, tokens.accessToken, { method: "POST", body: "{}" })).status, 409);

    // Signed in, a booking takes the token alone and is the customer's.
    const signedIn = await fetch(`${fake.url}/client/bookings`, {
      method: "POST",
      headers: { Authorization: `Bearer ${tokens.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ companyID: FAKE_COMPANY_ID, serviceID: s.id, resourceID: "00000000-0000-4000-8000-000000000020", startTime: slots[2].startTime, spots: 1 }),
    }).then((r) => r.json());
    assert.equal((await asCustomer(fake, "/client/bookings", tokens.accessToken)).body.bookings[0].id, signedIn.id);

    const fresh = await asCustomer(fake, "/client/auth/refresh", tokens.refreshToken, { method: "POST" });
    assert.equal(fresh.status, 200);
    assert.equal((await asCustomer(fake, "/client/profile", tokens.accessToken)).status, 401);
    assert.equal((await asCustomer(fake, "/client/auth/logout", fresh.body.refreshToken, { method: "POST" })).status, 204);
    assert.equal((await asCustomer(fake, "/client/profile", fresh.body.accessToken)).status, 401);
    for (const b of [mine, signedIn]) await fetch(`${fake.url}/public/companies/${FAKE_COMPANY_ID}/bookings/access/${encodeURIComponent(b.accessToken)}/cancel`, { method: "POST", body: "{}" });
  } finally {
    await fake.close();
  }
});

test("customer records: guest checkout matches the email exactly, sign-in picks the oldest record, and a customer sees only their own bookings", async () => {
  const fake = await startFakeApi();
  try {
    const s = FAKE_SERVICES.fixed;
    const slots = Object.values((await timesOf(fake, s, {})).body.times)[0];
    // The first record is "jane@example.com". The same person typing capitals later makes a second.
    const first = (await book(fake, s, { startTime: slots[0].startTime, spots: 1, client: { email: "jane@example.com" } })).body;
    const capitals = (await book(fake, s, { startTime: slots[1].startTime, spots: 1, client: { email: "Jane@Example.com" } })).body;
    const tokens = await signIn(fake, " JANE@example.com ");
    const list = await asCustomer(fake, "/client/bookings", tokens.accessToken);
    assert.deepEqual(list.body.bookings.map((b) => b.id), [first.id]);
    assert.equal((await asCustomer(fake, "/client/profile", tokens.accessToken)).body.email, "jane@example.com");

    // Another customer's booking: not found on the customer's routes.
    const other = await signIn(fake, "someone@example.com");
    assert.equal((await asCustomer(fake, `/client/bookings/${first.id}`, other.accessToken)).status, 500);
    assert.equal((await asCustomer(fake, `/client/bookings/${first.id}/cancel`, other.accessToken, { method: "POST", body: "{}" })).status, 404);
    assert.equal((await asCustomer(fake, "/client/bookings", other.accessToken)).body.total, 0);
    for (const b of [first, capitals]) await fetch(`${fake.url}/public/companies/${FAKE_COMPANY_ID}/bookings/access/${encodeURIComponent(b.accessToken)}/cancel`, { method: "POST", body: "{}" });
  } finally {
    await fake.close();
  }
});

test("sign-in: five wrong codes end the code, so the right one is refused after them", async () => {
  const fake = await startFakeApi();
  try {
    const base = `/companies/${FAKE_COMPANY_ID}/plugins/clientlogin/client/otp`;
    await post(fake, `${base}/request`, { email: "five@example.com" });
    const { code } = await fetch(`${fake.url.replace(/\/api\/v1$/, "")}/__fake/sign-in-code?email=five%40example.com`).then((r) => r.json());
    const wrong = code === "000000" ? "000001" : "000000";
    for (let i = 0; i < 5; i++) assert.equal((await post(fake, `${base}/verify`, { email: "five@example.com", code: wrong })).status, 401);
    assert.equal((await post(fake, `${base}/verify`, { email: "five@example.com", code })).status, 401);
  } finally {
    await fake.close();
  }
});

test("code check: a signed-in customer checks a code with the access token alone", async () => {
  const fake = await startFakeApi();
  try {
    const s = FAKE_SERVICES.fixed;
    const slot = Object.entries((await timesOf(fake, s, {})).body.times)[0];
    const request = JSON.stringify({ companyID: FAKE_COMPANY_ID, serviceID: s.id, resourceID: slot[0], startTime: slot[1][0].startTime, spots: 1 });
    const tokens = await signIn(fake, "coder@example.com");
    const withToken = await fetch(`${fake.url}/client/codes/SMOKE10/validate`, { method: "POST", headers: { Authorization: `Bearer ${tokens.accessToken}`, "Content-Type": "application/json" }, body: request });
    assert.equal(withToken.status, 200);
    assert.equal((await withToken.json()).canApply, true);
    const both = await fetch(`${fake.url}/client/codes/SMOKE10/validate`, { method: "POST", headers: { ...json, Authorization: `Bearer ${tokens.accessToken}` }, body: request });
    assert.equal(both.status, 400);
    const unknown = await fetch(`${fake.url}/client/codes/SMOKE10/validate`, { method: "POST", headers: { Authorization: "Bearer not-a-token", "Content-Type": "application/json" }, body: request });
    assert.equal(unknown.status, 401);
  } finally {
    await fake.close();
  }
});

test("smokeEnv: the website checks run on the hand-written site, and on a generated one only when asked", () => {
  const builtIn = smokeEnv({});
  assert.deepEqual([builtIn.website, builtIn.servicesCheck, builtIn.clientArea], [true, true, true]);
  assert.deepEqual(builtIn.pages, ["./", "manage.html", "success.html", "account.html"]);
  // The hand-written page lists only BOOKLA_DEMO_SERVICE_ID's service: no services check then.
  const one = smokeEnv({ BOOKLA_DEMO_SERVICE_ID: FAKE_SERVICES.flexible.id });
  assert.deepEqual([one.website, one.servicesCheck], [true, false]);
  // A booking-flow site (bookla-booking-flow): the booking test alone, as before.
  const flow = smokeEnv({ SMOKE_SITE_DIR: "/tmp/site", BOOKLA_DEMO_SERVICE_ID: FAKE_SERVICES.fixed.id });
  assert.deepEqual([flow.website, flow.servicesCheck, flow.clientArea], [false, false, false]);
  // A website asks for its checks with its pages, or with SMOKE_WEBSITE=1.
  const site = smokeEnv({ SMOKE_SITE_DIR: "/tmp/site", SMOKE_SERVICES_PATH: "services.html", SMOKE_PAGES: "/, services.html" });
  assert.deepEqual([site.website, site.servicesCheck, site.servicesPath, site.pages], [true, true, "services.html", ["/", "services.html"]]);
  assert.deepEqual([smokeEnv({ SMOKE_SITE_URL: "http://localhost:3000/", SMOKE_WEBSITE: "1" }).website, smokeEnv({ SMOKE_SITE_URL: "http://localhost:3000/", SMOKE_WEBSITE: "1" }).pages], [true, ["./"]]);
  const area = smokeEnv({ SMOKE_SITE_DIR: "/tmp/site", SMOKE_CLIENT_AREA: "1", SMOKE_SIGN_IN_PATH: "login" });
  assert.deepEqual([area.clientArea, area.signInPath, area.website], [true, "login", false]);
});

test("clientAreaService: the given fixed service, else the first fixed instant one, else the first fixed one", () => {
  const services = [
    { id: "f", type: "flexible", settings: { bookingPolicy: "instant" } },
    { id: "p", type: "fixed", settings: { bookingPolicy: "prepayment" } },
    { id: "i", type: "fixed", settings: { bookingPolicy: "instant" } },
  ];
  assert.equal(clientAreaService(services, "p")?.id, "p");
  assert.equal(clientAreaService(services, "f")?.id, "i");
  assert.equal(clientAreaService(services, undefined)?.id, "i");
  assert.equal(clientAreaService(services.slice(0, 2), "f")?.id, "p");
  assert.equal(clientAreaService(services.slice(0, 1), undefined), undefined);
});

test("cancel: only a confirmed or pending booking can be cancelled, and a failed one holds no time", async () => {
  const fake = await startFakeApi();
  try {
    const s = FAKE_SERVICES.prepayment;
    const times = async () => Object.values((await timesOf(fake, s, {})).body.times)[0].map((t) => t.startTime);
    const slot = (await times())[0];
    const booking = (await book(fake, s, { startTime: slot, spots: 1, client: { email: "failed@example.com" } })).body;
    assert.equal((await times()).includes(slot), false);
    await fetch(`${fake.url.replace(/\/api\/v1$/, "")}/__fake/bookings/${booking.id}/expire`, { method: "POST" });
    // Its deadline passed: the time is free again, and neither route cancels it.
    assert.equal((await times()).includes(slot), true);
    const guestCancel = await fetch(`${fake.url}/public/companies/${FAKE_COMPANY_ID}/bookings/access/${encodeURIComponent(booking.accessToken)}/cancel`, { method: "POST", body: "{}" });
    assert.deepEqual([guestCancel.status, (await guestCancel.json()).code], [409, "booking_already_cancelled"]);
    const tokens = await signIn(fake, "failed@example.com");
    const mine = await asCustomer(fake, `/client/bookings/${booking.id}/cancel`, tokens.accessToken, { method: "POST", body: "{}" });
    assert.deepEqual([mine.status, mine.body.code], [409, "booking_already_cancelled"]);
  } finally {
    await fake.close();
  }
});

test("customer list: the latest start first, 10 a page by default, at most 100, total on the first page only", async () => {
  const fake = await startFakeApi();
  try {
    // Six times each on two services, booked soonest first, so the order of the list cannot come
    // from the order of booking.
    const made = [];
    for (const s of [FAKE_SERVICES.fixed, FAKE_SERVICES.prepayment]) {
      for (const slot of Object.values((await timesOf(fake, s, {})).body.times)[0]) {
        made.push((await book(fake, s, { startTime: slot.startTime, spots: 1, client: { email: "regular@example.com" } })).body);
      }
    }
    assert.equal(made.length, 12);
    const pick = (page) => [page.total, page.limit, page.bookings.length];
    const tokens = await signIn(fake, "regular@example.com");
    const first = (await asCustomer(fake, "/client/bookings", tokens.accessToken)).body;
    assert.deepEqual([first.total, first.limit, first.offset, first.bookings.length], [12, 10, 0, 10]);
    const rest = (await asCustomer(fake, "/client/bookings?limit=10&offset=10", tokens.accessToken)).body;
    assert.deepEqual([rest.total, rest.limit, rest.offset, rest.bookings.length], [0, 10, 10, 2], "a later page answers total 0, as the real list does");
    assert.deepEqual(pick((await asCustomer(fake, "/client/bookings?limit=0", tokens.accessToken)).body), [12, 10, 10], "limit=0 means 10");
    const listed = [...first.bookings, ...rest.bookings];
    assert.deepEqual(listed.map((b) => b.id).sort(), made.map((b) => b.id).sort());
    const starts = listed.map((b) => Date.parse(b.startTime));
    assert.ok(starts.every((t, i) => i === 0 || t <= starts[i - 1]), "the latest start first, across pages");
    assert.equal((await asCustomer(fake, "/client/bookings?limit=500", tokens.accessToken)).body.limit, 100);
    for (const b of made) await fetch(`${fake.url}/public/companies/${FAKE_COMPANY_ID}/bookings/access/${encodeURIComponent(b.accessToken)}/cancel`, { method: "POST", body: "{}" });
  } finally {
    await fake.close();
  }
});

const fakeRoot = (fake) => fake.url.replace(/\/api\/v1$/, "");
const settings = (fake, body) => fetch(`${fakeRoot(fake)}/__fake/settings`, { method: "POST", body: JSON.stringify(body) }).then((r) => r.json());
const manageView = (fake, b, rest = "") => fetch(`${fake.url}/public/companies/${FAKE_COMPANY_ID}/bookings/access/${encodeURIComponent(b.accessToken)}${rest}`);

test("settings: resendAfter is the gap between codes, throttleNext answers one 429 with its seconds, and {} puts the start values back", async () => {
  const fake = await startFakeApi();
  try {
    const request = (email) => fetch(`${fake.url}/companies/${FAKE_COMPANY_ID}/plugins/clientlogin/client/otp/request`, { method: "POST", headers: json, body: JSON.stringify({ email }) });
    assert.deepEqual(await settings(fake, { resendAfter: 1, nonsense: true }), { bookingRules: false, refundPercent: 100, resendAfter: 1, throttleNext: 0 });
    const first = await request("gap@example.com");
    assert.deepEqual([first.status, (await first.json()).resendAfter], [202, 1]);
    const again = await request("gap@example.com");
    assert.deepEqual([again.status, again.headers.get("retry-after")], [429, "1"]);
    await new Promise((r) => setTimeout(r, 1100));
    assert.equal((await request("gap@example.com")).status, 202, "a new code after resendAfter");

    await settings(fake, { throttleNext: 7 });
    const throttled = await request("other@example.com");
    assert.deepEqual([throttled.status, throttled.headers.get("retry-after")], [429, "7"]);
    assert.equal((await request("other@example.com")).status, 202, "only the next request is refused");
    assert.deepEqual(await settings(fake, {}), { bookingRules: false, refundPercent: 100, resendAfter: 60, throttleNext: 0 });
  } finally {
    await fake.close();
  }
});

test("reschedule: 403 without the rules; with them, the booking's own times, an offered time only, and the move", async () => {
  const fake = await startFakeApi();
  try {
    const s = FAKE_SERVICES.fixed;
    const slots = Object.values((await timesOf(fake, s, {})).body.times)[0];
    const booked = (await book(fake, s, { startTime: slots[0].startTime, spots: 1, client: { email: "move@example.com" } })).body;
    const tokens = await signIn(fake, "move@example.com");
    const move = (startTime) => asCustomer(fake, `/client/bookings/${booked.id}/reschedule`, tokens.accessToken, { method: "PATCH", body: JSON.stringify({ startTime }) });
    assert.equal((await manageView(fake, booked).then((r) => r.json())).reschedulingAllowed, false);
    assert.deepEqual([(await move(slots[1].startTime)).status, (await move(slots[1].startTime)).body.code], [403, "access_denied"]);

    await settings(fake, { bookingRules: true });
    assert.equal((await manageView(fake, booked).then((r) => r.json())).reschedulingAllowed, true);
    // The booking's own times: its service and length, without the time it holds.
    const window = `?from=${encodeURIComponent("2000-01-01T00:00:00Z")}&to=${encodeURIComponent("2100-01-01T00:00:00Z")}`;
    const times = await manageView(fake, booked, `/times${window}`).then((r) => r.json());
    const offered = Object.values(times.times)[0].map((t) => t.startTime);
    assert.ok(!offered.includes(booked.startTime) && offered.includes(slots[1].startTime));
    assert.ok(Object.values(times.times)[0].every((t) => t.duration === booked.duration && t.price.amount === booked.price));
    const dates = await manageView(fake, booked, `/dates${window}`).then((r) => r.json());
    assert.ok(Object.values(dates.dates)[0].length >= 1);
    assert.equal((await manageView(fake, booked, "/times").then((r) => r.status)), 400, "from and to are required");
    // Stricter than the real move: a time the times route does not offer is refused.
    assert.equal((await move(booked.startTime)).status, 409);
    assert.equal((await move("not a time")).status, 400);
    const moved = await move(slots[1].startTime);
    assert.deepEqual([moved.status, moved.body.startTime], [200, slots[1].startTime]);
    assert.equal((await asCustomer(fake, `/client/bookings/${booked.id}`, tokens.accessToken)).body.startTime, slots[1].startTime);
    // The old time is free again; the new one is held.
    const after = Object.values((await timesOf(fake, s, {})).body.times)[0].map((t) => t.startTime);
    assert.ok(after.includes(slots[0].startTime) && !after.includes(slots[1].startTime));
    assert.equal((await asCustomer(fake, `/client/bookings/00000000-0000-4000-8000-000000000099/reschedule`, tokens.accessToken, { method: "PATCH", body: "{}" })).status, 404);
    await fetch(`${fake.url}/public/companies/${FAKE_COMPANY_ID}/bookings/access/${encodeURIComponent(booked.accessToken)}/cancel`, { method: "POST", body: "{}" });
  } finally {
    await fake.close();
  }
});

test("refunds: a paid booking cancelled with the rules gives back price × percent / 100 rounded down; payments, refunds and the manage view show it", async () => {
  const fake = await startFakeApi({ bookingRules: true, refundPercent: 33 });
  try {
    const s = FAKE_SERVICES.prepayment;
    const slots = Object.values((await timesOf(fake, s, {})).body.times)[0];
    const paid = (await book(fake, s, { startTime: slots[0].startTime, spots: 1, client: { email: "paid@example.com" } })).body;
    const unpaid = (await book(fake, s, { startTime: slots[1].startTime, spots: 1, client: { email: "paid@example.com" } })).body;
    assert.equal((await fetch(`${fakeRoot(fake)}/__fake/bookings/${paid.id}/paid`, { method: "POST" }).then((r) => r.json())).status, "confirmed");
    const tokens = await signIn(fake, "paid@example.com");
    const payments = (await asCustomer(fake, "/client/payments", tokens.accessToken)).body;
    assert.deepEqual([payments.total, payments.transactions[0].itemID, payments.transactions[0].amount, payments.transactions[0].status], [1, paid.id, 4000, "paid_successfully"]);
    assert.equal(payments.transactions[0].ownerID, undefined);
    assert.equal((await asCustomer(fake, `/client/payments/${payments.transactions[0].id}`, tokens.accessToken)).body.itemID, paid.id);
    assert.equal((await asCustomer(fake, `/client/refunds/${paid.id}`, tokens.accessToken)).status, 404);
    const view = await manageView(fake, paid).then((r) => r.json());
    assert.deepEqual([view.cancellationAllowed, view.cancellationRefundPercentage, view.refund], [true, 33, undefined]);

    assert.equal((await asCustomer(fake, `/client/bookings/${paid.id}/cancel`, tokens.accessToken, { method: "POST", body: "{}" })).status, 200);
    const refund = (await asCustomer(fake, `/client/refunds/${paid.id}`, tokens.accessToken)).body;
    assert.deepEqual([refund.amount, refund.status, refund.transactionID], [1320, "succeeded", payments.transactions[0].id], "4000 × 33 / 100 = 1320");
    assert.deepEqual((await asCustomer(fake, "/client/refunds", tokens.accessToken)).body.refunds.map((r) => r.itemID), [paid.id]);
    assert.deepEqual((await manageView(fake, paid).then((r) => r.json())).refund, { id: refund.id, amount: 1320, status: "succeeded", createdAt: refund.createdAt });
    // An unpaid (pending) booking gives nothing back.
    await asCustomer(fake, `/client/bookings/${unpaid.id}/cancel`, tokens.accessToken, { method: "POST", body: "{}" });
    assert.equal((await asCustomer(fake, `/client/refunds/${unpaid.id}`, tokens.accessToken)).status, 404);
    // Without the rules, a paid booking is cancelled with nothing back; someone else sees none of it.
    await settings(fake, { bookingRules: false });
    const second = (await book(fake, s, { startTime: slots[2].startTime, spots: 1, client: { email: "paid@example.com" } })).body;
    await fetch(`${fakeRoot(fake)}/__fake/bookings/${second.id}/paid`, { method: "POST" });
    assert.equal((await manageView(fake, second).then((r) => r.json())).cancellationRefundPercentage, 0);
    await fetch(`${fake.url}/public/companies/${FAKE_COMPANY_ID}/bookings/access/${encodeURIComponent(second.accessToken)}/cancel`, { method: "POST", body: "{}" });
    assert.equal((await asCustomer(fake, `/client/refunds/${second.id}`, tokens.accessToken)).status, 404);
    const other = await signIn(fake, "someone-else@example.com");
    assert.deepEqual([(await asCustomer(fake, "/client/payments", other.accessToken)).body.total, (await asCustomer(fake, "/client/refunds", other.accessToken)).body.refunds], [0, []]);
    // A full refund marks the payment refunded.
    await settings(fake, { bookingRules: true, refundPercent: 100 });
    const third = (await book(fake, s, { startTime: slots[3].startTime, spots: 1, client: { email: "paid@example.com" } })).body;
    await fetch(`${fakeRoot(fake)}/__fake/bookings/${third.id}/paid`, { method: "POST" });
    await asCustomer(fake, `/client/bookings/${third.id}/cancel`, tokens.accessToken, { method: "POST", body: "{}" });
    const statuses = (await asCustomer(fake, "/client/payments", tokens.accessToken)).body.transactions.map((t) => [t.itemID, t.status]);
    assert.deepEqual(statuses.find(([id]) => id === third.id), [third.id, "refunded"]);
  } finally {
    await fake.close();
  }
});

test("moneyIn: amounts next to the currency's sign or code, in hundredths; percentages, dates and times are not money", () => {
  assert.deepEqual(moneyIn("Cancel this booking? You'll get €20.00 back (50%)."), [2000]);
  assert.deepEqual(moneyIn("€ 20, 20,00 €, EUR 1,234.50, 1.234,50 EUR, €20.5"), [2000, 2000, 123450, 123450, 2050]);
  assert.deepEqual(moneyIn("Refund of €40.00 is being processed, 16 June 10:00"), [4000]);
  assert.deepEqual(moneyIn("You won't get a refund. 50% of 40"), []);
  assert.deepEqual(moneyIn("$12.00 and €3", "USD"), [1200]);
  assert.deepEqual(moneyIn("€0.00"), [0]);
});

test("smokeEnv: the account checks run on the hand-written site offline, and elsewhere only when asked", () => {
  assert.equal(smokeEnv({}).account, true);
  assert.equal(smokeEnv({ SMOKE_SITE_DIR: "/tmp/site" }).account, false);
  assert.equal(smokeEnv({ SMOKE_SITE_DIR: "/tmp/site", SMOKE_ACCOUNT: "1" }).account, true);
  assert.equal(smokeEnv({ BOOKLA_DEMO_API_KEY: "k", BOOKLA_DEMO_COMPANY_ID: "c" }).account, false);
});
