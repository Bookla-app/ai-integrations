// What the smoke tests read from a page's words: whether a status says confirmed, still processing
// or not completed, whether a shown time is a moment's hour in a zone, and which service a text
// names. Kept here, apart from the Playwright specs, so node tests cover them.

/**
 * Whether a status text says the booking IS confirmed: "Confirmed", "Your booking is confirmed",
 * "has been confirmed"; not "will be confirmed", "not yet confirmed", "unconfirmed" or "awaiting
 * confirmation".
 * @param {string | null} text
 * @returns {boolean}
 */
export function saysConfirmed(text) {
  const s = text ?? "";
  return /\bconfirmed\b/i.test(s) && !/\b(not|be|yet|once|when|until|will|awaiting|pending|if|unless)\b[^.!?]*\bconfirmed\b/i.test(s);
}

/** The return page's words for a payment still being processed: the booking is pending. */
export const PROCESSING = /process|pending|awaiting|waiting|not yet confirmed/i;

/** The return page's words for a booking whose payment was not completed in time: it is failed. */
export const NOT_COMPLETED = /not (been )?completed|incomplete|released|expired|failed|didn.t go through|did not go through|unsuccessful|not paid/i;

/**
 * The local hour, minute and second of a moment in a time zone.
 * @param {string} iso
 * @param {string} timeZone
 * @returns {{ hour: number, minute: string, second: string }}
 */
export function localTime(iso, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", hour: "numeric", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  return { hour: Number(parts.hour), minute: parts.minute, second: parts.second };
}

/**
 * Whether a shown time ("09:00", "9:00 AM", "9 AM", "09.00") is this moment's hour in the zone.
 * @param {string} text
 * @param {string} iso
 * @param {string} timeZone
 * @returns {boolean}
 */
export function showsHourIn(text, iso, timeZone) {
  const { hour, minute } = localTime(iso, timeZone);
  return [hour, hour % 12 || 12].some((h) => new RegExp(`(^|\\D)0?${h}([:.h]${minute}|\\s?(am|pm|a\\.m\\.|p\\.m\\.))`, "i").test(text));
}

/**
 * The service a text names: the longest of the names it holds whole (not inside a longer word), so
 * "Massage" does not claim "Hot stone massage" and "Yoga" is not found in "Yogalates". Names are
 * compared as the API writes them, with runs of spaces read as one.
 * @param {string} text
 * @param {string[]} names
 * @returns {string | undefined}
 */
export function serviceNameIn(text, names) {
  const squash = (s) => s.replace(/\s+/g, " ").trim();
  const t = squash(text);
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [...names]
    .sort((a, b) => b.length - a.length)
    .find((name) => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(squash(name))}($|[^\\p{L}\\p{N}])`, "u").test(t));
}

/**
 * The service a services page's item is: the one name the item's text, or one of its lines, is
 * exactly (runs of spaces read as one). Undefined when no line is a name, or when lines name two
 * services. So "Smoke test massage for two" is no service, and a description that mentions another
 * service on a line of its own words does not change which one the item is.
 * @param {string} text The item's words, one line per text node.
 * @param {string[]} names
 * @returns {string | undefined}
 */
export function serviceNamedBy(text, names) {
  const squash = (s) => s.replace(/\s+/g, " ").trim();
  const lines = new Set([squash(text), ...text.split("\n").map(squash)]);
  const found = [...new Set(names)].filter((name) => lines.has(squash(name)));
  return found.length === 1 ? found[0] : undefined;
}

/**
 * The money amounts a text shows in a currency, in hundredths: "€20.00", "€ 20", "20,00 €", "EUR
 * 1,234.50", "1.234,50 EUR". Only numbers next to the currency's sign or code count, so a percentage
 * ("50%"), a date or a time in the same text is not read as money.
 * @param {string} text
 * @param {string} [currency] ISO 4217 code; its sign too for EUR, USD and GBP.
 * @returns {number[]}
 */
export function moneyIn(text, currency = "EUR") {
  const sign = { EUR: "€", USD: "$", GBP: "£" }[currency];
  const mark = sign ? `(?:${currency}|\\${sign})` : currency;
  const number = "(\\d{1,3}(?:[ ,.\\u00a0\\u202f]\\d{3})*(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)";
  const found = [];
  const re = new RegExp(`${mark}\\s?${number}(?![\\d%])|(?<![\\d.,])${number}\\s?${mark}`, "gi");
  for (const m of String(text ?? "").matchAll(re)) {
    const raw = (m[1] ?? m[2]).replace(/[\s  ]/g, "");
    const decimals = /[.,](\d{1,2})$/.exec(raw);
    const whole = (decimals ? raw.slice(0, -decimals[0].length) : raw).replace(/[.,]/g, "");
    found.push(Number(whole) * 100 + (decimals ? Number(decimals[1].padEnd(2, "0")) : 0));
  }
  return found;
}
