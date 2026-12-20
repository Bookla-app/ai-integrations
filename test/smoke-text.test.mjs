// Tests of evals/smoke/text-checks.mjs: what the smoke tests read from a page's words.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NOT_COMPLETED, PROCESSING, saysConfirmed, serviceNameIn, serviceNamedBy, showsHourIn } from "../evals/smoke/text-checks.mjs";

test("saysConfirmed: a booking that is confirmed, not one that will be", () => {
  for (const yes of ["Confirmed", "Your booking is confirmed", "Thank you! It has been confirmed."]) assert.equal(saysConfirmed(yes), true, yes);
  for (const no of ["Awaiting confirmation", "It will be confirmed shortly", "Not yet confirmed", "Unconfirmed", "", null]) assert.equal(saysConfirmed(no), false, String(no));
});

test("the return page's words: still processing, and not completed", () => {
  for (const text of ["We're processing your payment", "Awaiting payment", "Payment pending", "Awaiting confirmation"]) {
    assert.equal(PROCESSING.test(text), true, text);
    assert.equal(NOT_COMPLETED.test(text), false, text);
  }
  for (const text of ["Payment not completed", "Your booking time was released", "The payment didn't go through", "Booking expired", "Payment failed"]) {
    assert.equal(NOT_COMPLETED.test(text), true, text);
  }
  assert.equal(PROCESSING.test("Confirmed"), false);
});

test("showsHourIn: the moment's hour in the zone, in 24- and 12-hour forms", () => {
  // 07:00 UTC in June is 10:00 in Riga.
  for (const text of ["10:00", "Tue 16 June, 10:00 (Riga time)", "10:00 AM", "10 AM", "10.00"]) assert.equal(showsHourIn(text, "2026-06-16T07:00:00Z", "Europe/Riga"), true, text);
  for (const text of ["07:00", "7:00 AM", "00:00", "11:00"]) assert.equal(showsHourIn(text, "2026-06-16T07:00:00Z", "Europe/Riga"), false, text);
});

test("serviceNameIn: the longest name held whole, as the API writes it", () => {
  const names = ["Massage", "Hot stone massage", "Yoga", "Smoke test kayak"];
  assert.equal(serviceNameIn("Hot stone massage · 60 min", names), "Hot stone massage");
  assert.equal(serviceNameIn("Massage\n  1 h  Book", names), "Massage");
  assert.equal(serviceNameIn("Smoke  test\nkayak", names), "Smoke test kayak");
  // Not inside a longer word, and not another spelling.
  assert.equal(serviceNameIn("Yogalates", names), undefined);
  assert.equal(serviceNameIn("massage", names), undefined);
  assert.equal(serviceNameIn("Sample: Hot yoga", names), undefined);
  assert.equal(serviceNameIn("Masāža", ["Masāža"]), "Masāža");
});

test("serviceNamedBy: an item is the one service a line of it is exactly", () => {
  const names = ["Smoke test massage", "Smoke test yoga"];
  assert.equal(serviceNamedBy("Smoke test massage", names), "Smoke test massage");
  assert.equal(serviceNamedBy("  Smoke   test massage \n", names), "Smoke test massage");
  // A card: the name on a line of its own, with a description that mentions another service.
  assert.equal(serviceNamedBy("Smoke test massage\n60 min\nPairs well with our Smoke test yoga class", names), "Smoke test massage");
  // An invented service that starts with a real name is no service.
  assert.equal(serviceNamedBy("Smoke test massage for two", names), undefined);
  // Two names on lines of their own: which one it is cannot be told.
  assert.equal(serviceNamedBy("Smoke test massage\nSmoke test yoga", names), undefined);
  assert.equal(serviceNamedBy("Massage", names), undefined);
});
