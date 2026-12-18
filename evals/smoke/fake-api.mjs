#!/usr/bin/env node
// A stand-in for the Bookla client API, for running the smoke test without the demo company.
// It serves one fixed service with a few free times, and the guest booking and manage routes.
//
// It is STRICTER than the real API on purpose. The real API, sent both a key and a token, uses the
// key and treats the request as a guest; sent a key on a /public guest route, it ignores the key.
// The fake refuses both (400), so a site that sends a credential where the skills say not to
// fails offline instead of working by accident. A wrong key is refused, as the real API does.
//
// Like the real API without the business's Booking Rules plugin, it answers reschedulingAllowed
// and cancellationAllowed false by default, and the guest cancel still works.
//
//   node fake-api.mjs        listens on SMOKE_FAKE_API_PORT (default 4174)
//   SMOKE_FAKE_BOOKING_RULES=1   answer the flags as with the Booking Rules plugin on
//   SMOKE_FAKE_POLICY=confirmation   the service needs the business's confirmation: bookings stay pending
//
// GET /__fake/bookings lists the bookings it holds ({ id, startTime, status }, no tokens), so the
// smoke test can check that it left nothing uncancelled.

import { randomBytes, randomUUID } from "node:crypto";
import http from "node:http";
import { fileURLToPath } from "node:url";

export const FAKE_COMPANY_ID = "00000000-0000-4000-8000-000000000001";
export const FAKE_API_KEY = "smoke-website-key";
const SERVICE_ID = "00000000-0000-4000-8000-000000000010";
const RESOURCE_ID = "00000000-0000-4000-8000-000000000020";
const TIME_ZONE = "Europe/Riga";

/**
 * Starts the fake API.
 * @param {{ port?: number, apiKey?: string, companyId?: string, bookingRules?: boolean, policy?: "instant" | "confirmation" }} [options]
 * @returns {Promise<{ url: string, close: () => Promise<void>, requests: object[], bookings: Map<string, object> }>}
 */
export function startFakeApi({
  port = 0,
  apiKey = FAKE_API_KEY,
  companyId = FAKE_COMPANY_ID,
  bookingRules = false,
  policy = "instant",
} = {}) {
  const bookings = new Map(); // accessToken -> booking
  const requests = [];

  const service = {
    id: SERVICE_ID,
    companyID: companyId,
    name: "Smoke test massage",
    type: "fixed",
    color: "#1E88E5",
    timeZone: TIME_ZONE,
    settings: { currency: "EUR", bookingPolicy: policy, duration: "PT1H", timeInterval: "PT1H" },
    resources: [{ id: RESOURCE_ID, companyID: companyId, name: "Room 1", color: "#43A047" }],
    tickets: [],
    metaData: {},
  };

  // Free times: 07:00 and 08:00 UTC on each of the next three days.
  const slots = () => {
    const out = [];
    const today = new Date();
    for (let day = 1; day <= 3; day++) {
      for (const hour of [7, 8]) {
        const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + day, hour));
        const startTime = start.toISOString().replace(".000Z", "Z");
        const taken = [...bookings.values()].some((b) => b.startTime === startTime && b.status !== "cancelled");
        if (!taken) out.push(startTime);
      }
    }
    return out;
  };

  const localDate = (iso) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(
      new Date(iso),
    );

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const send = (status, body) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Expose-Headers": "Retry-After",
      });
      res.end(body === undefined ? "" : JSON.stringify(body));
    };
    const fail = (status, code, message) => send(status, { code, message });

    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "x-api-key, authorization, content-type, accept",
        "Access-Control-Max-Age": "600",
      });
      res.end();
      return;
    }
    if (url.pathname === "/health") return send(200, { ok: true });
    if (req.method === "GET" && url.pathname === "/__fake/bookings") {
      return send(200, [...bookings.values()].map(({ id, startTime, status }) => ({ id, startTime, status })));
    }

    let body;
    if (req.method !== "GET") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const text = Buffer.concat(chunks).toString("utf8");
      try {
        body = text ? JSON.parse(text) : undefined;
      } catch {
        return fail(400, "invalid_json", "The body is not JSON");
      }
    }
    const key = req.headers["x-api-key"];
    const bearer = req.headers.authorization;
    requests.push({ method: req.method, path: url.pathname, key: Boolean(key), bearer: Boolean(bearer) });

    if (key && bearer) return fail(400, "two_credentials", "Send either x-api-key or Authorization, not both");
    const needKey = () => {
      if (bearer) return fail(401, "unauthorized", "This route takes the website key"), false;
      if (key !== apiKey) return fail(401, "unauthorized", "Unknown API key"), false;
      return true;
    };
    const noCredential = () => {
      if (key || bearer) return fail(400, "unexpected_credential", "Guest manage routes take no credential"), false;
      return true;
    };

    const p = url.pathname.replace(/^\/api\/v1/, "");
    let m;
    if (req.method === "GET" && (m = /^\/client\/companies\/([^/]+)\/services$/.exec(p))) {
      if (!needKey()) return;
      if (m[1] !== companyId) return fail(403, "client_key_company_mismatch", "Another company");
      return send(200, [service]);
    }
    if (req.method === "POST" && (m = /^\/client\/companies\/([^/]+)\/services\/([^/]+)\/(dates|times)$/.exec(p))) {
      if (!needKey()) return;
      if (m[1] !== companyId || m[2] !== SERVICE_ID) return fail(404, "service_not_found", "Service not found");
      if (!body?.from || !body?.to) return fail(400, "invalid_request", "from and to are required");
      const inWindow = slots().filter((s) => s >= body.from && s <= body.to);
      if (m[3] === "dates") {
        return send(200, { timeZone: TIME_ZONE, dates: { [RESOURCE_ID]: [...new Set(inWindow.map(localDate))] } });
      }
      // The real API answers some empty windows with 404 instead of an empty map.
      if (!inWindow.length) return fail(404, "no_record_found", "No available times found");
      return send(200, {
        timeZone: TIME_ZONE,
        times: {
          [RESOURCE_ID]: inWindow.map((startTime) => ({
            startTime,
            duration: "PT1H",
            price: { amount: 4000, currency: "EUR" },
          })),
        },
      });
    }
    if (req.method === "POST" && p === "/client/bookings") {
      if (!needKey()) return;
      const { companyID, serviceID, resourceID, startTime, spots, client } = body ?? {};
      if (companyID !== companyId || serviceID !== SERVICE_ID || resourceID !== RESOURCE_ID || spots !== 1) {
        return fail(400, "invalid_request", "companyID, serviceID, resourceID and spots 1 are required");
      }
      if (!client?.email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(client.email)) {
        return fail(400, "client_data_is_required", "Client data is required");
      }
      if (!slots().includes(startTime)) return fail(409, "no_times_available", "No time available");
      const accessToken = randomBytes(32).toString("base64url");
      const booking = {
        id: randomUUID(),
        companyID: companyId,
        serviceID,
        resourceID,
        startTime,
        endTime: new Date(Date.parse(startTime) + 3600_000).toISOString().replace(".000Z", "Z"),
        duration: "PT1H",
        type: "fixed",
        spots: 1,
        price: 4000,
        currency: "EUR",
        status: policy === "instant" ? "confirmed" : "pending",
        bookingPolicy: policy,
        accessToken,
        metaData: body.metaData ?? {},
        createdAt: new Date().toISOString(),
      };
      bookings.set(accessToken, booking);
      return send(200, booking);
    }
    if ((m = /^\/public\/companies\/([^/]+)\/bookings\/access\/([^/]+)(\/cancel)?$/.exec(p))) {
      if (!noCredential()) return;
      const booking = m[1] === companyId ? bookings.get(decodeURIComponent(m[2])) : undefined;
      if (!booking) return fail(500, "internal_error", "Internal server error");
      if (req.method === "GET" && !m[3]) {
        // The flags come from the Booking Rules plugin, for future confirmed bookings only.
        const open = bookingRules && Date.parse(booking.startTime) > Date.now() && booking.status === "confirmed";
        const { accessToken: _token, ...shown } = booking;
        return send(200, {
          ...shown,
          reschedulingAllowed: open,
          cancellationAllowed: open,
          cancellationRefundPercentage: open ? 100 : 0,
          service: { id: service.id, name: service.name, type: service.type, timeZone: TIME_ZONE, tickets: [] },
          resource: service.resources[0],
          contactDetails: { email: "hello@example.com" },
          pluginData: {},
        });
      }
      if (req.method === "POST" && m[3]) {
        if (booking.status === "cancelled") return fail(409, "booking_already_cancelled", "Booking already cancelled");
        booking.status = "cancelled";
        if (body?.metaData) booking.metaData = { ...booking.metaData, ...body.metaData };
        return send(200, { id: booking.id, status: booking.status, price: booking.price, currency: booking.currency });
      }
    }
    return fail(404, "not_found", `No fake route for ${req.method} ${url.pathname}`);
  });

  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      const { port: actual } = server.address();
      resolve({
        url: `http://127.0.0.1:${actual}/api/v1`,
        requests,
        bookings,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.SMOKE_FAKE_API_PORT ?? 4174);
  const api = await startFakeApi({
    port,
    apiKey: process.env.BOOKLA_DEMO_API_KEY || FAKE_API_KEY,
    companyId: process.env.BOOKLA_DEMO_COMPANY_ID || FAKE_COMPANY_ID,
    bookingRules: process.env.SMOKE_FAKE_BOOKING_RULES === "1",
    policy: process.env.SMOKE_FAKE_POLICY === "confirmation" ? "confirmation" : "instant",
  });
  console.log(`fake Bookla API at ${api.url}`);
}
