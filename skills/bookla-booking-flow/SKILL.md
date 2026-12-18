---
name: bookla-booking-flow
description: Add online booking with Bookla to an existing website, page, component or app - a service picker, an availability calendar with free times, a guest checkout with payment, the confirmation and a manage-booking page. Use when the user wants to add booking, reservations, appointments, classes, event or tour tickets, rentals or multi-day stays (check-in and check-out) to a site or app, or to connect a booking form, availability calendar or checkout to their Bookla account. Works in any stack (plain HTML, React, Next.js, Vue, Svelte, Astro) through the Bookla client API and a website key.
license: MIT
metadata:
  author: Bookla
  version: "0.1.0"
---

# Bookla booking flow

Add a working booking flow to a project that already exists. The customer picks a service, a date and a time, enters their details and pays if the service asks for it. They then see the confirmation and can manage the booking later from a link. Everything goes through the Bookla **client API** with a **website key**: a key made for browsers, limited to one company's booking routes.

This file says what to do and in which order. The details are in `references/`, and each step names the file to read. The client in `assets/` wraps every route, so no endpoint is written by hand.

## Hard rules

These hold in every project. Each rule has its reason, because the shortcut it forbids looks harmless and fails later, in front of a customer.

1. **Show times in the company's time zone, and name the zone** ("Times are shown in Riga time"). Every time from Bookla is UTC. The business works in its own zone, and a customer abroad must see the hour they have to arrive. Use `formatInZone(iso, timeZone)` with the `timeZone` from the API, and name the zone by its city (`Europe/Riga` is Riga). Build a day's window with `dayRangeInZone(day, timeZone)`. Never use `new Date()` midnights or the browser's zone for a time window: they show the wrong day's times. Date-only arithmetic to draw a calendar is fine.
2. **Money is in hundredths of the currency unit, for every currency** (JPY too). Format it with `formatMoney(amount, currency)` and the currency the API gave. Your own arithmetic gets JPY and three-decimal currencies wrong.
3. **Prices come from the API. Never compute them in the page.** Price rules, ticket prices, taxes, codes and add-ons are worked out by Bookla. A price added up in the browser differs from what the customer is charged. Show the slot's `price`, the code check's `price`, the add-on check's `total` and, after booking, the booking's `price`. The only sums a page makes are the ones a reference gives from the API's numbers, such as the refund in the cancel dialog (`references/guest-manage-booking.md`).
4. **`resourceID` and `startTime` come from a slot the API returned.** The resource is the key of `times` the slot was listed under. Send `startTime` exactly as returned. A time rebuilt from a formatted string or from arithmetic is off by a zone or a second, and the booking is refused.
5. **Check a code with the exact booking, and send it only when `canApply` is true.** A code that does not apply is ignored by the booking without an error, and the customer is charged the full price they did not expect. A code typed but never checked is never sent: check it before booking, or ask the customer to apply or clear it.
6. **On `409`, fetch the times again and ask the customer to pick again.** The time was taken in the meantime. Keep every other choice. For `409 booking_in_progress`, wait a second and retry once.
7. **Only the website key goes in browser code. Never a standard or backend key.** Those keys act on the merchant's whole account, and anything in a page is public.
8. **Never ask for the key in the chat, and never print it.** Chat transcripts and tool output are stored and often shared, so a key typed or printed there is exposed. It goes in the project's env file: the user writes it there, or you write it through the connector (step 2).
9. **Create no booking without the user's yes, not even a probe.** A booking is a write in the merchant's account: it can send emails, take a time a customer wanted, or start a payment. The references show every answer, so no booking is needed to learn its shape.

## Workflow

### 1. Find the project's stack and follow it

Read `package.json`, the framework config, the router, and two or three existing components and styles. Build the flow with the project's own framework, components, styling, data fetching and form handling. **Do not add a framework, a UI kit or a state library to add a booking form.** A plain HTML site gets plain HTML and a `<script type="module">`.

Find where the flow goes: the page or component the user named, or ask. Keep the flow inside the existing layout.

### 2. Get the connection details

The flow needs three values: the **region** (`eu` or `us`), the **company ID** and the **website key**.

- **Env file.** Region, company ID and key go in the project's env file, under the names in `references/api-basics.md` ("The website key"): `BOOKLA_REGION`, `BOOKLA_COMPANY_ID` and `BOOKLA_API_KEY`, with the framework's public prefix (`VITE_`, `NEXT_PUBLIC_`, `PUBLIC_`). Add the names without values to `.env.example`. Check that `.gitignore` covers the env file, and create `.gitignore` if the project has none. `.gitignore` does nothing for a file git already tracks: if `git ls-files` lists the env file, run `git rm --cached` on it too.
- **Plain HTML** has no build step to read an env file. Add `write-config.mjs` (Node.js 20.12 or later), with the path of the page's scripts:

  ```js
  // Writes js/config.js from .env, or on the host, which has no .env, from its settings.
  import { existsSync, readFileSync, writeFileSync } from "node:fs";
  import { parseEnv } from "node:util";
  // Reads the file itself: a BOOKLA_API_KEY exported in the shell (a merchant key, say) must never reach the page.
  const env = existsSync(".env") ? parseEnv(readFileSync(".env", "utf8")) : process.env;
  const config = { region: env.BOOKLA_REGION, companyId: env.BOOKLA_COMPANY_ID, apiKey: env.BOOKLA_API_KEY };
  if (!config.region || !config.companyId || !config.apiKey) throw new Error("Set BOOKLA_REGION, BOOKLA_COMPANY_ID and BOOKLA_API_KEY");
  writeFileSync("js/config.js", `export default ${JSON.stringify(config)};\n`);
  ```

  Add `config.js` to `.gitignore` (and `git rm --cached` it if git tracks it). Load it with `await import("./config.js")` in a `try`, and show "Booking is not available" when it is missing, so the section is never blank. Tell the user to run `node write-config.mjs` before serving, and in the deploy's build step with the three variables set in the host's settings: a site deployed from git has no `config.js` otherwise. Modules do not load from `file://`: serve the folder (`npx serve`, `python3 -m http.server`).
- **With the Bookla merchant connector** (tools such as `list_companies` and `list_services`): find the company with `list_companies`, and ask which one if there are several. If the env file has no key, call `list_client_api_keys` and reuse a key. Only when there is none, and after the user agrees, call `create_client_api_key`. Write the value into the env file yourself, and do not repeat it in the chat.
- **Without the connector**, ask the user for the company ID and region. Ask them to put the website key in the env file themselves. Bookla's dashboard cannot make website keys yet: a key from its API keys page, the "Client access" preset included, is a standard key and must never go in a site (rule 7). If they have no website key, suggest connecting the Bookla merchant connector, which can make one. Step 8 checks the key's kind.
- If every call answers `401`, check the region first: a key works only in its own region.

### 3. Read the real services before writing UI

Read the company's services: with the connector (`list_services`), or with the client and the env file (step 8 has a script). Note, for each one: `type`, `settings.bookingPolicy`, `settings.currency`, `settings.duration` and `timeInterval`, the resources, and the `tickets`. Show the user the list.

For a `flexible` service, find the lengths it sells: its price rules set them (multiples of a rule's `duration`, between its `minDuration` and `maxDuration`; `timeInterval` is only the grid of start times), and a website key cannot read them. With the connector, read them with `list_price_rules`; otherwise ask the user. Write the lengths into the site.

Build for the types and policies that exist, not for all five. If the user named one service, build for that one: the flow books it with no service step and needs only its type's choices. Build a list of services, and the other types, only when the user asks for them ("all our services" does). Read `references/services-and-availability.md` now.

### 4. Copy the client into the project

Copy `assets/bookla-client.ts` into a TypeScript or bundled project (for example `src/lib/bookla-client.ts`). Copy `assets/bookla-client.js` into a plain HTML site. Do not edit the copy. To update it later, copy a newer file over it.

Create the client once, in one config module that reads the env values:

```ts
import { createBooklaClient } from "./bookla-client";

export const bookla = createBooklaClient({
  region: import.meta.env.VITE_BOOKLA_REGION, // "eu" or "us"
  apiKey: import.meta.env.VITE_BOOKLA_API_KEY,
  companyId: import.meta.env.VITE_BOOKLA_COMPANY_ID,
});
```

Call Bookla only through its methods (`bookla.services.times(...)`, `bookla.bookings.create(...)`), from the browser. A hand-written `fetch` drifts from the API, and the client already sends the right credential for each route. A site's own server would send every visitor's requests from one IP address and reach Bookla's per-IP limit sooner (`references/api-basics.md`).

### 5. Build the steps

One step at a time, with a summary of the choices so far and a way back to each step. Steps may share a screen (extras, details and review often do), but keep their order. `references/ux-rules.md` has the screen rules and a table of what each service type needs. Read it before building the UI.

1. **Service.** Name and length. No price yet: the services list has none, and the times bring it. With one service, skip this step.
2. **Resource (optional).** Only when the customer cares who or what they get, such as a therapist or a court. Otherwise search all resources and take the resource from the chosen time.
3. **The type's choices**, before the times (`references/services-and-availability.md`, "The five service types"):

   | `type` | The customer chooses | The times request sends | The booking sends |
   |---|---|---|---|
   | `fixed` | nothing | nothing extra | `spots: 1` |
   | `flexible` | a length it sells (step 3), in steps of the price rule's `duration` | `duration` | `duration`, `spots: 1` |
   | `group` | places, from 1; once a time is chosen, at most its `spotsAvailable` | `spots` | `spots` |
   | `ticket` | a quantity per ticket type | the non-zero `tickets` | `tickets`, `spots` = their total |
   | `days` | check-in and check-out (or nights) | the whole stay as the window | `duration` `P<nights>D`, `spots: 1` |

   - `flexible`: a length the business has no price for answers `409`. Drop it from the options.
   - `group`: the times fetched with `spots` list only times with that many places left, so the field has no maximum until a time is chosen.
   - `days`: there is no time grid. Ask times from the check-in day's start in the company's zone for nights × 24 hours. One slot back is the stay, with its price. The dates answer is only a hint for `days`: enable days from tomorrow on, and let the stay's check decide. After booking, show the booking's `startTime` and `endTime` as check-in and check-out.
   - When a choice changes, fetch the dates and times again: they depend on it.
4. **Date.** The dates of the visible month, with only free days enabled. Times are requested for one day at a time.
5. **Time.** The free times of that day as buttons, each with its price, and the places left for `group` and `ticket`. Keep the slot, its resource ID and its price.
6. **Extras.** Add-ons, when a service has any now: a failed add-ons call means none (`references/addons.md`). If none has, leave the step out and tell the user to ask again when they add some: a required add-on group would make bookings fail. The code field, when the business sells promo codes, gift cards or memberships: ask the user, or check the enabled plugins with the connector (`references/codes.md`). Check a code again whenever the time, places, tickets or length change.
7. **Details.** Email (required, and checked in the page, because Bookla does not check its format), first and last name (at most 50 characters each), and any extra fields the business wants, sent in `metaData`.
8. **Review and book.** Everything chosen, the price from the API, and what happens next ("You'll pay on the next page" when there will be a payment). Disable the button while the request runs. Never retry a create on a timeout or a network error: it may have succeeded.

Every screen needs its loading, empty and error states. A day with no free times offers the next free date instead of a blank grid. Map errors to plain words with the tables in `references/bookings.md`. Do not show Bookla's `message`.

### 6. Handle the outcome

Decide by the booking's answer, not by the service's policy (`references/bookings.md`, "What comes back"):

| The answer has | The page |
|---|---|
| a `paymentURL` | Keeps the booking's `id`, `accessToken` and `paymentURL` in `sessionStorage`, then sends the customer there in the same tab: `window.location.assign(paymentURL)`. |
| `status: "confirmed"` | Shows the confirmation: service, date and time in the company's zone, the price, and the manage link. |
| `status: "pending"`, no `paymentURL` | Says the business will confirm the booking and an email will follow. Shows the manage link. |

Payment pages refuse to run in iframes, and browsers block pop-ups, so never use either.

**The return from payment** (`references/payment-return.md`). Add pages for the three return addresses: success, failed and cancelled. The success page does not trust its URL. It reads the stored booking and fetches it with `bookla.guestBooking.get(accessToken)`. While the booking is `pending`, it fetches again every 2 seconds for up to 30 seconds. Then it shows confirmed, still processing, or released, with the manage link built from the stored token. The failed and cancelled pages fetch it too, and offer "Try again" with the stored `paymentURL` while it is `pending` and before the fetched `paymentExpiresAt`. In a single-page app, the host must serve the app for these paths. Tell the user the three addresses to enter in the business's Bookla payment settings. Until they do, the provider sends customers wherever those settings point.

### 7. Add the manage-booking page

The booking's `accessToken` opens a guest manage page with no sign-in (`references/guest-manage-booking.md`). Link to it from the confirmation. Put the token in the address's fragment (`manage.html#<token>`, or `/booking/manage#<token>` in an app): a fragment never reaches a server or its logs. The company ID comes from the site's config. Never put the token in `localStorage`, analytics or logs. Give the page `<meta name="referrer" content="no-referrer">` (a single-page app has one HTML document: put it there).

The page shows the booking in the company's zone, with its status in words. **Cancel** appears for a future `confirmed` or `pending` booking. Ask for confirmation first, with the refund amount when the booking was paid online. **Reschedule** appears only when `reschedulingAllowed` is true. An unknown token answers `500`: say "This link is not valid".

### 8. Verify

1. **Fetch through the client and show the result**: the services, and one day's free times of the service you built for, in the company's zone. Use the copy in the skill's `assets/` (its absolute path) and the project's env file (`.env.local` in Next.js). The script must never print the key:

   ```bash
   node --input-type=module -e '
   const fs = await import("node:fs");
   const vars = (await import("node:util")).parseEnv(fs.readFileSync(".env", "utf8")); // the env file itself, not the shell
   const env = (name) => ["", "VITE_", "NEXT_PUBLIC_", "PUBLIC_"].map((p) => vars[p + name]).find(Boolean);
   const src = fs.readFileSync("<skill folder>/assets/bookla-client.js"); // a data URL loads it as a module on any Node version
   const { createBooklaClient, dayRangeInZone, formatInZone } = await import("data:text/javascript;base64," + src.toString("base64"));
   const bookla = createBooklaClient({ region: env("BOOKLA_REGION"), apiKey: env("BOOKLA_API_KEY"), companyId: env("BOOKLA_COMPANY_ID") });
   const services = await bookla.services.list();
   for (const s of services) console.log(s.id, s.type, s.settings?.bookingPolicy ?? "", s.name);
   const s = services.find((x) => x.id === "<service ID>") ?? services[0]; // the service you built for
   const day = new Intl.DateTimeFormat("en-CA", { timeZone: s.timeZone }).format(Date.now() + 86400000);
   const answer = await bookla.services.times(s.id, dayRangeInZone(day, s.timeZone)).catch((e) => (console.log("times:", e.status, e.code), { times: {} }));
   for (const [resource, slots] of Object.entries(answer.times)) for (const t of slots) console.log(resource, formatInZone(t.startTime, s.timeZone), t.price?.amount ?? "");'
   ```

   Add the type's extras to the times request (`duration`, `spots`, `tickets`, or a stay window for `days`). A `404` or an empty answer means no free time that day, so try the next day.
2. **Check that the key is a website key.** A website key is refused on a merchant route with `403` and the code `client_key_route_not_allowed`; a standard key reads the company. This read-only request prints only the status and code:

   ```bash
   node --input-type=module -e '
   const vars = (await import("node:util")).parseEnv((await import("node:fs")).readFileSync(".env", "utf8"));
   const env = (name) => ["", "VITE_", "NEXT_PUBLIC_", "PUBLIC_"].map((p) => vars[p + name]).find(Boolean);
   const r = await fetch(`https://${env("BOOKLA_REGION")}.bookla.com/api/v1/companies/${env("BOOKLA_COMPANY_ID")}`, { headers: { "x-api-key": env("BOOKLA_API_KEY") } });
   const code = (await r.json().catch(() => ({}))).code ?? "";
   console.log(r.status, code, r.status === 403 && code === "client_key_route_not_allowed" ? "- a website key" : r.status === 401 ? "- refused: check the region and the key" : "- NOT a website key: replace it before the site goes live");'
   ```

   Anything but a website key must come out of the project before it is deployed (rule 7).
3. **Type-check or build the project** with its own command (`npm run build`, `tsc --noEmit`). It must pass as it did before.
4. **Run the page and walk the flow up to the book button**: service, choices, date, time, details. Use a browser tool if you have one. Otherwise, start the dev server and ask the user to click through. Check the times show the company's zone and the prices match the API's.
5. **Ask before creating a real booking** (rule 9). If the user agrees, book a free or test-mode service and show the outcome. Then cancel it on the manage page, or with `bookla.guestBooking.cancel(accessToken)` in a script that loads the client as in 8.1, and check its status is `cancelled`.
6. **Check that the key stays out of git, and that no other credential is in client code.** The website key ends up in the built files by design (rule 7), but not in the repository. This prints the files that hold it, never the key: the files git tracks (even ones `.gitignore` lists) and the new files git would pick up; outside a git repository, the files `.gitignore` does not exclude. The key goes to git on its standard input, never on a command line:

   ```bash
   node -e '
   const vars = require("node:util").parseEnv(require("node:fs").readFileSync(".env", "utf8"));
   const key = Object.entries(vars).find(([n]) => n.endsWith("BOOKLA_API_KEY"))?.[1];
   if (!key) throw new Error("no BOOKLA_API_KEY in the env file");
   const grep = (...args) => require("node:child_process").spawnSync("git", ["grep", ...args, "-l", "-F", "-f", "-"], { input: key, encoding: "utf8" });
   let runs = [grep(), grep("--untracked")]; // tracked files, then new files git would pick up
   if (runs[0].status === 128) runs = [grep("--no-index", "--exclude-standard")]; // not a git repository
   for (const r of runs) if (r.status !== 0 && r.status !== 1) throw new Error(`git grep failed: ${r.stderr || r.error}`);
   const files = [...new Set(runs.flatMap((r) => r.stdout.split("\n").filter(Boolean)))];
   console.log(files.length ? files.join("\n") : "The key is in no file git tracks or would pick up.");'
   ```

   These scripts read the project's env file themselves (write `.env.local` for `.env` in Next.js), never the shell's variables: Bookla's MCP server reads a merchant key from `BOOKLA_API_KEY`, and a key exported for it must not be the one checked.

   Only the env file and the generated `config.js` may hold the key. If one of them is listed, add it to `.gitignore`, and when git tracks it, `git rm --cached` it after telling the user (the next pull deletes teammates' copies). Any other file listed, such as a source file or `.env.example`, has the key written into it: take it out, read it from the env or the config, and keep `.env.example` to the names. Git's history keeps a key that was committed: if the repository is shared or public, make a new key and replace it. Then check that client code holds no standard key, backend key or access token.

Finish with a short report: what was added and where, the env values the user must set, the return addresses for the payment settings, and what was verified and what was not.

## References

| File | Read it |
|---|---|
| `references/api-basics.md` | First: regions, the website key and the env names, one credential per request, errors, money and time conventions, the client |
| `references/services-and-availability.md` | Before building the choices, the calendar and the times: the five types, dates and times requests, tickets |
| `references/ux-rules.md` | Before building the UI: steps, what each type needs, states, forms, accessibility, mobile, words |
| `references/bookings.md` | Before the book button: the request, the outcomes, every error code |
| `references/payment-return.md` | When a service uses `prepayment`: the redirect, the return pages, signed return links |
| `references/guest-manage-booking.md` | For the manage page: the token, cancel, reschedule |
| `references/codes.md` | When the flow has a code field |
| `references/addons.md` | When the services have add-ons |

A reference may name a file of another Bookla skill (`client-login.md`, `client-area.md`, `memberships.md`, `gift-cards.md`). This flow does not need it.

## Not in this skill

- A whole new website around the flow: `bookla-booking-website`.
- Customer sign-in and "my bookings": `bookla-client-accounts`.
- Selling memberships and gift cards: `bookla-memberships-gift-cards`. Using a code at checkout is in this skill.
- A ready-made embed with no custom code: `bookla-booking-widget`.
- Creating services, resources, prices and working hours: `bookla-setup-business`.
