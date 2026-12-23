---
name: bookla-setup-business
description: Set up a business in Bookla for online booking through the Bookla merchant connector (MCP) - turn a description of the business into services of the right type (appointments, rentals by the hour, classes, ticketed events, stays), the staff, rooms, courts or units that provide them, working hours, class and event schedules, prices and places, switch on the plugins the booking site needs, check that every service has free times, and get the website key. Use when the user wants to set up, configure or fill their Bookla account, create services, schedules and prices for a booking site, or get the company ID, service IDs and website key a booking website needs. Hands them to bookla-booking-website or bookla-booking-flow. Needs the Bookla merchant connector.
license: MIT
metadata:
  author: Bookla
  version: "0.1.0"
---

# Bookla business setup

Turn a description of a business into a working Bookla setup through the Bookla **merchant connector** (the `bookla` MCP server): services of the right type, the resources that provide them, working hours, schedules, prices and places, the plugins the site needs, and a **website key**. It ends by handing the site the region, company ID, service IDs and key, so a booking website is built on real data.

This is the only Bookla website skill that writes the merchant's data. It is a bridge to the site, not day-to-day account work: bookings, clients, refunds and reports belong to the connector's own guidance (`bookla-merchant`).

## Hard rules

Each rule has its reason: the shortcut it forbids looks harmless and fails later, in the merchant's live account.

1. **Nothing is written before the user approves the plan** (step 4). Reads (`list_…`, `get_…`) need no approval; every other tool writes. The connector asks you to confirm before you create, change or delete anything: the plan is that confirmation, and one yes covers every create in it. A setup the user never saw is harder to undo than to make.
2. **Never delete anything, and never change a record that existed before you started, without a yes for that one record.** Name the record, its value now and the value you want. Deleting is not part of this workflow: if something should go, tell the user what and where. The account may already take bookings, and a changed price or hours rule changes what customers see today.
3. **Look before you create, and reuse what exists** (step 2). Running this skill twice for the same business must create nothing the second time. Duplicate services confuse customers, and duplicate rules make prices and hours unpredictable.
4. **Every service gets everything its type needs to be bookable**, in the same run: a linked resource, a currency, a price rule that matches every bookable time, and its type's hours, places, tickets or classes (`references/checklist.md`). Without a matching price rule, the times answer fails with "No price rule found", and so does every booking.
5. **Times are the company's.** Hours and limits (`HH:MM`) are in the company's time zone. Moments (a class's first start, an event, a closing period) are RFC 3339: write them with the zone's UTC offset **for that date**, which changes with summer time (Riga is `+02:00` in winter, `+03:00` in summer), or in UTC. In a coding agent, look the offset up rather than guess it: `node -e 'console.log(new Intl.DateTimeFormat("en", { timeZone: "Europe/Riga", timeZoneName: "longOffset" }).format(new Date("2027-04-09T12:00:00Z")))'` ends in `GMT+03:00`. Name the zone whenever you show a time. A class created at "18:00" in UTC runs at 20:00 or 21:00 in Riga.
6. **Money is in hundredths of the currency unit, for every currency** (JPY too): `1500` is €15.00. Show amounts with the currency.
7. **Read every answer.** A tool that fails says so in its text. Never report a record as created when its answer was an error, and use the IDs the answers return, never guessed ones. The hand-over is only useful when its IDs exist.
8. **No bookings, not even a test.** Verify with `get_available_dates` and `get_available_times`, never `create_booking`. A booking sends emails and takes a time a customer wanted.
9. **The website key is the only key you handle.** It is public by design: it reads one company's services and free times and makes bookings, nothing else. Never ask for, store or print a standard API key, and never put one in a site.

## Workflow

### 0. Check the connector

The workflow needs the Bookla merchant connector: tools such as `list_companies` and `create_service`.

- **No Bookla tools:** say the setup needs the connector and how to connect it, then stop. In Claude (web, desktop, mobile): Settings → Connectors → Bookla → Connect, sign in, keep "All companies" (needed to create a new company) or pick the company, and leave "Allow changes" on. Claude Code uses the connectors of the Claude account it is signed in with. In another client, add `https://mcp.bookla.com/mcp` as a remote MCP server if it supports OAuth sign-in. Guide: https://docs.bookla.com/docs/claude. The manual route is the Bookla dashboard (`references/checklist.md`, "By hand"); a website key needs the connector. Never create data another way, and never describe data as created.
- **Read-only** (`list_companies` works, but `create_service` is missing or answers that the connection is read-only): follow "Read-only connection" below.
- **No `list_client_api_keys`:** the connector is older than website keys. Say so at the start: the setup can be done, but the hand-over will have no key until the connector is updated. Never invent one.

### 1. Understand the business

Read what the user said. Ask, in **one message**, only what the plan still needs:

- **What is booked:** each offer, how long it lasts, how many people at once, its price and currency.
- **Who or what provides it:** staff, rooms, courts, units, by name. One unnamed provider is fine ("Teacher").
- **When:** opening hours per day; for classes and events, the days and start times (and an end date, if any); for stays, check-in and check-out times; days the business is closed.
- **Payment:** online when booking (prepayment), or later. Always ask unless the user said: online payment needs a payment provider.
- **The website:** customer sign-in, promo codes, gift cards, memberships, add-ons. Ask in the same message; "just booking" is a fine answer.
- **The region** (EU or US: the one they chose when they connected Bookla), only when there is no project folder; in a coding agent, step 9 finds it.

Don't ask about the settings in `references/service-types.md`, "Defaults" (notice, booking window, start-time interval, check-in and check-out, buffers, tax): the plan shows them and the user can change them there. Use the user's words for names; name what they did not ("Wine tasting", not "Service 1").

### 2. Find the company and read what exists

- `list_companies`. With one company, use it and say which. With several, take the one the user named, or ask. Create a company only when the user asks for one: a new business, or a yes when you ask because there is none. Then the plan creates it (`create_company`, name and time zone; the time zone cannot be changed later). Creating one needs a connection made with "All companies, including ones you add later": on a connection limited to chosen companies, `create_company` is refused (`references/checklist.md`, "When a call fails").
- `get_company` for its time zone.
- Read what exists: `list_services` and `list_resources`. For each service whose name matches an offer: `list_service_resource_links`, `list_price_rules`, and by type `list_capacity_rules`, `list_tickets`, `list_slots`. For each matching resource: `list_working_hours`, `list_closing_periods`. Then `list_enabled_plugins` and `list_client_api_keys`.
- **Match:** a service with the same name (ignoring case) and type is the same service; a resource with the same name is the same resource. A rule that already gives what the plan needs (the same days and hours, a price rule with the same price and no limits, the same places) is reused. Classes are matched **per weekday**: a planned class on a weekday exists when any series on the same resource, in the same zone, starting at the same local time and not ended, includes that weekday, however the days are split across series. Create only the weekdays nothing covers. The first date does not count, so a run a week later adds nothing (`references/schedule-and-pricing.md`, "Classes and events"). Anything that exists but differs from what the user asked is a **change to an existing record**: list it apart from the creates (rule 2).

### 3. Map the business to Bookla

Read `references/service-types.md` and `references/schedule-and-pricing.md` now.

| Business offers | Service type |
|---|---|
| Appointments of a set length | `fixed` |
| Hire by the hour, customer picks the length | `flexible` |
| Classes with a number of places | `group` |
| Events with ticket categories | `ticket` |
| Stays or rentals by the day | `days` |

`references/service-types.md` covers the cases in between (two lengths of one treatment, identical units, private and group lessons) and what each type needs.

### 4. Show the plan and wait for a yes

Show the plan as tables, every row marked **new** or **exists, reused**:

- **Company:** name, time zone.
- **Services:** name, type, length, booking policy, currency, notice and booking window.
- **Resources:** name, the services it provides.
- **Working hours and closed days:** resource, days, hours. On a resource that only gives classes or events, note that the hours do not limit them (closed days do). Say when a shift is not a whole number of sessions (45-minute sessions from 09:00 on a shift ending at 14:00: the last starts at 12:45) and offer a shorter start-time interval. A closed day that is not an open day anyway needs no closing period; a yearly holiday is one period per year.
- **Classes and events:** service, resource, days and start time in the company's zone, length, until.
- **Prices and places:** service (and ticket), price, per what, places.
- **Plugins** to switch on, and why. **The website key:** reuse or new.
- **Changes to existing records**, each needing its own yes, and what you will **not** do (anything the connector cannot do, such as payment provider credentials).

End with: "Reply yes to create everything marked new." Then wait. If the user changes something, show the changed rows again and wait again. A yes covers the plan as shown, nothing more.

### 5. Create, in dependency order

After the yes: company → resources → services, with their settings → links → working hours → closing periods → tickets → price rules → capacity → classes and events (slots). Each step uses the IDs the earlier answers returned. `references/schedule-and-pricing.md` has the arguments for each tool.

If a call fails, read the message, fix the call when the message says how (`references/checklist.md`, "When a call fails") and retry once. Otherwise stop that service's chain, go on with the others, and report it.

### 6. Switch on the plugins the site needs

From the approved plan, with `toggle_plugin` (`nameSpace`, `enabled: true`), only those not already on (step 2): add-ons `addons`, promo codes `promocodes`, gift cards `giftcards`, memberships `subscription`, and `clientlogin` when the site has a customer sign-in. If `list_plugins` does not offer one, say it is not available for the company. Never switch a plugin off: off, a payment provider loses its saved credentials.

**Online payment** (the `prepayment` policy) needs a payment provider plugin with the merchant's credentials. The connector cannot enter credentials: the merchant connects the provider in the Bookla dashboard (Plugins). Say so in the plan and the hand-over. If `list_enabled_plugins` already shows a provider (`stripe`, `klix`, `montonio`, `decta`, `mercadopago`), say which; whether its credentials are complete shows only in the dashboard. Until then, customers cannot pay, so `prepayment` bookings do not complete. Verify still finds times.

### 7. Verify: every new service has free times

For each service in the plan (new, changed or reused), `get_available_dates` from now to 14 days ahead (to the end of the first class's or event's day, when that is later), with the type's arguments (`references/checklist.md`, "Verify"), then `get_available_times` for one free day, in the company's zone. Show the user one or two free times per service in the company's zone, with the price and places (the times answer can print its clock in UTC: `references/checklist.md`, "Verify").

No dates or no times means the setup is **not finished**. Find out why with `references/checklist.md` (hours, links, price rule, capacity, classes, booking window, notice), fix what this run created, and verify again. A fix that changes a record that existed before needs its own yes (rule 2). Report any service still without times, with the reason.

### 8. Get the website key

Reuse a key from `list_client_api_keys` (step 2): an active one, the newest if there are several. The list shows each key's full value and state. Only when there is none, call `create_client_api_key` (name "Website"): the plan's yes covers it. One key per site is enough; a company can have at most 20.

### 9. Hand over

**The region.** A website key works only in its own region. In a coding agent with Node.js 20.12 or later, write the company ID and key to the env file first (below); then this read prints only the region (`eu`, `us`, or neither); otherwise use the user's answer:

```bash
node --input-type=module -e '
const fs = await import("node:fs");
const env = (await import("node:util")).parseEnv(fs.readFileSync([".env.local", ".env"].find((f) => fs.existsSync(f)), "utf8"));
const name = (n) => ["", "VITE_", "NEXT_PUBLIC_", "PUBLIC_"].map((p) => env[p + n]).find(Boolean);
for (const region of ["eu", "us"]) {
  const r = await fetch(`https://${region}.bookla.com/api/v1/client/companies/${name("BOOKLA_COMPANY_ID")}/services`, { headers: { "x-api-key": name("BOOKLA_API_KEY") } });
  if (r.ok) { console.log(region); process.exit(0); }
}
console.log("neither: ask the user for the region");'
```

**Where the values go** (`references/api-basics.md`, "The website key"):

- **A project is open** (a folder with `package.json`, a framework config or an HTML page, or an empty folder where a site will be built): write `BOOKLA_REGION`, `BOOKLA_COMPANY_ID` and `BOOKLA_API_KEY` into its env file (`.env`; `.env.local` in Next.js), with the stack's public prefix when the stack is known (`VITE_`, `NEXT_PUBLIC_`, `PUBLIC_`); with no stack yet, without a prefix (the website skills move them). Put the names without values in `.env.example`. Make sure `.gitignore` lists `.env` and `.env.local` (create it if missing; never `.env*`, which hides `.env.example`). Don't repeat the key in the chat.
- **No project** (a chat): give the three values in the answer. The website key is public by design; say it goes in the site's env file, not in its code.

**Then report**, in this order:

1. The company: name, ID, region, time zone.
2. Each service: ID, name, type, length (or the lengths a `flexible` service sells, or check-in and check-out), booking policy, price; its tickets with their IDs; its resources with their IDs.
3. Where the key is (the env file, or the value above), reused or new.
4. Plugins switched on, and what the merchant still has to do in the dashboard (a payment provider for online payment).
5. What Verify showed, and any service that is not bookable yet.
6. Next: "To build the site, use `bookla-booking-website`; to add booking to an existing site, `bookla-booking-flow`." Both read the env values written here.

## Read-only connection

The write tools are missing, or answer that the connection is read-only. Say so at the start, before any questions: you can plan and read, but not create. To change it, the user disconnects Bookla in the client's connector settings and connects again with "Allow changes" on. Then:

- Still show the plan (steps 1–4), marked "not created", so the user can apply it after reconnecting or by hand.
- For what already exists: run Verify (step 7) and the hand-over (step 9) with the existing company, services and a website key from `list_client_api_keys`. If there is no key, say a key needs a connection that allows changes; write no key and invent none.
- Never try another way to write, and never describe a record as created.

## References

| File | Read it |
|---|---|
| `references/service-types.md` | Step 3: choosing the type, the settings and defaults of each type, examples |
| `references/schedule-and-pricing.md` | Steps 3 and 5: working hours and their priority, closing periods, classes and events, capacity, price rules, the tools' arguments |
| `references/checklist.md` | Steps 5 and 7: what "bookable" needs per type, why a service shows no times, failed calls, the dashboard route |
| `references/api-basics.md` | Step 9: regions, the website key and the env names. It is shared with the website skills: its links to other references are theirs. Where it says to keep the key out of the chat, step 9 here decides: this skill gets the key from the connector, not from the user. |

## Not in this skill

- Building the website or the booking flow: `bookla-booking-website`, `bookla-booking-flow`.
- Day-to-day account work (bookings, clients, refunds, reports): the connector's `bookla-merchant` guidance.
- Selling memberships and gift cards on the site: `bookla-memberships-gift-cards`. This skill only switches the plugins on.
- Payment provider credentials, team members, standard API keys, webhooks: the Bookla dashboard.
