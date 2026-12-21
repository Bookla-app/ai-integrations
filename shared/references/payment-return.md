# Payments and the return page

Bookla never takes card details on the site. When something must be paid (a `prepayment` booking with a price above 0, a membership, a gift card), the answer has a `paymentURL`: the payment provider's checkout page. The site sends the customer there, and the provider sends them back to the site.

```http
GET /api/v1/public/companies/{companyID}/payments/verify-signature
```

| Route | Credential | Client method |
|---|---|---|
| Check that the return link is genuine | None | `bookla.paymentReturn.verify(location.search)` |

## Before the redirect

1. Keep what the return pages will need in `sessionStorage`: the booking's `id`, its `accessToken` (for a guest) and the `paymentURL` (for "Try again"). Not in the URL, and not in `localStorage`. Read `paymentExpiresAt` from the booking the return page fetches: it can move while a payment is under review (`bookings.md`).
2. Send the browser to `paymentURL` in the same tab: `window.location.assign(paymentURL)`. Not a pop-up, not an iframe: payment pages refuse to run in frames, and pop-ups get blocked.
3. Tell the customer before they go: "You'll be taken to a secure payment page. Complete the payment within a few minutes to keep your booking." (Not a number of minutes: the hold is shorter when the booking starts soon, `bookings.md`.)

## Where the customer comes back

The business sets three return addresses in its Bookla payment settings: success, failure and cancel. The site needs a page for each, for example:

| Address | When | The page says |
|---|---|---|
| `/booking/success` | Paid | "Thank you! Your booking is confirmed", after checking (below) |
| `/booking/failed` | Declined or failed | "The payment didn't go through", with "Try again" |
| `/booking/cancelled` | The customer left the payment page | "Payment cancelled. Your booking is not complete", with "Try again" |

These are examples: a site with one HTML file per page uses its file names (`booking-success.html`). In a single-page app, the host must serve the app for these paths. Tell the user (the developer or the business) which addresses the site uses, so they can be entered in the Bookla payment settings. Until then, the provider sends customers to whatever is set there.

## On the success page

Do not trust the URL alone: anyone can open `/booking/success`. Check the real status:

- **Nothing stored** (the customer came back in another browser or tab, as bank apps often do, so `sessionStorage` is empty, and they are not signed in): say "If you paid, you'll get a confirmation email with a link to your booking", with a link to book again. Never show "confirmed" without a fetched booking.

- **Signed in**: `bookla.bookings.get(id)`.
- **Guest**: `bookla.guestBooking.get(accessToken)` (`guest-manage-booking.md`).

Right after payment the booking can still be `pending` for a few seconds, until the provider tells Bookla. Fetch it again every 2 seconds, for up to about 30 seconds, while it is `pending`:

| Status | Show |
|---|---|
| `confirmed` | The confirmation, with the date and time in the company's time zone, and the manage link. Build the link from the `accessToken` you stored: the booking read is not guaranteed to carry it. |
| `pending`, after 30 seconds | "We're processing your payment. You'll get a confirmation email shortly." Do not say it failed. |
| `failed` | "Your booking time was released before the payment arrived." If it was paid anyway, it is either confirmed later (the time was still free) or refunded automatically: say "If you were charged, you'll be refunded." |

Once the status is final (`confirmed` or `failed`), remove the stored data from `sessionStorage`. While it is still `pending`, keep it, so a reload checks again.

For a membership bought while signed in, check `bookla.memberships.myPurchase(id)` the same way (`active` means paid). A renewal is different: its contract is `active` all along, so wait for its `activeTo` to move past the one kept before the redirect (`memberships.md`, "Renew"). For a gift card bought while signed in, `bookla.giftCards.myPurchase(id)` answers `404` until the payment is confirmed (and for good if it failed): treat a `404` as "not confirmed yet", check a few times over 30 seconds, then say "Your payment is being processed. The gift card appears in your account once it's paid." For a guest purchase there is no route to read it back: show "Thank you! You'll get an email with the details" and rely on the signed return link (below) for the amount.

## Failed or cancelled payment

The booking stays `pending` until its `paymentExpiresAt`, then becomes `failed` and its time is freed. The failed and cancelled pages fetch the booking once when they load (no polling: the customer is there to try again or leave), because the payment may have gone through after all:

- `confirmed`: show the confirmation.
- `pending`, before its `paymentExpiresAt`: the same `paymentURL` usually still works. Offer "Try again" with the stored one.
- `failed`, or past `paymentExpiresAt`: offer to book again from the start. Booking the same time again before the old booking is released answers `409`.
- Nothing stored (another browser or tab): offer to book again, and say a payment that went through brings a confirmation email.

## Signed return links

The business can turn on **URL templating** in its payment settings. The return addresses can then carry details of the payment, filled in by Bookla:

```text
https://site.example/booking/success?booking={{.ItemID}}&amount={{.Amount}}&currency={{.Currency}}
```

| Placeholder | Value |
|---|---|
| `{{.ID}}` | The payment's ID |
| `{{.ItemID}}` | What was paid for: a booking, membership or gift card ID |
| `{{.ItemIDs}}` | Several IDs, comma-separated, when one payment covered several items |
| `{{.ItemType}}` | `booking`, or `plugin` for a purchase |
| `{{.PluginNamespace}}` | For a purchase: `subscription` or `giftcards` |
| `{{.Amount}}` | The amount, in hundredths of the currency unit |
| `{{.Currency}}` | ISO 4217 code |
| `{{.ReferenceID}}` | The reference given when paying, if any |

Bookla then adds `ts` (when it was signed) and `sig` (the signature). The link is signed with a secret of the business, so the values cannot be changed without breaking it. Before showing or using any of them, check the link with Bookla:

```ts
const check = await bookla.paymentReturn.verify(window.location.search);
if (check.valid) {
  const params = new URLSearchParams(window.location.search);
  // params.get("booking"), params.get("amount"), ...
} else {
  // check.reason, for example "signature_expired"
}
```

`GET /public/companies/{companyID}/payments/verify-signature?<every query parameter received>` takes no credential and answers `{ "valid": true }` or `{ "valid": false, "reason": "..." }`.

- Forward **every** query parameter as received, including `ts` and `sig`.
- A signature is valid for 5 minutes after `ts`. A reloaded page later fails with `signature_expired`: fall back to fetching the booking.
- `reason` can be `missing_parameters` (templating is off, so there is no `ts` or `sig`), `signature_expired`, `signature_mismatch` (the link was changed), `signing_secret_not_configured`, or another code. Treat every `valid: false` as "not verified": show the generic page and fetch the booking's real status.
- A verified link proves the values came from Bookla; it is not a sign-in. Use the booking routes for anything else.
- Never put the business's signing secret in the site: verifying is always done through this route.

Signed links are optional. A site that keeps the booking ID in `sessionStorage` and fetches the booking works without them.
