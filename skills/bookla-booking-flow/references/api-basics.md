# Bookla client API: basics

Read this first. The other references assume it.

## What the client API is

Bookla has two families of routes:

- **Client routes**: what a booking website, app or widget uses. Browse services, find free times, book, pay, and manage bookings. Everything in these references is a client route.
- **Merchant routes**: the business's own admin API (create services, change prices, see all bookings). A website never calls them. A website key is refused on them with `403 client_key_route_not_allowed`.

## Regions and base URLs

A Bookla account lives in one region. Use that region's base URL for every call:

| Region | Base URL |
|---|---|
| EU | `https://eu.bookla.com/api/v1` |
| US | `https://us.bookla.com/api/v1` |

Every path in these references starts with `/api/v1`, so a full URL is `https://eu.bookla.com` plus the path. A key from one region does not work in the other: if every call answers `401`, check the region first.

## The website key

A **website key** is an API key made for browsers: it works for one company, and only on that company's client routes. It is safe to ship in a web page. Send it in the `x-api-key` header.

```text
x-api-key: <website key>
```

- **Where the key lives.** Put it in the project's env file, never in the chat and never hard-coded in a component. Ask the user to add it there; do not ask them to paste it into the conversation.

  | Framework | Variable |
  |---|---|
  | Plain HTML, server code | `BOOKLA_API_KEY` (a static page reads it from a small config file the build writes) |
  | Next.js | `NEXT_PUBLIC_BOOKLA_API_KEY` |
  | Vite, React, Vue, Svelte | `VITE_BOOKLA_API_KEY` |
  | Astro, SvelteKit | `PUBLIC_BOOKLA_API_KEY` |

  Keep the company ID and region next to it: `BOOKLA_COMPANY_ID` and `BOOKLA_REGION` (`eu` or `us`), with the same prefix. Add the variable names, without values, to `.env.example`.
- **Where the key comes from.** With the Bookla merchant connector, the agent can list the company's website keys, or create one after the user agrees, and write it to the env file. Bookla's dashboard cannot make website keys yet: a key from its API keys page, the "Client access" preset included, is a standard key and never goes in a site. Without the connector, ask the user to put an existing website key in the env file, or to connect the connector to make one.
- **Never** put a standard API key or the backend key (see `client-login.md`) in browser code. Those keys can act on the merchant's whole account.

A website key is refused with `403` and one of these codes:

| `code` | Meaning |
|---|---|
| `client_key_route_not_allowed` | The route is not open to website keys, for example a merchant route. |
| `client_key_company_mismatch` | The path names another company than the key's. |

Routes for a signed-in customer do not read the key at all: called with the key alone, they answer `401`.

## One credential per request

Every request carries exactly one of these:

| Credential | Header | Used for |
|---|---|---|
| Website key | `x-api-key: <key>` | Services, resources, dates and times, guest bookings, codes, add-ons, memberships and gift cards for sale, purchases by guests, the emailed sign-in code |
| Customer access token | `Authorization: Bearer <accessToken>` | Everything a signed-in customer does: their bookings, profile, payments, refunds, memberships, and bookings or purchases made in their name |
| Refresh token | `Authorization: Bearer <refreshToken>` | Refreshing the token pair and signing out, nothing else |
| Nothing | none | Guest manage links (`guest-manage-booking.md`) and the payment return check (`payment-return.md`) |

Never send the key and a token together. Where a route takes either, the key wins and the request is handled as a guest, so a signed-in booking without a `client` object then fails with `400 client_data_is_required`. The services, resources, dates and times routes take only the key, also for a signed-in customer: a bearer token there is read as a merchant token and answered with `401`.

## Conventions

- **Times**: RFC 3339, for example `2026-06-15T10:00:00Z`. Responses give times in UTC. The company's time zone comes separately, as an IANA name such as `Europe/Riga` (`timeZone` on services, times and dates). Show times in that zone, not the browser's.
- **Dates**: `YYYY-MM-DD`, in the company's time zone. The exception is the dates route of a `days` service, which counts UTC days (`services-and-availability.md`).
- **Durations**: ISO 8601, for example `PT30M`, `PT1H`, `P1D`, `P2D`.
- **Money**: integers in **hundredths of the currency unit, for every currency**, with an ISO 4217 currency code. `1050` with `EUR` is €10.50, and `105000` with `JPY` is ¥1,050 (not ¥105,000). Never add amounts of different currencies. A service with no currency set has no `price` on its times and no `currency` on its bookings.
- **IDs**: UUID strings. A malformed ID is usually `400`, not `404`. The examples in these references use placeholders like `00000000-0000-4000-8000-000000000001`.
- **Paging**: the customer's booking list takes `limit` and `offset` and answers with `total`, `limit` and `offset`. The payments list returns the newest 100 (`client-area.md`). Other lists return everything.
- **Bodies**: JSON, with `Content-Type: application/json`. Field names are camelCase, except the two recurring membership routes, which read snake_case (`memberships.md`).

## Errors

Failed calls answer with this body:

```json
{ "code": "no_times_available", "message": "No time available", "details": {} }
```

`code` is stable and machine-readable; `message` is for people and can change; `details` is optional. Branch on the status and `code`, not on `message`.

| Status | Meaning | What the site does |
|---|---|---|
| `400` | Bad input: a missing field, a bad ID | Show the problem next to the field |
| `401` | No credential, a bad key, or an expired or revoked customer token | Refresh the token once; if that fails, sign the customer out |
| `403` | Not allowed: the key's limits, the merchant's rules | Explain, do not retry |
| `404` | Not found, or not the customer's | Show "not found" |
| `409` | Conflict: the time was taken, already cancelled, no price for this choice | Refresh the data and let the customer choose again |
| `429` | Too many requests. Every route has a per-IP limit, and sign-in has its own tighter ones | Wait the seconds in the `Retry-After` header; do not retry on your own |
| `500` | Server error. Also many expected failures: an unknown guest access token, a plugin feature the business has switched off, and others the references name | Show a short apology; for guest links, "this link is not valid" |
| `503` | Temporarily unavailable | Ask the customer to try again shortly |

- **Call from the browser.** The per-IP limit counts each visitor separately when the page calls Bookla itself. A site that calls Bookla from its own server sends every visitor's requests from one IP address and reaches the limit much sooner.
- **A plugin feature that is switched off makes its routes fail** (add-ons, memberships, gift cards, sign-in): often `500`, sometimes `403` or `404`, not an empty answer. When a section depends on a plugin, hide it on any failure of its first call and let the rest of the site work.

## The copy-in client

`assets/bookla-client.ts` (and `assets/bookla-client.js`, the same code with types as JSDoc, for pages without a build step) wraps every route in these references. Copy the file into the project; it has no dependencies.

```ts
import { createBooklaClient, BooklaError, formatMoney, formatInZone } from "./bookla-client";

const bookla = createBooklaClient({
  region: import.meta.env.VITE_BOOKLA_REGION, // "eu" or "us"
  apiKey: import.meta.env.VITE_BOOKLA_API_KEY,
  companyId: import.meta.env.VITE_BOOKLA_COMPANY_ID,
});

try {
  const services = await bookla.services.list();
} catch (err) {
  if (err instanceof BooklaError && err.status === 409) {
    // err.code, err.message, err.details, err.retryAfter
  }
}
```

- It sends exactly one credential per request and picks it per route.
- Signed-in calls refresh the token pair once when it runs out, and forget it when the refresh is refused. Pass `getTokens` and `setTokens` to keep the tokens in `localStorage`; by default they live in memory.
- Every failure throws a `BooklaError` with `status` (0 when Bookla could not be reached), `code`, `message`, `details` and `retryAfter`.
- Helpers: `formatMoney(amount, currency, locale)`, `formatInZone(iso, timeZone, locale)`, `parseDuration(iso)` and `dayRangeInZone(date, timeZone)` (see `ux-rules.md`).

Each reference names the client method next to its routes, for example `bookla.services.list()`.
