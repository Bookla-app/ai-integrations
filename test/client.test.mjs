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
    if (typeof next === "function") next = await next(req);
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

test("the version constant is a semver (the build checks it against the header and the manifest)", () => {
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

// Every route, with the credential the platform route really takes (from its middleware chain), not
// read from ENDPOINTS: "key" website key alone, "bearer" access token alone, "refresh" refresh token
// alone, "none" nothing, "throws" not_signed_in before any request.
const ROUTES = [
  ["services.list", (c) => c.services.list(), "key", "key"],
  ["services.get", (c) => c.services.get("s"), "key", "key"],
  ["services.times", (c) => c.services.times("s", { from: "a", to: "b" }), "key", "key"],
  ["services.dates", (c) => c.services.dates("s", { from: "a", to: "b" }), "key", "key"],
  ["resources.list", (c) => c.resources.list(), "key", "key"],
  ["resources.get", (c) => c.resources.get("r"), "key", "key"],
  ["bookings.create", (c) => c.bookings.create({ serviceID: "s", resourceID: "r", startTime: "t", spots: 1 }), "key", "bearer"],
  ["bookings.createBulk", (c) => c.bookings.createBulk([{ serviceID: "s", resourceID: "r", startTime: "t", spots: 1 }]), "key", "bearer"],
  ["bookings.list", (c) => c.bookings.list(), "throws", "bearer"],
  ["bookings.get", (c) => c.bookings.get("b"), "throws", "bearer"],
  ["bookings.cancel", (c) => c.bookings.cancel("b"), "throws", "bearer"],
  ["bookings.reschedule", (c) => c.bookings.reschedule("b", { startTime: "t" }), "throws", "bearer"],
  ["guestBooking.get", (c) => c.guestBooking.get("tok"), "none", "none"],
  ["guestBooking.times", (c) => c.guestBooking.times("tok", { from: "a", to: "b" }), "none", "none"],
  ["guestBooking.dates", (c) => c.guestBooking.dates("tok", { from: "a", to: "b" }), "none", "none"],
  ["guestBooking.reschedule", (c) => c.guestBooking.reschedule("tok", "t"), "none", "none"],
  ["guestBooking.cancel", (c) => c.guestBooking.cancel("tok"), "none", "none"],
  ["codes.validate", (c) => c.codes.validate("CODE", { serviceID: "s", resourceID: "r", startTime: "t", spots: 1 }), "key", "bearer"],
  ["codes.validatePromoCode", (c) => c.codes.validatePromoCode({ code: "CODE", bookingAmount: 4000, currency: "EUR", bookingDate: "2026-06-16T07:00:00Z" }), "key", "key"],
  ["addons.forService", (c) => c.addons.forService("s"), "key", "key"],
  ["addons.validate", (c) => c.addons.validate("s", { items: [] }), "key", "key"],
  ["addons.forMembership", (c) => c.addons.forMembership("m"), "key", "key"],
  ["auth.requestCode", (c) => c.auth.requestCode("a@example.com"), "key", "key"],
  ["auth.verifyCode", (c) => c.auth.verifyCode({ email: "a@example.com", code: "123456" }), "key", "key"],
  ["auth.signInWithOutseta", (c) => c.auth.signInWithOutseta("o"), "key", "key"],
  ["auth.refresh", (c) => c.auth.refresh(), "skip", "refresh"],
  ["auth.signOut", (c) => c.auth.signOut(), "skip", "refresh"],
  ["account.profile", (c) => c.account.profile(), "throws", "bearer"],
  ["account.payments", (c) => c.account.payments(), "throws", "bearer"],
  ["account.payment", (c) => c.account.payment("t"), "throws", "bearer"],
  ["account.refunds", (c) => c.account.refunds(), "throws", "bearer"],
  ["account.refund", (c) => c.account.refund("i"), "throws", "bearer"],
  ["memberships.list", (c) => c.memberships.list(), "key", "key"],
  ["memberships.purchase", (c) => c.memberships.purchase({ items: [{ subscriptionID: "m", quantity: 1 }] }), "key", "bearer"],
  ["memberships.validatePurchaseCode", (c) => c.memberships.validatePurchaseCode({ items: [{ subscriptionID: "m", quantity: 1 }], code: "C" }), "key", "bearer"],
  ["memberships.myPurchases", (c) => c.memberships.myPurchases(), "throws", "bearer"],
  ["memberships.myPurchase", (c) => c.memberships.myPurchase("i"), "throws", "bearer"],
  ["memberships.renew", (c) => c.memberships.renew({ itemIDs: ["i"] }), "throws", "bearer"],
  ["memberships.cart", (c) => c.memberships.cart(), "throws", "bearer"],
  ["memberships.addToCart", (c) => c.memberships.addToCart([{ subscriptionID: "m", quantity: 1 }]), "throws", "bearer"],
  ["memberships.removeFromCart", (c) => c.memberships.removeFromCart("i"), "throws", "bearer"],
  ["memberships.checkout", (c) => c.memberships.checkout(), "throws", "bearer"],
  ["memberships.validateCartCode", (c) => c.memberships.validateCartCode("C"), "throws", "bearer"],
  ["memberships.cancelRecurring", (c) => c.memberships.cancelRecurring("i", true), "throws", "bearer"],
  ["memberships.portalLink", (c) => c.memberships.portalLink("i", "https://example.com/"), "throws", "bearer"],
  ["giftCards.list", (c) => c.giftCards.list(), "key", "key"],
  ["giftCards.purchase", (c) => c.giftCards.purchase({ giftCardID: "g" }), "key", "bearer"],
  ["giftCards.myPurchases", (c) => c.giftCards.myPurchases(), "throws", "bearer"],
  ["giftCards.myPurchase", (c) => c.giftCards.myPurchase("i"), "throws", "bearer"],
  ["paymentReturn.verify", (c) => c.paymentReturn.verify({ ts: "1", sig: "x" }), "none", "none"],
];

function credentialOf(req) {
  const key = req.headers["x-api-key"];
  const auth = req.headers.Authorization;
  if (key && auth) return "both";
  if (key) return key === KEY ? "key" : "wrong key";
  if (auth === "Bearer access-1") return "bearer";
  if (auth === "Bearer refresh-1") return "refresh";
  return auth ? `other bearer ${auth}` : "none";
}

test("every route sends the credential the platform route takes, signed out and signed in", async () => {
  assert.deepEqual(ROUTES.map(([name]) => name).sort(), Object.keys(ENDPOINTS).sort(), "the table must list every route");
  for (const signedIn of [false, true]) {
    for (const [name, run, out, inn] of ROUTES) {
      const expected = signedIn ? inn : out;
      if (expected === "skip") continue;
      const answer = name.startsWith("auth.") && name !== "auth.requestCode" && name !== "auth.signOut" ? { body: tokens() } : { body: {} };
      const { client, calls } = makeClient({ answers: [name === "auth.signOut" ? { status: 204 } : answer] });
      if (signedIn) await client.auth.setTokens(tokens());
      if (expected === "throws") {
        await assert.rejects(run(client), (err) => err.code === "not_signed_in", `${name} signed out`);
        assert.equal(calls.length, 0, `${name}: no request without a sign-in`);
        continue;
      }
      await run(client);
      assert.equal(calls.length, 1, `${name}: one request`);
      assert.equal(credentialOf(calls[0]), expected, `${name} ${signedIn ? "signed in" : "signed out"}`);
      const [method] = ENDPOINTS[name];
      assert.equal(calls[0].method, method, `${name} method`);
    }
  }
});

test("bodies scoped by company carry companyID: create, every bulk item, codes.validate", async () => {
  const { client, calls } = makeClient({ answers: [{ body: {} }, { body: {} }, { body: {} }] });
  const request = { serviceID: "s", resourceID: "r", startTime: "t", spots: 1 };
  await client.bookings.create(request);
  await client.bookings.createBulk([request, { ...request, startTime: "t2" }]);
  await client.codes.validate("SUMMER", request);
  assert.equal(calls[0].body.companyID, COMPANY);
  assert.equal(calls[1].body.bookings.length, 2);
  for (const item of calls[1].body.bookings) assert.equal(item.companyID, COMPANY);
  assert.equal(calls[2].body.companyID, COMPANY);
  assert.equal(calls[2].url, "https://eu.bookla.com/api/v1/client/codes/SUMMER/validate");
});

test("guest reschedule and cancel send the bodies the platform reads", async () => {
  const { client, calls } = makeClient({ answers: [{ body: {} }, { body: {} }, { body: {} }] });
  await client.guestBooking.reschedule("tok", "2026-12-20T09:00:00Z");
  await client.guestBooking.cancel("tok", { cancellationReason: "Ill" });
  await client.guestBooking.cancel("tok");
  assert.deepEqual(calls[0].body, { startTime: "2026-12-20T09:00:00Z" });
  assert.deepEqual(calls[1].body, { metaData: { cancellationReason: "Ill" } });
  assert.deepEqual(calls[2].body, {});
});

for (const [name, answer] of [
  ["an HTML page", { raw: "<!doctype html><html><body>Not Bookla</body></html>", headers: { "Content-Type": "text/html" } }],
  ["an empty object", { body: {} }],
  ["a pair without the refresh token", { body: { accessToken: "access-2" } }],
]) {
  test(`a refresh answering 200 with ${name} throws invalid_response and keeps the stored pair`, async () => {
    const { client, calls } = makeClient({ answers: [{ status: 401, body: {} }, answer] });
    const stored = tokens();
    await client.auth.setTokens(stored);
    await assert.rejects(
      client.account.profile(),
      (err) => err instanceof BooklaError && err.code === "invalid_response" && err.status === 200,
    );
    assert.deepEqual(await client.auth.getTokens(), stored);
    assert.equal(calls.length, 2, "no call is sent with a broken credential");
  });

  test(`a refresh before expiry answering 200 with ${name}: the access token is used while it still works`, async () => {
    const { client, calls } = makeClient({ answers: [answer, { body: { id: "p" } }] });
    await client.auth.setTokens(tokens({ expiresAt: new Date(Date.now() + 5_000).toISOString() }));
    assert.deepEqual(await client.account.profile(), { id: "p" });
    assert.equal(calls[1].headers.Authorization, "Bearer access-1");
    assert.equal((await client.auth.getTokens())?.refreshToken, "refresh-1");
  });

  test(`signing in when Bookla answers 200 with ${name} throws invalid_response and stores nothing`, async () => {
    for (const signIn of [
      (c) => c.auth.verifyCode({ email: "a@example.com", code: "123456" }),
      (c) => c.auth.signInWithOutseta("outseta-token"),
    ]) {
      const { client } = makeClient({ answers: [answer] });
      await assert.rejects(signIn(client), (err) => err instanceof BooklaError && err.code === "invalid_response");
      assert.equal(await client.auth.getTokens(), null);
      assert.equal(await client.auth.isSignedIn(), false);
    }
  });
}

test("a 5xx on refresh after a 401 throws that failure, not a 401, and keeps the tokens", async () => {
  const { client } = makeClient({ answers: [{ status: 401, body: {} }, { status: 503, body: { code: "unavailable" } }] });
  await client.auth.setTokens(tokens());
  await assert.rejects(client.account.profile(), (err) => err instanceof BooklaError && err.status === 503);
  assert.equal((await client.auth.getTokens())?.refreshToken, "refresh-1");
  assert.equal(await client.auth.isSignedIn(), true);
});

test("a 5xx on the refresh before expiry: the access token is used while it still works", async () => {
  const { client, calls } = makeClient({ answers: [{ status: 500, body: {} }, { body: { id: "p" } }] });
  await client.auth.setTokens(tokens({ expiresAt: new Date(Date.now() + 5_000).toISOString() }));
  assert.deepEqual(await client.account.profile(), { id: "p" });
  assert.equal(calls[1].headers.Authorization, "Bearer access-1");
  assert.equal((await client.auth.getTokens())?.refreshToken, "refresh-1");
});

test("a 5xx on the refresh of a token that has run out throws that failure and keeps the tokens", async () => {
  const { client, calls } = makeClient({ answers: [{ status: 502, body: {} }] });
  await client.auth.setTokens(tokens({ expiresAt: new Date(Date.now() - 1000).toISOString() }));
  await assert.rejects(client.account.profile(), (err) => err instanceof BooklaError && err.status === 502);
  assert.equal(calls.length, 1);
  assert.equal((await client.auth.getTokens())?.refreshToken, "refresh-1");
});

/**
 * A server that rotates refresh tokens: a refresh ends the old pair and issues the next one; a
 * logout ends the pair it names. `hold(kind)` makes the next request of that kind wait for the
 * returned release function: a refresh is processed at once and only its answer waits, a logout
 * waits before it is processed.
 */
function rotatingServer() {
  let issued = 1;
  const live = new Set(["refresh-1"]);
  const gates = {};
  const hold = (kind) => {
    let release;
    gates[kind] = new Promise((resolve) => (release = resolve));
    return () => release();
  };
  const take = (kind) => {
    const gate = gates[kind];
    delete gates[kind];
    return gate;
  };
  const handler = async (req) => {
    const bearer = String(req.headers.Authorization ?? "").replace(/^Bearer /, "");
    if (req.url.endsWith("/client/auth/refresh")) {
      const gate = take("refresh");
      let answer = { status: 401, body: {} };
      if (live.delete(bearer)) {
        issued++;
        live.add(`refresh-${issued}`);
        answer = { body: tokens({ accessToken: `access-${issued}`, refreshToken: `refresh-${issued}` }) };
      }
      if (gate) await gate;
      return answer;
    }
    if (req.url.endsWith("/client/auth/logout")) {
      const gate = take("logout");
      if (gate) await gate;
      return live.delete(bearer) ? { status: 204 } : { status: 401, body: {} };
    }
    return { body: {} };
  };
  return { handler, live, hold };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

test("signing out while a refresh is in flight ends the newest pair", async () => {
  const server = rotatingServer();
  const { client, calls } = makeClient({ answers: Array(10).fill(server.handler) });
  await client.auth.setTokens(tokens());
  const release = server.hold("refresh");
  const refreshed = client.auth.refresh(); // the server turns refresh-1 into refresh-2; the answer waits
  const signedOut = client.auth.signOut();
  await settle();
  release();
  await refreshed;
  assert.equal(await signedOut, true);
  const logouts = calls.filter((c) => c.url.endsWith("/client/auth/logout"));
  assert.deepEqual(logouts.map((c) => c.headers.Authorization), ["Bearer refresh-2"]);
  assert.equal(server.live.size, 0, "no pair is left alive on the server");
  assert.equal(await client.auth.getTokens(), null);
});

test("another tab signing out while this tab refreshes: the new pair is ended, not stored", async () => {
  const server = rotatingServer();
  let stored = tokens();
  const store = { getTokens: () => stored, setTokens: (t) => { stored = t; } };
  const tabA = makeClient({ answers: Array(10).fill(server.handler), options: store });
  const tabB = makeClient({ answers: Array(10).fill(server.handler), options: store });
  const release = server.hold("refresh");
  const refreshed = tabB.client.auth.refresh(); // refresh-1 → refresh-2 on the server; the answer waits
  await settle();
  await tabA.client.auth.signOut(); // ends refresh-1, already gone: 401; the store is cleared
  release();
  assert.equal(await refreshed, null);
  assert.equal(stored, null, "the shared store stays signed out");
  assert.equal(server.live.size, 0, "the pair tab B got was ended");
});

test("a refresh that lands while signing out ends its new pair", async () => {
  const server = rotatingServer();
  const { client } = makeClient({ answers: Array(10).fill(server.handler) });
  await client.auth.setTokens(tokens());
  const release = server.hold("logout");
  const signedOut = client.auth.signOut(); // logout(refresh-1) waits at the server
  await settle();
  assert.equal(await client.auth.refresh(), null); // refresh-1 → refresh-2, which is ended at once
  release();
  await signedOut;
  assert.equal(server.live.size, 0);
  assert.equal(await client.auth.getTokens(), null);
});

test("a 401 that lands after another call refreshed retries with the stored pair, without a second refresh", async () => {
  // The platform ends the old pair when it issues a new one, so a second refresh would kill the first.
  // access-1 has run out on the server; refresh-1 is still good.
  let current = { access: "expired", refresh: "refresh-1" };
  let refreshes = 0;
  let release;
  const refundsDone = new Promise((resolve) => (release = resolve));
  const handler = async (req) => {
    if (req.url.endsWith("/client/auth/refresh")) {
      if (req.headers.Authorization !== `Bearer ${current.refresh}`) return { status: 401, body: {} };
      refreshes++;
      current = { access: `access-${refreshes + 1}`, refresh: `refresh-${refreshes + 1}` };
      return { body: tokens({ accessToken: current.access, refreshToken: current.refresh }) };
    }
    if (req.url.endsWith("/client/payments") && req.headers.Authorization === "Bearer access-1") await refundsDone;
    return req.headers.Authorization === `Bearer ${current.access}` ? { body: {} } : { status: 401, body: {} };
  };
  const { client, calls } = makeClient({ answers: Array(10).fill(handler) });
  await client.auth.setTokens(tokens());
  const payments = client.account.payments(); // sent with access-1; its 401 is held back
  await client.account.refunds(); // 401, refresh to pair 2, retry
  release();
  await payments; // its 401 arrives now: retry with the stored pair 2
  assert.equal(refreshes, 1);
  assert.equal(calls.filter((c) => c.url.endsWith("/client/auth/refresh")).length, 1);
  assert.equal((await client.auth.getTokens())?.accessToken, "access-2");
});

test("two clients sharing one store: the refused refresh returns the other's new pair, not a sign-out", async () => {
  let stored = tokens();
  const store = { getTokens: () => stored, setTokens: (t) => { stored = t; } };
  let issued = 1;
  let valid = "refresh-1";
  let release;
  const aDone = new Promise((resolve) => (release = resolve));
  const handler = (held) => async (req) => {
    if (held) await aDone;
    if (req.headers.Authorization !== `Bearer ${valid}`) return { status: 401, body: {} };
    issued++;
    valid = `refresh-${issued}`;
    return { body: tokens({ accessToken: `access-${issued}`, refreshToken: valid }) };
  };
  const a = makeClient({ answers: [handler(false)], options: store });
  const b = makeClient({ answers: [handler(true)], options: store });
  const bRefresh = b.client.auth.refresh(); // tab B sends refresh-1; its answer is held back
  await a.client.auth.refresh(); // tab A turns refresh-1 into refresh-2
  release();
  const result = await bRefresh; // B's refresh-1 is refused now
  assert.equal(result?.refreshToken, "refresh-2", "B gets the pair A stored");
  assert.equal(stored?.refreshToken, "refresh-2", "the shared store is not cleared");
  assert.equal(b.calls[0].headers.Authorization, "Bearer refresh-1");
});

test("paymentReturn.verify keeps the first value of a repeated parameter, as the server reads it", async () => {
  const { client, calls } = makeClient({ answers: [{ body: { valid: true } }] });
  await client.paymentReturn.verify("?txID=1&txID=2&ts=1&sig=x");
  assert.match(calls[0].url, /[?&]txID=1(&|$)/);
  assert.doesNotMatch(calls[0].url, /txID=2/);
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

test("formatMoney reads every amount as hundredths of the currency unit, JPY included", () => {
  assert.equal(formatMoney(1050, "EUR", "en-US"), "€10.50");
  assert.equal(formatMoney(105000, "JPY", "en-US"), "¥1,050");
  const bhd = new Intl.NumberFormat("en-US", { style: "currency", currency: "BHD" }).format(10.5);
  assert.equal(formatMoney(1050, "BHD", "en-US"), bhd);
  assert.match(bhd, /10\.500/);
  assert.equal(formatMoney(0, "USD", "en-US"), "$0.00");
  assert.equal(formatMoney(1050, undefined, "en-US"), "10.50");
  assert.equal(formatMoney(1050, "", "en-US"), "10.50");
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
