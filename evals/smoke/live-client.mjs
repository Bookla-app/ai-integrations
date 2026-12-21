#!/usr/bin/env node
// Uses the copy-in client from Node: lists the services, finds a free time, creates a guest
// booking, then cancels it through its access token and checks that it is cancelled.
//
//   BOOKLA_DEMO_REGION=eu BOOKLA_DEMO_COMPANY_ID=… BOOKLA_DEMO_API_KEY=… node live-client.mjs
//   node live-client.mjs --fake      the same against the local fake API
//
// Optional: BOOKLA_DEMO_SERVICE_ID (which service to book), SMOKE_CLIENT_EMAIL, BOOKLA_DEMO_BASE_URL (a company
// outside the production regions, such as the dev region).

import { fileURLToPath } from "node:url";
import { BooklaError, createBooklaClient, dayRangeInZone } from "../../shared/assets/bookla-client.js";
import { startFakeApi } from "./fake-api.mjs";
import { smokeEnv, smokeService } from "./smoke-env.mjs";

const rfc3339 = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

/**
 * Books and cancels one guest booking.
 * @param {{ region: "eu" | "us", apiKey: string, companyId: string, baseUrl?: string, serviceId?: string, email: string, log?: (line: string) => void }} options
 */
export async function bookAndCancel({ region, apiKey, companyId, baseUrl, serviceId, email, log = () => {} }) {
  const bookla = createBooklaClient({ region, apiKey, companyId, ...(baseUrl ? { baseUrl } : {}) });

  const services = await bookla.services.list();
  log(`services: ${services.length}`);
  const service = smokeService(services, serviceId);
  if (!service) throw new Error(serviceId ? `service ${serviceId} is not listed` : "no fixed service with the instant policy");
  const zone = service.timeZone || "UTC";
  log(`service: ${service.name} (${service.type}, ${zone})`);

  const now = Date.now();
  const dates = await bookla.services.dates(service.id, { from: rfc3339(now), to: rfc3339(now + 30 * 86400_000) });
  const days = [...new Set(Object.values(dates.dates ?? {}).flat())].sort();
  if (!days.length) throw new Error("no free days in the next 30 days");

  for (const day of days.slice(0, 3)) {
    let times;
    try {
      ({ times } = await bookla.services.times(service.id, dayRangeInZone(day, zone)));
    } catch (err) {
      // Some empty windows answer 404 instead of an empty map: no free times, try the next day.
      if (err instanceof BooklaError && err.status === 404) {
        log(`times on ${day}: none (404)`);
        continue;
      }
      throw err;
    }
    const slots = Object.entries(times ?? {}).flatMap(([resourceID, list]) => list.map((slot) => ({ resourceID, slot })));
    log(`times on ${day}: ${slots.length}`);
    for (const { resourceID, slot } of slots.filter(({ slot }) => Date.parse(slot.startTime) > now).slice(0, 3)) {
      let booking;
      try {
        booking = await bookla.bookings.create({
          serviceID: service.id,
          resourceID,
          startTime: slot.startTime,
          spots: 1,
          client: { email, firstName: "Smoke", lastName: "Test" },
          metaData: { source: "bookla-skills-smoke" },
        });
      } catch (err) {
        if (err instanceof BooklaError && err.status === 409) continue; // taken meanwhile: try the next one
        throw err;
      }
      log(`booked ${booking.id} at ${slot.startTime}: ${booking.status}`);
      if (!booking.accessToken) throw new Error(`booking ${booking.id} has no accessToken: cancel it by hand`);
      try {
        if (booking.paymentURL) throw new Error("the booking needs payment: pick a service without prepayment");
        const opened = await bookla.guestBooking.get(booking.accessToken);
        if (opened.id !== booking.id) throw new Error("the access token opened another booking");
      } finally {
        // Cancel even when a check failed, so no smoke booking stays on the demo company.
        await bookla.guestBooking.cancel(booking.accessToken, { cancellationReason: "Smoke test" });
      }
      const after = await bookla.guestBooking.get(booking.accessToken);
      if (after.status !== "cancelled") throw new Error(`still ${after.status} after cancelling`);
      log(`cancelled ${booking.id}`);
      return { service, slot, booking, status: after.status };
    }
  }
  throw new Error("no time could be booked in the first three free days");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const fake = process.argv.includes("--fake");
  const env = smokeEnv(fake ? {} : process.env);
  if (!fake && !env.live) {
    console.error("Set BOOKLA_DEMO_REGION, BOOKLA_DEMO_COMPANY_ID and BOOKLA_DEMO_API_KEY, or pass --fake.");
    process.exit(2);
  }
  const server = fake ? await startFakeApi() : undefined;
  try {
    await bookAndCancel({ ...env, baseUrl: server?.url ?? env.baseUrl, log: (line) => console.log(line) });
    console.log("ok");
  } catch (err) {
    console.error(err instanceof BooklaError ? `${err.status} ${err.code}: ${err.message}` : err);
    process.exitCode = 1;
  } finally {
    await server?.close();
  }
}
