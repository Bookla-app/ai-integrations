---
name: bookla-memberships-gift-cards
description: Sell memberships, class passes, packages, subscriptions and gift cards on a website that books through Bookla, and show customers what they own - a page that lists the business's real memberships and passes with a purchase that goes to the payment page, gift cards with fixed or custom amounts bought by guests or signed-in customers, a gift card code applied to a purchase with the price previewed first, a cart for several memberships, and "my memberships" and "my gift cards" pages with the visits or time left, the end date, the balance and renewal. Use when the user wants to sell a 10-class pass, a monthly or yearly membership, a punch card, a package of sessions or gift cards online, take recurring membership payments, or let customers see and renew their passes or check a gift card balance, even when Bookla is not named. Works in any stack (plain HTML, React, Next.js, Vue, Svelte, Astro).
license: MIT
metadata:
  author: Bookla
  version: "0.1.0"
---

# Bookla memberships and gift cards

Add selling to a site that takes bookings with Bookla: memberships and passes (the business's Subscriptions plugin) and gift cards (its Gift Cards plugin). Customers buy them as guests or signed in, pay on the payment provider's page, see what they own, and spend it when they book. Everything goes through the Bookla **client API** with a **website key**, and the customer's own **token pair** once they sign in.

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

## Selling rules

10. **Check the plugins before you build** (step 3). A page for a plugin that is off can only fail: say what is off and offer to switch it on, and build nothing that depends on it until it is on.
11. **Prices, balances, visits and end dates come from the API, as they come.** Show the list's `price`, the preview's `price`, and after buying the purchase's own `price`. Show `visitsLeft`, `timeLeft`, `activeTo`, `balance` and `appliedCode.remainingBalance` as returned. Never count visits from bookings, add up a gift card's `usages`, or add `duration` to `activeFrom`: Bookla stores a month as 730 hours, and its counts lapse on rules the page cannot see. Durations come back in days and hours (`P30DT10H` is a month): name them with the rule in `references/memberships.md` ("Durations").
12. **A purchase takes gift card codes only, previewed first.** Preview the code with the exact items (`validate-code`), show the previewed price, and send the code only after a preview answered `200` for those items. A refused code never reaches the purchase. No promo code field on a purchase page: Bookla refuses one with `400`.
13. **Paid only when Bookla says so.** The answer's statuses decide (step 6): a `paymentURL` means redirect; items that are already `active` mean done; anything else is not paid, even with `price` `0`. The site never marks anything paid, and shows no gift card code before Bookla confirms the payment. The return pages read the status back (step 6).
14. **A purchase is not safe to repeat.** Disable the button while it runs: a second call buys a second membership. After a timeout, read the customer's purchases (signed in) before trying again; a guest is told to check their email. `409 subscription_already_activated` is a success.
15. **No billing screens of your own.** A recurring membership is stopped with `recurring/cancel` and its card and invoices are managed on the provider's page from `recurring/portal`. The site never generates, chooses or emails codes: Bookla issues them and its Emails plugin sends them.
16. **Ask before any purchase, renewal or checkout, even in test mode, and before switching a plugin on.** Each is a write in the merchant's account. Walk a purchase only to the payment page, on the user's yes, and never pay with a real card.
17. **Recurring memberships are sold only by direct purchase, only once they are on sale, and are never removed from a cart.** No "Add to cart" and no Renew for them; no Buy before their `availableFrom`; an unpaid recurring row found in the cart is finished on its own payment page, never removed or checked out here. Each of those paths charges the customer for cover they do not get (the cart and renewal charge once and never renew; a pre-sale bills from the day of purchase; a removed row still bills when its old page is paid). A recurring membership is one not in `bookla.memberships.list()` with `recurringEnabled: false`.

## Workflow

### 1. Read the project and decide what to build

Read `package.json`, the framework, the router, the pages, and how the site books today (a copied `bookla-client`, a config module, return pages, an account area). Then settle, in one line to the user:

- **What is sold:** memberships and passes, gift cards, or both. The business's own list (step 3) decides; never invent a product.
- **Who buys:** guests (the default, with the website key) and, when the site has a customer sign-in, signed-in customers.
- **The pages:** a page per product kind (or one shop page), the purchase return, and with sign-in: My memberships, My gift cards, a cart when customers buy several memberships at once.

| Purchase path | When | Credential |
|---|---|---|
| Direct purchase (`bookla.memberships.purchase`) | One membership at a time. The default. | Key with `client`, or the customer's token |
| Cart (`addToCart`, `checkout`) | Several memberships in one payment | Signed-in customers only |
| Gift card order (`bookla.giftCards.purchase`) | One gift card at a time | Key with `client`, or the customer's token |

Ask only what the project and the business's list cannot tell you. Build with the project's own framework, components, styles and router; add no framework or UI kit.

### 2. Get the connection details

The pages need the **region** (`eu` or `us`), the **company ID** and a **website key**, in the env file under the names in `references/api-basics.md` ("The website key"), with the stack's public prefix. When the site already books with Bookla, reuse its env values and its config module.

- **With the Bookla merchant connector** (tools such as `list_companies`): find the company, and ask which one if there are several. Reuse an active key from `list_client_api_keys`; only when there is none, and after the user agrees, call `create_client_api_key`. Write the key into the env file yourself, without repeating it in the chat.
- **Without the connector:** ask for the company ID and region, and ask the user to put a website key in the env file. A key from Bookla's dashboard is a standard key and never goes in a site (rule 7); step 11 checks the kind.
- Add the names without values to `.env.example`. Check that `.gitignore` covers the env file and not `.env.example`.

### 3. Check the plugins and the products

- **With the connector:** `list_enabled_plugins`. Memberships need `subscription`, gift cards `giftcards`, add-ons on memberships `addons`, signed-in pages `clientlogin`. Paid products need a payment provider (`stripe`, `klix`, `montonio`, `decta`, `mercadopago`); its credentials show only in the dashboard. For one that is off: say what it does, ask the merchant, then `toggle_plugin` with `nameSpace` and `enabled: true`. Never switch a plugin off: off, a payment provider loses its saved credentials. Then read the products with `list_subscriptions` and `list_gift_cards`.
- **Without the connector:** run the product list in step 11 (item 3). Memberships answer `500` and gift cards `403` when the plugin is off (`references/memberships.md`, `references/gift-cards.md`): tell the user which plugin to switch on under Plugins in Bookla, and stop there for that product.
- **An empty list** means the plugin is on but nothing is for sale: say so. The merchant creates products in the Bookla dashboard, or, on the user's yes, through the connector (`create_subscription` with `create_subscription_price_rule`, `create_gift_card`); never invent them in the page.
- **How a guest learns the code.** Bookla emails it to the buyer only when the business's Emails plugin (`emails`) has a customer template for a purchased membership (`subscription_purchased`) or gift card (`giftcard_purchased`). If the connector has `list_email_templates`, look there for one that is on and goes to the customer; otherwise ask the user. Guests may buy only when that email exists, or when the site has the signed-in pages (step 9), where they sign in with the same email and see it. Otherwise sell to signed-in customers only, or tell the user guest buyers would never get their code, and build the guest purchase once the email exists.

With no provider, a paid purchase cannot complete: say so before building, and in the hand-over.

### 4. Copy the client

Copy `assets/bookla-client.ts` into a TypeScript or bundled project, or `assets/bookla-client.js` into a plain HTML site, unless the site has a copy already. Do not edit it. Create the client once, in the config module every page imports. With signed-in pages, pass `getTokens` and `setTokens` as in `references/client-login.md` ("Keeping the tokens"); when the site already has an account area, reuse its client and its storage key, and never add a second sign-in. Call Bookla only through the client's methods.

### 5. Build the memberships page

Read `references/memberships.md`.

- **The list:** `bookla.memberships.list()`. Each card: the title, `price` with `formatMoney` (and `comparedPrice` crossed out when higher), how long it lasts from `duration` ("3 months", named as in `references/memberships.md`, "Durations"), the limits in plain words ("10 visits", "Weekdays 9:00–17:00"), and for a recurring one "€30.00 every month". Show only what is for sale now: hide one past its `availableTo` or without a `currency` (no price yet, listed as `0`, not free), and sell a one-off one before its `availableFrom` as a pre-sale, "Starts on …"; a recurring one gets no Buy until then (rule 17, `references/memberships.md`). Hide the section on any failure of the call.
- **Add-ons** (not for recurring memberships): `bookla.addons.forMembership(id)`; any failure means none (`references/addons.md`). Show their prices as line items, never a total of your own (step 6.1).
- **The buyer:** signed in, nothing to fill; the client sends the token. A guest gives an email (required, checked in the page) and a name. Say where the membership code will be: in the email (step 3), or after signing in with that email (step 9).
- **The gift card code** (not for recurring memberships): one field labelled "Gift card code", with Apply. Preview with `bookla.memberships.validatePurchaseCode({ items, code, client })` and follow `references/memberships.md` ("Preview a gift card code"): the old price crossed out, the previewed `price`, the card's `remainingBalance`, and a way to remove it. An error shows next to the field (`code-error`), with the words for its `code` from the errors table, never Bookla's `message`.
- **Buy:** `bookla.memberships.purchase({ items, client?, code? })` with the button disabled (rule 14). Map errors with the table in `references/memberships.md`: `403 client_data_is_required` asks for the details, `409 no_spots_available` says it is sold out, `409 insufficient_amount` previews the code again.

### 6. After the purchase: payment and the return pages

Read `references/payment-return.md`.

1. **The answer decides.** A `paymentURL`: keep what the return page needs in `sessionStorage` (`kind`: `membership`, `renewal` or `giftcard`, the item IDs, for a renewal each contract's `activeTo`, what was bought and its `price`, and the `paymentURL` for "Try again"), say "You'll be taken to a secure payment page", then `window.location.assign(paymentURL)`. Before it, show the answer's `price` ("You'll pay €45.00"): the only total of a cart or of add-ons (`references/memberships.md`, "Cart"). No `paymentURL` and every item `active` (a gift card paid it all): show the success page straight away. No `paymentURL` and an item not `active` (a free membership, which Bookla leaves `pending_payment`), or a renewal without a `paymentURL`: "This couldn't be completed. Please contact the business." Never success.
2. **One set of return addresses.** The business sets one success, one failure and one cancel address for bookings and purchases alike. When the site already has booking return pages, extend them: they read `kind` from `sessionStorage` (or, from a verified signed link, `ItemType` and `PluginNamespace`) and show the matching result. Otherwise build the three pages and give the user their addresses for the Bookla payment settings.
3. **Success, signed in:** read `bookla.memberships.myPurchase(id)` (every item) every 2 seconds for about 30 seconds while it is `pending_payment`; `active` is paid. A renewal is `active` all along: wait until its `activeTo` is later than the kept one. A gift card: `bookla.giftCards.myPurchase(id)` answers `404` until paid; after 30 seconds say the payment is being processed.
4. **Success, guest:** no route reads a guest purchase back. Show "Thank you! We've emailed you the details", what was bought and the amount stored before the redirect, and never "paid" or a code (rule 13). A verified signed link (`bookla.paymentReturn.verify`) may show its `amount`.
5. **Failed or cancelled:** "The payment didn't go through" with "Try again" (the stored `paymentURL`, while its `expiresAt` has not passed), otherwise "Buy again".

### 7. Build the gift cards page

Read `references/gift-cards.md`.

- **The list:** `bookla.giftCards.list()`. A `fixed` card shows its price. A `custom` card offers a few presets between `minAmount` and `maxAmount` and a free amount field, pre-filled with `amount` when it is not `0`; check the range in the page, then let the API decide. Say how long it is valid from `validityDuration` ("valid for 1 year", named as in `references/memberships.md`, "Durations").
- **Recipient details:** a recipient name and a message, sent in `metaData` (`{ recipientName, message }`). The business sees them; Bookla does not email the recipient.
- **Buy:** `bookla.giftCards.purchase({ giftCardID, amount?, client?, metaData })`, `amount` only for a `custom` card, in hundredths. A gift card order takes no code. Check that `item.id` and `paymentURL` are present before redirecting (step 6); otherwise say gift cards are unavailable.
- **Guests and the code:** a guest gets the code only by email, or by signing in (step 3). With neither, sell gift cards to signed-in customers only, and say why.

### 8. The cart (signed in)

For several memberships in one payment (`references/memberships.md`, "Cart"), **one-off memberships only**: the cart charges a recurring one once and never renews it, so a recurring membership is bought only with the direct purchase and has no "Add to cart". The cart also holds every unpaid direct purchase of the customer: keep the IDs of the rows the cart page added, and never check out while another row is there until the customer chooses: finish it on its own payment page (no checkout; the only answer for a recurring row, rule 17), or, one-off only, remove it (its earlier page then must not be paid) or pay for it here too, as `references/memberships.md` ("Cart") says. `bookla.memberships.addToCart(items)` (the same membership twice in one call is one row: call once per row), `cart()` with its `expiresAt` shown as "held until …", `removeFromCart(itemId)`, the gift card code previewed with `validateCartCode(code)`, then `checkout(code?)`. Rows show the list `price` and add-on prices, with no total of the page's own: the amount is the checkout's `price` (step 6.1). Use the latest `paymentURL`. `409 cart_is_empty` reloads the cart.

### 9. The customer's pages (signed in)

The site needs a customer sign-in: reuse its account area, or add the emailed-code sign-in (`references/client-login.md`, "Emailed code"; the Client Login plugin). A site with its own user accounts connects them first with `bookla-client-accounts`. Each page checks `bookla.auth.isSignedIn()` first and gets `<meta name="robots" content="noindex">`.

- **My memberships:** `bookla.memberships.myPurchases()`. Each: its title and whether it is recurring (from `bookla.memberships.list()`, matched on `subscriptionID`; the contract has neither; one missing from the list, archived, is "Membership" with no Renew), its status in words (`active` with `activeTo` before now is "Ended on …", with no visits or time left, `references/memberships.md`), "7 visits left" from `visitsLeft` or "40 h left" from `timeLeft` (hours and minutes from `parseDuration(timeLeft).totalSeconds`), "Valid until …" from `activeTo` in the company's zone (the services' `timeZone`), and its code with a copy button. `awaiting_refund`: "The business will refund this; contact them".
- **Renew**, only for an `active` membership (current or ended) found in the list with `recurringEnabled === false`; never a recurring or archived one (Bookla would charge an extra period), nor a `refunded`, `cancelled`, `awaiting_refund` or `inactive` one: `bookla.memberships.renew({ ids: [id] })`, after the customer confirms, then step 6. `409 subscription_partial_renew_not_available`: offer the shorter period with `allowPartialRenewal: true`; `409 one_or_more_items_have_expired`: offer a new purchase.
- **Recurring only:** "Stop renewing" asks whether to keep it until the period ends (the default) or end it now, then `cancelRecurring(id, atPeriodEnd)` and read again. "Manage billing" opens `portalLink(id, location.href)` in the same tab.
- **My gift cards:** `bookla.giftCards.myPurchases()`. Each: its name, the code with a copy button, `balance` in its currency, "Valid until …" from `validUntil`, and its uses. The code is like cash: only on this page.
- Every section has its loading, empty and error states, and one failing section does not blank the page.

### 10. Spending what was bought

The booking page's code field is `bookla-booking-flow`'s (`references/codes.md`): one field for promo, gift card and membership codes, checked with the exact booking, and sent only when `canApply` is true. When the customer is signed in, offer their `active` memberships that have not ended and have visits or time left as a choice instead of typing, and still check the chosen code with the booking. The booking's own `price` is what they pay. Without a booking page, point to `bookla-booking-flow`.

### 11. Verify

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
3. **List what is for sale.** It prints each membership and gift card with its price, or the status of a list that failed (step 3):

   ```bash
   node --input-type=module -e '
   const fs = await import("node:fs");
   const vars = (await import("node:util")).parseEnv(fs.readFileSync(".env", "utf8")); // the env file itself, not the shell
   const env = (name) => ["", "VITE_", "NEXT_PUBLIC_", "PUBLIC_"].map((p) => vars[p + name]).find(Boolean);
   const src = fs.readFileSync("<skill folder>/assets/bookla-client.js");
   const { createBooklaClient, formatMoney } = await import("data:text/javascript;base64," + src.toString("base64"));
   const bookla = createBooklaClient({ region: env("BOOKLA_REGION"), apiKey: env("BOOKLA_API_KEY"), companyId: env("BOOKLA_COMPANY_ID") });
   const show = async (label, load, line) => {
     try { const items = await load(); console.log(`${label}: ${items.length}`); for (const x of items) console.log(" ", line(x)); }
     catch (e) { console.log(`${label}: failed`, e.status, e.code, "- is the plugin on?"); }
   };
   await show("Memberships", () => bookla.memberships.list(), (m) => [m.id, formatMoney(m.price, m.currency), m.recurringEnabled ? "recurring" : "", m.title].join(" "));
   await show("Gift cards", () => bookla.giftCards.list(), (g) => [g.id, g.amountType, g.amountType === "custom" ? `${formatMoney(g.minAmount ?? 0, g.currency)} to ${formatMoney(g.maxAmount ?? 0, g.currency)}` : formatMoney(g.amount, g.currency), g.title].join(" "));'
   ```

4. **Build or type-check the project** with its own command. It must pass as it did before.
5. **Walk the pages**, with a browser tool if you have one, otherwise by starting the dev server and asking the user: the lists show the business's products; a gift card code previews. Then, on the user's yes only (rule 16), one purchase as a guest with the user's own address, up to the provider's payment page, in test mode; stop there and never pay. Show the user a screenshot of the products page.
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

### 12. Hand over

Report: the pages and their addresses; the return addresses to set in the Bookla payment settings, and which existing return pages now also handle purchases; the env names (never values); the plugins checked or switched on, and what the merchant still has to do (a payment provider, the `subscription_purchased` and `giftcard_purchased` emails), and how guests get their codes; what Bookla decides (prices, what a code covers, visits and time left, end dates, balances); and what was verified and what was not. Deploying is the user's decision.

## References

| File | Read it |
|---|---|
| `references/api-basics.md` | First: regions, the website key and the env names, one credential per request, errors, the client |
| `references/memberships.md` | Before the memberships pages: the list, buying, the code preview, my memberships, renew, the cart, recurring |
| `references/gift-cards.md` | Before the gift cards pages: the list, custom amounts, buying, my gift cards and their balance |
| `references/payment-return.md` | Before the redirect and the return pages |
| `references/addons.md` | For add-ons on a membership |
| `references/codes.md` | For spending a code at booking checkout |
| `references/client-login.md` | Before the signed-in pages: the emailed code, keeping the tokens, signing out |
| `references/ux-rules.md` | Before building any page: states, forms, accessibility, mobile, time and money |

A reference may name a file of another Bookla skill (`services-and-availability.md`, `bookings.md`, `guest-manage-booking.md`, `client-area.md`). These pages do not need it.

## Not in this skill

- The booking page and its code field: `bookla-booking-flow`; a whole new website: `bookla-booking-website`.
- Customer sign-in with the site's own accounts, my bookings, cancel and reschedule: `bookla-client-accounts`.
- Creating memberships, gift cards and their prices: the Bookla dashboard, or the merchant connector's create tools. `bookla-setup-business` only switches the plugins on.
