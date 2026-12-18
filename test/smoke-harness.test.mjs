// Tests of the smoke harness's Node parts: the live client script against the fake API, and the
// fake API's own rules (so the browser smoke test can trust it to refuse what the real API refuses).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { FAKE_API_KEY, FAKE_COMPANY_ID, startFakeApi } from "../evals/smoke/fake-api.mjs";
import { bookAndCancel } from "../evals/smoke/live-client.mjs";
import { smokeEnv } from "../evals/smoke/smoke-env.mjs";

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
  assert.match(lines.join("\n"), /services: 1[\s\S]*booked [\s\S]*cancelled/);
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
