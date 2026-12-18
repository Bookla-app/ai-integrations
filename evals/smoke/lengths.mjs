// How the smoke test reads a flexible service's length options and chooses one. Kept apart from
// the spec so the node tests cover it (test/smoke-lengths.test.mjs).

import { parseDuration } from "../../shared/assets/bookla-client.js";

/** Milliseconds of an ISO 8601 duration (any form: PT2H, PT120M), or NaN. */
export function msOf(duration) {
  try {
    const seconds = parseDuration(String(duration ?? "")).totalSeconds;
    return seconds === null ? NaN : seconds * 1000;
  } catch {
    return NaN;
  }
}

/** A length written with units: "1 h 30 min", "1h30", "1½ hours", "1.5 hours", "90 min", or NaN. */
export function lengthInWords(text) {
  const s = String(text ?? "").trim();
  const hm = /(\d+)\s*h\s*(\d{1,2})(?![\d.,])/i.exec(s);
  if (hm) return (Number(hm[1]) * 60 + Number(hm[2])) * 60_000;
  const h = /(\d+(?:[.,]\d+)?½?|½)\s*(?:h|hr|hrs|hour|hours)(?![a-z])/i.exec(s);
  const m = /(\d+)\s*(?:m|min|mins|minute|minutes)(?![a-z])/i.exec(s);
  if (!h && !m) return NaN;
  const hours = h ? Number(h[1].replace(",", ".").replace("½", ".5")) : 0;
  return (hours * 60 + (m ? Number(m[1]) : 0)) * 60_000;
}

/**
 * @typedef {{ value?: string, data?: string[], text?: string, initial?: boolean, disabled?: boolean }} LengthOption
 * An option as the page shows it: its value (a select option's or an input's), its other data-*
 * values, its text (or its label's), whether it was selected before the test chose, and whether it
 * is disabled.
 */

/**
 * The length an option names, or NaN. An ISO 8601 value or data-* value first, then words with a
 * unit (text, value or data), and only last a bare number as minutes: a select's value "1" may be
 * an index, while its text "2 h" is not.
 * @param {LengthOption} option
 */
export function readLength(option) {
  const values = [option.value, ...(option.data ?? [])].filter((v) => v !== undefined && v !== "");
  for (const v of values) {
    const ms = msOf(v);
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  for (const s of [option.text, ...values]) {
    const ms = lengthInWords(s);
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  for (const s of [...values, option.text]) {
    if (/^\s*\d+\s*$/.test(String(s ?? "")) && Number(s) > 0) return Number(s) * 60_000;
  }
  return NaN;
}

/**
 * The order in which to try the options: a readable length that is not the default and not the
 * first option first (so a site that always books its first length is caught), then one that is
 * the first, then unreadable ones, then the default and the option selected before; never a
 * disabled one.
 * @param {LengthOption[]} options
 * @param {number} defaultLength ms
 * @returns {number[]} indexes into options
 */
export function lengthOrder(options, defaultLength) {
  const rank = (option, i) => {
    const length = readLength(option);
    if (option.initial) return 5;
    if (Number.isFinite(length)) return length === defaultLength ? 4 : i > 0 ? 0 : 1;
    return i > 0 ? 2 : 3;
  };
  return options
    .map((option, i) => ({ i, rank: rank(option, i) }))
    .filter(({ i }) => !options[i].disabled)
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map(({ i }) => i);
}
