# Codes: promo codes, gift cards and memberships

One code field at checkout takes three kinds of code. The site does not need to know which kind the customer typed: Bookla finds the plugin that owns it.

| Kind | Looks like | What it does to a booking |
|---|---|---|
| Promo code | Chosen by the business, for example `SUMMER20` | Lowers the price by a percentage or an amount |
| Gift card code | `XXXX-XXXX`, letters and digits (the business can also print its own) | Pays part or all of the price from the card's balance |
| Membership code | The `code` of a membership the customer bought (`memberships.md`) | Covers the booking with the membership's visits or time |

Trim spaces around the typed code, but keep its case: promo and membership codes must match exactly as the business issued them (`SUMMER20` is not `summer20`). Gift card codes ignore case.

```http
POST /api/v1/client/codes/{code}/validate
POST /api/v1/companies/{companyID}/plugins/promocodes/client/validate
```

| Route | Credential | Client method |
|---|---|---|
| Check a code against a booking | Key, or the access token when signed in | `bookla.codes.validate(code, request)` |
| Check a promo code before a time is chosen | Key | `bookla.codes.validatePromoCode(request)` |

## The flow

1. The customer picks a service and a time.
2. They type a code. The site checks it with the booking they are about to make.
3. If it applies, the site shows the new price and keeps the code.
4. The site sends the same `code` in the booking request (`bookings.md`). The price, the payment amount and the `paymentURL` take the code into account.

**A code that does not apply is ignored by the booking, without an error**: the booking is made at the full price. So always check the code first, send only a code that applies, and after booking show the `price` the booking returns: it is the truth about what the customer pays. When the customer books with a code typed but never checked, check it first, or ask them to apply or clear it. If that check changes the price, show the new price and let the customer press Book again.

## Check a code against a booking

`POST /client/codes/{code}/validate` takes the booking the customer is about to make. URL-encode the code in the path (`encodeURIComponent`).

```json
{
  "companyID": "00000000-0000-4000-8000-000000000001",
  "serviceID": "00000000-0000-4000-8000-000000000010",
  "resourceID": "00000000-0000-4000-8000-000000000020",
  "startTime": "2026-06-16T07:00:00Z",
  "spots": 2,
  "duration": "PT2H",
  "tickets": { "00000000-0000-4000-8000-000000000031": 2 }
}
```

`companyID`, `serviceID`, `resourceID`, `startTime` and `spots` are required; send `duration` and `tickets` as the booking would.

Answer:

```json
{
  "canApply": true,
  "price": 3200,
  "pluginNameSpace": "promocodes",
  "clientID": "00000000-0000-0000-0000-000000000000",
  "clientEmail": "",
  "pluginResponse": {}
}
```

| Field | Meaning |
|---|---|
| `canApply` | Whether the code works for this exact booking. If `false`, say "this code can't be used for this booking" and do not send it. |
| `price` | What the booking will cost with the code, in hundredths of the currency unit, **without add-ons**: the check does not see `pluginData`. `0` when the code covers it all, and also `0` on every `canApply: false` answer: never show it then. |
| `pluginNameSpace` | `promocodes`, `giftcards` or `subscription` (a membership). |
| `clientID`, `clientEmail` | The customer the code belongs to, for example the owner of a membership. `clientID` is all zeros (as above) when the code has no owner and on every `canApply: false` answer: treat that as "none". |
| `pluginResponse` | Extra data from the plugin. For a gift card: `{ code, validUntil, totalAmount, usedAmount, currency }`; the balance is `totalAmount - usedAmount`. |

- An unknown code answers `200` with `canApply: false`, like any code that can't be used: say "This code can't be used for this booking". A `409` means the chosen time is no longer free: fetch the times again.
- With add-ons chosen, the booking's price is the add-ons plus the base price less the code's effect, and the code may discount the add-ons too: present the checked `price` as the price before add-ons, and show the booking's own `price` after booking.
- An expired gift card, one with no balance left, or a membership without enough visits left answers `canApply: false`.
- A gift card that covers only part of the price leaves the rest in `price`, to be paid through `paymentURL`.
- A membership code gives `price: 0` when the membership covers the booking.
- Check again when the booking changes (another time, more spots, add-ons): the price can change.

With the copy-in client, `bookla.codes.validate(code, request)` fills in `companyID` and sends the access token when the customer is signed in.

## Check a promo code early

`POST /companies/{companyID}/plugins/promocodes/client/validate` checks a promo code alone, before a time is chosen, for example to show "20% off" on a services page. `bookingAmount` (above 0, in hundredths of the currency unit), `currency` and `bookingDate` are required; without one of them the answer is `400`:

```json
{
  "code": "SUMMER20",
  "bookingAmount": 4000,
  "currency": "EUR",
  "bookingDate": "2026-06-16T07:00:00Z",
  "serviceIDs": ["00000000-0000-4000-8000-000000000010"]
}
```

Answer: `{ "valid": true, "discountAmount": 800, "errorMessage": "", "promoCode": { "title": "Summer sale", "discountType": "...", "discountPercent": 20, ... } }`.

It knows only promo codes, and it does not see tickets or add-ons. Always check again with the booking route before booking, and trust that price.

## UX

- One field, labelled for all three: "Promo code, gift card or membership code".
- Check when the customer presses "Apply", not on every keystroke.
- After a code applies, show the old price crossed out next to the new one, and a way to remove the code.
- Keep the checked code with the booking state, and drop it if the customer goes back and picks a different service.
- A membership code is personal. When the customer is signed in, the account area can offer their memberships to pick from instead of typing (`client-area.md`).
