# Customer sign-in

A site can let customers sign in, so they see all their bookings, cancel and reschedule them, and buy and use memberships. Without sign-in, customers book as guests and manage each booking through its link (`guest-manage-booking.md`).

```http
POST /api/v1/companies/{companyID}/plugins/clientlogin/client/otp/request
POST /api/v1/companies/{companyID}/plugins/clientlogin/client/otp/verify
POST /api/v1/companies/{companyID}/plugins/outseta/client/auth
POST /api/v1/client/auth/refresh
POST /api/v1/client/auth/logout
POST /api/v1/client/auth/login
```

| Route | Credential | Client method |
|---|---|---|
| Email a sign-in code | Key | `bookla.auth.requestCode(email)` |
| Sign in with the code | Key | `bookla.auth.verifyCode({ email, code, firstName?, lastName? })` |
| Sign in an Outseta member | Key | `bookla.auth.signInWithOutseta(outsetaToken)` |
| Refresh the tokens | Refresh token | `bookla.auth.refresh()` (the client also does it by itself) |
| Sign out | Refresh token | `bookla.auth.signOut()` |
| Sign in a user of the site's own accounts | Backend key, **server only** | none: see "Your own accounts" |

## Choose how customers sign in

| The site has | Use | Needs |
|---|---|---|
| No accounts, and does not want any | **Guests**: no sign-in. | The website key. |
| No accounts, but wants a customer area | **Emailed code**: the customer types their email, then the 6-digit code Bookla emails them. | The website key and the Client Login plugin on. No backend. |
| Its own accounts (a shop, a members' area) | **Your own accounts**: the site's backend signs the user in to Bookla. | A backend and a server-side key. |
| Members who sign in with Outseta | **Outseta**: the page exchanges the member's Outseta token for Bookla tokens. | The website key and the Outseta plugin on. No backend. |

All of them can book. Sign-in adds the customer's routes (`client-area.md`, `memberships.md`). The business switches the Client Login plugin on in Bookla under Plugins; with the Bookla merchant connector, the agent can switch it on when the merchant agrees.

## Emailed code

### 1. Request a code

`POST .../clientlogin/client/otp/request` with the key and `{ "email": "jane@example.com" }`.

`202`: `{ "sent": true, "expiresIn": 600, "resendAfter": 60 }`.

- The answer is the same whether or not the email belongs to a customer. Always say "We sent a code to jane@example.com".
- The code works for `expiresIn` seconds (10 minutes). Enable "Send a new code" after `resendAfter` seconds. A new code replaces the old one.
- The email comes from the business. They can write their own text in any language; otherwise Bookla sends a short English email.

### 2. Sign in with the code

`POST .../clientlogin/client/otp/verify` with the key and `{ "email": "jane@example.com", "code": "042917" }`. `firstName` and `lastName` (up to 50 characters each) are optional; they are used only when this sign-in creates the customer.

`200`, the token pair:

```json
{
  "accessToken": "<token>",
  "refreshToken": "<token>",
  "expiresIn": 86400,
  "expiresAt": "2026-06-17T10:00:00Z"
}
```

- Sign-in finds the customer by email, ignoring case, and when several of the business's customer records have that email, it picks the oldest. Guest checkout, though, matches the email exactly: a guest booking typed `Jane@Example.com` by someone first known as `jane@example.com` makes a second, newer record, and those bookings do not show after sign-in. A guest booking with the email written as before shows. A new email creates a new customer.
- `bookla.auth.verifyCode()` stores the pair (see "Keeping the tokens").

### Errors

| Status | `code` | What the site does |
|---|---|---|
| `400` | `invalid_email` | "Enter a valid email address." |
| `400` | `invalid_code_format` | "The code is 6 digits." |
| `400` | `invalid_name` | A name is too long. |
| `401` | `invalid_code` | "That code is not right or has expired." A code stops working after 5 wrong tries: then offer a new code. |
| `403` | `plugin_not_enabled` | Sign-in is not switched on for the business. Hide sign-in and tell the customer "Sign-in isn't available right now", with a way to book as a guest. While you build, tell the user the business must switch Client Login on. |
| `403` | `client_key_company_mismatch` | The key belongs to another company. Check the env file. |
| `429` | `too_many_requests` | "Too many attempts. Try again in N seconds", with N from the `Retry-After` header (`err.retryAfter` in the client). Do not retry automatically. |
| `500` | `email_not_sent` | "We couldn't send the email. Try again in a minute." |
| `503` | `client_login_not_configured` | Sign-in is unavailable. Try again later. |

Limits: one code per email per minute and 5 per hour; 10 wrong codes per email per hour; 20 requests per 10 minutes from one IP address.

### The form

1. One field: email, `type="email"`, `autocomplete="email"`, and a "Send code" button.
2. Then, on the same screen, one field for the code: `inputmode="numeric"`, `autocomplete="one-time-code"`, `maxlength="6"`, the email shown above it with a "Use another email" link, and "Send a new code" with a countdown from `resendAfter`.
3. Keep the email in memory between the two steps. Never store the code.

How the screen behaves:

- **The same words for every email.** After the request, "We sent a code to jane@example.com", whether or not Bookla knows the email.
- **A new code** only after `resendAfter` seconds: keep "Send a new code" disabled, with its countdown, until then. The new code replaces the old one; clear the code field.
- **A wrong code** (`401 invalid_code`): "That code is not right or has expired." Do not say which, and do not guess. Keep the email and the code step, clear the field and let the customer type again or ask for a new code.
- **Too many requests** (`429`): "Too many attempts. Try again in N seconds", N from `err.retryAfter`, and keep the buttons that would send again disabled until then. Never retry on your own.
- Show each error next to its field, in an element with `role="alert"`, and disable a button while its request runs.

## Keeping the tokens

- The **access token** goes on the customer's routes as `Authorization: Bearer <accessToken>`. It works for 24 hours.
- The **refresh token** works for 30 days. It gets a new pair from `POST /client/auth/refresh` with `Authorization: Bearer <refreshToken>`, no body. It is used for nothing else.
- Send one credential per request: on the customer's routes, the token alone without `x-api-key`. Services, resources, dates and times still take the key alone, also when signed in (`api-basics.md`).

The copy-in client does this: it refreshes before the access token runs out and once after a `401`, retries the call, and forgets the pair when the refresh is refused. To stay signed in across page loads, store the pair:

```ts
const bookla = createBooklaClient({
  region, apiKey, companyId,
  getTokens: () => JSON.parse(localStorage.getItem("bookla.tokens") ?? "null"),
  setTokens: (tokens) =>
    tokens ? localStorage.setItem("bookla.tokens", JSON.stringify(tokens)) : localStorage.removeItem("bookla.tokens"),
});
```

`localStorage` is fine for a booking site, with one condition: **any script on any page of the site can read it**, the site's own and every third-party one (ads, tag managers, chat widgets, A/B testing). A script that reads the pair can act as the customer for up to 30 days. So the site loads no third-party script it does not trust, on any page of its origin, not only the account pages. Never put the tokens in a URL, analytics or logs.

When the sign-in ends: the client refreshes once after a `401`, and when the refresh is refused it forgets the pair and the call fails with `401`. Then show the sign-in form, keep what the customer was doing (the choices of a booking), and never retry in a loop.

## Signing out

`POST /client/auth/logout` with `Authorization: Bearer <refreshToken>` and no body answers `204`. From then on both tokens of the pair are refused. It ends only this sign-in, not the customer's other browsers.

`bookla.auth.signOut()` calls it and forgets the tokens even if the call fails. After signing out, go to the site's public page, and show nothing of the customer's.

## Your own accounts

When the site has its own user accounts, its **backend** signs the user in to Bookla and hands the token pair to the page:

`POST /client/auth/login` with the backend key in `x-api-key`:

```json
{
  "companyID": "00000000-0000-4000-8000-000000000001",
  "externalUserID": "user-1842",
  "email": "jane@example.com",
  "firstName": "Jane",
  "lastName": "Doe"
}
```

It answers the same token pair as the emailed code. `externalUserID` is the user's ID in the site's own system: Bookla finds or creates the customer by it.

- The backend key is a standard API key with the `company.client.login` permission. It can sign in **any** customer of the business, so it lives only in server code, in a server-only env variable such as `BOOKLA_BACKEND_KEY` (no `NEXT_PUBLIC_`, `VITE_` or `PUBLIC_` prefix). Never in the browser, never in this client, never in the chat.
- Call it only for a user the site's own sign-in has already checked, from a route of the site that answers only that signed-in user (its session cookie), with `Cache-Control: no-store`: `{ userID, tokens }` with the site's user ID, and `401` with nothing else when no one is signed in.
- `externalUserID` is the user's own, stable ID in the site, not the email (emails change). Bookla finds the customer by it alone, so bookings the person made earlier as a guest are on another customer record and do not show; their manage links keep working.
- **Tie the pair to the site's session.** The pair lives 30 days in the browser, while the site's session can end without the page knowing (it expires, the server restarts, the browser drops the cookie, the user signs out in another tab), and then another user, or a guest, can use the same browser. The client sends a stored pair from **every** page, not only the account pages: a booking (`bookings.create`), a code check and a purchase then go to the pair's customer, whatever name and email the form holds. So on every page load that creates the client, before any Bookla call, ask the site's server who is signed in (its own session check, such as a `/me` route, or the page's server render). Do it once in the shared module every page awaits before it uses the client, and keep the site's user ID next to the pair (for example under `bookla.user`):
  - No one: `bookla.auth.signOut()` (it ends and forgets any stored pair) and forget the stored user ID. Account pages show the site's sign-in, nothing of the customer's; the booking page books as a guest.
  - The user stored with the pair: go on with it. The client refreshes it itself.
  - Anyone else, or no pair: `bookla.auth.signOut()` and forget the stored user ID, then fetch a new pair from the route, store the user's ID, and give the pair to the client with `bookla.auth.setTokens(tokens)` (the ID first, so a page closed between the two never leaves one user's ID next to another's pair).
- When the site's own sign-out runs, call `bookla.auth.signOut()` too.
- A wrong or disabled key answers `401`. A body that cannot be read answers `400`. Every other failure answers `500`: a key without the permission, a missing field. Log the status, never the key or the body.
- A website key is refused on this route (`403 client_key_route_not_allowed`), which is why the copy-in client has no method for it.

A server route, in Node (any framework works the same way):

```js
// Server code only, after the site's own sign-in has checked `user`.
const res = await fetch(`https://${process.env.BOOKLA_REGION}.bookla.com/api/v1/client/auth/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "x-api-key": process.env.BOOKLA_BACKEND_KEY },
  body: JSON.stringify({ companyID: process.env.BOOKLA_COMPANY_ID, externalUserID: String(user.id), email: user.email }),
});
if (!res.ok) throw new Error(`Bookla sign-in failed with ${res.status}`);
const tokens = await res.json(); // { accessToken, refreshToken, expiresIn, expiresAt }
// Answer { userID: String(user.id), tokens } to this user only, with Cache-Control: no-store.
```

## Outseta members

For a site whose members sign in with Outseta, and a business that has set up the Outseta plugin in Bookla with the site's Outseta domain.

`POST .../outseta/client/auth` with the key and `{ "token": "<the member's Outseta access token>" }` answers the same token pair as the emailed code. Bookla checks the token with Outseta and finds or creates the customer by the member's Outseta ID and email. It stores the member's names only when the plugin is set to.

- Get the token from Outseta's script on the page after the member signs in, and call `bookla.auth.signInWithOutseta(token)`, which stores the pair. Do it again when the Outseta sign-in changes, and call `bookla.auth.signOut()` when the member signs out of Outseta.
- A missing token answers `400`. After that, **every failure answers `500`**: an expired or wrong token, the plugin switched off, or a failed sign-in. Show "Couldn't sign you in to bookings. Try again." and let the member book as a guest.
