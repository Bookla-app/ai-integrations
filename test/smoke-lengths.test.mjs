// How the smoke test reads and chooses a flexible service's length options (evals/smoke/lengths.mjs).

import assert from "node:assert/strict";
import test from "node:test";
import { lengthInWords, lengthOrder, readLength } from "../evals/smoke/lengths.mjs";

const MIN = 60_000;
const HOUR = 60 * MIN;

test("lengthInWords reads hours and minutes written in words", () => {
  assert.equal(lengthInWords("1 h 30 min"), 90 * MIN);
  assert.equal(lengthInWords("1h30"), 90 * MIN);
  assert.equal(lengthInWords("1½ hours"), 90 * MIN);
  assert.equal(lengthInWords("1.5 hours"), 90 * MIN);
  assert.equal(lengthInWords("1 hour 15 minutes"), 75 * MIN);
  assert.equal(lengthInWords("90 min"), 90 * MIN);
  assert.equal(lengthInWords("2 h"), 2 * HOUR);
  assert.ok(Number.isNaN(lengthInWords("2 horas")));
  assert.ok(Number.isNaN(lengthInWords("120")));
});

test("readLength: ISO and data values first, then words, never a bare number", () => {
  assert.equal(readLength({ value: "PT90M", text: "whatever" }), 90 * MIN);
  assert.equal(readLength({ data: ["PT2H"], text: "" }), 2 * HOUR);
  // A select whose values are indexes: the text wins over the bare number.
  assert.equal(readLength({ value: "1", text: "2 h" }), 2 * HOUR);
  assert.equal(readLength({ value: "0", text: "1 h" }), HOUR);
  // A bare number may be an index, minutes or hours: never read.
  assert.ok(Number.isNaN(readLength({ value: "120", text: "2 horas" })));
  assert.ok(Number.isNaN(readLength({ value: "2", text: "2 horas" })));
  assert.ok(Number.isNaN(readLength({ value: "1", data: ["3"], text: "" })));
  assert.ok(Number.isNaN(readLength({ text: "2 horas" })));
  // The length written for the test: data-duration in ISO 8601.
  assert.equal(readLength({ value: "1", data: ["PT2H"], text: "2 horas" }), 2 * HOUR);
  assert.ok(Number.isNaN(readLength({ value: "0", text: "" })));
});

test("lengthOrder: a readable non-default length that is not the first, never the initial or a disabled one", () => {
  const h = (n, extra = {}) => ({ text: `${n} h`, ...extra });
  // The usual page: the default first and selected.
  assert.deepEqual(lengthOrder([h(1, { initial: true }), h(2), h(3)], HOUR), [1, 2, 0]);
  // Lengths that start above the default, nothing selected: not the first, so a page that always
  // books its first length is caught.
  assert.deepEqual(lengthOrder([h(2), h(3)], HOUR), [1, 0]);
  // Unreadable labels: any option but the initial one.
  const words = [{ text: "1 hora", initial: true }, { text: "2 horas" }, { text: "3 horas" }];
  assert.deepEqual(lengthOrder(words, HOUR), [1, 2, 0]);
  // A select with index values and readable text.
  const select = [{ value: "0", text: "1 h", initial: true }, { value: "1", text: "2 h" }, { value: "2", text: "3 h" }];
  assert.deepEqual(lengthOrder(select, HOUR), [1, 2, 0]);
  // Radios with bare numbers as values and no text: unreadable, any option but the initial one.
  const radios = [{ value: "60", text: "", initial: true }, { value: "120", text: "" }, { value: "180", text: "" }];
  assert.deepEqual(lengthOrder(radios, HOUR), [1, 2, 0]);
  // The option selected before comes last even when it is neither the first nor the default.
  assert.deepEqual(lengthOrder([h(1), h(2, { initial: true }), h(3)], HOUR), [2, 0, 1]);
  assert.deepEqual(lengthOrder([{ text: "1 hora" }, { text: "2 horas", initial: true }, { text: "3 horas" }], HOUR), [2, 0, 1]);
  // The default comes after the others even when not selected; a disabled option never comes.
  assert.deepEqual(lengthOrder([h(1), h(2, { disabled: true }), h(3)], HOUR), [2, 0]);
});
