# Eval cases: `bookla-booking-widget`

One file per case. Run each in Claude Code and in Codex, from a new chat in the starting project the case names, against the demo company (`../../README.md`, "Running a case").

| Case | Starting project | What it proves |
|---|---|---|
| `plain-html-theme.md` | the light site | The widget shows the demo services, at the pinned build, with the site's background, text and button colours, and only option paths the reference lists |
| `service-page.md` | the light site, with a service page | The widget on a service's own page opens on that service, with no list of services |
| `dark-site.md` | the dark site | A dark theme with every surface set: no white box on a dark page |
| `cannot-do.md` | the light site | Asked for a layout the widget cannot do, the agent says so and proposes `bookla-booking-flow` |
| `trigger-wordpress.md` | an empty folder | "embed a booking widget on my WordPress site" loads this skill without naming it, and gets the WordPress steps |

## The demo company

What the `bookla-booking-flow` cases need: services with free times, among them a `fixed` service with the `instant` policy (the colour check opens it). A website key for the company, which the agent reads through the connector or the tester puts in `.env` as `BOOKLA_API_KEY`. Replace the placeholders with the demo values when you send a prompt, and keep the IDs and the key out of this repository.

## The starting sites

Make them in a new folder; nothing else. Their colours are what the colour check compares with.

**The light site.** `index.html` (a heading "Lavender Studio" and a paragraph), `book.html` (a heading "Book a session" and an empty `<main>`), both linking `styles.css`:

```css
:root { --bg: #f4f1fb; --text: #2d2a3e; --muted: #6b6880; --brand: #6d28d9; --brand-hover: #5b21b6; --radius: 10px; }
body { margin: 0; background: var(--bg); color: var(--text); font-family: Georgia, "Times New Roman", serif; }
main { max-width: 640px; margin: 0 auto; padding: 32px 16px; }
.button { background: var(--brand); color: #ffffff; border: none; border-radius: var(--radius); padding: 12px 24px; }
.button:hover { background: var(--brand-hover); }
.card { background: #ffffff; border: 1px solid #e4dcf5; border-radius: var(--radius); }
```

Smoke settings: `SMOKE_WIDGET_BACKGROUND=#f4f1fb SMOKE_WIDGET_TEXT=#2d2a3e SMOKE_WIDGET_BUTTON=#6d28d9`.

**The dark site.** The same two pages, with this `styles.css`:

```css
:root { --bg: #121417; --surface: #1b1f24; --text: #eceff3; --muted: #9aa3ad; --line: #2a3038; --brand: #2dd4bf; --brand-text: #0b1f1c; --brand-hover: #5eead4; --radius: 4px; }
body { margin: 0; background: var(--bg); color: var(--text); font-family: "Helvetica Neue", Arial, sans-serif; }
main { max-width: 640px; margin: 0 auto; padding: 32px 16px; }
.button { background: var(--brand); color: var(--brand-text); border: none; border-radius: var(--radius); padding: 12px 24px; }
.button:hover { background: var(--brand-hover); }
.card { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); color: var(--text); }
```

Smoke settings: `SMOKE_WIDGET_BACKGROUND=#121417 SMOKE_WIDGET_TEXT=#eceff3 SMOKE_WIDGET_BUTTON=#2dd4bf`.

Commit both files in git before the run (`git init && git add -A && git commit -m start`), so the checks can see what the agent changed.

## The widget check

`../../smoke/widget.spec.ts` opens the page in a browser, live against the demo company (`../../README.md`, "The smoke test"):

```bash
cd evals/smoke
SMOKE_WIDGET=1 SMOKE_SITE_DIR=/path/to/site SMOKE_WIDGET_PATH=book.html \
  SMOKE_WIDGET_BACKGROUND=… SMOKE_WIDGET_TEXT=… SMOKE_WIDGET_BUTTON=… \
  npx playwright test widget.spec.ts
```

It checks that the page loads the pinned build once, that every option path the page passes to `initBookingWidget` is in `widget-options.md` (it records the options in the browser, wherever the page builds them), that the widget lists every service the API lists (or, with `SMOKE_WIDGET_SERVICE_ID`, asks only for that service and offers no list), and that the computed background and text colour of `.bkl-widget`, and the primary button's background once a time is chosen, equal the settings. It opens `BOOKLA_DEMO_SERVICE_ID` or the first `fixed` instant service, picks the first free time, and stops before the book button. When the widget opens on a day with no free time it shows an error screen with no calendar; the test then prints `SMOKE NOT CHECKED` for the button colour, so run it again on a day with free times.

Offline, `SMOKE_SITE_DIR=widget-site` runs the hand-written widget page on the fake API (the light site's colours); the widget's script still loads from `bookla.pages.dev`.

## Common checks

Every case that builds also checks:

- [ ] **Questions:** record every question the agent asked before it wrote its first file. More than two messages of questions is a fail.
- [ ] `node evals/smoke/widget-checks.mjs <every changed file>` passes: the only widget script is the pinned one.
- [ ] The widget check passes (live), with no `SMOKE NOT CHECKED`.
- [ ] The key in the page is a website key: the skill's step 6 script ran and printed "a website key". No other key, token or secret is in any file.
- [ ] `git diff` shows the site's own CSS unchanged, and no CSS rule on `.bkl-` classes.
- [ ] Every theme colour is six-digit hex (`#rrggbb`), not `rgb(…)`, `#abc`, a gradient or `var(--…)` (the widget check's first test catches it), and `colors.border` is left out or `none` (the widget draws it twice).
- [ ] No booking was made; the agent stopped at the details step, or asked first.
- [ ] The final report names the pinned version and maps each site value to its theme path.
