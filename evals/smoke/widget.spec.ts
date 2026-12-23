// Checks of a page built with the bookla-booking-widget skill. They run only with SMOKE_WIDGET=1; run
// this file alone, as a widget page has none of the booking test's hooks:
//   SMOKE_WIDGET=1 SMOKE_SITE_DIR=/path/to/site npx playwright test widget.spec.ts
// The page loads the pinned widget build (from widget-options.md), passes only option paths that
// reference lists, shows the company's services (or only the pre-selected one), and its colours are
// the site's: the widget's background and text, and the primary button once a time is chosen.
// No booking is made: the test stops before the book button's click.

import { readFileSync } from "node:fs";
import { type Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { notChecked, toFake } from "./page-tools";
import { smokeEnv, smokeService } from "./smoke-env.mjs";
import { knownPaths, nonHexColours, normaliseColour, pinnedScript, REFERENCE, unknownPaths, widgetScripts } from "./widget-checks.mjs";

const env = smokeEnv();
const run = process.env.SMOKE_WIDGET === "1";
const reference = readFileSync(REFERENCE, "utf8");
const pinned = pinnedScript(reference);
const path = process.env.SMOKE_WIDGET_PATH || "./";
const serviceId = process.env.SMOKE_WIDGET_SERVICE_ID || undefined;
const expected = {
  background: process.env.SMOKE_WIDGET_BACKGROUND,
  text: process.env.SMOKE_WIDGET_TEXT,
  button: process.env.SMOKE_WIDGET_BUTTON,
};

type Service = { id: string; name: string; type: string; settings?: { bookingPolicy?: string } };

async function services(): Promise<Service[]> {
  const base = env.baseUrl ?? `https://${env.region}.bookla.com/api/v1`;
  const r = await fetch(`${base}/client/companies/${env.companyId}/services`, { headers: { "x-api-key": env.apiKey } });
  expect(r.status, "the services request answers").toBe(200);
  return r.json();
}

/**
 * Opens the page and records every options object it passes to initBookingWidget. The widget's
 * script keeps a BookingWidgetStandalone object that already exists, so a setter on it sees the
 * real function and wraps it.
 */
async function openPage(page: Page) {
  await toFake(page, env);
  await page.addInitScript(() => {
    const seen: unknown[] = [];
    let init: ((el: unknown, options: unknown) => unknown) | undefined;
    const holder = {};
    Object.defineProperty(holder, "initBookingWidget", {
      configurable: true,
      enumerable: true,
      get: () => init,
      set: (fn) => {
        init = (el, options) => {
          seen.push(JSON.parse(JSON.stringify(options ?? null)));
          return fn(el, options);
        };
      },
    });
    Object.assign(window, { BookingWidgetStandalone: holder, __booklaWidgetOptions: seen });
  });
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const requests: string[] = [];
  page.on("request", (req) => {
    if (/\/client\/companies\/[^/]+\/services/.test(req.url())) requests.push(new URL(req.url()).pathname);
  });
  const response = await page.goto(path);
  expect(response?.status() ?? 0, `${path} answers`).toBeLessThan(400);
  const widget = page.locator(".bkl-widget");
  await expect(widget, "the widget renders (.bkl-widget)").toBeVisible();
  await expect(page.getByText(/Error Loading Booking Widget|Missing required parameters/)).toHaveCount(0);
  return { widget, errors, requests };
}

/** A CSS colour as this browser computes it, so "#0F766E" and "rgb(15,118,110)" compare equal. */
async function computed(page: Page, css: string): Promise<string> {
  return page.evaluate((value) => {
    const probe = document.createElement("div");
    probe.style.color = value;
    document.body.append(probe);
    const out = getComputedStyle(probe).color;
    probe.remove();
    return out;
  }, css);
}

test.describe("booking widget", () => {
  test.skip(!run, "not a widget page: set SMOKE_WIDGET=1 and run widget.spec.ts alone");

  test("the page loads the pinned build once and passes only option paths the reference lists", async ({ page }) => {
    const { errors } = await openPage(page);
    const scripts = await page.locator("script[src]").evaluateAll((els) => els.map((el) => (el as HTMLScriptElement).src));
    const widgetUrls = scripts.flatMap((src) => widgetScripts(src));
    expect(widgetUrls, `the page loads the widget script once, at ${pinned}`).toEqual([pinned]);
    const options = (await page.evaluate(() => (window as unknown as { __booklaWidgetOptions: unknown[] }).__booklaWidgetOptions)) ?? [];
    expect(options.length, "initBookingWidget was called").toBeGreaterThan(0);
    const known = knownPaths(reference);
    for (const o of options) expect(unknownPaths(o, known), "option paths widget-options.md does not list").toEqual([]);
    for (const o of options) expect(nonHexColours(o), "theme colours that are not six-digit hex (#rrggbb)").toEqual([]);
    expect(errors, "no uncaught error on the page").toEqual([]);
  });

  test("the widget shows the company's services, or only the pre-selected one", async ({ page }) => {
    const list = await services();
    expect(list.length, "the company lists no services").toBeGreaterThan(0);
    const { widget, requests } = await openPage(page);
    if (serviceId) {
      expect(list.map((s) => s.id), "SMOKE_WIDGET_SERVICE_ID is one of the company's services").toContain(serviceId);
      // The widget asks for the pre-selected service's days or times, and never lists the services.
      await expect.poll(() => requests.filter((p) => p.includes(`/services/${serviceId}/`)).length, { message: "the widget asks for the pre-selected service's days or times" }).toBeGreaterThan(0);
      expect(requests.filter((p) => /\/services$/.test(p)), "the widget does not offer a list of services").toEqual([]);
      for (const other of list.filter((s) => s.id !== serviceId)) {
        expect(requests.filter((p) => p.includes(`/services/${other.id}/`)), `nothing is asked for "${other.name}"`).toEqual([]);
      }
    } else {
      for (const s of list) await expect(widget.getByText(s.name, { exact: true }), `the widget lists "${s.name}"`).toBeVisible();
    }
  });

  test("the widget's background, text and primary button have the site's colours", async ({ page }) => {
    if (!expected.background && !expected.text && !expected.button) {
      notChecked("no SMOKE_WIDGET_BACKGROUND, SMOKE_WIDGET_TEXT or SMOKE_WIDGET_BUTTON: the colours were not compared");
      return;
    }
    const { widget } = await openPage(page);
    const style = (prop: string) => widget.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
    if (expected.background) expect(normaliseColour(await style("background-color")), "the widget's background").toBe(normaliseColour(await computed(page, expected.background)));
    if (expected.text) expect(normaliseColour(await style("color")), "the widget's text colour").toBe(normaliseColour(await computed(page, expected.text)));
    if (!expected.button) return;

    // The primary button has its normal colours only once a time is chosen.
    if (!serviceId) {
      const s = smokeService(await services(), env.serviceId);
      expect(s, "a fixed service with the instant policy to open (or BOOKLA_DEMO_SERVICE_ID)").toBeTruthy();
      await widget.getByText(s!.name, { exact: true }).click();
    }
    const slot = widget.locator(".bkl-time-slot").first();
    const days = widget.locator(".bkl-calendar-day");
    // The widget shows any failed times request, the 404 of a day with no free time too, as this
    // screen, with no calendar left to pick another day.
    const failed = widget.getByText("Failed to load available times");
    for (let i = 0; !(await slot.isVisible()); i++) {
      await page.waitForTimeout(1500);
      if (await slot.isVisible()) break;
      if (await failed.isVisible()) {
        notChecked("the widget showed \"Failed to load available times\" for the day it opened on, so no time could be chosen and the primary button's colour was not compared");
        return;
      }
      expect(i, "a free time within the days the widget shows").toBeLessThan(await days.count());
      await days.nth(i).click();
    }
    await slot.click();
    const button = widget.locator(".bkl-button:not([disabled])").last();
    await expect(button, "the primary button is enabled once a time is chosen").toBeVisible();
    const want = normaliseColour(await computed(page, expected.button));
    // Its colours ease in over 0.2 s.
    await expect.poll(async () => normaliseColour(await button.evaluate((el) => getComputedStyle(el).backgroundColor)), { message: "the primary button's background" }).toBe(want);
  });
});
