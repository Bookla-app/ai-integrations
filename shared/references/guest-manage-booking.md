# The guest manage page

Every booking has an **access token**: a 43-character secret that lets whoever holds it see, reschedule and cancel that one booking, with no sign-in. These routes build a manage page for it.

```http
GET /api/v1/public/companies/{companyID}/bookings/access/{accessToken}
GET /api/v1/public/companies/{companyID}/bookings/access/{accessToken}/dates
GET /api/v1/public/companies/{companyID}/bookings/access/{accessToken}/times
POST /api/v1/public/companies/{companyID}/bookings/access/{accessToken}/reschedule
POST /api/v1/public/companies/{companyID}/bookings/access/{accessToken}/cancel
```

| Route | Client method |
|---|---|
| The booking | `bookla.guestBooking.get(accessToken)` |
| Days it can move to | `bookla.guestBooking.dates(accessToken, { from, to })` |
| Times it can move to | `bookla.guestBooking.times(accessToken, { from, to })` |
| Move it | `bookla.guestBooking.reschedule(accessToken, startTime)` |
| Cancel it | `bookla.guestBooking.cancel(accessToken, metaData?)` |

These routes take **no credential**: no key, no token. The copy-in client sends none.

## The token

- It comes in the booking's answer (`accessToken`, see `bookings.md`), and on each of a signed-in customer's bookings, whose page reads this view for the buttons below (`client-area.md`, "One booking"). Put the manage link on the confirmation page right after booking. Bookla's confirmation emails also carry a manage link.
- The manage page needs the company ID and the token. The token goes in the address's fragment (`manage.html#<token>`, `/booking/manage#<token>`): a fragment never reaches a server or its logs. The company ID comes from the site's config, or from the fragment too when one page serves several companies. (Bookla's own manage links put both in the path: `/company/{companyID}/bookings/{accessToken}`.)
- It never expires and cannot be revoked. Treat it like a password: keep it in the page's address or in memory, never in analytics, error reports, logs or `localStorage`. Add `<meta name="referrer" content="no-referrer">` to the manage page so outgoing links do not leak it.
- One token opens one booking. There is no way to look a booking up by email or ID.

## The booking

`GET .../bookings/access/{accessToken}` answers the booking with what the page needs:

```json
{
  "id": "00000000-0000-4000-8000-000000000040",
  "status": "confirmed",
  "type": "fixed",
  "bookingPolicy": "prepayment",
  "startTime": "2026-06-16T07:00:00Z",
  "endTime": "2026-06-16T08:00:00Z",
  "duration": "PT1H",
  "price": 4000,
  "currency": "EUR",
  "spots": 1,
  "resourceID": "00000000-0000-4000-8000-000000000020",
  "reschedulingAllowed": true,
  "cancellationAllowed": true,
  "cancellationRefundPercentage": 50,
  "service": { "id": "00000000-0000-4000-8000-000000000010", "name": "Massage", "type": "fixed", "timeZone": "Europe/Riga", "tickets": [] },
  "resource": { "id": "00000000-0000-4000-8000-000000000020", "name": "Anna" },
  "contactDetails": { "email": "hello@business.example", "phone": "+37100000000", "additionalDetails": "Reception open 9-18" },
  "pluginData": {}
}
```

- Show times in `service.timeZone` (fall back to UTC).
- `contactDetails`: each field is optional. Show those present under "Need help?".
- `refund` appears only on a cancelled or rejected prepaid booking: `{ amount, status, createdAt }`, with `status` `pending`, `succeeded` or `failed`.
- `pluginData` can hold `addons` (lines with `name`, `quantity`, `total`), `giftcards.usage.amount` and `promocodes.usage.discountAmount`. `price` is the final amount; to show a breakdown, the base price is `price + gift card amount + promo discount - add-on totals`.
- **An unknown or mistyped token answers `500`**, not `404`. Show "This link is not valid. Check the link in your confirmation email."

## The buttons

| Show | When |
|---|---|
| "Reschedule" | `reschedulingAllowed` is `true` |
| "Cancel" | The booking is in the future and its `status` is `confirmed` or `pending` |
| Neither | The booking is past, or `cancelled`, `rejected`, `finished`, `no_show` or `failed` |

- The flags come from the business's **Booking Rules** plugin and are worked out only for future `confirmed` bookings. For anything else, and for every booking of a business without that plugin, both are `false`.
- `reschedulingAllowed` is a real gate: without it the reschedule call answers `403`. A business without the Booking Rules plugin offers no rescheduling to guests.
- `cancellationAllowed` is **not** a permission. The cancel call works for any future booking that is `confirmed` or `pending`, plugin or not; the rules only decide how much money comes back. So do not hide Cancel because the flag is `false`.
- The refund: when `cancellationAllowed` is `true`, `cancellationRefundPercentage` (0 to 100) applies; when it is `false`, nothing is refunded. Mention money only when the booking was paid online: a `confirmed` `prepayment` booking with a price above 0. Under `instant`, `confirmation` or `deposit` nothing was paid online, even if the percentage is 100, and a `pending` `prepayment` booking has not been paid yet.
- Show the refund as an amount in the confirm dialog (the one sum a page makes, from the API's price and percentage): "Cancel this booking? You'll get €20.00 back (50%)", with `price × percentage / 100` rounded down to a whole hundredth, as Bookla refunds it (4999 at 50% is 2499, €24.99). At 0 (or no rules), say "You won't get a refund".
- The server checks again on submit. The flags can go stale while the page is open (a booking crosses the "24 hours before" line).

## Reschedule

1. On opening the picker: `GET .../dates?from=<now>&to=<3 months later>` (RFC 3339). It answers `{ dates: { "<resourceID>": ["2026-06-20", ...] }, timeZone }`.
2. On picking a day: `GET .../times?from=...&to=...` for that day, built in the company's time zone (`dayRangeInZone(day, timeZone)` in the client). It answers `{ times: { "<resourceID>": [slots] }, timeZone }`.
3. On picking a time: `POST .../reschedule` with `{ "startTime": "<slot's startTime, exactly as returned>" }`.
4. Fetch the booking again and show it.

- Read `dates[booking.resourceID]` and `times[booking.resourceID]`, defaulting to an empty list. The service, resource, length, places and tickets all stay the same.
- The booking's current time is not in the list (the booking occupies it). Show it separately as "Current time".
- **The move does not check availability again.** Fetch the times right before submitting, and offer only times from that list.
- **A `days` booking (a stay)**: the times route ignores the length, so a one-day window checks only the first night, and the move keeps every night. For each check-in day the guest picks, ask times with `from` = that day's start in the company's zone and `to` = `from` plus the booking's nights × 24 hours (its `duration`, for example `P3D`), and offer the move only when the answer has a slot; send that slot's `startTime`. Enable days from tomorrow on: for `days` the dates answer is only a hint (`services-and-availability.md`). The current stay blocks any window that overlaps it, so new dates that overlap the current ones show as not free: say "To move to dates that overlap your stay, please contact the business."
- The price is not changed by a move.
- `403`: the business's rules no longer allow a change. Fetch the booking again and explain, for example "Changes are possible up to 24 hours before".
- `409`: the time is not available. Fetch the times again.
- A booking that is part of a repeating series cannot be moved here: the answer is `500`, and nothing in the booking says in advance that it is part of a series. Then say "This booking can't be moved online. Please contact the business."
- A `dates` failure answers `500` for any reason: show "Couldn't load available days".

## Cancel

`POST .../cancel` with `{}` or `{ "metaData": { "cancellationReason": "Can't make it" } }`.

- Ask for confirmation first, with the refund amount. There is no undo.
- A paid `prepayment` booking is refunded in the same call, by the percentage. **If the refund fails, the cancellation fails** with `500` and the booking stays confirmed: fetch the booking to see its real state, then say "We couldn't cancel your booking. Please contact the business." A confirmed `deposit` booking with a refund percentage above 0 also fails this way (no online payment exists to refund).
- `409`: it was already cancelled (a double click, or an old link). Fetch the booking and show it.
- Fetch the booking afterwards: it then has the `refund`, if any.

## Writes are not safe to repeat

`reschedule` and `cancel` are not idempotent. If a call times out, fetch the booking before trying again: the first call may have worked. Disable the button while a call runs.

Both writes answer a reduced booking without `service`, `resource`, the flags or `contactDetails`. Always fetch the booking again and draw the page from that, never from the write's answer.
