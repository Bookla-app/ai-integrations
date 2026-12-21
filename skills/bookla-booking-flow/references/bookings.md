# Bookings

Creating a booking, and the signed-in customer's own bookings. Read `services-and-availability.md` first: a booking is always made from a slot that the times route returned.

```http
POST /api/v1/client/bookings
POST /api/v1/client/bookings/bulk
GET /api/v1/client/bookings
GET /api/v1/client/bookings/{bookingID}
POST /api/v1/client/bookings/{bookingID}/cancel
PATCH /api/v1/client/bookings/{bookingID}/reschedule
```

| Route | Credential | Client method |
|---|---|---|
| Create | Key (guest) or access token (signed in) | `bookla.bookings.create(request)` |
| Create several, one payment | Key or access token | `bookla.bookings.createBulk(requests)` |
| List my bookings | Access token | `bookla.bookings.list({ limit, offset })` |
| One of my bookings | Access token | `bookla.bookings.get(bookingId)` |
| Cancel mine | Access token | `bookla.bookings.cancel(bookingId, metaData?)` |
| Reschedule mine | Access token | `bookla.bookings.reschedule(bookingId, { startTime })` |

A guest (no sign-in) manages a booking through its manage link instead: see `guest-manage-booking.md`.

## Create a booking

```json
{
  "companyID": "00000000-0000-4000-8000-000000000001",
  "serviceID": "00000000-0000-4000-8000-000000000010",
  "resourceID": "00000000-0000-4000-8000-000000000020",
  "startTime": "2026-06-16T07:00:00Z",
  "spots": 1,
  "client": { "email": "guest@example.com", "firstName": "Anna", "lastName": "Berzina" },
  "metaData": { "notes": "Window seat, please" }
}
```

| Field | Required | Notes |
|---|---|---|
| `companyID`, `serviceID`, `resourceID` | yes | The resource is the key of `times` the slot came from. |
| `startTime` | yes | The slot's `startTime`, exactly as the times route returned it. |
| `spots` | yes | `1` for `fixed`, `flexible` and `days`; the places for `group`; the sum of `tickets` for `ticket`. |
| `duration` | `flexible`, `days` | The length the customer chose: for `flexible`, the same value sent to the times route; for `days`, `P<nights>D` (`services-and-availability.md`). |
| `tickets` | `ticket` | Ticket ID to quantity. |
| `client` | guests | `{ email, firstName, lastName }`. `email` is required; names are at most 50 characters. Leave it out when the customer is signed in. |
| `code` | no | A promo code or gift card code: see `codes.md`. |
| `pluginData` | no | Add-ons go here as `{ "addons": [...] }`: see `addons.md`. |
| `metaData` | no | Free-form key/value data, for example the answers of extra form fields. The merchant sees it, and it comes back on every read and in webhooks. Never put secrets in it. |
| `customPurchaseDescription` | no | Replaces the text the payment page shows for the purchase. |

With the copy-in client, `bookla.bookings.create(request)` fills in `companyID` and picks the credential: the access token when a customer is signed in, otherwise the key. A guest booking must have `client`; a signed-in booking must not need it.

Do not send `paymentHoldMinutes` from a website. It is for server-side keys only, and a website key gets `403`.

### What comes back

The booking (`200`):

```json
{
  "id": "00000000-0000-4000-8000-000000000040",
  "companyID": "00000000-0000-4000-8000-000000000001",
  "serviceID": "00000000-0000-4000-8000-000000000010",
  "resourceID": "00000000-0000-4000-8000-000000000020",
  "startTime": "2026-06-16T07:00:00Z",
  "endTime": "2026-06-16T09:00:00Z",
  "duration": "PT2H",
  "type": "flexible",
  "spots": 1,
  "price": 4000,
  "currency": "EUR",
  "status": "pending",
  "bookingPolicy": "prepayment",
  "paymentURL": "https://checkout.example.com/pay/...",
  "paymentExpiresAt": "2026-06-10T12:15:00Z",
  "accessToken": "<43-character token>",
  "metaData": { "notes": "Window seat, please" },
  "createdAt": "2026-06-10T12:00:00Z"
}
```

What happens next: decide by the answer's `status` and whether it has a `paymentURL`, **not** by the service's `bookingPolicy` (a free prepayment booking needs no payment, for example):

| The answer has | The site |
|---|---|
| a `paymentURL` (`status` is `pending`) | Sends the customer to `paymentURL` straight away: see `payment-return.md`. |
| `status: "confirmed"`, no `paymentURL` | Shows the confirmation. This is `instant` services, and `prepayment` bookings whose final price is 0 (a code covered it all). |
| `status: "pending"`, no `paymentURL` | Says the business will confirm, and that an email will follow. This is `confirmation` services, and also `deposit` services: online booking takes no deposit payment, so the business settles it with the customer. |

- A `pending` booking with a `paymentURL` is **not** confirmed. It becomes `confirmed` when the payment succeeds.
- `paymentExpiresAt` (prepayment only) is when an unpaid booking is released (status `failed`) and its time is freed. It is 15 minutes after booking by default, never after the booking's start, and at least 10 minutes. It can move later while a payment is under review, so do not cache it. So before the redirect say "Complete the payment within a few minutes to keep your booking", not "15 minutes" and not a countdown: the hold is shorter when the booking starts soon.
- `price` is the final amount in hundredths of the currency unit, after codes and including add-ons. For `ticket` bookings, `tickets` has `{ spots, price, comparedPrice }` per ticket.
- `accessToken` is the booking's manage-link token (`guest-manage-booking.md`). Treat it like a password.

### Errors

| Status | `code` | What the site does |
|---|---|---|
| `400` | `client_data_is_required` | A guest booking without `client`. Ask for the details. |
| `500` | `email_required` | `client` has no email. The API does not check the email's format, so the site must: a typo goes through, and the customer never gets the confirmation or the manage link. |
| `500` | `unable_process_data_from_plugin` | The add-ons were refused (`addons.md`). Validate add-ons before booking. |
| `401` | | The access token was refused and the refresh failed. Sign the customer out, and keep what they chose. |
| `403` | `access_denied` | The key may not book this service. Show "booking is unavailable". |
| `409` | `no_times_available` | The time was just taken. Fetch the times again and ask the customer to choose another. |
| `409` | `booking_in_progress` | Someone else is booking the same time right now. Retry once after a second; if it fails again, treat it as taken. |
| `409` | `no_price_rule_found` | The business has no price for this choice. Show "not available". |
| `409` | `resource_is_disabled` | The resource was switched off. Fetch the times again. |
| `503` | `booking_lock_unavailable` | Temporary. Ask the customer to try again in a moment. |

Never retry a create automatically on a timeout or a network error: it may have succeeded. If the customer is signed in, check `bookla.bookings.list()` first.

## Several bookings, one payment

`POST /client/bookings/bulk` takes `{ "bookings": [ ...booking requests... ] }`, all for the same company, and creates them together with one payment:

```json
{
  "bookings": [ { "...": "booking" }, { "...": "booking" } ],
  "totalAmount": 8000,
  "currency": "EUR",
  "paymentURL": "https://checkout.example.com/pay/...",
  "transactionID": "00000000-0000-4000-8000-000000000050"
}
```

Use it for a cart of several slots. When `paymentURL` is present, send the customer there once to pay for all of them. Each booking in `bookings` has its own `paymentExpiresAt`; the payment closes at the earliest one.

## The signed-in customer's bookings

These routes need the customer's access token (`client-login.md`) and only ever show that customer's own bookings.

- **List**: `GET /client/bookings?limit=100&offset=0` answers `{ total, limit, offset, bookings: [...] }`, the latest `startTime` first: 10 a page by default, at most 100. So the soonest upcoming bookings are the first to fall onto a later page. Ask for 100 and read the next pages with `offset` until a page comes back with fewer than 100 (take `total` from the first page only: later pages can answer `0`), then split into upcoming (soonest first) and past by `startTime`, and show the status of each.
- **One**: `GET /client/bookings/{bookingID}`. Any failure, a booking that is not theirs included, answers `500`: show "Couldn't load this booking". It has the booking's `accessToken`, which opens its manage view with what the business's rules allow now: whether it can be moved, and what comes back on a cancel (`client-area.md`, "One booking").
- **Cancel**: `POST /client/bookings/{bookingID}/cancel` with `{}` or `{ "metaData": { "cancellationReason": "..." } }`. It answers with the booking, now `cancelled`. `409 booking_already_cancelled` when it already was.
  - A paid `prepayment` booking is refunded automatically by the business's cancellation rules (for example 100% more than 24 hours ahead, 50% after), when the business uses the Booking Rules plugin; without it, nothing is refunded. Refunds can be followed with `bookla.account.refunds()` (`client-area.md`). If the refund fails, the cancellation fails with `500` and the booking stays as it was.
  - There is no undo. Ask for confirmation first, saying what comes back (`client-area.md`, "One booking").
- **Reschedule**: `PATCH /client/bookings/{bookingID}/reschedule` with `{ "startTime": "..." }`. The resource, length and price stay the same.
  - **The server does not check that the new time is free.** Fetch the booking's own free times right before sending (through its access token they come for its service, resource, length, places and tickets: `client-area.md`, "Reschedule"), offer only those, and send the chosen `startTime` unchanged. Do not count on a `409` to catch a taken time.
  - For a `days` booking, the times route ignores the length: check the whole new stay instead (`from` = the new check-in day's start in the company's zone, `to` = `from` plus the booking's nights × 24 hours) and send the move only when that returns a slot. The current stay blocks windows that overlap it, so a move to overlapping dates shows as not free.
  - `403`: the business's rules do not allow a change now (for example less than 24 hours ahead). Rescheduling needs the business's Booking Rules plugin: without it, every reschedule answers `403`. The manage view's `reschedulingAllowed` says so before the customer tries: offer Reschedule only when it is `true`. On a `403`, say so and offer to cancel instead.
  - A booking that is part of a repeating series also needs `recurringUpdateStrategy`: `single` (this one) or `upcoming` (this one and the ones after it). The booking does not say whether it is part of a series; a move without the strategy fails with `400 recurring_update_strategy_required`, so then ask which and send it again.

## Statuses

| `status` | Meaning | Show as |
|---|---|---|
| `pending` | Waiting for the business or for a payment | "Awaiting payment" when the service's `bookingPolicy` is `prepayment` and the price is above 0; otherwise "Awaiting confirmation" |
| `confirmed` | Booked | "Confirmed" |
| `finished` | Took place | "Completed" |
| `cancelled` | Cancelled by the customer or the business | "Cancelled" |
| `rejected` | The business declined it | "Declined" |
| `no_show` | The customer did not come | "Missed" |
| `failed` | Not paid in time, or the payment failed | "Payment not completed" |

A booking that was `failed` can still become `confirmed` if a late payment arrives and the time is free. If the time was taken meanwhile, it stays `failed` and the payment is refunded.
