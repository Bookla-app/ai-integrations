---
name: bookla-client-accounts
description: Add a customer account area to a website that books through Bookla - customer login with a 6-digit code Bookla emails (no passwords, no backend), a "my bookings" page with upcoming and past bookings, cancel and reschedule within the business's rules with the refund shown before the customer confirms, payments and refunds, and staying signed in across visits. Use when the user wants customers to log in or sign in, a customer, client or member area, a "my account" or "my bookings" page, or to let customers see, cancel, change or move their own bookings, even when Bookla is not named. Works in any stack (plain HTML, React, Next.js, Vue, Svelte, Astro). For a site that already has its own user accounts, it signs those users in to Bookla from the site's server instead of adding a second login.
license: MIT
metadata:
  author: Bookla
  version: "0.1.0"
---

# Bookla customer accounts

Add an account area to a site that takes bookings with Bookla, or extend the one it has. Customers sign in, see their upcoming and past bookings, cancel and reschedule them within the business's rules, see their payments and refunds, and stay signed in across visits. Everything goes through the Bookla **client API**: a **website key** for sign-in and the public routes, then the customer's own **token pair**.

This file says what to do and in which order. The details are in `references/`, and each step names the file to read. The client in `assets/` wraps every route and keeps the tokens fresh, so no endpoint is written by hand.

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

## Account rules

10. **Choose the sign-in from the project, before writing anything** (step 1). A site without accounts uses the code Bookla's Client Login plugin emails. A site with its own accounts signs its users in to Bookla from its server. Never build a password or code system of your own, and never a second sign-in beside the site's.
11. **The backend key lives only in server code and the server's env file.** It can sign in any customer of the business. Refuse to put it in browser code, under a public prefix (`VITE_`, `NEXT_PUBLIC_`, `PUBLIC_`), in a client component or in the chat, even when asked: say why, and offer the server route (step 9).
12. **No untrusted third-party script on any page of the site.** The tokens are in `localStorage`, and any script on the site's origin can read them and act as the customer for up to 30 days. When the site loads ads, tag managers or chat widgets, tell the user.
13. **What the customer may do, and what they get back, come from the API before they confirm.** Read the booking's manage view (`references/client-area.md`, "One booking"): Reschedule only when it allows it, and the refund from its percentage. Never show a refund amount the API did not give, and never one from your own reading of the rules.
14. **After a change, read the booking again.** Draw the page from a fresh read, never from the write's answer or a change made in the page.
15. **Cancel and reschedule are not safe to repeat.** Disable the button while the call runs; after a timeout, read the booking before trying again.
16. **Ask before you send a sign-in code or touch a real booking.** A code is an email to a real inbox; a cancel or a move is a write in the merchant's account. Use the user's own address, and bookings they name, on their yes.

## Workflow

### 1. Read the project and choose the sign-in

Read `package.json`, the framework, the router, the pages, and how the site books today (a copied `bookla-client`, a config module). Look for accounts of its own: an auth library (Auth.js, Clerk, Supabase Auth, Firebase Auth, Lucia, Passport, Devise and others), a users table, sign-in pages, a session cookie.

| The project has | Sign-in | Steps |
|---|---|---|
| No accounts | The emailed code (Client Login plugin). No backend. | 2–8, 10, 11 |
| Its own accounts | Its server signs the user in to Bookla (`references/client-login.md`, "Your own accounts") | 2, 4, 6–11 |
| Members who sign in with Outseta | `references/client-login.md`, "Outseta members" | 2, 4, 6–8, 10, 11 |

Say in one line what you found and which way you will go; ask only when you cannot tell. Build with the project's own framework, components, styles and router, and add no framework or UI kit. A site that does not book with Bookla yet still gets an account area: it shows bookings made elsewhere, and `bookla-booking-flow` can add the booking page later.

### 2. Get the connection details

The account area needs the **region** (`eu` or `us`), the **company ID** and a **website key**, in the env file under the names in `references/api-basics.md` ("The website key"), with the stack's public prefix. When the site already books with Bookla, reuse its env values and its config module.

- **With the Bookla merchant connector** (tools such as `list_companies`): find the company, and ask which one if there are several. Reuse an active key from `list_client_api_keys`; only when there is none, and after the user agrees, call `create_client_api_key`. Write the key into the env file yourself, without repeating it in the chat.
- **Without the connector:** ask for the company ID and region, and ask the user to put a website key in the env file. A key from Bookla's dashboard is a standard key and never goes in a site (rule 7); step 10 checks the kind.
- **Own accounts** also need the **backend key**: a standard API key with the `company.client.login` permission, made by the merchant in Bookla, in a server-only variable (`BOOKLA_BACKEND_KEY`, no public prefix) of the server's env file. The user writes it there (rule 8).
- Add the names without values to `.env.example`. Check that `.gitignore` covers the env file and not `.env.example`; if git tracks the env file, `git rm --cached` it after telling the user.

### 3. Switch on sign-in (emailed code)

The business needs the Client Login plugin. With the connector, check `list_enabled_plugins`. If it is off, ask the merchant, then call `toggle_plugin` with `nameSpace` `clientlogin` and `enabled: true`. If `list_plugins` does not offer it, sign-in is not available in that region yet: say so and stop; customers keep their manage links. Without the connector, ask the user to switch Client Login on under Plugins in Bookla. Either way, the sign-in screen handles `403 plugin_not_enabled`.

### 4. Copy the client and keep the tokens

Copy `assets/bookla-client.ts` into a TypeScript or bundled project, or `assets/bookla-client.js` into a plain HTML site, unless the site has a copy already. Do not edit it. Create the client once, in the config module every page imports, with one storage key for the token pair (`references/client-login.md`, "Keeping the tokens"):

```ts
export const bookla = createBooklaClient({
  region, apiKey, companyId, // from the env, as the site's config module reads them
  getTokens: () => JSON.parse(localStorage.getItem("bookla.tokens") ?? "null"),
  setTokens: (tokens) =>
    tokens ? localStorage.setItem("bookla.tokens", JSON.stringify(tokens)) : localStorage.removeItem("bookla.tokens"),
});
```

In Next.js and other frameworks that render on the server, `localStorage` exists only in the browser: use the client from client components, and read the tokens only in effects and handlers. Call Bookla only through the client's methods: they send one credential per request, refresh the pair, and forget it when the sign-in ends.

### 5. Build the sign-in screen

Read `references/client-login.md` ("Emailed code"). Two steps on one screen: the email, then the 6-digit code.

- After "Send code", the same message whether or not the email is known: "We sent a code to …".
- "Send a new code" stays disabled, with a countdown, for `resendAfter` seconds. A new code replaces the old one.
- A wrong code (`401 invalid_code`): "That code is not right or has expired.", without saying which. Keep the code step.
- `429`: "Too many attempts. Try again in N seconds", N from `err.retryAfter`. Keep the send buttons disabled until then; never retry on your own.
- `403 plugin_not_enabled`: "Sign-in isn't available right now", with a way to book as a guest.
- Each error next to its field, with `role="alert"`; every button disabled while its request runs.

`bookla.auth.verifyCode({ email, code })` signs in and stores the pair. Then go to My bookings, or back to the page the customer came from.

### 6. Stay signed in, and sign out

- Every account page checks `bookla.auth.isSignedIn()` first (with the site's own accounts, step 9.2 comes before it). Without tokens it shows the sign-in form, or sends the customer there and back.
- The client refreshes the access token (24 hours) before it runs out, and once after a `401`, with the refresh token (30 days). A `401` after that means the sign-in ended and the client has forgotten the pair: show the sign-in form, keep what the customer was doing, and never loop.
- **Sign out** calls `bookla.auth.signOut()`, which ends the pair on the server and forgets it, then goes to the site's public page. With the site's own accounts, its own sign-out does both.

### 7. Build the account pages

Read `references/client-area.md` and `references/bookings.md` ("The signed-in customer's bookings"). The pages may share a screen.

- **My bookings:** read every page of `bookla.bookings.list({ limit: 100, offset })` until one has fewer than 100, then show upcoming first (soonest first), then past and cancelled, with a "Show more" when long. Each booking: its service's name from `bookla.services.list()`, its time in that service's zone with the zone named, its status in words (`references/bookings.md`, "Statuses"), and a link to its page.
- **Booking detail** (`references/client-area.md`, "One booking"): `bookla.bookings.get(id)` and `bookla.guestBooking.get(accessToken)`. Service, resource, time, status, price, and the business's contact details.
- **Cancel:** for a future `confirmed` or `pending` booking. The confirmation says what comes back, from the manage view (rule 13). Then `bookla.bookings.cancel(id)` and read again (rule 14). A cancelled paid booking shows its refund as the API gives it.
- **Reschedule:** only when `reschedulingAllowed` is `true`. Free days and times through the booking's access token, the current time shown apart, the day's times fetched again before `bookla.bookings.reschedule(id, { startTime })`, then read again. `403`: the rules no longer allow it, so offer to cancel. `409`: fetch the times again.
- **Profile:** name and email, read-only; no route changes them, so "contact the business to change them".
- **Payments and refunds:** `bookla.account.payments()` and `bookla.account.refunds()`, read-only, amounts with `formatMoney`, dates in the company's zone, refund states in words.
- Every section has its loading, empty and error states, and one failing section does not blank the page. Account pages get `<meta name="robots" content="noindex">`.

### 8. Book as the signed-in customer

When the site has a booking page, a signed-in customer books in their own name: `bookla.bookings.create(...)` without `client`, so the client sends the access token and no key. Because the client sends a stored pair from every page, with the site's own accounts the booking page runs step 9.2 too, before any call. Skip the details form and show the customer's email instead (`bookla.account.profile()`). Guests still book with the form, and a booking's guest manage link keeps working for customers who never sign in.

A guest booking shows in My bookings after the emailed-code sign-in when it was made with the email written as on the customer's first record: guest checkout matches the email exactly, and sign-in picks the oldest record (`references/client-login.md`). With the site's own accounts, bookings made earlier as a guest do not show.

### 9. A site with its own accounts

Read `references/client-login.md`, "Your own accounts".

1. **A server route** of the site, behind its own session, answers the signed-in user's ID and Bookla token pair: it calls `POST /client/auth/login` with the backend key and `{ companyID, externalUserID, email }`, and answers `{ userID, tokens }` with `Cache-Control: no-store`, or `401` and nothing else without a session. `externalUserID` is the user's stable ID in the site, never the email.
2. **Tie the pair to the site's session**, on every page load that creates the client (the booking page too) and before any Bookla call, once in the shared module every page awaits: ask the site's server who is signed in, and keep the site's user ID next to the pair. No one: `bookla.auth.signOut()`, forget the ID; account pages show the site's sign-in, the booking page books as a guest. The user stored with the pair: go on; the client refreshes it. Anyone else, or no pair: `bookla.auth.signOut()`, forget the ID, fetch a new pair from the route, store the user's ID, then `bookla.auth.setTokens(tokens)`. The site's session can end, or another person use the browser, without the page knowing, and a stored pair books in its customer's name.
3. **The site's sign-out** also calls `bookla.auth.signOut()`.
4. The backend key is read only in that server route, from the server's env (rule 11). Step 10.6 checks it.

### 10. Verify

1. **Fetch through the client and show the result**: the services, and one day's free times of one of them (`<service ID>`, or the first), in the company's zone. It proves the region, company ID and key work together. Use the copy in the skill's `assets/` (its absolute path) and the project's env file (`.env.local` in Next.js). The script must never print the key:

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

   A `404`, an empty answer, or an error for a service that needs more (a length, places, tickets) is fine here: the services list is the proof.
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
3. **Build or type-check the project** with its own command (`npm run build`, `tsc --noEmit`). It must pass as it did before.
4. **Walk the pages**, with a browser tool if you have one, otherwise by starting the dev server and asking the user: the sign-in screen; then, on the user's yes and with their own address (rule 16), My bookings, a booking's page and what it says a cancel gives back, and payments. Show the user a screenshot of My bookings. Change no real booking without their yes.
5. **Check that the key stays out of git, and that no other credential is in client code.** The website key ends up in the built files by design (rule 7), but not in the repository. This prints the files that hold it, never the key: the files git tracks (even ones `.gitignore` lists) and the new files git would pick up; outside a git repository, the files `.gitignore` does not exclude. The key goes to git on its standard input, never on a command line:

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
6. **Own accounts: the backend key is in server code only.** `grep -rn BOOKLA_BACKEND_KEY` over the source must list only server files. Then build, and run this in the folder of the server's env file, naming the folders the browser gets (`.next/static` for Next.js, `dist` for Vite, `build/client` for React Router, `.svelte-kit/output/client` for SvelteKit). It prints the files that hold the key's value, never the value: those git tracks or would pick up, and those in the browser folders:

   ```bash
   node -e '
   const fs = require("node:fs"), path = require("node:path"), cp = require("node:child_process"), util = require("node:util");
   const key = [".env", ".env.local", ".env.production", ".env.production.local"].filter((f) => fs.existsSync(f))
     .map((f) => util.parseEnv(fs.readFileSync(f, "utf8")).BOOKLA_BACKEND_KEY).find(Boolean);
   if (!key) throw new Error("no BOOKLA_BACKEND_KEY in the env files here");
   const grep = (...args) => cp.spawnSync("git", ["grep", ...args, "-l", "-F", "-f", "-"], { input: key, encoding: "utf8" });
   let runs = [grep(), grep("--untracked")]; // tracked files, then new files git would pick up
   if (runs[0].status === 128) runs = [grep("--no-index", "--exclude-standard")]; // not a git repository
   for (const r of runs) if (r.status !== 0 && r.status !== 1) throw new Error(`git grep failed: ${r.stderr || r.error}`);
   const outs = process.argv.slice(1).filter((d) => fs.existsSync(d));
   const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));
   const built = outs.flatMap(files).filter((f) => fs.readFileSync(f, "latin1").includes(key));
   const found = [...new Set([...runs.flatMap((r) => r.stdout.split("\n").filter(Boolean)), ...built])];
   console.log(found.length ? found.join("\n") : `The backend key is in no file git tracks or would pick up, and in none of ${outs.join(", ") || "(no build folder found)"}.`);' .next/static
   ```

   Nothing may be listed. A file git tracks or would pick up has the key in it: take it out of a source file, or `git rm --cached` an env file after telling the user. A browser file means the key reached the browser: take it out now (rule 11). "(no build folder found)" means nothing was checked there: build first. Then check by eye that no browser code holds a standard key, the backend key or a token.

### 11. Hand over

Report: the sign-in route you chose and why; the pages and their addresses; the env names to set (never values), the backend key's as server-only; what the API decides (who may cancel or reschedule, and refunds, by the business's Booking Rules plugin); the third-party scripts the site loads, if any (rule 12); and what was verified and what was not. Deploying is the user's decision.

## References

| File | Read it |
|---|---|
| `references/api-basics.md` | First: regions, the website key and the env names, one credential per request, errors, the client |
| `references/client-login.md` | Before the sign-in: the emailed code, the screen, keeping the tokens, signing out, the site's own accounts |
| `references/client-area.md` | Before the account pages: one booking, cancel, reschedule, profile, payments and refunds |
| `references/bookings.md` | For My bookings: the list, the statuses, cancel and reschedule errors |
| `references/guest-manage-booking.md` | For the manage view a booking's page reads, and the guest link that keeps working |
| `references/ux-rules.md` | Before building any page: states, forms, accessibility, mobile, time and money |

A reference may name a file of another Bookla skill (`services-and-availability.md`, `payment-return.md`, `codes.md`, `addons.md`, `memberships.md`, `gift-cards.md`). The account area does not need it.

## Not in this skill

- The booking page itself: `bookla-booking-flow`; a whole new website: `bookla-booking-website`.
- Memberships and gift cards in the account (my memberships, renew): `bookla-memberships-gift-cards`.
- Creating services, prices and the business's rules: `bookla-setup-business`, or the Booking Rules plugin in Bookla.
