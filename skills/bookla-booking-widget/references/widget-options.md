# Bookla booking widget: options

Every option the booking widget reads, for the build named below. Write only paths from this file: the widget ignores any other key without an error, so a misspelt or invented path fails silently.

## The build

| | |
|---|---|
| Version | **1.6.3** |
| Script | `https://bookla.pages.dev/booking-widget-standalone-v1.6.3.global.js` |
| Global | `BookingWidgetStandalone` (`BookingWidgetStandalone.version` is `"1.6.3"`) |

Use this exact URL. The address without a version (`booking-widget-standalone.global.js`) answers `404`, and an older one lacks fixes. The styler at `https://component.bookla.com` exports this same URL.

This file was written from the docs page (`docs/development/no-code/js-component`) and checked against the widget's source at this version: the served file is byte for byte the source's build. Where the two differ, this file follows the source; "Where the docs page differs" lists each case.

**A new release:** change the version and URL here and in `../SKILL.md` in the same change, compare every table below with the new source, and rerun the theming evals.

## Setup

```html
<div id="bookla-booking-widget"></div>
<script src="https://bookla.pages.dev/booking-widget-standalone-v1.6.3.global.js"></script>
<script>
  (function () {
    function start() {
      BookingWidgetStandalone.initBookingWidget(document.getElementById("bookla-booking-widget"), {
        apiKey: "<website key>",
        region: "EU",
        companyId: "<company ID>",
        showServiceSelector: true,
      });
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
  })();
</script>
```

- Load the script **once** per page, before the init code. For two widgets on one page, give each its own container `id` and call `initBookingWidget` once per container.
- The widget renders into the container, in the page itself (no frame, no shadow DOM), and takes the container's width. Its root element has the class `bkl-widget`.
- It shows an error box in the container when `companyId` is missing, or when neither `serviceId` nor `showServiceSelector: true` is given.

## Required

| Option | Type | Notes |
|---|---|---|
| `apiKey` | string | The company's **website key**. |
| `region` | `"EU"` \| `"US"` | Capitals. The API is `https://eu.bookla.com/api` or `https://us.bookla.com/api`. Default `"US"`: always set it. |
| `companyId` | string | The company's ID. |
| `serviceId` | string | **Or** `showServiceSelector: true`. One of the two is required. |

## Behaviour

Top-level options. "Default" is what the widget does when the option is left out.

| Option | Type | Default | Effect |
|---|---|---|---|
| `serviceId` | string | none | Starts on this service: no service list. For a service's own page. |
| `showServiceSelector` | boolean | `false` | Starts with the list of the company's services. Leave it out (or `false`) when `serviceId` is set: with both, the widget starts on the service with no way back to the list. |
| `servicesConfig` | object | none | `{ services: [{ serviceId, title?, description?, hideResourcePicker?, selectResourceTitle?, anyResourceOption? }] }`. With any item, the list shows **only the listed services, in the listed order**, each with its own title, description and resource picker: list every service to offer, also to rename just one. Ignored with `serviceId`. |
| `ticketsConfig` | object | none | `{ tickets: [{ ticketId, title? }] }`: renames ticket types. |
| `hideResourcePicker` | boolean | `false` | Hides the staff, room or court choice; the time decides the resource. |
| `guestEnabled` | boolean | `true` | Guest checkout with name and email. Keep it `true`: with `false` the book button reads "Please Log In to Book" and opens `localization.times.loginUrl` (`/login`). |
| `termsEnabled` | boolean | `false` | A terms checkbox before booking. Set its text and links in `localization.terms`. |
| `addonsEnabled` | boolean | `false` | An add-ons step after the time, for businesses with the Add-ons plugin. |
| `codeConfig` | object | `{ enabled: false, required: false }` | `enabled: true` shows a code field (promo code, gift card or membership code); `required: true` makes it mandatory. |
| `priceConfig` | object | `{ showPrice: true, showComparedPrice: true, showDecimalPlaces: true }` | Whether prices, crossed-out compared prices and decimals show. |
| `daysConfig` | object | `{ minNights: 1, maxNights: 365 }` | Stays (`days` services): fewest and most nights. |
| `transitionType` | `"slide"` \| `"fade"` \| `"flip"` \| `"stack"` | `"stack"` | The animation between steps. |
| `preselectedDate` | `Date` | today | The day the calendar opens on. A JavaScript `Date` in local time: `new Date(2027, 2, 1)` (months count from 0) or `new Date("2027-03-01T00:00:00")`. Never a string, and never `new Date("2027-03-01")`: a date-only string is UTC midnight, so west of UTC the widget opens on the day before. |
| `customFormFields` | array | `[]` | Extra fields on the details step (below). |
| `theme` | object | below | Colours, spacing and type. |
| `localization` | object | below | Every word the widget shows, and the date and price format. |
| `debug` | boolean | `false` | Logs to the browser console. Never leave it on in a live site. |

### Custom form fields

Each item of `customFormFields`:

| Property | Type | Notes |
|---|---|---|
| `type` | `"text"` \| `"number"` \| `"textarea"` \| `"phone"` \| `"url"` \| `"select"` \| `"multiselect"` | |
| `labelText` | string | The field's label. |
| `required` | boolean | |
| `errorText` | string | Shown when a required field is empty. Set it on every field. |
| `inputWidth` | `"auto / span 1"` \| `"auto / span 2"` | Half or full width. Set it on every field. |
| `options` | string | For `select` and `multiselect`: the choices, separated by commas. |

## Theme

Pass only what changes; the rest keeps its default. **Every colour is six-digit hex** (`"#0f766e"`): never `rgb()`, three-digit `#abc`, a name, a gradient or `var(--brand)`. The widget appends alpha digits to some colours (`success` + `30` for the success circle, `error` + `10`, `secondaryText` + `10`), writes others to `background-color`, where a gradient is invalid, and puts `colors.text` into an SVG image, where a CSS variable does not resolve. Convert what the site uses: `rgb(15, 118, 110)` → `#0f766e`, `#abc` → `#aabbcc`; for a gradient, take its main colour. Borders are CSS border shorthands (`"1px solid #e5e7eb"`, `"none"`). Sizes are numbers in pixels; a padding may also be a CSS padding string (`"12px 24px"`).

### Colours

| Path | Default | What it colours |
|---|---|---|
| `colors.background` | `#ffffff` | The widget's background |
| `colors.text` | `#111827` | Titles and main text |
| `colors.secondaryText` | `#6b7280` | Descriptions, labels, muted text |
| `colors.border` | `none` | **Leave it at `none`.** The widget draws it twice: around the widget, and again around the booking steps inside it, which have no padding, so the calendar, times and buttons touch that inner line. Some parts also read it as a bare colour (`1px solid <value>`), which a shorthand breaks. Card borders go in `item` and `list`. |
| `colors.error` | `#ef4444` | Errors |
| `colors.success` | `#22c55e` | Success marks |
| `colors.button.normal.background` | `#000000` | **Primary button** (Continue, Book) |
| `colors.button.normal.text` | `#ffffff` | Its text |
| `colors.button.normal.border` | `none` | Its border |
| `colors.button.hover.background` / `.text` / `.border` | as `normal` | Primary button under the pointer |
| `colors.button.disabled.background` / `.text` / `.border` | as `normal` | Primary button before a time is chosen (also drawn at half opacity) |
| `colors.secondaryButton.normal.background` / `.text` / `.border` | `#ffffff` / `#000000` / `1px solid #e5e7eb` | Back, Book again, the details form's back button |
| `colors.secondaryButton.hover.background` / `.text` / `.border` | `#f3f4f6` / `#000000` / `1px solid #e5e7eb` | |
| `colors.secondaryButton.disabled.background` / `.text` / `.border` | as `normal` | |
| `colors.iconButton.normal.background` / `.text` / `.border` | as `secondaryButton` | Icon buttons: month arrows, plus and minus |
| `colors.iconButton.hover.background` / `.text` / `.border` | as `secondaryButton` | |
| `colors.iconButton.disabled.background` / `.text` / `.border` | as `secondaryButton` | |
| `colors.item.normal.background` / `.text` / `.secondaryText` / `.border` | `#ffffff` / `#111827` / `#6b7280` / `1px solid #e5e7eb` | Days, times, resources, services in the list |
| `colors.item.selected.background` / `.text` / `.secondaryText` / `.border` | `#000000` / `#ffffff` / `#ffffff` / `1px solid #e5e7eb` | The chosen day, time or option |
| `colors.item.hover.background` / `.text` / `.secondaryText` / `.border` | `#f3f4f6` / `#111827` / `#6b7280` / `1px solid #e5e7eb` | |
| `colors.item.disabled.background` / `.text` / `.secondaryText` / `.border` | `#ffffff` / `#6b7280` / `#6b7280` / `1px solid #e5e7eb` | Days and times that cannot be chosen |
| `colors.list.normal.background` / `.text` / `.secondaryText` / `.border` | `#ffffff` / `#111827` / `#6b7280` / `1px solid #e5e7eb` | Rows in the service list, tickets, add-ons, the chosen service's header |
| `colors.list.selected.background` / `.text` / `.secondaryText` / `.border` | `#ffffff` / `#111827` / `#6b7280` / `1px solid #111827` | |
| `colors.summary.background` / `.text` / `.secondaryText` / `.border` | `#ffffff` / `#111827` / `#6b7280` / `1px dashed #e5e7eb` | The confirmation and pending screens, the tickets summary |
| `colors.form.normal.background` / `.text` / `.border` | `#ffffff` / `#111827` / `1px solid #e5e7eb` | Inputs: details, code, add-ons, terms |
| `colors.form.error.background` / `.text` / `.border` | `#ffffff` / `#111827` / `1px solid #ef4444` | Inputs with an error |

Every surface defaults to white. **On a dark site set every `background`, `text`, `secondaryText` and `border` in the table** (except `colors.border`, which stays `none`), the `hover` and `disabled` states too; one left out shows a white box, often with light text on it.

### Spacing

| Path | Default | |
|---|---|---|
| `spacing.padding` | `24` | Inside the widget's edge |
| `spacing.borderRadius` | `12` | The widget's corners |
| `spacing.gridGap` | `8` | Between items in a grid (times, days) |
| `spacing.rowGap` | `16` | Between rows |
| `spacing.sectionGap` | `24` | Between sections |
| `spacing.text.gap` | `4` | Between lines of text |
| `spacing.text.labelGap` | `8` | Between a label and its field |
| `spacing.button.padding` / `.borderRadius` / `.gridGap` | `"12px 24px"` / `12` / `12` | Buttons; `gridGap` is between two buttons side by side |
| `spacing.iconButton.padding` / `.borderRadius` | `8` / `8` | |
| `spacing.item.padding` / `.borderRadius` | `8` / `12` | |
| `spacing.list.padding` / `.borderRadius` | `"8px 8px 8px 16px"` / `12` | |
| `spacing.summary.padding` / `.borderRadius` | `16` / `12` | |
| `spacing.form.padding` / `.borderRadius` | `8` / `12` | |

### Typography

| Path | Default | |
|---|---|---|
| `typography.fontFamily` | `"Inter, system-ui, sans-serif"` | A CSS font stack. The widget loads no font: use one the site already loads. |
| `typography.fontSize.base` / `.large` | `16` / `18` | Pixels; `large` is for titles |
| `typography.fontWeight.normal` / `.medium` | `400` / `500` | |
| `typography.lineHeight.title` / `.text` | `1.3` / `1.35` | Multipliers |

## Localization

The widget has **no built-in translations**. `localization.locale` (default `"en-US"`) sets only the date, time and price formats; the words come from these strings, in English by default. **A few messages are fixed in English** and no option changes them: "Failed to load available times" (the empty-day screen below), "Failed to load service data", "Failed to load service information", "Failed to load services. Please try again.", "No services available", "Unable to validate add-ons pricing", "Failed to submit booking", and the API's own error messages after a refused booking. For a site in another language, set `locale` (`"lv"`, `"de-DE"`) and write **every** string below in that language.

| Path | English default |
|---|---|
| `locale` | `en-US` |
| `serviceSelection.title` / `.description` | Select Service / Please select a service to continue |
| `resource.selectResourceTitle` / `.anyResourceOption` | Select Resource / Any Resource |
| `duration.selectTitle` | Duration |
| `group.selectTitle` | Participants |
| `tickets.selectTicketsTitle` / `.selectTicketsDescription` | Select Tickets / Please select the number of tickets |
| `tickets.noTicketsAvailable` / `.continueButton` / `.ticketsSummaryTitle` | No tickets available / Continue / Tickets Summary |
| `days.checkIn` / `.checkOut` / `.night` / `.nights` | Check-in / Check-out / night / nights |
| `times.selectTimeTitle` / `.noAvailableTimes` / `.loadingText` / `.continueButton` | Select Time / No available times / Loading times... / Continue |
| `times.loginUrl` | `/login` (used only with `guestEnabled: false`) |
| `guestForm.firstNameFieldLabel` / `.firstNameFieldError` | First Name / Please enter your first name |
| `guestForm.lastNameFieldLabel` / `.lastNameFieldError` | Last Name / Please enter your last name |
| `guestForm.emailFieldLabel` / `.emailFieldError` / `.emailFieldInvalidError` | Email / Please enter your email / Please enter a valid email |
| `form.isRequiredText` / `.selectOption` | is required / Select an option |
| `code.fieldLabel` / `.fieldError` / `.notFoundError` | Subscription or Promo Code / Invalid code / Code not found |
| `addons.title` / `.required` / `.selectOption` / `.totalLabel` | Add-ons / Required / Select an Option / Total Add-ons |
| `terms.acceptText` | I accept the terms and conditions |
| `terms.urls` | `[{ text: "terms and conditions", url: "/terms" }]`: the links in `acceptText`. An array replaces the default whole. |
| `successScreen.title` / `.description` / `.bookAgain` | Booking Confirmed / (below) / Book Again |
| `pendingScreen.title` / `.description` / `.bookAgain` | Booking Pending / (below) / Book Again |
| `errorScreen.title` / `.description` / `.reload` | Error / An error occurred while processing your request. Please try again later. / Reload |
| `bookButton` / `loginButton` / `backButton` / `loadingText` | Book Now / Please Log In to Book / Back / Loading... |

The success and pending descriptions take `{{date}}`, `{{time}}` and `{{email}}`, and `\n` for a line break. The defaults: "Your booking has been scheduled for \n{{date}} at {{time}}.\n\nA confirmation email has been sent to {{email}}." and, pending, "…You will receive a confirmation email at {{email}} once the booking is confirmed."

## What the widget does on its own

- Lists services, resources, days and free times, in the company's time zone, with Bookla's prices.
- Books as a guest. A service with online payment sends the customer to the payment page in the same tab (`window.location`); the payment provider then returns them to the business's return addresses in its Bookla payment settings. The widget has no return page of its own.
- With `codeConfig.enabled`, checks the code with Bookla and shows the checked price.
- Opens on today, or on `preselectedDate`. When that day has no free times, the times request fails (`404`) and the widget shows "Failed to load available times" with only a Reload button and no calendar. This is the widget's limit, not a mistake in the page: customers see it on such days too.

## Where the docs page differs

The docs page (`js-component`) shows the script at v1.6.2 and differs from the widget's source here. Follow this file.

| Docs page | The widget at 1.6.3 |
|---|---|
| `showPrice`, `showComparedPrice`, `showDecimalPlaces` at the top level | Read only inside `priceConfig` |
| `minNights`, `maxNights` at the top level | Read only inside `daysConfig` |
| `code.enabled`, `code.required` | Read only as `codeConfig.enabled`, `codeConfig.required` |
| `serviceId` optional, `showServiceSelector` default `false` | One of the two is required |
| `transitionType` default `"slide"` | `"stack"` |
| `spacing.borderRadius` 8, `lineHeight.title` 1.4, `lineHeight.text` 1.6 | 12, 1.3, 1.35 |
| Gradients through a `_gradients` key | `_gradients` is the styler's own field and the widget ignores it; the widget takes no gradients (six-digit hex only) |
| `locale` `"en"` | `"en-US"`; it formats dates and prices only |

## Example: a light site

A cream page with a teal brand colour, dark text and rounded corners.

```js
BookingWidgetStandalone.initBookingWidget(document.getElementById("bookla-booking-widget"), {
  apiKey: "<website key>",
  region: "EU",
  companyId: "<company ID>",
  showServiceSelector: true,
  theme: {
    colors: {
      background: "#fdf6ec",
      text: "#1f2937",
      secondaryText: "#6b7280",
      button: {
        normal: { background: "#0f766e", text: "#ffffff", border: "none" },
        hover: { background: "#115e59", text: "#ffffff", border: "none" },
        disabled: { background: "#99c9c4", text: "#ffffff", border: "none" },
      },
      secondaryButton: {
        normal: { background: "#fdf6ec", text: "#0f766e", border: "1px solid #0f766e" },
        hover: { background: "#f3e9d8", text: "#115e59", border: "1px solid #115e59" },
        disabled: { background: "#fdf6ec", text: "#99c9c4", border: "1px solid #99c9c4" },
      },
      item: {
        normal: { background: "#ffffff", text: "#1f2937", secondaryText: "#6b7280", border: "1px solid #eaddc8" },
        hover: { background: "#f3e9d8", text: "#1f2937", secondaryText: "#6b7280", border: "1px solid #eaddc8" },
        selected: { background: "#0f766e", text: "#ffffff", secondaryText: "#d1fae5", border: "1px solid #0f766e" },
        disabled: { background: "#fdf6ec", text: "#b8b1a6", secondaryText: "#b8b1a6", border: "1px solid #f3e9d8" },
      },
    },
    spacing: { borderRadius: 16, button: { padding: "12px 24px", borderRadius: 999, gridGap: 12 }, item: { padding: 10, borderRadius: 10 } },
    typography: { fontFamily: "\"Source Sans 3\", system-ui, sans-serif", fontSize: { base: 16, large: 20 } },
  },
});
```

## Example: a dark site

Every surface set, as a dark site needs.

```js
BookingWidgetStandalone.initBookingWidget(document.getElementById("bookla-booking-widget"), {
  apiKey: "<website key>",
  region: "US",
  companyId: "<company ID>",
  serviceId: "<service ID>",
  theme: {
    colors: {
      background: "#0b1220",
      text: "#e5e7eb",
      secondaryText: "#94a3b8",
      error: "#f87171",
      success: "#4ade80",
      button: {
        normal: { background: "#f59e0b", text: "#111827", border: "none" },
        hover: { background: "#fbbf24", text: "#111827", border: "none" },
        disabled: { background: "#78531a", text: "#1f2937", border: "none" },
      },
      secondaryButton: {
        normal: { background: "#111a2e", text: "#e5e7eb", border: "1px solid #334155" },
        hover: { background: "#1e293b", text: "#ffffff", border: "1px solid #475569" },
        disabled: { background: "#111a2e", text: "#64748b", border: "1px solid #1e293b" },
      },
      iconButton: {
        normal: { background: "#111a2e", text: "#e5e7eb", border: "1px solid #334155" },
        hover: { background: "#1e293b", text: "#ffffff", border: "1px solid #475569" },
        disabled: { background: "#111a2e", text: "#64748b", border: "1px solid #1e293b" },
      },
      item: {
        normal: { background: "#111a2e", text: "#e5e7eb", secondaryText: "#94a3b8", border: "1px solid #1e293b" },
        hover: { background: "#1e293b", text: "#ffffff", secondaryText: "#cbd5e1", border: "1px solid #334155" },
        selected: { background: "#f59e0b", text: "#111827", secondaryText: "#1f2937", border: "1px solid #f59e0b" },
        disabled: { background: "#0b1220", text: "#475569", secondaryText: "#475569", border: "1px solid #111a2e" },
      },
      list: {
        normal: { background: "#111a2e", text: "#e5e7eb", secondaryText: "#94a3b8", border: "1px solid #1e293b" },
        selected: { background: "#111a2e", text: "#ffffff", secondaryText: "#cbd5e1", border: "1px solid #f59e0b" },
      },
      summary: { background: "#111a2e", text: "#e5e7eb", secondaryText: "#94a3b8", border: "1px dashed #334155" },
      form: {
        normal: { background: "#0b1220", text: "#e5e7eb", border: "1px solid #334155" },
        error: { background: "#0b1220", text: "#e5e7eb", border: "1px solid #f87171" },
      },
    },
    spacing: { borderRadius: 8, button: { borderRadius: 6 }, item: { borderRadius: 6 }, form: { borderRadius: 6 } },
    typography: { fontFamily: "Inter, system-ui, sans-serif" },
  },
});
```
