// The bookla-booking-widget skill: one pinned build everywhere, and option paths that exist. The
// browser check (evals/smoke/widget.spec.ts) uses the same helpers on a generated page.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { knownPaths, nonHexColours, normaliseColour, optionPaths, pinnedScript, REFERENCE, unknownPaths, widgetScripts } from "../evals/smoke/widget-checks.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(path.join(repo, rel), "utf8");
const reference = readFileSync(REFERENCE, "utf8");
const pinned = pinnedScript(reference);
const known = knownPaths(reference);

/** Runs JavaScript that calls initBookingWidget and returns the options it passed. */
function optionsOf(code) {
  const calls = [];
  const sandbox = {
    BookingWidgetStandalone: { initBookingWidget: (_el, options) => calls.push(options) },
    document: { readyState: "complete", getElementById: () => ({}), addEventListener: () => {} },
  };
  vm.runInNewContext(code, sandbox);
  return calls;
}

/** The ```js and ```html blocks of a markdown text; html blocks give their inline scripts. */
function codeBlocks(md) {
  return [...md.matchAll(/```(js|html)\n([\s\S]*?)```/g)].map(([, lang, body]) =>
    lang === "js" ? body : [...body.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n"),
  );
}

test("the reference pins one versioned build", () => {
  assert.match(pinned, /^https:\/\/bookla\.pages\.dev\/booking-widget-standalone-v\d+\.\d+\.\d+\.global\.js$/);
  assert.throws(() => pinnedScript(reference.replace(/^\| Script \|.*$/m, "| Script | `https://bookla.pages.dev/booking-widget-standalone.global.js` |")));
});

test("every widget script URL in the skill, its eval cases and the widget smoke page is the pinned one", () => {
  const files = [
    "skills/bookla-booking-widget/SKILL.md",
    ...readdirSync(path.join(repo, "skills/bookla-booking-widget/references")).map((f) => `skills/bookla-booking-widget/references/${f}`),
    ...readdirSync(path.join(repo, "evals/cases/bookla-booking-widget")).map((f) => `evals/cases/bookla-booking-widget/${f}`),
    "evals/smoke/widget-site/index.html",
  ];
  let seen = 0;
  for (const file of files) {
    for (const url of widgetScripts(read(file))) {
      seen++;
      assert.equal(url, pinned, `${file} has ${url}`);
    }
  }
  assert.ok(seen >= 4, "the skill shows the pinned URL");
});

test("the reference's paths: full paths, shorthands, objects' keys, arrays", () => {
  for (const p of [
    "apiKey",
    "serviceId",
    "showServiceSelector",
    "codeConfig.enabled",
    "codeConfig.required",
    "priceConfig.showComparedPrice",
    "daysConfig.maxNights",
    "servicesConfig.services",
    "customFormFields",
    "theme.colors.background",
    "theme.colors.button.hover.border",
    "theme.colors.iconButton.disabled.text",
    "theme.colors.item.selected.secondaryText",
    "theme.colors.form.error.border",
    "theme.spacing.button.gridGap",
    "theme.spacing.text.labelGap",
    "theme.typography.lineHeight.text",
    "localization.locale",
    "localization.times.loginUrl",
    "localization.guestForm.emailFieldInvalidError",
    "localization.terms.urls",
    "localization.loadingText",
  ]) {
    assert.ok(known.has(p), p);
  }
  // Not paths: the docs page's top-level price and code options, the styler's gradients, the
  // section headings' objects, an unused theme part, custom form fields' properties.
  for (const p of ["showPrice", "minNights", "code.enabled", "theme._gradients", "theme", "localization", "theme.shadows.small", "labelText", "type"]) {
    assert.ok(!known.has(p), p);
  }
});

test("optionPaths and unknownPaths: leaves, arrays as one leaf, invented paths found", () => {
  const options = {
    apiKey: "k",
    showPrice: false,
    theme: { colors: { primary: "#000", button: { normal: { background: "#111" } } } },
    localization: { terms: { urls: [{ text: "terms", url: "/terms" }] } },
    customFormFields: [{ type: "text" }],
  };
  assert.deepEqual(optionPaths(options), [
    "apiKey",
    "showPrice",
    "theme.colors.primary",
    "theme.colors.button.normal.background",
    "localization.terms.urls",
    "customFormFields",
  ]);
  assert.deepEqual(unknownPaths(options, known), ["showPrice", "theme.colors.primary"]);
});

test("every example in the skill and its reference uses only paths the reference lists", () => {
  const blocks = [...codeBlocks(reference), ...codeBlocks(read("skills/bookla-booking-widget/SKILL.md"))];
  let calls = 0;
  for (const code of blocks) {
    for (const options of optionsOf(code.replace(/\/\* step 3 \*\//, ""))) {
      calls++;
      assert.deepEqual(unknownPaths(options, known), [], code.slice(0, 120));
    }
  }
  assert.equal(calls, 4, "setup, light, dark and the skill's step 4");
});

test("nonHexColours flags every colour but six-digit hex, and skips borders", () => {
  const options = { theme: { colors: {
    background: "#F4F1FB", text: "rgb(45, 42, 62)", success: "#0a0", border: "1px solid #eee",
    button: { normal: { background: "linear-gradient(135deg, #0f766e, #134e4a)", text: "#ffffff", border: "none" } },
  } } };
  assert.deepEqual(nonHexColours(options), ["theme.colors.text", "theme.colors.success", "theme.colors.button.normal.background"]);
  assert.deepEqual(nonHexColours({ apiKey: "x" }), []);
});

test("every colour in the skill's examples and the widget smoke page is six-digit hex", () => {
  const blocks = [...codeBlocks(reference), ...codeBlocks(read("skills/bookla-booking-widget/SKILL.md"))];
  const page = [...read("evals/smoke/widget-site/index.html").matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n");
  const all = [...blocks, page].flatMap((code) => optionsOf(code.replace(/\/\* step 3 \*\//, "")));
  assert.ok(all.length >= 5);
  for (const options of all) assert.deepEqual(nonHexColours(options), []);
});

test("the dark example sets every surface, as the reference tells a dark site to", () => {
  const dark = codeBlocks(reference).map(optionsOf).flat().find((o) => o.theme?.colors?.background === "#0b1220");
  assert.ok(dark, "the dark example");
  const set = new Set(optionPaths(dark.theme.colors).map((p) => `theme.colors.${p}`));
  // colors.border stays none: the widget draws it twice (widget-options.md).
  const surfaces = [...known].filter((p) => p.startsWith("theme.colors.") && p !== "theme.colors.border" && /\.(background|text|secondaryText|border)$/.test(p));
  assert.deepEqual(surfaces.filter((p) => !set.has(p)), []);
});

test("normaliseColour compares the forms a page and a browser write", () => {
  assert.equal(normaliseColour("#0F766E"), "rgb(15, 118, 110)");
  assert.equal(normaliseColour("#fff"), "rgb(255, 255, 255)");
  assert.equal(normaliseColour("rgb(15,118,110)"), "rgb(15, 118, 110)");
  assert.equal(normaliseColour("rgba(15, 118, 110, 1)"), "rgb(15, 118, 110)");
  assert.notEqual(normaliseColour("rgba(15, 118, 110, 0.5)"), "rgb(15, 118, 110)");
});
