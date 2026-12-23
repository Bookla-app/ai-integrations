// Checks for pages built with the bookla-booking-widget skill, kept apart from the browser so they can
// be tested in Node. Everything is read from the skill's own reference, widget-options.md, so the
// checks and the skill cannot disagree about the pinned build or the option paths.
//
//   node widget-checks.mjs <page.html> [more files]   prints the widget script URLs in the files
//                                                       and fails on any but the pinned one

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The skill's reference, the single source of the pinned build and the option paths. */
export const REFERENCE = fileURLToPath(new URL("../../skills/bookla-booking-widget/references/widget-options.md", import.meta.url));

const SCRIPT = /https:\/\/bookla\.pages\.dev\/booking-widget-standalone[^"'`\s)<>]*/g;

/**
 * The pinned script URL: the reference's "| Script | `…` |" row.
 * @param {string} md The reference's text.
 * @returns {string}
 */
export function pinnedScript(md) {
  const m = /^\| Script \| `(https:\/\/bookla\.pages\.dev\/booking-widget-standalone-v\d+\.\d+\.\d+\.global\.js)` \|$/m.exec(md);
  if (!m) throw new Error("widget-options.md has no versioned Script row");
  return m[1];
}

/**
 * Every widget script URL in a text, in order.
 * @param {string} text
 * @returns {string[]}
 */
export const widgetScripts = (text) => [...text.matchAll(SCRIPT)].map((m) => m[0]);

/**
 * The top-level keys of the first `{ … }` in a text: `{ enabled: false, required: false }` gives
 * enabled and required; `{ services: [{ serviceId, title? }] }` gives services.
 * @param {string} text
 * @returns {string[]}
 */
function objectKeys(text) {
  const keys = [];
  let depth = 0;
  for (let i = text.indexOf("{"); i >= 0 && i < text.length; i++) {
    const c = text[i];
    if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") {
      if (--depth === 0) break;
    } else if (depth === 1 && /[A-Za-z]/.test(c) && /[{,]\s*$/.test(text.slice(0, i))) {
      const m = /^([A-Za-z]+)\??\s*:/.exec(text.slice(i));
      if (m) keys.push(m[1]);
    }
  }
  return [...new Set(keys)];
}

/**
 * Every option path the reference lists, as dotted paths from the options object
 * (`theme.colors.button.normal.background`, `localization.times.selectTimeTitle`, `codeConfig.enabled`).
 * A row's first cell holds a full path, then shorthands that replace its last segments
 * (`colors.button.hover.background` / `.text` / `.border`).
 * @param {string} md The reference's text.
 * @returns {Set<string>}
 */
export function knownPaths(md) {
  const known = new Set();
  let prefix = null;
  for (const line of md.split("\n")) {
    const heading = /^(##|###) (.+)$/.exec(line);
    if (heading) {
      const title = heading[2].trim();
      if (heading[1] === "##") prefix = { Required: "", Behaviour: "", Theme: "theme.", Localization: "localization." }[title] ?? null;
      else if (prefix !== null && title === "Custom form fields") prefix = "skip";
      else if (prefix === "skip" || prefix === "theme.") prefix = ["Colours", "Spacing", "Typography"].includes(title) ? "theme." : prefix;
      continue;
    }
    if (prefix === null || prefix === "skip" || !line.startsWith("| `")) continue;
    const cells = line.split(" | ");
    const tokens = [...cells[0].matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    const [first, ...rest] = tokens;
    if (!first || !/^[A-Za-z][A-Za-z.]*$/.test(first)) continue;
    const base = first.split(".");
    // A token with a leading dot replaces the first path's last segments; one without is a path of its own.
    const paths = [first, ...rest.filter((t) => /^\.?[A-Za-z][A-Za-z.]*$/.test(t)).map((t) => {
      if (!t.startsWith(".")) return t;
      const tail = t.slice(1).split(".");
      return [...base.slice(0, base.length - tail.length), ...tail].join(".");
    })];
    const isObject = prefix === "" && /^\s*object\s*$/.test(cells[1] ?? "");
    for (const p of paths) {
      if (isObject && (p === "theme" || p === "localization")) continue;
      if (isObject) for (const key of objectKeys(cells.slice(2).join(" | "))) known.add(`${prefix}${p}.${key}`);
      else known.add(`${prefix}${p}`);
    }
  }
  return known;
}

/**
 * The leaf paths of an options object. Arrays and their items are one leaf (customFormFields,
 * terms.urls, servicesConfig.services).
 * @param {unknown} value
 * @param {string} [at]
 * @returns {string[]}
 */
export function optionPaths(value, at = "") {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return Object.entries(value).flatMap(([k, v]) => optionPaths(v, at ? `${at}.${k}` : k));
  }
  return at ? [at] : [];
}

/**
 * The paths of an options object that the reference does not list.
 * @param {unknown} options
 * @param {Set<string>} known
 * @returns {string[]}
 */
export const unknownPaths = (options, known) => optionPaths(options).filter((p) => !known.has(p));

/**
 * The theme colours that are not six-digit hex. The widget appends alpha digits to some colours
 * (`${success}30`) and writes others to background-color, so rgb(), #rgb and gradients break it.
 * Borders are CSS border shorthands and are not checked.
 * @param {unknown} options
 * @returns {string[]}
 */
export function nonHexColours(options) {
  const colors = /** @type {{ theme?: { colors?: unknown } }} */ (options)?.theme?.colors;
  return optionPaths(colors ?? {})
    .filter((p) => !/(^|\.)border$/.test(p))
    .filter((p) => !/^#[0-9a-fA-F]{6}$/.test(String(p.split(".").reduce((v, k) => v?.[k], colors))))
    .map((p) => `theme.colors.${p}`);
}

/**
 * A CSS colour as the browser computes it, for comparing: "rgb(15, 118, 110)". Takes #rgb, #rrggbb,
 * rgb() and rgba() with alpha 1; anything else is returned trimmed and lower-cased.
 * @param {string} css
 * @returns {string}
 */
export function normaliseColour(css) {
  const v = String(css).trim().toLowerCase();
  let m = /^#([0-9a-f]{3})$/.exec(v);
  if (m) return `rgb(${[...m[1]].map((h) => parseInt(h + h, 16)).join(", ")})`;
  m = /^#([0-9a-f]{6})$/.exec(v);
  if (m) return `rgb(${[0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).join(", ")})`;
  m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*1(?:\.0*)?\s*)?\)$/.exec(v);
  if (m) return `rgb(${m[1]}, ${m[2]}, ${m[3]})`;
  return v;
}

// The command: list the widget script URLs in the files, and fail on any but the pinned one. The
// option paths are checked in the browser (widget.spec.ts), where the page's own code builds them.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = process.argv.slice(2);
  if (!files.length) {
    console.error("usage: node widget-checks.mjs <page.html> [more files]");
    process.exit(2);
  }
  const md = readFileSync(REFERENCE, "utf8");
  const pinned = pinnedScript(md);
  let failed = false;
  for (const file of files) {
    const urls = widgetScripts(readFileSync(file, "utf8"));
    for (const url of urls) {
      const ok = url === pinned;
      failed ||= !ok;
      console.log(`${file}: ${url} ${ok ? "(pinned)" : `NOT the pinned ${pinned}`}`);
    }
  }
  process.exit(failed ? 1 : 0);
}
