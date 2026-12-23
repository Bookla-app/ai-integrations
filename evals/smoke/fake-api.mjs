#!/usr/bin/env node
// A stand-in for the Bookla client API, for running the smoke test without the demo company.
// It serves one service of each type, a prepayment service with a fake checkout page, a promo
// code, and the guest booking and manage routes.
//
// It is STRICTER than the real API on purpose. The real API, sent both a key and a token, uses the
// key and treats the request as a guest; sent a key on a /public guest route, it ignores the key.
// The fake refuses both (400), so a site that sends a credential where the skills say not to
// fails offline instead of working by accident. A wrong key is refused, as the real API does.
// For a `days` service it answers a stay only for a window of whole days from the check-in day's
// start in the company's zone, the window the skills prescribe. It also refuses booking requests
// the real API accepts but the skills forbid: `spots` other than the tickets' total, a missing
// `spots`, `spots` other than 1 for `flexible` and `days`, and an email that is not an address.
//
// Like the real API, it reads lengths as any ISO 8601 duration and answers them in its own form
// (`PT120M` comes back as `PT2H`), answers a stay's booking with the merchant's check-in and
// check-out times applied (2 nights at 15:00 and 11:00 is `P1DT20H`), lists a `days` service's
// dates as UTC days, past ones included, answers a code that cannot be used with price 0, prices
// only the times (a flexible length no price rule covers still lists its dates; its times answer
// 409), and answers a dates or times request without its `spots`, `duration` or `tickets` with
// 500. One place of each group class is already booked, as on a real calendar. As a business
// with a ticket-volume discount does, it gives 10% off three or more tickets.
//
// Like the real API without the business's Booking Rules plugin, it answers reschedulingAllowed
// and cancellationAllowed false by default, and the guest cancel still works. With the rules on,
// a future confirmed booking may be moved and cancelled with `refundPercent` back (100 by default).
//
// Customer sign-in, as with the Client Login plugin on: an emailed 6-digit code (no email is sent;
// GET /__fake/sign-in-code?email= gives the test the code), the token pair, refresh and sign-out,
// and the signed-in routes: my bookings, one booking, cancel, profile, payments and refunds. Like
// the real API, guest checkout matches a customer's email exactly, and sign-in picks the oldest
// customer whose email matches ignoring case: a guest booking is the signed-in customer's when its
// email was written as on their first record. The customer routes take only the access token: the
// key alone is a 401. Like the real API, the customer's bookings carry their `accessToken`, whose
// manage view has the flags; the customer's reschedule answers 403 when the rules do not allow it.
// It is stricter than the real move, which does not check that the new time is free: the fake
// answers 409, so a site that sends a time it did not fetch fails offline.
//
// Payments and refunds: a paid prepayment booking has a payment; cancelling it, by the customer or
// the guest link, refunds price × refundPercent / 100 rounded down, as the real API does, when the
// rules allow the cancel. The manage view of a cancelled paid booking has its `refund`.
//
//   node fake-api.mjs        listens on SMOKE_FAKE_API_PORT (default 4174)
//   SMOKE_FAKE_BOOKING_RULES=1   answer the flags as with the Booking Rules plugin on
//   SMOKE_FAKE_POLICY=confirmation   the fixed service needs the business's confirmation: bookings stay pending
//   SMOKE_FAKE_RETURN_URL        where the fake checkout sends the customer back after paying, with
//                                ?result=success (default http://127.0.0.1:4173/success.html)
//   SMOKE_FAKE_FAILED_URL        after a declined payment (default: the return URL with ?result=failed)
//   SMOKE_FAKE_CANCEL_URL        after leaving the payment page (default: the return URL with ?result=cancelled)
//   SMOKE_FAKE_CLIENT_LOGIN=0    the Client Login plugin is off: sign-in answers 403 plugin_not_enabled
//
// GET /__fake/bookings lists the bookings it holds ({ id, startTime, status }, no tokens), so the
// smoke test can check that it left nothing uncancelled. POST /__fake/bookings/{id}/expire makes a
// pending booking failed, as the real API does when its payment deadline passes, and
// POST /__fake/bookings/{id}/paid pays a pending one at once.
//
// POST /__fake/settings changes the rules for the next requests: { bookingRules, refundPercent,
// resendAfter, throttleNext }. A field left out goes back to its start value, so {} resets them.
// resendAfter is the seconds between two codes for one email (60 by default, as the real limit);
// throttleNext: N answers the next sign-in request 429 with Retry-After: N.

import { randomBytes, randomUUID } from "node:crypto";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { parseDuration } from "../../shared/assets/bookla-client.js";

export const FAKE_COMPANY_ID = "00000000-0000-4000-8000-000000000001";
export const FAKE_API_KEY = "smoke-website-key";
/** The code the fake accepts: 10% off any booking. Codes are case-sensitive, as promo codes are. */
export const FAKE_CODE = "SMOKE10";
const RESOURCE_ID = "00000000-0000-4000-8000-000000000020";
const TIME_ZONE = "Europe/Riga";
const ADULT = "00000000-0000-4000-8000-000000000031";
const CHILD = "00000000-0000-4000-8000-000000000032";
const HOUR = 3600_000;
const DAY = 24 * HOUR;

/** The services, by smoke-test case. Prices are hundredths of a euro. */
export const FAKE_SERVICES = {
  fixed: { id: "00000000-0000-4000-8000-000000000010", name: "Smoke test massage", type: "fixed", duration: "PT1H", price: 4000 },
  prepayment: { id: "00000000-0000-4000-8000-000000000011", name: "Smoke test paid massage", type: "fixed", duration: "PT1H", price: 4000, policy: "prepayment" },
  flexible: { id: "00000000-0000-4000-8000-000000000012", name: "Smoke test kayak", type: "flexible", duration: "PT1H", prices: { PT1H: 3000, PT2H: 5000 } },
  // One place of each class is booked by someone else, so the places left (4) differ from the capacity (5).
  group: { id: "00000000-0000-4000-8000-000000000013", name: "Smoke test yoga class", type: "group", duration: "PT1H", price: 1500, places: 5, held: 1 },
  ticket: { id: "00000000-0000-4000-8000-000000000014", name: "Smoke test boat tour", type: "ticket", duration: "PT2H", ticketPrices: { [ADULT]: 2000, [CHILD]: 1000 }, places: 10 },
  days: { id: "00000000-0000-4000-8000-000000000015", name: "Smoke test cabin", type: "days", duration: "P1D", price: 8000 },
};

const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
/** The UTC offset of the company's zone at a moment, in ms. */
const offsetAt = (ms) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" })
      .formatToParts(new Date(ms))
      .map((part) => [part.type, Number(part.value)]),
  );
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - Math.floor(ms / 1000) * 1000;
};
/** Whether a moment is midnight in the company's zone. */
const isLocalMidnight = (ms) => (ms + offsetAt(ms)) % DAY === 0;
/** Milliseconds of an ISO 8601 duration, or NaN when it is not one (or counts years or months). */
const msOf = (duration) => {
  try {
    const seconds = parseDuration(String(duration ?? "")).totalSeconds;
    return seconds === null ? NaN : seconds * 1000;
  } catch {
    return NaN;
  }
};
/** A duration as the real API writes it: days, then hours, minutes and seconds (P1DT20H, PT2H). */
const isoDuration = (ms) => {
  let s = Math.round(ms / 1000);
  const take = (size) => {
    const n = Math.floor(s / size);
    s -= n * size;
    return n;
  };
  const [d, h, m] = [take(86400), take(3600), take(60)];
  const time = `${h ? `${h}H` : ""}${m ? `${m}M` : ""}${s ? `${s}S` : ""}`;
  const out = `P${d ? `${d}D` : ""}${time ? `T${time}` : ""}`;
  return out === "P" ? "PT0S" : out;
};
/** Ticket-volume discount: 10% off the total from this many tickets. */
const VOLUME_TICKETS = 3;

/**
 * Starts the fake API.
 * @param {{ port?: number, apiKey?: string, companyId?: string, bookingRules?: boolean, refundPercent?: number, resendAfter?: number, policy?: "instant" | "confirmation", returnUrl?: string, failedUrl?: string, cancelUrl?: string, clientLogin?: boolean }} [options]
 * @returns {Promise<{ url: string, close: () => Promise<void>, requests: object[], bookings: Map<string, object> }>}
 */
export function startFakeApi({
  port = 0,
  apiKey = FAKE_API_KEY,
  companyId = FAKE_COMPANY_ID,
  bookingRules = false,
  refundPercent = 100,
  resendAfter = 60,
  policy = "instant",
  returnUrl = "http://127.0.0.1:4173/success.html",
  failedUrl,
  cancelUrl,
  clientLogin = true,
} = {}) {
  const bookings = new Map(); // accessToken -> booking
  const initial = { bookingRules, refundPercent, resendAfter, throttleNext: 0 };
  /** The rules now: the start values, changed by POST /__fake/settings. */
  let rules = { ...initial };
  const transactions = []; // payments of paid bookings: { id, itemID, ownerID, amount, ... }
  const refunds = []; // { id, transactionID, itemID, amount, ... }
  const clients = []; // the business's customer records, oldest first: { id, email, firstName, lastName, createdAt }
  const codes = new Map(); // normalised email -> { code, expiresAt, sentAt, tries }
  const sessions = new Map(); // access token -> customer ID
  const refreshes = new Map(); // refresh token -> access token
  /** An email as sign-in compares it: no spaces around it, lower case. */
  const normal = (email) => String(email).trim().toLowerCase();
  const addClient = (email, names = {}) => {
    const client = { id: randomUUID(), email, firstName: names.firstName ?? "", lastName: names.lastName ?? "", createdAt: new Date().toISOString() };
    clients.push(client);
    return client;
  };
  /**
   * Guest checkout's customer: the record with exactly this email, or a new one. Like the real
   * guest login, it does not ignore case: "Jane@Example.com" after "jane@example.com" is a second record.
   */
  const guestClient = (email, names) => clients.find((c) => c.email === email) ?? addClient(email, names);
  /**
   * Sign-in's customer: the oldest record whose email matches ignoring case and spaces, as the real
   * Client Login picks; a new record, with the normalised email, when there is none.
   */
  const signInClient = (email, names) => clients.find((c) => normal(c.email) === normal(email)) ?? addClient(normal(email), names);
  const clientById = (id) => clients.find((c) => c.id === id);
  const newPair = (clientId) => {
    const accessToken = randomBytes(32).toString("base64url");
    const refreshToken = randomBytes(32).toString("base64url");
    sessions.set(accessToken, clientId);
    refreshes.set(refreshToken, accessToken);
    return { accessToken, refreshToken, expiresIn: 86400, expiresAt: iso(Date.now() + 86400_000) };
  };
  const requests = [];
  const policyOf = (def) => def.policy ?? (def.id === FAKE_SERVICES.fixed.id ? policy : "instant");
  /** Confirms a paid booking, recording its payment as the provider's success does. */
  const confirmPaid = (b) => {
    b.status = "confirmed";
    delete b.confirmAt;
    const id = randomUUID();
    Object.defineProperty(b, "transactionID", { value: id, enumerable: false, writable: true });
    const def = defById(b.serviceID);
    transactions.push({
      id,
      itemID: b.id,
      itemIDs: [b.id],
      itemType: "booking",
      pluginNamespace: "",
      providerType: "stripe",
      purchaseName: def?.name ?? "Booking",
      amount: b.price,
      currency: b.currency,
      taxRate: 21,
      taxInclusive: true,
      status: "paid_successfully",
      createdAt: new Date().toISOString(),
      ownerID: b.ownerID,
    });
  };
  /** A pending paid booking whose provider has answered by now is confirmed. */
  const settle = (b) => {
    if (b.confirmAt && Date.now() >= b.confirmAt && b.status === "pending") confirmPaid(b);
    return b;
  };
  /** Whether the business's rules let this booking be moved or cancelled with money back now. */
  const open = (b) => rules.bookingRules && Date.parse(b.startTime) > Date.now() && b.status === "confirmed";
  /** Cancels a booking, refunding a paid one as the real API does: price × percentage / 100, rounded down. */
  const cancelBooking = (b, metaData) => {
    const percent = open(b) ? rules.refundPercent : 0;
    b.status = "cancelled";
    if (metaData) b.metaData = { ...b.metaData, ...metaData };
    const paid = transactions.find((t) => t.id === b.transactionID);
    const amount = Math.floor((b.price * percent) / 100);
    if (paid && b.bookingPolicy === "prepayment" && amount > 0) {
      refunds.push({ id: randomUUID(), transactionID: paid.id, itemID: b.id, amount, reason: "requested_by_customer", status: "succeeded", createdAt: new Date().toISOString() });
      if (amount >= paid.amount) paid.status = "refunded";
    }
  };

  // The services as the client API lists them. The fixed service with the instant policy comes first.
  const services = Object.values(FAKE_SERVICES).map((def) => ({
    id: def.id,
    companyID: companyId,
    name: def.name,
    type: def.type,
    color: "#1E88E5",
    timeZone: TIME_ZONE,
    settings: { currency: "EUR", bookingPolicy: policyOf(def), duration: def.duration, timeInterval: def.type === "days" ? "P1D" : "PT1H" },
    resources: [{ id: RESOURCE_ID, companyID: companyId, name: "Room 1", color: "#43A047" }],
    tickets: def.type === "ticket" ? [{ id: ADULT, name: "Adult" }, { id: CHILD, name: "Child" }] : [],
    metaData: {},
  }));
  const defById = (id) => Object.values(FAKE_SERVICES).find((d) => d.id === id);
  // Bookings that hold time: a cancelled one does not, nor a failed one (its time was released).
  const live = (def) => [...bookings.values()].filter((b) => b.serviceID === def.id && b.status !== "cancelled" && b.status !== "failed");
  const bookedAt = (def, startTime) => live(def).filter((b) => b.startTime === startTime).reduce((n, b) => n + b.spots, 0);

  /** What a request for this service books, { spots, price, duration, tickets? }, or an error [status, code]. */
  const choice = (def, body) => {
    if (def.type === "flexible") {
      if (!body.duration) return [400, "duration_required"];
      const ms = msOf(body.duration);
      if (!(ms > 0)) return [400, "invalid_duration"];
      const priced = Object.entries(def.prices).find(([length]) => msOf(length) === ms);
      if (!priced) return [409, "flexible_unhandled_duration"];
      return { spots: 1, price: priced[1], duration: isoDuration(ms) };
    }
    if (def.type === "group") {
      const { spots } = body;
      if (!Number.isInteger(spots) || spots < 1) return [400, "spots_required"];
      return { spots, price: def.price * spots, duration: def.duration };
    }
    if (def.type === "ticket") {
      const tickets = Object.fromEntries(Object.entries(body.tickets ?? {}).filter(([, q]) => q > 0));
      if (!Object.keys(tickets).length) return [400, "tickets_required"];
      if (Object.keys(tickets).some((id) => !(id in def.ticketPrices))) return [400, "invalid_ticket"];
      const total = Object.values(tickets).reduce((a, b) => a + b, 0);
      const full = Object.entries(tickets).reduce((sum, [id, q]) => sum + def.ticketPrices[id] * q, 0);
      const price = total >= VOLUME_TICKETS ? Math.round(full * 0.9) : full;
      return { spots: total, price, compared: full, duration: def.duration, tickets };
    }
    return { spots: 1, price: def.price, duration: def.duration };
  };

  // Start times: 07:00 and 08:00 UTC on each of the next three days.
  const starts = () => {
    const today = new Date();
    const out = [];
    for (let day = 1; day <= 3; day++) {
      for (const hour of [7, 8]) out.push(iso(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + day, hour)));
    }
    return out;
  };
  /** Free slots of a service that is not `days`, for the places asked: [{ startTime, spotsAvailable, capacity }]. */
  const freeSlots = (def, spots) =>
    starts()
      .map((startTime) => {
        const capacity = def.places ?? 1;
        return { startTime, spotsAvailable: capacity - (def.held ?? 0) - bookedAt(def, startTime), capacity };
      })
      .filter((s) => s.spotsAvailable >= spots);
  /** A `days` stay: free when the window is whole days from a future local midnight and no stay overlaps it. */
  const stay = (def, from, to) => {
    const start = Date.parse(from);
    const nights = (Date.parse(to) - start) / DAY;
    if (!Number.isInteger(nights) || nights < 1 || !isLocalMidnight(start) || start <= Date.now()) return undefined;
    const end = start + nights * DAY;
    const overlaps = live(def).some((b) => Date.parse(b.slotStart) < end && Date.parse(b.slotStart) + b.slotNights * DAY > start);
    return overlaps ? undefined : { startTime: iso(start), nights };
  };
  const localDate = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));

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
    const fail = (status, code, message = code) => send(status, { code, message });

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
    // The fake checkout: a page that pays (the booking becomes confirmed), pays but is confirmed only
    // much later (the provider is slow), declines the card, or leaves without paying. Declined and
    // left, the booking stays pending until its deadline, as with a real provider.
    let pay;
    if (req.method === "GET" && (pay = /^\/__fake\/pay\/([^/]+)(\/paid|\/late|\/declined|\/cancel)?$/.exec(url.pathname))) {
      const booking = [...bookings.values()].find((b) => b.id === pay[1]);
      if (!booking) return fail(404, "not_found");
      if (!pay[2]) {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(
          `<!doctype html><title>Fake checkout</title><h1>Pay ${(booking.price / 100).toFixed(2)} EUR</h1>` +
            `<a data-testid="fake-pay" href="/__fake/pay/${booking.id}/paid">Pay</a> ` +
            `<a data-testid="fake-pay-late" href="/__fake/pay/${booking.id}/late">Pay (confirmed late)</a> ` +
            `<a data-testid="fake-decline" href="/__fake/pay/${booking.id}/declined">Card declined</a> ` +
            `<a data-testid="fake-leave" href="/__fake/pay/${booking.id}/cancel">Cancel payment</a>`,
        );
        return;
      }
      // Like the real API, the booking stays pending for a moment until the provider tells Bookla.
      if (pay[2] === "/paid" && booking.status === "pending") booking.confirmAt = Date.now() + 2500;
      if (pay[2] === "/late" && booking.status === "pending") booking.confirmAt = Date.now() + 10 * 60_000;
      const outcome = { "/paid": "success", "/late": "success", "/declined": "failed", "/cancel": "cancelled" }[pay[2]];
      const own = { failed: failedUrl, cancelled: cancelUrl }[outcome];
      const back = new URL(own ?? returnUrl);
      if (!own) back.searchParams.set("result", outcome);
      res.writeHead(302, { Location: back.toString() }).end();
      return;
    }
    let expire;
    if (req.method === "POST" && (expire = /^\/__fake\/bookings\/([^/]+)\/expire$/.exec(url.pathname))) {
      const booking = [...bookings.values()].find((b) => b.id === expire[1]);
      if (!booking) return fail(404, "not_found");
      if (booking.status === "pending") {
        booking.status = "failed";
        delete booking.confirmAt;
      }
      return send(200, { id: booking.id, status: booking.status });
    }
    let paid;
    if (req.method === "POST" && (paid = /^\/__fake\/bookings\/([^/]+)\/paid$/.exec(url.pathname))) {
      const booking = [...bookings.values()].find((b) => b.id === paid[1]);
      if (!booking) return fail(404, "not_found");
      if (booking.status === "pending" && booking.paymentURL) confirmPaid(booking);
      return send(200, { id: booking.id, status: booking.status });
    }
    if (req.method === "POST" && url.pathname === "/__fake/settings") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      let asked;
      try {
        asked = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      } catch {
        return fail(400, "invalid_json", "The body is not JSON");
      }
      rules = { ...initial, ...Object.fromEntries(Object.entries(asked).filter(([k]) => k in initial)) };
      return send(200, rules);
    }
    if (req.method === "GET" && url.pathname === "/__fake/sign-in-code") {
      const sent = codes.get(normal(url.searchParams.get("email") ?? ""));
      return sent ? send(200, { code: sent.code }) : fail(404, "no_code", "No code was requested for this email");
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
    requests.push({ method: req.method, path: url.pathname, key: Boolean(key), bearer: Boolean(bearer), body });

    if (key && bearer) return fail(400, "two_credentials", "Send either x-api-key or Authorization, not both");
    const needKey = () => {
      if (bearer) return fail(401, "unauthorized", "This route takes the website key"), false;
      if (key !== apiKey) return fail(401, "unauthorized", "Unknown API key"), false;
      return true;
    };
    /** The signed-in customer's ID, from a known access token; or sends 401. */
    const needToken = () => {
      const token = /^Bearer (.+)$/.exec(bearer ?? "")?.[1];
      const clientId = token && sessions.get(token);
      if (!clientId) return fail(401, "unauthorized", key ? "Customer routes take the access token, not the key" : "Sign in again"), undefined;
      return clientId;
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
      return send(200, services);
    }
    // One service, as the real route answers it. The booking widget reads it for the service it shows.
    if (req.method === "GET" && (m = /^\/client\/companies\/([^/]+)\/services\/([^/]+)$/.exec(p))) {
      if (!needKey()) return;
      if (m[1] !== companyId) return fail(403, "client_key_company_mismatch", "Another company");
      const service = services.find((s) => s.id === m[2]);
      return service ? send(200, service) : fail(404, "service_not_found", "Service not found");
    }
    if (req.method === "POST" && (m = /^\/client\/companies\/([^/]+)\/services\/([^/]+)\/(dates|times)$/.exec(p))) {
      if (!needKey()) return;
      const def = m[1] === companyId ? defById(m[2]) : undefined;
      if (!def) return fail(404, "service_not_found", "Service not found");
      if (!body?.from || !body?.to) return fail(400, "invalid_request", "from and to are required");
      if (def.type === "days") {
        if (m[3] === "dates") {
          // Like the real API: the single days of the window, counted in UTC, today and past days
          // included. Only a hint: a stay can start only after now, in the company's zone.
          const from = new Date(Date.parse(body.from));
          const to = Date.parse(body.to);
          if (Number.isNaN(from.getTime()) || Number.isNaN(to)) return fail(400, "invalid_request", "from and to must be RFC 3339 times");
          const days = [];
          for (let t = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()); t <= to && days.length < 62; t += DAY) days.push(iso(t).slice(0, 10));
          return send(200, { timeZone: TIME_ZONE, dates: { [RESOURCE_ID]: days } });
        }
        const free = stay(def, body.from, body.to);
        if (!free) return fail(404, "no_record_found", "No available times found");
        const amount = def.price * free.nights;
        return send(200, { timeZone: TIME_ZONE, times: { [RESOURCE_ID]: [{ startTime: free.startTime, duration: `P${free.nights}D`, price: { amount, comparedAmount: amount, currency: "EUR" } }] } });
      }
      let picked = choice(def, body);
      if (m[3] === "dates" && Array.isArray(picked)) {
        // Like the real API, the dates are not priced: a length no price rule covers still lists
        // its days (only the times answer 409), and any other error is a 500.
        if (picked[1] === "flexible_unhandled_duration") picked = { spots: 1 };
        else return fail(500, picked[1], "Internal server error");
      }
      // Like the real API, a times request it cannot read (no places, length or tickets) is a 500.
      if (Array.isArray(picked)) return picked[1] === "flexible_unhandled_duration" ? fail(409, picked[1]) : fail(500, picked[1], "Internal server error");
      const inWindow = freeSlots(def, picked.spots).filter((s) => s.startTime >= body.from && s.startTime <= body.to);
      if (m[3] === "dates") {
        return send(200, { timeZone: TIME_ZONE, dates: { [RESOURCE_ID]: [...new Set(inWindow.map((s) => localDate(Date.parse(s.startTime))))] } });
      }
      // The real API answers some empty windows with 404 instead of an empty map.
      if (!inWindow.length) return fail(404, "no_record_found", "No available times found");
      const places = (s) => (def.places ? { spotsAvailable: s.spotsAvailable, totalSpots: s.capacity, bookedSpots: s.capacity - s.spotsAvailable } : {});
      const perTicket = def.ticketPrices
        ? { ticketPrices: Object.fromEntries(Object.entries(def.ticketPrices).map(([id, amount]) => [id, { amount, currency: "EUR" }])) }
        : {};
      return send(200, {
        timeZone: TIME_ZONE,
        times: {
          [RESOURCE_ID]: inWindow.map((s) => ({
            startTime: s.startTime,
            duration: picked.duration,
            price: { amount: picked.price, comparedAmount: picked.compared ?? picked.price, currency: "EUR" },
            ...places(s),
            ...perTicket,
          })),
        },
      });
    }

    /** Checks a booking request against its service: sends the error and returns undefined, or returns { def, picked }. */
    const check = (b) => {
      const def = b?.companyID === companyId ? defById(b.serviceID) : undefined;
      if (!def || b.resourceID !== RESOURCE_ID || !b.startTime || !Number.isInteger(b.spots)) {
        return fail(400, "invalid_request", "companyID, serviceID, resourceID, startTime and spots are required"), undefined;
      }
      if (def.type === "days") {
        const nights = msOf(b.duration) / DAY;
        if (!Number.isInteger(nights) || nights < 1 || b.spots !== 1) return fail(400, "invalid_request", "a stay books duration P<nights>D and spots 1"), undefined;
        if (!stay(def, b.startTime, iso(Date.parse(b.startTime) + nights * DAY))) return fail(409, "no_times_available", "No time available"), undefined;
        return { def, picked: { spots: 1, price: def.price * nights, duration: `P${nights}D`, nights } };
      }
      const picked = choice(def, b);
      if (Array.isArray(picked)) return fail(picked[0], picked[1]), undefined;
      if (picked.spots !== b.spots) return fail(400, "invalid_request", "spots must be 1, the places, or the total of tickets"), undefined;
      if (!freeSlots(def, b.spots).some((s) => s.startTime === b.startTime)) return fail(409, "no_times_available", "No time available"), undefined;
      return { def, picked };
    };
    const discounted = (price, code) => (code === FAKE_CODE ? Math.round(price * 0.9) : price);

    if (req.method === "POST" && (m = /^\/client\/codes\/([^/]+)\/validate$/.exec(p))) {
      // The key, or a signed-in customer's access token, as the real route takes.
      if (bearer ? !needToken() : !needKey()) return;
      const checked = check(body);
      if (!checked) return;
      const code = decodeURIComponent(m[1]);
      // Like the real API: a code no plugin can use is a 200 with canApply false and an empty
      // answer, price 0 included. Only a code that applies has a price.
      const canApply = code === FAKE_CODE;
      return send(200, {
        canApply,
        price: canApply ? discounted(checked.picked.price, code) : 0,
        pluginNameSpace: canApply ? "promocodes" : "",
        clientID: "00000000-0000-0000-0000-000000000000",
        clientEmail: "",
        pluginResponse: canApply ? {} : null,
      });
    }
    if (req.method === "POST" && p === "/client/bookings") {
      // A guest books with the key and a client; a signed-in customer with the token alone.
      const signedIn = bearer ? needToken() : undefined;
      if (bearer && !signedIn) return;
      if (!bearer && !needKey()) return;
      const checked = check(body);
      if (!checked) return;
      const { def, picked } = checked;
      const client = signedIn ? clientById(signedIn) : body.client;
      if (!client?.email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(client.email)) {
        return fail(400, "client_data_is_required", "Client data is required");
      }
      const customer = signedIn ? client : guestClient(client.email, client);
      // Like the real API, a code that does not apply is ignored: the full price is charged.
      const price = discounted(picked.price, body.code);
      const servicePolicy = policyOf(def);
      const start = Date.parse(body.startTime);
      // A stay's check-in (15:00) and check-out (11:00) times are applied when it is booked, to its
      // start and to its duration, as the real API does (2 nights: P1DT20H).
      const startTime = def.type === "days" ? iso(start + 15 * HOUR) : body.startTime;
      const endTime = def.type === "days" ? iso(start + picked.nights * DAY + 11 * HOUR) : iso(start + msOf(picked.duration));
      const duration = def.type === "days" ? isoDuration(Date.parse(endTime) - Date.parse(startTime)) : picked.duration;
      const accessToken = randomBytes(32).toString("base64url");
      const id = randomUUID();
      const toPay = servicePolicy === "prepayment" && price > 0;
      const booking = {
        id,
        companyID: companyId,
        serviceID: def.id,
        resourceID: RESOURCE_ID,
        startTime,
        endTime,
        duration,
        type: def.type,
        spots: picked.spots,
        ...(picked.tickets ? { tickets: Object.fromEntries(Object.entries(picked.tickets).map(([t, q]) => [t, { spots: q, price: def.ticketPrices[t] * q }])) } : {}),
        price,
        currency: "EUR",
        status: servicePolicy === "confirmation" || toPay ? "pending" : "confirmed",
        bookingPolicy: servicePolicy,
        ...(toPay ? { paymentURL: `http://${req.headers.host}/__fake/pay/${id}`, paymentExpiresAt: iso(Date.now() + 15 * 60_000) } : {}),
        accessToken,
        metaData: body.metaData ?? {},
        createdAt: new Date().toISOString(),
      };
      // The slot the booking holds (a stay's check-in time differs from it); not part of the answer.
      Object.defineProperty(booking, "slotStart", { value: body.startTime, enumerable: false, writable: true });
      Object.defineProperty(booking, "slotNights", { value: picked.nights ?? 0, enumerable: false });
      Object.defineProperty(booking, "ownerID", { value: customer.id, enumerable: false });
      bookings.set(accessToken, booking);
      return send(200, booking);
    }
    // Customer sign-in with an emailed code (the Client Login plugin).
    if (req.method === "POST" && (m = /^\/companies\/([^/]+)\/plugins\/clientlogin\/client\/otp\/(request|verify)$/.exec(p))) {
      if (!needKey()) return;
      if (m[1] !== companyId) return fail(403, "client_key_company_mismatch", "Another company");
      if (!clientLogin) return fail(403, "plugin_not_enabled", "Plugin is not enabled");
      if (rules.throttleNext) {
        // As the real per-IP and per-email limits answer.
        res.setHeader("Retry-After", String(rules.throttleNext));
        rules.throttleNext = 0;
        return fail(429, "too_many_requests", "Too many requests");
      }
      const email = String(body?.email ?? "").trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail(400, "invalid_email", "Invalid email");
      const key = normal(email);
      if (m[2] === "request") {
        const last = codes.get(key);
        const gap = rules.resendAfter * 1000;
        // One code per email per minute, as the real limits say.
        if (last && Date.now() - last.sentAt < gap) {
          res.setHeader("Retry-After", String(Math.ceil((last.sentAt + gap - Date.now()) / 1000)));
          return fail(429, "too_many_requests", "Too many requests");
        }
        codes.set(key, { code: String(Math.floor(Math.random() * 1e6)).padStart(6, "0"), sentAt: Date.now(), expiresAt: Date.now() + 600_000, tries: 0 });
        return send(202, { sent: true, expiresIn: 600, resendAfter: rules.resendAfter });
      }
      if (!/^\d{6}$/.test(String(body?.code ?? ""))) return fail(400, "invalid_code_format", "The code is 6 digits");
      const sent = codes.get(key);
      if (!sent || sent.expiresAt < Date.now() || sent.code !== body.code) {
        // A code stops working after 5 wrong tries.
        if (sent && ++sent.tries >= 5) codes.delete(key);
        return fail(401, "invalid_code", "Invalid code");
      }
      codes.delete(key);
      return send(200, newPair(signInClient(email, body).id));
    }
    if (req.method === "POST" && (p === "/client/auth/refresh" || p === "/client/auth/logout")) {
      const refresh = /^Bearer (.+)$/.exec(bearer ?? "")?.[1];
      const access = refresh && refreshes.get(refresh);
      if (key || !access) return fail(401, "unauthorized", "Unknown refresh token");
      const clientId = sessions.get(access);
      refreshes.delete(refresh);
      sessions.delete(access);
      if (p === "/client/auth/logout") return send(204);
      return send(200, newPair(clientId));
    }
    if (p.startsWith("/client/") && !p.startsWith("/client/companies/") && !p.startsWith("/client/codes/") && p !== "/client/bookings/bulk" && !(req.method === "POST" && p === "/client/bookings")) {
      const clientId = needToken();
      if (!clientId) return;
      const customer = clientById(clientId);
      const mine = [...bookings.values()].filter((b) => b.ownerID === clientId);
      // As the real list does: the booking with its manage token, without its payment link.
      const asListed = ({ paymentURL: _u, confirmAt: _c, ...b }) => b;
      if (req.method === "GET" && p === "/client/bookings") {
        // Like the real list: the latest start first, 10 a page by default (for `limit=0` too), at most
        // 100. The real list counts with the paged query, so only a first page holds the true `total`;
        // any later page (or `limit` below 0) answers `total: 0`.
        const asked = Number(url.searchParams.get("limit") || 0);
        const limit = asked === 0 ? 10 : Math.max(0, Math.min(asked, 100));
        const offset = Math.max(0, Number(url.searchParams.get("offset") || 0));
        const all = mine.map(settle).sort((a, b) => Date.parse(b.startTime) - Date.parse(a.startTime));
        const total = offset > 0 || limit === 0 ? 0 : all.length;
        return send(200, { total, limit, offset, bookings: all.slice(offset, offset + limit).map(asListed) });
      }
      if ((m = /^\/client\/bookings\/([^/]+)(\/cancel|\/reschedule)?$/.exec(p))) {
        const booking = mine.find((b) => b.id === m[1]);
        if (booking) settle(booking);
        if (req.method === "GET" && !m[2]) return booking ? send(200, asListed(booking)) : fail(500, "internal_error", "Failed to get client booking");
        if (req.method === "POST" && m[2] === "/cancel") {
          if (!booking) return fail(404, "booking_not_found", "Booking not found");
          // Like the real API, only a confirmed or pending booking can be cancelled.
          if (booking.status !== "confirmed" && booking.status !== "pending") return fail(409, "booking_already_cancelled", "Booking already cancelled");
          cancelBooking(booking, body?.metaData);
          return send(200, asListed(booking));
        }
        if (req.method === "PATCH" && m[2] === "/reschedule") {
          if (!booking) return fail(404, "booking_not_found", "Booking not found");
          // Like the real API: the business's rules first, then the move, on the same resource.
          if (!open(booking)) return fail(403, "access_denied", "Rescheduling is not allowed for this booking");
          const def = defById(booking.serviceID);
          const to = Date.parse(body?.startTime ?? "");
          if (Number.isNaN(to) || def.type === "days") return fail(400, "start_time_is_invalid", "Start time is invalid");
          // Stricter than the real move: the new time must be one the booking's times route offers.
          const startTime = iso(to);
          if (!freeSlots(def, booking.spots).some((s) => s.startTime === startTime)) return fail(409, "no_times_available", "No time available");
          booking.startTime = startTime;
          booking.endTime = iso(to + msOf(booking.duration));
          booking.slotStart = startTime;
          return send(200, asListed(booking));
        }
      }
      if (req.method === "GET" && p === "/client/profile") {
        return send(200, { ...customer, externalUserID: customer.email, state: "active", metaData: {}, updatedAt: customer.createdAt });
      }
      // A customer's payments are those of their paid bookings; their refunds, those of the payments.
      mine.forEach(settle);
      const myPayments = transactions.filter((t) => t.ownerID === clientId && (t.status === "paid_successfully" || t.status === "refunded"));
      const shownPayment = ({ ownerID: _o, ...t }) => t;
      const myRefunds = refunds.filter((r) => transactions.some((t) => t.id === r.transactionID && t.ownerID === clientId));
      if (req.method === "GET" && p === "/client/payments") {
        const newest = [...myPayments].reverse();
        return send(200, { transactions: newest.slice(0, 100).map(shownPayment), total: newest.length, limit: 100, offset: 0 });
      }
      if (req.method === "GET" && (m = /^\/client\/payments\/([^/]+)$/.exec(p))) {
        const one = myPayments.find((t) => t.id === m[1]);
        return one ? send(200, shownPayment(one)) : fail(404, "transaction_not_found", "Transaction not found");
      }
      if (req.method === "GET" && p === "/client/refunds") return send(200, { refunds: [...myRefunds].reverse() });
      if (req.method === "GET" && (m = /^\/client\/refunds\/([^/]+)$/.exec(p))) {
        const one = myRefunds.find((r) => r.itemID === m[1]);
        return one ? send(200, one) : fail(404, "refund_not_found", "Refund not found");
      }
    }
    if ((m = /^\/public\/companies\/([^/]+)\/bookings\/access\/([^/]+)(\/cancel|\/dates|\/times)?$/.exec(p))) {
      if (!noCredential()) return;
      const booking = m[1] === companyId ? bookings.get(decodeURIComponent(m[2])) : undefined;
      if (!booking) return fail(500, "internal_error", "Internal server error");
      settle(booking);
      const service = services.find((s) => s.id === booking.serviceID);
      if (req.method === "GET" && !m[3]) {
        // The flags come from the Booking Rules plugin, for future confirmed bookings only.
        const allowed = open(booking);
        const { accessToken: _token, paymentURL: _url, confirmAt: _at, paymentExpiresAt, ...shown } = booking;
        // Like the real API, the payment deadline is answered only while the booking is pending.
        if (booking.status === "pending" && paymentExpiresAt) shown.paymentExpiresAt = paymentExpiresAt;
        // A cancelled paid booking has its refund, as the real manage view gives it.
        const refund = booking.status === "cancelled" && booking.bookingPolicy === "prepayment" ? refunds.find((r) => r.itemID === booking.id) : undefined;
        return send(200, {
          ...shown,
          reschedulingAllowed: allowed,
          cancellationAllowed: allowed,
          cancellationRefundPercentage: allowed ? rules.refundPercent : 0,
          service: { id: service.id, name: service.name, type: service.type, timeZone: TIME_ZONE, tickets: service.tickets },
          resource: service.resources[0],
          contactDetails: { email: "hello@example.com" },
          pluginData: {},
          ...(refund ? { refund: { id: refund.id, amount: refund.amount, status: refund.status, createdAt: refund.createdAt } } : {}),
        });
      }
      if (req.method === "GET" && (m[3] === "/dates" || m[3] === "/times")) {
        // Free times for this booking: its service, resource, length and places, as the real route
        // works them out. A stay (`days`) is not served by the fake.
        const def = defById(booking.serviceID);
        const from = url.searchParams.get("from");
        const to = url.searchParams.get("to");
        if (!from || !to || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to))) return fail(400, "invalid_request", "from and to are required");
        if (def.type === "days") return fail(404, "no_record_found", "No available times found");
        const inWindow = freeSlots(def, booking.spots).filter((s) => Date.parse(s.startTime) >= Date.parse(from) && Date.parse(s.startTime) <= Date.parse(to));
        if (m[3] === "/dates") return send(200, { timeZone: TIME_ZONE, dates: { [RESOURCE_ID]: [...new Set(inWindow.map((s) => localDate(Date.parse(s.startTime))))] } });
        if (!inWindow.length) return fail(404, "no_record_found", "No available times found");
        return send(200, {
          timeZone: TIME_ZONE,
          times: { [RESOURCE_ID]: inWindow.map((s) => ({ startTime: s.startTime, duration: booking.duration, price: { amount: booking.price, comparedAmount: booking.price, currency: "EUR" } })) },
        });
      }
      if (req.method === "POST" && m[3] === "/cancel") {
        if (booking.status !== "confirmed" && booking.status !== "pending") return fail(409, "booking_already_cancelled", "Booking already cancelled");
        cancelBooking(booking, body?.metaData);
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
    ...(process.env.SMOKE_FAKE_RETURN_URL ? { returnUrl: process.env.SMOKE_FAKE_RETURN_URL } : {}),
    ...(process.env.SMOKE_FAKE_FAILED_URL ? { failedUrl: process.env.SMOKE_FAKE_FAILED_URL } : {}),
    ...(process.env.SMOKE_FAKE_CANCEL_URL ? { cancelUrl: process.env.SMOKE_FAKE_CANCEL_URL } : {}),
    clientLogin: process.env.SMOKE_FAKE_CLIENT_LOGIN !== "0",
  });
  console.log(`fake Bookla API at ${api.url}`);
}
