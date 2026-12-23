# Site structure

The pages of a Bookla booking website, where each one goes in each stack, and what each one calls. The booking rules are in the other references; this file says where things live. Read it before creating files.

## The pages

Every site has the guest pages. The client area adds the account pages.

| Page | What it shows | Calls (the copy-in client) |
|---|---|---|
| **Home** | The business: name, what it offers, where and when, and a "Book" link. | `services.list()` if it lists services |
| **Services** | Every service the API lists, by its Bookla name and length, each with a "Book" link that opens the booking page with that service chosen (`?service=<id>`). No price: the services list has none (see "Prices" below). | `services.list()` |
| **Booking** | The flow: service, the type's choices, date, time, extras, details, book (`ux-rules.md`). A service chosen in the address skips the service step. | `services.list()`, `services.dates()`, `services.times()`, `codes.validate()`, `addons.*`, `bookings.create()`; signed in, also `account.profile()` for the email shown instead of the form |
| **Confirmation** | The outcome: confirmed, or waiting for the business. The date and time in the company's zone, the price, the manage link. Can be the last state of the booking page. | none: it shows the create answer |
| **Payment return**: success, failed, cancelled | The booking's real status after the payment page: paid (confirmed), still processing (pending), or not completed (failed), with "Try again" while it can still be paid (`payment-return.md`). | `guestBooking.get()`, or `bookings.get()` when signed in |
| **Manage booking** | One booking from its link: status, time, cancel, reschedule when allowed (`guest-manage-booking.md`). | `guestBooking.*` |
| *Client area:* **Sign in** | Email, then the emailed code (`client-login.md`, "The form"). | `auth.requestCode()`, `auth.verifyCode()` |
| *Client area:* **My bookings** | Upcoming first, then past and cancelled (`client-area.md`), each with its service name, time in the company's zone and status. | `bookings.list({ limit: 100, offset })`, every page; `services.list()` |
| *Client area:* **Booking detail** | One booking, with Cancel for a future `confirmed` or `pending` one, what a cancel gives back, and its refund once cancelled. | `bookings.get()`, `guestBooking.get(accessToken)`, `bookings.cancel()`, `account.refund()` |
| *Client area:* **Profile and payments** | Name and email (read-only), payments and refunds, Sign out. | `account.profile()`, `account.payments()`, `account.refunds()`, `auth.signOut()` |

Sign-in and My bookings can be one page: the form when signed out, the list when signed in. Profile and payments can be one page too.

### Prices

The services list has no price. Prices come from the times answer, the code check and the booking (`ux-rules.md`, "Money"). So:

- Show prices at the time step, where the API gives them, and on the confirmation.
- Never type a price into the page copy, even one read with the connector from the price rules: it is out of date the day the business changes it, and the customer is charged Bookla's price, not the page's.
- If the business wants a price on the services page, say it can show the price with the times instead, and ask before adding one more request per service per visit.

### Content

- Service names, lengths, ticket names and resources come from the API at run time, so a change in Bookla shows on the site without a rebuild. The services list has no description: use one the business keeps in the service's `metaData` (for example `metaData.description`) if it has one.
- Business name, address, opening hours, contact: from the connector (`get_company`) or from the user. Leave out what neither gives.
- Any other text the user did not give (taglines, about, descriptions, meta descriptions) is a **draft**. Interface words (labels, buttons, statuses, and the messages of loading, empty and error states) are not: keep it short and plain, mark it in the source with a `DRAFT` comment, and list it in the final report for the user to review. Never invent staff, reviews, prices, awards or addresses.

## Routes by stack

### Vite, one HTML file per page (the default for a new site)

Each page is its own HTML file, so every address the site hands out (the payment return addresses, the manage link) works on any static host with no rewrite rules.

```text
index.html  services.html  book.html  manage.html
booking-success.html  booking-failed.html  booking-cancelled.html
account.html  account-booking.html  account-profile.html     (client area only)
src/bookla.ts            the config module: reads the env, creates the client once
src/lib/bookla-client.ts the copy-in client, unedited
src/pages/<page>.ts      one script per page
src/style.css            shared styles
.env  .env.example  .gitignore
```

Scaffold with `npm create vite@latest <folder> -- --template vanilla-ts --no-interactive --no-immediate` (no framework, unless the user wants one; the two flags stop it from asking and from starting a dev server). It cancels, printing "Operation cancelled" with exit code 0, in a folder that holds anything but `.git`: an env file, a `.gitignore`, a skills folder such as `.claude/`. So when the project folder is not empty, scaffold into a new subfolder (`npm create vite@latest vite-tmp -- …`) and move its files up without replacing any that exist (merge its `.gitignore` into the one there), then delete the subfolder. **Never pass `--overwrite`**: it deletes every file but `.git`, the env file and its key included. Vite 8 needs Node.js 20.19 or later (22.12 or later on 22). Delete the template's demo files (`counter.ts`, `main.ts`, its images and icons) and the `<link>` to its favicon, replace its demo `style.css`, and set the `<title>` and the package name. List every HTML file as a build input, or the build drops it:

```ts
// vite.config.ts
import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

const pages = ["index", "services", "book", "manage", "booking-success", "booking-failed", "booking-cancelled"];
export default defineConfig({
  build: {
    // Vite 8; `rollupOptions` in Vite 7 and earlier.
    rolldownOptions: { input: Object.fromEntries(pages.map((p) => [p, fileURLToPath(new URL(`./${p}.html`, import.meta.url))])) },
  },
});
```

Env names: `VITE_BOOKLA_REGION`, `VITE_BOOKLA_COMPANY_ID`, `VITE_BOOKLA_API_KEY`. `npm run build` writes the site to `dist/`.

### Next.js (an existing Next.js project, or when the user asks for it)

Add the pages to the project's own `app/` (or `pages/`) folder, inside its layout. Do not create a second app.

```text
app/page.tsx  app/services/page.tsx  app/book/page.tsx
app/booking/manage/page.tsx  app/booking/success/page.tsx  app/booking/failed/page.tsx  app/booking/cancelled/page.tsx
app/account/page.tsx  app/account/bookings/[id]/page.tsx  app/account/profile/page.tsx   (client area only)
lib/bookla.ts  lib/bookla-client.ts
```

- Every component that calls Bookla is a client component (`"use client"`), so the calls come from each visitor's browser (`api-basics.md`, "Call from the browser"). Server components render the layout and the static copy.
- Client components are still rendered once on the server at build time. Read `window`, `location`, `sessionStorage`, `localStorage` and the clock only in effects and event handlers, and put a component that reads the address's query (`useSearchParams`) inside `<Suspense>`. Newer Next.js versions add their own rules (Cache Components, the React Compiler's lint): when the project has an `AGENTS.md` or bundled docs (`node_modules/next/dist/docs/`), follow them.
- Env names: `NEXT_PUBLIC_BOOKLA_REGION`, `NEXT_PUBLIC_BOOKLA_COMPANY_ID`, `NEXT_PUBLIC_BOOKLA_API_KEY`, in `.env.local`. Write each as `process.env.NEXT_PUBLIC_BOOKLA_…` in full in the config module: Next.js inlines only names written out. Its `.gitignore` (`.env*`) also ignores `.env.example`: add `!.env.example`.
- If the project's linter flags the copied client, exclude that one file from lint; do not edit it.
- The manage page reads the token from `window.location.hash` after the page loads (in an effect), and again on `hashchange`: the fragment never reaches the server. Give it `export const metadata = { referrer: "no-referrer", robots: { index: false } }` (in a server `page.tsx` that renders the client component).
- If the project uses `output: "export"`, the site stays static. If it does not, it still needs no server code for Bookla.

### Other stacks

Astro, SvelteKit, Vue, a plain HTML site: follow the project's routing and put the same pages at the same addresses. Env prefix: `PUBLIC_` (Astro, SvelteKit), `VITE_` (Vue with Vite).

### Plain HTML with no build step

Only when the user wants no build tooling. Each page is an HTML file with a `<script type="module">`, and the client is `bookla-client.js`. A page cannot read an env file, so add `write-config.mjs` (Node.js 20.12 or later):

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

Add `js/config.js` to `.gitignore`. Each page loads it with `await import("./js/config.js")` in a `try`, and says "Online booking opens soon" when it is missing. Run `node write-config.mjs` before serving, and in the deploy's build step with the three variables set on the host. Serve the folder (`npx serve`): modules do not load from `file://`.

## Shared pieces

- **One config module** (`src/bookla.ts`, `lib/bookla.ts`): reads the region, company ID and key from the env and exports one client. No other file reads the env or creates a client. In the client area it also passes `getTokens` and `setTokens` (`client-login.md`, "Keeping the tokens").
- **Missing config:** when a value is missing or the region is not `eu` or `us`, the module exports `null` instead of a client (creating one would throw) and the pages that call Bookla say "Online booking opens soon" instead of breaking. The rest of the site still renders.
- **Layout:** the same header (business name, links to Services, Book, and Account in the client area) and footer (contact) on every page.
- **Formatting:** `formatInZone`, `formatMoney`, `parseDuration` and `dayRangeInZone` from the client. Status words from `bookings.md`, "Statuses", in one module.
- **Return-page data:** before the payment redirect, the booking page keeps `{ id, accessToken, paymentURL }` in `sessionStorage` under one key (for example `bookla.payment`). The three return pages read it (`payment-return.md`).
- **Pages that only one person should see** (manage, the return pages, the account pages): `<meta name="robots" content="noindex">`. The manage page also has `<meta name="referrer" content="no-referrer">`.

## The client area

- One storage key for the token pair (for example `bookla.tokens` in `localStorage`), through the client's `getTokens` and `setTokens`. Any script on any page of the site can read `localStorage`, so the site loads no third-party script it does not trust (ads, tag managers, chat widgets), on any page, not only the account pages.
- Every account page checks for tokens first. None: show the sign-in form, or go to the sign-in page and come back after. A `401` after the client's own refresh means the sign-in ended: forget the tokens and show the sign-in form.
- Signed in, the booking page books in the customer's name: the client sends the token, and the page leaves out the `client` details and shows the customer's email instead of the form (`ux-rules.md`, "The booking flow").
- My bookings: read every page first. The list comes latest start first, 10 a page by default and at most 100, so ask for 100 and read on with `offset` until a page comes back with fewer than 100 (take `total` from the first page only: later pages can answer `0`); only then split upcoming (soonest first) from past and cancelled. The list has each booking's `serviceID`, not its name or zone. Read `services.list()` once and look each one up; show times in that service's `timeZone`. A booking of a service no longer listed shows "Booking" and the time in UTC, named as UTC.
- Cancel asks first, saying what comes back, then calls `bookings.cancel(id)` and fetches the booking again. The signed-in booking has no refund percentage, but its `accessToken` opens its manage view, which has it: the confirmation states the refund from that, as `client-area.md` says ("One booking"), and once cancelled the page shows the refund from `account.refund(id)`. Never an amount the API did not give.
- Rescheduling is not in the account pages of this site: each booking's guest manage link (from Bookla's confirmation email) still works, and the `bookla-client-accounts` skill adds rescheduling (`client-area.md`, "Reschedule").
- Payments and refunds: amounts with `formatMoney`, dates in the company's zone (the `timeZone` of its services, from `services.list()`).
- `403 plugin_not_enabled` on sign-in: the page says sign-in isn't available right now and links to booking as a guest (`client-login.md`, "Errors").
- Sign out calls `auth.signOut()` and goes back to the home page.

## What the site needs to go live

- Static hosting (any: Netlify, Vercel, Cloudflare Pages, GitHub Pages, S3) for a Vite or plain HTML site. An existing Next.js app deploys where it does today; it gains no server code for Bookla.
- The build command (`npm run build`) and its output folder (`dist/` for Vite; for Next.js, its host's usual build, or `out/` with a static export). Vite 8 needs Node.js 20.19 or later on the host.
- Three env values set on the host: the region, the company ID and the website key, with the project's prefix.
- The three payment return addresses, in full on the site's domain (`https://<domain>/booking-success.html`, or `/booking/success` in Next.js; ask for the domain, or write `<your domain>`), entered in the business's Bookla payment settings, when a service takes payment online.
- In the client area, the Client Login plugin switched on for the business.
