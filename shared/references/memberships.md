# Memberships

Memberships (called subscriptions in the API) are packages a customer buys and then books with: "10 visits", "unlimited yoga for a month", "8 hours of court time". They come from the business's Subscription plugin. Some renew and charge automatically every period (recurring memberships).

```http
GET /api/v1/companies/{companyID}/plugins/subscription/client/subscriptions
POST /api/v1/companies/{companyID}/plugins/subscription/client/purchases
POST /api/v1/companies/{companyID}/plugins/subscription/client/purchases/validate-code
GET /api/v1/companies/{companyID}/plugins/subscription/client/purchases
GET /api/v1/companies/{companyID}/plugins/subscription/client/purchases/{itemID}
POST /api/v1/companies/{companyID}/plugins/subscription/client/purchases/renew
GET /api/v1/companies/{companyID}/plugins/subscription/client/cart
POST /api/v1/companies/{companyID}/plugins/subscription/client/cart
DELETE /api/v1/companies/{companyID}/plugins/subscription/client/cart/{itemID}
POST /api/v1/companies/{companyID}/plugins/subscription/client/cart/checkout
POST /api/v1/companies/{companyID}/plugins/subscription/client/cart/validate-code
POST /api/v1/companies/{companyID}/plugins/subscription/client/recurring/cancel
POST /api/v1/companies/{companyID}/plugins/subscription/client/recurring/portal
```

| Route | Credential | Client method |
|---|---|---|
| Memberships for sale | Key | `bookla.memberships.list(ids?)` |
| Buy (guest or signed in) | Key with `client`, or access token | `bookla.memberships.purchase({ items, client?, code? })` |
| Preview a gift card code on a purchase | Key or access token | `bookla.memberships.validatePurchaseCode({ items, code })` |
| My memberships | Access token | `bookla.memberships.myPurchases()`, `bookla.memberships.myPurchase(itemId)` |
| Renew mine | Access token | `bookla.memberships.renew({ ids, allowPartialRenewal? })` |
| Cart | Access token | `bookla.memberships.cart()`, `addToCart(items)`, `removeFromCart(itemId)` |
| Pay for the cart | Access token | `bookla.memberships.checkout(code?)` |
| Preview a code on the cart | Access token | `bookla.memberships.validateCartCode(code)` |
| Stop a recurring membership | Access token | `bookla.memberships.cancelRecurring(itemId, cancelAtPeriodEnd)` |
| Manage the card of a recurring one | Access token | `bookla.memberships.portalLink(itemId, returnUrl)` |

## Memberships for sale

`GET .../client/subscriptions` answers an array. `?ids=<id>&ids=<id>` limits it to some memberships.

```json
[
  {
    "id": "00000000-0000-4000-8000-000000000090",
    "title": "10 yoga classes",
    "price": 12000,
    "comparedPrice": 15000,
    "currency": "EUR",
    "duration": "P91DT6H",
    "serviceIDs": ["00000000-0000-4000-8000-000000000010"],
    "resourceIDs": [],
    "limitations": { "bookingsCount": 10, "maxSpotsPerBooking": 1 },
    "recurringEnabled": false,
    "availableFrom": "2026-01-01T00:00:00Z",
    "availableTo": "2026-12-31T23:59:59Z",
    "metaData": {}
  }
]
```

- `price` is in hundredths of the currency unit; show `comparedPrice`, when higher, crossed out.
- `duration` is how long a bought membership lasts, from its start (see "Durations" below).
- `limitations.totalDuration` and `maxDuration` are durations too.
- `serviceIDs` and `resourceIDs` say what it can be used for; empty means no limit.
- `limitations`, all optional: `bookingsCount` (number of visits), `totalDuration` (total time, for example `PT8H`), `maxDuration` (the longest single booking), `daysOfWeek`, `times` (`[{ startTime, endTime }]`, hours it can be used), `maxSpotsPerBooking`, `maxTicketsPerBooking`. Turn them into plain lines: "10 visits", "Weekdays 9:00–17:00".
- `recurringEnabled`: it renews and charges every `recurringIntervalCount` × `recurringInterval` (`day`, `week`, `month`, `year`). Say "€120.00 every month".
- **Show only what is for sale now.** The list holds every membership that is not archived, whatever its sale window, and the purchase does not check `availableTo`: it would sell one past it, running its full `duration`. So hide one whose `availableTo` is before now (comparing with now is fine). One whose `availableFrom` is after now: a **one-off** one is a pre-sale, which Bookla sells now and starts then (`activeFrom` is the later of the purchase and `availableFrom`): keep Buy and show "Starts on …" with `availableFrom` as a date in the company's zone. A **recurring** one gets no Buy until then, only "On sale from …": its payment provider bills from the day of purchase while it starts at `availableFrom`, so the customer would pay for weeks they cannot use. Hide one without a `currency`: it has no price yet (no current price rule), so the list answers `price: 0` and `currency: ""`, and buying it fails with `500`. It is not free.
- If the call fails, hide the memberships section. With the Subscriptions plugin off it answers `500`, not an empty list.

Membership add-ons (towel service, locker) come from `bookla.addons.forMembership(id)` (`addons.md`).

## Buy

`POST .../client/purchases`:

```json
{
  "items": [
    {
      "subscriptionID": "00000000-0000-4000-8000-000000000090",
      "addons": [{ "addonID": "00000000-0000-4000-8000-000000000061", "quantity": 1 }],
      "metaData": {}
    }
  ],
  "client": { "email": "jane@example.com", "firstName": "Jane", "lastName": "Doe" },
  "code": "AB12-CD34"
}
```

- A guest sends `client` (`email` required) with the key; a signed-in customer sends the token and no `client`. A membership is personal: buying as a guest creates the customer by email, and they can use it after signing in with that email (`client-login.md`) or with its code.
- Each item becomes its own membership. Two items of the same membership are two memberships.
- `code` is optional and takes **gift card codes only**, for the whole purchase. A promo code is refused with `400`.
- Not with a recurring membership: no `code` (`400 code_not_supported_for_recurring_subscription`) and no `addons` (`400 addons_not_supported_for_recurring_subscription`). Hide both for recurring ones.

Answer:

```json
{
  "items": [
    { "id": "00000000-0000-4000-8000-000000000091", "subscriptionID": "00000000-0000-4000-8000-000000000090", "status": "pending_payment", "code": "M7Q2-KX4P" }
  ],
  "price": 12000,
  "currency": "EUR",
  "tax": 2083,
  "taxRate": 21,
  "taxInclusive": true,
  "addonsPrice": 0,
  "paymentURL": "https://checkout.example.com/pay/...",
  "expiresAt": "2026-06-10T12:15:00Z",
  "appliedCode": null
}
```

- Send the customer to `paymentURL`. The memberships stay `pending_payment` until it is paid, and lapse if it is not paid by `expiresAt` (15 minutes by default).
- With a gift card: `price` is what is left to pay after the card, and `appliedCode` is `{ type, code, reference, amount, remainingBalance, currency }`. `code` there is masked (`****-CD34`): show it, never the code the customer typed.
- When the card covers everything: `price` is `0`, `paymentURL` is empty and the memberships are already `active`. Skip the payment and show the success page.
- **Decide by the items' `status`, never by `price` alone.** A free membership bought without a code also answers `price` `0` and no `paymentURL`, but its items stay `pending_payment` and lapse: nothing activates it. It means "not completed": say "This couldn't be completed. Please contact the business."
- Show `price` and `tax` as returned; do not recompute them.
- Disable the button while the request runs: a second call buys a second membership.

### Preview a gift card code

`POST .../client/purchases/validate-code` takes the same body, with `code` required. It buys nothing, reserves nothing, and creates no customer. Answer: `{ originalPrice, price, currency, tax, taxRate, taxInclusive, addonsPrice, appliedCode }`. `price: 0` means the purchase will be free.

The code field on a purchase page:

1. Label it "Gift card code": a promo code or a membership code is refused here.
2. On "Apply", preview with the exact items the customer is about to buy. On `200`, show `originalPrice` crossed out, `price` as the price, and `appliedCode.remainingBalance` as what stays on the card. On an error, show the error next to the field and keep the code out of the purchase.
3. Send `code` with the purchase only after a preview answered `200` for the same items. A code typed but not previewed is previewed first; a change to the items previews again or drops the code.
4. After buying, show the purchase's own `price` and `appliedCode`: they are what was charged.

### Errors

| Status | `code` | Meaning |
|---|---|---|
| `400` | `gift_card_code_invalid`, `code_not_applicable` | Not a gift card code of this business. |
| `400` | `gift_card_expired`, `gift_card_depleted`, `gift_card_currency_mismatch` | The card cannot pay for this. |
| `400` | add-on codes, as in `addons.md` | The add-on selection was refused. |
| `403` | `client_data_is_required` | A guest purchase without `client`. Ask for the details. |
| `500` / `404` | | The Subscriptions plugin is off: the purchase answers `500`, the code check `404`. Hide memberships (`api-basics.md`). |
| `409` | `no_spots_available` | The membership is sold out. |
| `409` | `insufficient_amount` | The card's balance changed meanwhile. Try again. |
| `409` | `subscription_already_activated` | A repeated submit of a purchase that was already completed. Treat it as success and reload. |

## The customer's memberships

`GET .../client/purchases` (signed in) answers the customer's memberships:

```json
[
  {
    "id": "00000000-0000-4000-8000-000000000091",
    "subscriptionID": "00000000-0000-4000-8000-000000000090",
    "code": "M7Q2-KX4P",
    "status": "active",
    "activeFrom": "2026-06-10T12:03:00Z",
    "duration": "P91DT6H",
    "activeTo": "2026-09-09T18:03:00Z",
    "limitations": { "bookingsCount": 10 },
    "visitsLeft": 7
  }
]
```

- **Use it**: the membership's `code` is sent as the booking's `code` (`codes.md`); the booking is then covered by the membership. Offer the customer's active memberships as a choice at checkout instead of asking them to type the code.
- **What is left**: `visitsLeft` (a whole number) for a membership limited by visits (`limitations.bookingsCount`), `timeLeft` (a duration in days and hours, such as `P1DT16H` for 40 hours) for one limited by total time (`limitations.totalDuration`). Show them as they come: "7 visits left" (not "of 10": visits that roll over can make it more), "40 h left" (hours and minutes from `parseDuration(timeLeft).totalSeconds`, not its `hours` field). They are on these two reads only, and only for an `active` membership with that limit; a membership has one limit or neither. Neither field means it is not limited that way ("Unlimited visits"). `0` and `PT0S` mean nothing is left. Never count visits from bookings, and never subtract.
- **They are worked out now.** Visits and time can lapse, and the booking check counts at the booking's start, so a booking far ahead can find less than `visitsLeft` says today. The check before booking (`codes.md`) has the last word.
- **Until when**: `activeTo`, the instant the membership ends. Show it as a date in the company's zone: "Valid until 9 September 2026".
- **Ended**: a one-off membership keeps the status `active` after its period: nothing changes it. So `active` with `activeTo` before now has ended (comparing with now is fine; making a date is not). Show "Ended on …" with no visits or time left, and never offer it at booking checkout. `inactive` is a recurring membership the customer stopped at once. Never add `duration` to `activeFrom` yourself: Bookla stores a month as 730 hours and a year as 365 days, so a calendar month gives another date. `activeTo` is absent while a purchase waits for its payment (`pending_payment`) or after it `failed`. `expiresAt` is only the payment deadline of a `pending_payment` purchase.
- `activeFrom` can be later than the purchase: show "Starts on …" while it is in the future.
- **What the list holds**: only paid memberships, in these statuses: `active`; `awaiting_refund` (payment received but could not be used; the business will refund it: say "contact the business"); `refunded`; `cancelled`; `inactive`. A purchase still waiting for its payment (`pending_payment`) or whose payment failed (`failed`) is not listed: a just-bought membership appears once the payment is confirmed. Read those two from the purchase answer or `GET .../client/purchases/{itemID}`, which returns one in any status.
- `addons` appears only when the membership has add-ons.
- The `items` of the purchase, renew and checkout answers carry `activeTo` under the same rule, but never `visitsLeft` or `timeLeft`; the cart (`GET .../client/cart`) carries none of the three.

### Renew

`POST .../client/purchases/renew` with `{ "ids": ["<membership id>"], "allowPartialRenewal": false }` buys another period of the customer's memberships at today's price. It answers like a purchase, with a `paymentURL`.

- Offer it only for an `active` membership (current or ended) whose `subscriptionID` is in `GET .../client/subscriptions` with `recurringEnabled: false`. Bookla does not stop a renewal of a recurring membership (it would charge a one-off period on top of the automatic one) or of a `refunded`, `cancelled`, `awaiting_refund` or `inactive` one, so the page must. The contract does not say whether it is recurring, and the list leaves out archived memberships, whose contracts Bookla still renews: a membership missing from the list gets no Renew (and a plain title such as "Membership").
- **The answer is the existing contracts, still `active`**: their status says nothing about the payment. A paid renewal moves `activeTo` later. Before the redirect, keep the contract's `activeTo`; on the return page read `GET .../client/purchases/{itemID}` until `activeTo` is later than the kept one, otherwise "Your payment is being processed". A renew answer without a `paymentURL` is never a success: "This couldn't be completed. Please contact the business."
- With the Subscriptions plugin off it answers `500`.

- `409 subscription_partial_renew_not_available`: the business stops selling the membership before a full new period would end. Offer the shorter period with `allowPartialRenewal: true`, priced for the time left.
- `409 one_or_more_items_have_expired`: this membership ended too long ago to renew (past the business's renewal window). Offer a new purchase instead.
- Renewals take no code and no add-ons.

## Cart (signed in)

For buying several one-off memberships in one payment. **Never a recurring membership:** checkout charges it once as a one-off payment, and it never renews (nothing for "Stop it" or "Card and invoices" to act on). Recurring ones are bought only with `POST .../client/purchases`, so offer "Add to cart" only where `recurringEnabled` is `false`.

**No route prices the cart**, nor a membership with add-ons, before buying: `validate-code` needs a code, and the cart answer has no amounts. Show each row's list `price` and each add-on's price as line items, never a total of the page's own (with tax added on top, the add-on figure is before tax). The amount to pay is the checkout's (or purchase's) `price`: show it on the step before the redirect, "You'll pay €45.00".

**The cart is every unpaid membership the customer started**, not only what "Add to cart" put there. `GET .../client/cart` and checkout take each of the customer's `pending_payment` memberships whose hold has not run out, and a signed-in direct purchase (`POST .../client/purchases`) leaves exactly such a row while its payment page is open, recurring ones too. Checked out with the rest, a recurring one is charged once and never renews, and a one-off one can be paid twice (here and on its own payment page). So the cart page keeps the IDs of the rows it added itself, in `localStorage` (the cart is the customer's across tabs): the rows that appear in an `addToCart` answer and were not in the cart before the call.

**Removing a row does not stop its earlier payment page.** `DELETE .../client/cart/{itemID}` only takes the row out of the cart; the earlier page still takes money. For a one-off row, Bookla then keeps the money and the membership waits for a refund by hand (`awaiting_refund`); the same happens when a row is paid both here and there. For a recurring row it is worse: the provider starts charging every period, and the membership stays hidden from the customer's reads, so they cannot stop it themselves. So every other row (one the page did not add) is the customer's choice, and the page never checks out while one is undecided. Check when the cart loads and again just before checkout.

- **A recurring row** (not in the list with `recurringEnabled: false`, which also covers archived ones) is **never removed**. The only answer is "I'll finish it on its own payment page": leave the cart as it is, do not check out, and say "Pay for it there, then come back to the cart." Its hold runs out on its own.
- **A one-off row**, ask:
  - **"I'll finish it on its own payment page"** (the default): as above.
  - **"Remove it"**: `DELETE .../client/cart/{itemID}`, then say "Don't pay on the earlier payment page: that money would only come back by a refund from the business. Buy it again if you want it."
  - **"Pay for it here too"**: keep it, and say "Don't use the earlier payment page, or you pay twice."

After a row is removed, preview the gift card code again before checkout (`validate-code` saw other rows). Forget the kept IDs after a checkout that answered a `paymentURL` or `active` items (not after a failed one), and on sign-out.

- `POST .../client/cart` with `{ "items": [{ "subscriptionID": "...", "addons": [] }] }` adds them. The same membership twice in one call becomes **one** row; to add two, call twice. The add-ons are checked straight away.
- `GET .../client/cart` answers `{ items, expiresAt }`. The cart is held for a short time (`expiresAt`, 15 minutes by default).
- `DELETE .../client/cart/{itemID}` removes a row, with its add-ons.
- `POST .../client/cart/checkout` with `{}` or `{ "code": "AB12-CD34" }` answers like a purchase. Each checkout gives a new `paymentURL`: always use the latest one. Prices are taken at checkout, so show the checkout's amounts. `409 cart_is_empty` when there is nothing to pay.
- `POST .../client/cart/validate-code` with `{ "code": "..." }` previews a gift card code on the cart.

## Durations

Bookla answers every duration (`duration`, a gift card's `validityDuration`, `totalDuration`, `timeLeft`) in days and hours, never months or years: a month is stored as 730 hours and a year as 365 days. So `P1M` comes back as `P30DT10H`, `P3M` as `P91DT6H`, and `P1Y` as `P365D`. To name a length, take its hours, `parseDuration(d).totalSeconds / 3600`: a whole multiple of 8,760 is that many years ("1 year"), of 730 that many months ("3 months"), of 168 weeks, of 24 days; anything else, days and hours. This names a length; it never makes a date (use `activeTo`).

## Recurring memberships (signed in)

These two routes read **snake_case** fields, with the company and the membership in the body. Both answer `500` with a message on any failure.

- **Stop it**: `POST .../client/recurring/cancel` with `{ "company_id": "...", "item_id": "<membership id>", "cancel_at_period_end": true }` answers `204`. `true` stops renewing and keeps the membership until the period ends; `false` ends it now. Ask which, and default to the end of the period.
- **Card and invoices**: `POST .../client/recurring/portal` with `{ "company_id": "...", "item_id": "...", "return_url": "https://site.example/account" }` answers `{ "url": "..." }`, the payment provider's page. Open it in the same tab; the provider sends the customer back to `return_url`.

The copy-in client builds both bodies: `cancelRecurring(itemId, true)` and `portalLink(itemId, returnUrl)`.
