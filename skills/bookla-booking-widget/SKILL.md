---
name: bookla-booking-widget
description: Embed Bookla's ready-made booking widget, or a booking button that leads to it, on an existing website - plain HTML, WordPress, Webflow, Framer, Wix or Shopify - and theme it to match the site's colours, fonts and corners, without building a custom booking flow. Use when the user wants online booking on a page quickly, wants to embed or install a booking widget, booking calendar or appointment scheduler, or works in a site builder. Pins the widget's script version, maps the site's design to the widget's theme, pre-selects a service on a service's own page, and sets the language and options. Needs a company ID and a website key.
license: MIT
metadata:
  author: Bookla
  version: "0.1.0"
---

# Bookla booking widget

The quickest route to online booking: put Bookla's ready-made widget on a page and make it look like the site. The widget is the whole flow (services, days, times, the guest's details, payment), so there is no booking code to write or maintain. It is configured, not programmed: one script, one container, one options object.

**Use this skill** when the user wants booking on a page quickly, or works in a site builder (WordPress, Wix, Shopify, Webflow, Framer).

**Hand over to `bookla-booking-flow`** when they need what the widget cannot do: their own layout or markup for the steps, steps in another order or on separate pages, several services in one booking, booking inside an app's own routing and state, or behaviour beyond `references/widget-options.md`. Say plainly that the widget cannot do it, name the reason, and propose `bookla-booking-flow`. Never patch the widget's markup with CSS or scripts to force it.

## Hard rules

1. **Pin the script.** Use the exact versioned URL from `references/widget-options.md` ("The build"): `https://bookla.pages.dev/booking-widget-standalone-v1.6.3.global.js`. Never an unversioned or "latest" address (it answers `404`), and never a version from memory or another page: the options in the reference are checked against this build.
2. **Write only option and theme paths that `references/widget-options.md` lists.** The widget ignores unknown keys without an error, so an invented path just does nothing. Where Bookla's docs page differs from the reference (`codeConfig`, `priceConfig`, `daysConfig`), follow the reference.
3. **Only a website key goes in the page.** The key is in the page's source for anyone to read; a website key is made for that (one company's booking routes only). A standard key from the dashboard's API keys page, the "Client access" preset included, acts on the merchant's whole account and must never go in a page. Check the key's kind (step 6) before the page goes live.
4. **The site's design leads.** Map the site's own colours, font and radius into `theme`; never change the site's styles to suit the widget, and never restyle the widget with CSS on its internal elements (`.bkl-*`): the theme is the supported way, and markup changes with releases.
5. **Create no booking without the user's yes.** Verify up to the details step. A booking sends emails and takes a time a customer wanted.

## Workflow

### 1. Get the connection details

The widget needs the **region** (`EU` or `US`, in capitals), the **company ID** and a **website key**.

- **With the Bookla merchant connector** (tools such as `list_companies`): find the company with `list_companies` (ask which one if there are several). Reuse an active key from `list_client_api_keys`; only when there is none, and after the user agrees, call `create_client_api_key` (name "Website"). Those are website keys. Read the services with `list_services` and the plugins with `list_enabled_plugins`.
- **Without it**: ask for the company ID and region. The key must be a website key: Bookla's dashboard cannot make one yet, so if the user has none, suggest connecting the Bookla merchant connector, which can. In a project, ask the user to write the key into the page's code where you leave `<website key>`, or into `.env` as `BOOKLA_API_KEY` for you to copy in; never ask for it in the chat.
- In a chat with no project (a site builder), give the finished code with the region and company ID filled in. Fill in the key only when it came from the connector (`list_client_api_keys`, `create_client_api_key`), which gives website keys only: it is public by design. Otherwise leave `<website key>` and say where one comes from (the connector), and that a key from the dashboard's API keys page must not go in the page. Never print any other key.

### 2. Find where the widget goes

- **A project** (a folder with HTML pages, a theme or a framework): read the pages and the stylesheets. The widget goes where the user said, or on the booking page; ask if neither is clear. One container per widget, inside the page's content column.
- **A site builder**: read `references/site-builders.md` now, and follow the builder's section. Webflow and Framer have Bookla's own app and plugin instead of this script.
- **A booking button**: a link or button in the site's own style that goes to the page with the widget (`/book`, or `#bookla-booking-widget` on the same page; keep the container's `id`, which the init code looks up). The widget itself has no pop-up mode.

### 3. Read the site's design and map it to the theme

Read the site's CSS (custom properties in `:root`, `body`, headings, buttons, links, cards, inputs), or the builder's theme settings, or ask the user for the brand colour and font. Write every colour as six-digit hex (`#0f766e`): convert computed `rgb()` values and `#abc`, and use a gradient's main colour; never `var(--x)`, `rgb()` or a gradient (the reference says why).

| From the site | To the widget's `theme` |
|---|---|
| Page or section background | `colors.background` |
| Body text, muted text | `colors.text`, `colors.secondaryText` |
| Primary button: background, text, border | `colors.button.normal.*`; its hover rule to `.hover.*`; a lighter or greyed version to `.disabled.*` |
| Secondary or outline button | `colors.secondaryButton.*`, `colors.iconButton.*` |
| Brand or accent colour | `colors.item.selected.background` (the chosen day and time), with readable `text` on it |
| Cards and their borders | `colors.item.normal.*`, `colors.list.*`; leave `colors.border` at `none` (the reference says why) |
| Inputs | `colors.form.normal.*` |
| Font stack (one the site already loads) | `typography.fontFamily`; base and heading sizes to `fontSize.base`, `.large` |
| Corner radius of cards and buttons | `spacing.borderRadius`, `spacing.item.borderRadius`, `spacing.button.borderRadius` |
| Error and success colours | `colors.error`, `colors.success` |

Set all three button states and all four item states, not only `normal`. **On a dark site, set every surface** (`item`, `list`, `summary`, `form`, `secondaryButton`, `iconButton`): they default to white. The reference has a complete light and a complete dark example.

### 4. Write the code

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
        showServiceSelector: true, // or serviceId: "<service ID>" on a service's own page
        theme: { /* step 3 */ },
      });
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
  })();
</script>
```

- **Which services.** A general booking page: `showServiceSelector: true`. A service's own page: `serviceId` with that service's ID, and no `showServiceSelector`. One of the two is required. Some of the services: `showServiceSelector: true` with `servicesConfig.services` listing each one; the list then shows only those, in that order, so renaming one service this way hides every service not listed.
- **Language.** The widget has no translations: `localization.locale` sets only date and price formats. On a site in another language, set `locale` and write every string of the reference's Localization table in that language, and tell the user that a few error messages stay in English (the reference lists them). On an English site, change only the strings the user asks for.
- **Options the business needs**, from the plugins (`list_enabled_plugins`, or ask): `codeConfig: { enabled: true }` when it sells promo codes, gift cards or memberships; `addonsEnabled: true` with the Add-ons plugin; `termsEnabled: true` with `localization.terms` when the site has booking terms. Keep `guestEnabled` as it is (on).
- Several pages: the same block on each, with that page's `serviceId`; or, in a project, one shared script file with the options and only the container and `serviceId` per page.

### 5. Content Security Policy

If the site sends a Content Security Policy (a header or a `<meta>` tag), add the hosts and sources in `references/site-builders.md`, "Content Security Policy". Without them the widget stays blank.

### 6. Verify

1. **Read the services and check the key's kind.** In a project with Node.js 18 or later, run this with the page's path. It prints the services and the key's kind, never the key:

   ```bash
   node --input-type=module -e '
   const page = (await import("node:fs")).readFileSync(process.argv[1], "utf8");
   const get = (k) => new RegExp(`${k}\\s*:\\s*["\x27]([^"\x27]+)["\x27]`).exec(page)?.[1];
   const [key, region, company] = [get("apiKey"), get("region")?.toLowerCase(), get("companyId")];
   if (!key || !region || !company) throw new Error("apiKey, region or companyId not found in the page");
   const api = `https://${region}.bookla.com/api/v1`, headers = { "x-api-key": key };
   const s = await fetch(`${api}/client/companies/${company}/services`, { headers });
   if (!s.ok) console.log("services:", s.status, "- check the region, company ID and key");
   else for (const x of await s.json()) console.log(x.id, x.type, x.name);
   const r = await fetch(`${api}/companies/${company}`, { headers });
   const code = (await r.json().catch(() => ({}))).code ?? "";
   console.log(r.status === 403 && code === "client_key_route_not_allowed" ? "a website key" : r.status === 401 ? "key refused: check the region and the key" : "NOT a website key: replace it before the page goes live");' <file with the options>
   ```

   A `serviceId` must be one of the IDs listed. Anything but "a website key" must come out of the page (rule 3); if it was committed to a shared or public repository, the user makes a new key.
2. **Load the page and walk the widget** with a browser tool if you have one; otherwise serve the folder (`npx serve`, `python3 -m http.server`) and ask the user to click through. The services (or the pre-selected one) show; pick a day and a time; continue to the details step, and stop there (rule 5). The browser console shows no Bookla error. If the widget opens on "Failed to load available times" with only Reload, the day it opened on has no free times (`references/widget-options.md`, "What the widget does on its own"): it is not a bug in your code. For the check only, add `preselectedDate: new Date("<a day with free times>T00:00:00")` (local time; a date-only string is UTC and opens on the day before west of UTC), walk the widget, then remove it; never ship a fixed date. Tell the user customers see that screen on days with no free times.
3. **Check the theme against the site:** with the browser tool, compare the computed `background-color` and `color` of `.bkl-widget`, and the `background-color` of the primary button once a time is chosen, with the site's values from step 3.

Finish with a short report: where the widget is, the pinned version, the theme mapping (site value → theme path), the options set, the CSP change if any, what was verified, and what the user still checks (a booking with their yes; a paid service in Wix, `references/site-builders.md`).

## References

| File | Read it |
|---|---|
| `references/widget-options.md` | Before writing any option: the pinned build, every option and theme path with its default, localization, and full light and dark examples |
| `references/site-builders.md` | For WordPress, Wix, Shopify, Webflow or Framer, and when the site has a Content Security Policy |
| `references/api-basics.md` | Regions and the website key. It is shared with the skills that call the API themselves: its env file and client notes are theirs; here the key goes in the widget's options |

## Not in this skill

- A booking flow built in the site's own code and markup: `bookla-booking-flow`. A whole new website: `bookla-booking-website`.
- Customer sign-in and "my bookings": `bookla-client-accounts`.
- Selling memberships and gift cards: `bookla-memberships-gift-cards`.
- Creating services, prices and working hours: `bookla-setup-business`.
