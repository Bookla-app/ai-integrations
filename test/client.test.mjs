// Unit tests of the copy-in client (the emitted .js, which is what pages load), with a mocked fetch.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BOOKLA_CLIENT_VERSION,
  BooklaError,
  ENDPOINTS,
  createBooklaClient,
  dayRangeInZone,
  formatInZone,
  formatMoney,
  parseDuration,
} from "../shared/assets/bookla-client.js";

const COMPANY = "00000000-0000-4000-8000-000000000001";
const KEY = "website-key-for-tests";

/**
 * A fetch that records requests and answers from a queue (or a function).
 * @param {Array<object | ((req: object) => object)>} answers Each { status, body, headers }.
 */
function mockFetch(answers = []) {
  const calls = [];
  const queue = [...answers];
  const fetch = async (url, init = {}) => {
    const req = {
      url: String(url),
      method: init.method,
      headers: init.headers ?? {},
      body: init.body === undefined ? undefined : JSON.parse(init.body),
    };
    calls.push(req);
    let next = queue.length ? queue.shift() : { status: 200, body: {} };
    if (typeof next === "function") next = next(req);
    if (next instanceof Error) throw next;
    const { status = 200, body, headers = {}, raw } = next;
    const text = raw !== undefined ? raw : body === undefined ? "" : JSON.stringify(body);
    return new Response(status === 204 ? null : text, { status, headers });
  };
  return { fetch, calls };
}

function makeClient(extra = {}) {
  const mock = mockFetch(extra.answers);
  const client = createBooklaClient({
    region: "eu",
    apiKey: KEY,
    companyId: COMPANY,
    fetch: mock.fetch,
    ...extra.options,
  });
  return { client, calls: mock.calls };
}

const tokens = (overrides = {}) => ({
  accessToken: "access-1",
  refreshToken: "refresh-1",
  expiresIn: 86400,
  expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  ...overrides,
});

test("the version constant matches the header", () => {
  assert.match(BOOKLA_CLIENT_VERSION, /^\d+\.\d+\.\d+$/);
});

test("options are checked", () => {
  assert.throws(() => createBooklaClient({ region: "eu", companyId: COMPANY }), /apiKey/);
  assert.throws(() => createBooklaClient({ region: "asia", apiKey: KEY, companyId: COMPANY }), /region/);
  assert.throws(() => createBooklaClient({ region: "us", apiKey: KEY }), /companyId/);
});

test("key routes send the key alone, to the region's base URL", async () => {
  const { client, calls } = makeClient({ answers: [{ body: [] }] });
  await client.services.list();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `https://eu.bookla.com/api/v1/client/companies/${COMPANY}/services`);
  assert.equal(calls[0].method, "GET");
  assert.equal(calls[0].headers["x-api-key"], KEY);
  assert.equal(calls[0].headers.Authorization, undefined);
  assert.equal(calls[0].headers["Content-Type"], undefined);
});

test("key routes keep the key alone when a customer is signed in", async () => {
  const { client, calls } = makeClient({ answers: [{ body: { times: {}, timeZone: "UTC" } }] });
  await client.auth.setTokens(tokens());
  await client.services.times("00000000-0000-4000-8000-000000000010", { from: "a", to: "b" });
  assert.equal(calls[0].headers["x-api-key"], KEY);
  assert.equal(calls[0].headers.Authorization, undefined);
  assert.deepEqual(calls[0].body, { from: "a", to: "b" });
});

test("a guest booking uses the key and fills in companyID", async () => {
  const { client, calls } = makeClient({ answers: [{ body: { id: "b1", status: "confirmed" } }] });
  const booking = await client.bookings.create({
    serviceID: "s",
    resourceID: "r",
    startTime: "2026-06-16T07:00:00Z",
    spots: 1,
    client: { email: "guest@example.com" },
  });
  assert.equal(booking.id, "b1");
  assert.equal(calls[0].url, "https://eu.bookla.com/api/v1/client/bookings");
  assert.equal(calls[0].headers["x-api-key"], KEY);
  assert.equal(calls[0].headers.Authorization, undefined);
  assert.equal(calls[0].body.companyID, COMPANY);
  assert.equal(calls[0].headers["Content-Type"], "application/json");
});

test("a signed-in booking sends the token alone, never the key as well", async () => {
  const { client, calls } = makeClient({ answers: [{ body: { id: "b1" } }] });
  await client.auth.setTokens(tokens());
  await client.bookings.create({ serviceID: "s", resourceID: "r", startTime: "t", spots: 1 });
  assert.equal(calls[0].headers.Authorization, "Bearer access-1");
  assert.equal(calls[0].headers["x-api-key"], undefined);
});

test("every route sends at most one credential", async () => {
  for (const signedIn of [false, true]) {
    const { client, calls } = makeClient({ answers: Array(80).fill({ body: {} }) });
    if (signedIn) await client.auth.setTokens(tokens());
    const calls0 = [
      () => client.services.list(),
      () => client.bookings.create({ serviceID: "s", resourceID: "r", startTime: "t", spots: 1 }),
      () => client.codes.validate("CODE", { serviceID: "s", resourceID: "r", startTime: "t", spots: 1 }),
      () => client.memberships.purchase({ items: [] }),
      () => client.giftCards.purchase({ giftCardID: "g" }),
      () => client.guestBooking.get("token"),
      () => client.paymentReturn.verify("?a=1"),
      () => client.addons.forService("s"),
    ];
    for (const fn of calls0) await fn();
    for (const c of calls) {
      const count = Number(Boolean(c.headers["x-api-key"])) + Number(Boolean(c.headers.Authorization));
      assert.ok(count <= 1, `${c.method} ${c.url} sent ${count} credentials`);
    }
  }
});

test("guest manage routes send no credential and encode the token", async () => {
  const { client, calls } = makeClient({ answers: [{ body: {} }, { body: {} }, { body: {} }] });
  await client.auth.setTokens(tokens());
  await client.guestBooking.get("abc/def+ghi");
  await client.guestBooking.times("tok", { from: "2026-06-16T00:00:00Z", to: "2026-06-16T23:59:59Z" });
  await client.guestBooking.cancel("tok", { cancellationReason: "x" });
  assert.equal(
    calls[0].url,
    `https://eu.bookla.com/api/v1/public/companies/${COMPANY}/bookings/access/abc%2Fdef%2Bghi`,
  );
  assert.equal(
    calls[1].url,
    `https://eu.bookla.com/api/v1/public/companies/${COMPANY}/bookings/access/tok/times?from=2026-06-16T00%3A00%3A00Z&to=2026-06-16T23%3A59%3A59Z`,
  );
  assert.deepEqual(calls[2].body, { metaData: { cancellationReason: "x" } });
  for (const c of calls) {
    assert.equal(c.headers["x-api-key"], undefined);
    assert.equal(c.headers.Authorization, undefined);
  }
});

test("a token route without a sign-in fails before calling Bookla", async () => {
  const { client, calls } = makeClient();
  await assert.rejects(client.bookings.list(), (err) => {
    assert.ok(err instanceof BooklaError);
    assert.equal(err.status, 401);
    assert.equal(err.code, "not_signed_in");
    return true;
  });
  assert.equal(calls.length, 0);
});

test("a 401 refreshes once, stores the new pair and retries", async () => {
  const stored = [];
  let current = tokens();
  const { client, calls } = makeClient({
    options: {
      getTokens: () => current,
      setTokens: (t) => {
        stored.push(t);
        current = t;
      },
    },
    answers: [
      { status: 401, body: { code: "unauthorized", message: "expired" } },
      { body: tokens({ accessToken: "access-2", refreshToken: "refresh-2" }) },
      { body: { total: 0, limit: 10, offset: 0, bookings: [] } },
    ],
  });
  const list = await client.bookings.list({ limit: 10 });
  assert.equal(list.total, 0);
  assert.equal(calls.length, 3);
  assert.equal(calls[0].headers.Authorization, "Bearer access-1");
  assert.equal(calls[0].url, "https://eu.bookla.com/api/v1/client/bookings?limit=10");
  assert.equal(calls[1].url, "https://eu.bookla.com/api/v1/client/auth/refresh");
  assert.equal(calls[1].headers.Authorization, "Bearer refresh-1");
  assert.equal(calls[1].headers["x-api-key"], undefined);
  assert.equal(calls[2].headers.Authorization, "Bearer access-2");
  assert.equal(stored.length, 1);
  assert.equal(stored[0].accessToken, "access-2");
});

test("a refused refresh signs the customer out and the call fails with 401", async () => {
  const { client, calls } = makeClient({
    answers: [{ status: 401, body: {} }, { status: 401, body: { code: "invalid_token" } }],
  });
  await client.auth.setTokens(tokens());
  await assert.rejects(client.account.profile(), (err) => err instanceof BooklaError && err.status === 401);
  assert.equal(calls.length, 2);
  assert.equal(await client.auth.isSignedIn(), false);
});

test("a token close to expiry is refreshed before the call", async () => {
  const { client, calls } = makeClient({
    answers: [{ body: tokens({ accessToken: "access-2" }) }, { body: { id: "p" } }],
  });
  await client.auth.setTokens(tokens({ expiresAt: new Date(Date.now() + 5_000).toISOString() }));
  await client.account.profile();
  assert.equal(calls[0].url, "https://eu.bookla.com/api/v1/client/auth/refresh");
  assert.equal(calls[1].headers.Authorization, "Bearer access-2");
});

test("concurrent 401s share one refresh", async () => {
  const answer = (req) => {
    if (req.url.endsWith("/client/auth/refresh")) return { body: tokens({ accessToken: "access-2" }) };
    return req.headers.Authorization === "Bearer access-1" ? { status: 401, body: {} } : { body: {} };
  };
  const { client, calls } = makeClient({ answers: Array(6).fill(answer) });
  await client.auth.setTokens(tokens());
  await Promise.all([client.account.payments(), client.account.refunds()]);
  const refreshes = calls.filter((c) => c.url.endsWith("/client/auth/refresh")).length;
  assert.equal(refreshes, 1);
  assert.equal(calls.length, 5);
});

test("an expired sign-in falls back to the key on routes that take either", async () => {
  const { client, calls } = makeClient({ answers: [{ status: 401, body: {} }, { body: { canApply: true } }] });
  await client.auth.setTokens(tokens({ expiresAt: new Date(Date.now() - 1000).toISOString() }));
  await client.codes.validate("SUMMER", { serviceID: "s", resourceID: "r", startTime: "t", spots: 1 });
  assert.equal(calls[1].headers["x-api-key"], KEY);
  assert.equal(calls[1].headers.Authorization, undefined);
  assert.equal(calls[1].body.code, "SUMMER");
  assert.equal(calls[1].url, "https://eu.bookla.com/api/v1/client/codes/SUMMER/validate");
});

test("errors become BooklaError with status, code, message, details and Retry-After", async () => {
  const { client } = makeClient({
    answers: [
      {
        status: 429,
        body: { code: "too_many_requests", message: "Slow down", details: { limit: 5 } },
        headers: { "Retry-After": "42" },
      },
      { status: 400, body: { error: "invalid_quantity", message: "Addon quantity is outside allowed range" } },
      { status: 500, raw: '"signature check failed"', headers: { "Content-Type": "application/json" } },
      { status: 502, raw: "" },
    ],
  });
  await assert.rejects(client.auth.requestCode("a@example.com"), (err) => {
    assert.ok(err instanceof BooklaError);
    assert.equal(err.status, 429);
    assert.equal(err.code, "too_many_requests");
    assert.equal(err.message, "Slow down");
    assert.deepEqual(err.details, { limit: 5 });
    assert.equal(err.retryAfter, 42);
    return true;
  });
  await assert.rejects(client.addons.validate("s", { bookingDuration: "PT1H", addons: [] }), (err) => {
    assert.equal(err.code, "invalid_quantity");
    return true;
  });
  await assert.rejects(client.paymentReturn.verify({ ts: "1", sig: "x" }), (err) => {
    assert.equal(err.status, 500);
    assert.equal(err.message, "signature check failed");
    return true;
  });
  await assert.rejects(client.services.list(), (err) => {
    assert.equal(err.status, 502);
    assert.equal(err.code, "http_502");
    return true;
  });
});

test("a network failure is status 0, network_error", async () => {
  const { client } = makeClient({ answers: [new TypeError("Failed to fetch")] });
  await assert.rejects(client.services.list(), (err) => {
    assert.ok(err instanceof BooklaError);
    assert.equal(err.status, 0);
    assert.equal(err.code, "network_error");
    return true;
  });
});

test("verifyCode stores the tokens; signOut sends the refresh token and clears them even on failure", async () => {
  const { client, calls } = makeClient({
    answers: [{ body: tokens() }, { status: 204 }, { body: tokens() }, { status: 500, body: {} }],
  });
  await client.auth.verifyCode({ email: "a@example.com", code: "123456" });
  assert.equal(calls[0].headers["x-api-key"], KEY);
  assert.equal(
    calls[0].url,
    `https://eu.bookla.com/api/v1/companies/${COMPANY}/plugins/clientlogin/client/otp/verify`,
  );
  assert.equal(await client.auth.isSignedIn(), true);
  assert.equal(await client.auth.signOut(), true);
  assert.equal(calls[1].url, "https://eu.bookla.com/api/v1/client/auth/logout");
  assert.equal(calls[1].headers.Authorization, "Bearer refresh-1");
  assert.equal(calls[1].body, undefined);
  assert.equal(await client.auth.isSignedIn(), false);
  await client.auth.verifyCode({ email: "a@example.com", code: "123456" });
  assert.equal(await client.auth.signOut(), false);
  assert.equal(await client.auth.isSignedIn(), false);
});

test("signInWithOutseta sends the Outseta token with the key and stores the Bookla tokens", async () => {
  const { client, calls } = makeClient({ answers: [{ body: tokens() }] });
  await client.auth.signInWithOutseta("outseta-token");
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].url, `https://eu.bookla.com/api/v1/companies/${COMPANY}/plugins/outseta/client/auth`);
  assert.equal(calls[0].headers["x-api-key"], KEY);
  assert.equal(calls[0].headers.Authorization, undefined);
  assert.deepEqual(calls[0].body, { token: "outseta-token" });
  assert.equal((await client.auth.getTokens())?.accessToken, "access-1");
});

test("memberships: ids repeat in the query; recurring routes get snake_case bodies", async () => {
  const { client, calls } = makeClient({ answers: [{ body: [] }, { status: 204 }, { body: { url: "u" } }] });
  await client.memberships.list(["m1", "m2"]);
  assert.equal(
    calls[0].url,
    `https://eu.bookla.com/api/v1/companies/${COMPANY}/plugins/subscription/client/subscriptions?ids=m1&ids=m2`,
  );
  await client.auth.setTokens(tokens());
  await client.memberships.cancelRecurring("item-1", true);
  assert.deepEqual(calls[1].body, { company_id: COMPANY, item_id: "item-1", cancel_at_period_end: true });
  const link = await client.memberships.portalLink("item-1", "https://site.example/account");
  assert.equal(link.url, "u");
  assert.deepEqual(calls[2].body, { company_id: COMPANY, item_id: "item-1", return_url: "https://site.example/account" });
});

test("paymentReturn.verify forwards every query parameter, with no credential", async () => {
  const { client, calls } = makeClient({ answers: [{ body: { valid: true } }] });
  const result = await client.paymentReturn.verify("?booking=b1&amount=5000&ts=1713600000&sig=abc");
  assert.deepEqual(result, { valid: true });
  assert.equal(
    calls[0].url,
    `https://eu.bookla.com/api/v1/public/companies/${COMPANY}/payments/verify-signature?booking=b1&amount=5000&ts=1713600000&sig=abc`,
  );
  assert.equal(calls[0].headers["x-api-key"], undefined);
});

test("baseUrl replaces the region URL", async () => {
  const { client, calls } = makeClient({ options: { baseUrl: "http://127.0.0.1:9999/api/v1/" }, answers: [{ body: [] }] });
  await client.resources.list();
  assert.equal(calls[0].url, `http://127.0.0.1:9999/api/v1/client/companies/${COMPANY}/resources`);
});

test("the route table has a unique method and path per entry and no server-only route", () => {
  const seen = new Set();
  for (const [name, [method, path, auth]] of Object.entries(ENDPOINTS)) {
    assert.match(path, /^\//, name);
    assert.ok(["key", "token", "keyOrToken", "refresh", "none"].includes(auth), name);
    const key = `${method} ${path}`;
    assert.ok(!seen.has(key), `${key} is listed twice`);
    seen.add(key);
  }
  assert.ok(!seen.has("POST /client/auth/login"));
});

test("formatMoney uses the currency's minor unit", () => {
  assert.equal(formatMoney(1050, "EUR", "en-US"), "€10.50");
  assert.equal(formatMoney(1050, "JPY", "en-US"), "¥1,050");
  assert.equal(formatMoney(0, "USD", "en-US"), "$0.00");
});

test("formatInZone shows the company's local time", () => {
  const text = formatInZone("2026-06-16T07:00:00Z", "Europe/Riga", "en-GB", { hour: "2-digit", minute: "2-digit" });
  assert.equal(text, "10:00");
  const ny = formatInZone("2026-06-16T07:00:00Z", "America/New_York", "en-US", { hour: "numeric", minute: "2-digit" });
  assert.equal(ny, "3:00 AM");
});

test("parseDuration reads ISO 8601 durations", () => {
  assert.deepEqual(parseDuration("PT1H30M"), {
    years: 0, months: 0, weeks: 0, days: 0, hours: 1, minutes: 30, seconds: 0, totalSeconds: 5400,
  });
  assert.equal(parseDuration("P2D").totalSeconds, 172800);
  assert.equal(parseDuration("P1W").totalSeconds, 604800);
  assert.equal(parseDuration("P1M").totalSeconds, null);
  assert.throws(() => parseDuration("1 hour"), RangeError);
  assert.throws(() => parseDuration("P"), RangeError);
});

test("dayRangeInZone covers the company's calendar day, also across DST changes", () => {
  assert.deepEqual(dayRangeInZone("2026-06-16", "Europe/Riga"), {
    from: "2026-06-15T21:00:00Z",
    to: "2026-06-16T20:59:59Z",
  });
  // Riga moves to summer time on 29 March 2026: a 23-hour day.
  assert.deepEqual(dayRangeInZone("2026-03-29", "Europe/Riga"), {
    from: "2026-03-28T22:00:00Z",
    to: "2026-03-29T20:59:59Z",
  });
  // New York moves back on 1 November 2026: a 25-hour day.
  assert.deepEqual(dayRangeInZone("2026-11-01", "America/New_York"), {
    from: "2026-11-01T04:00:00Z",
    to: "2026-11-02T04:59:59Z",
  });
  assert.deepEqual(dayRangeInZone("2026-06-16", "UTC"), {
    from: "2026-06-16T00:00:00Z",
    to: "2026-06-16T23:59:59Z",
  });
  assert.throws(() => dayRangeInZone("16/06/2026", "UTC"), RangeError);
});
