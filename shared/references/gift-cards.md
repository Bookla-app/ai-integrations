# Gift cards

Gift cards a customer buys on the site, for themselves or as a present, and later spends on bookings or memberships. They come from the business's Gift Cards plugin.

```http
GET /api/v1/companies/{companyID}/plugins/giftcards/client/giftcards
POST /api/v1/companies/{companyID}/plugins/giftcards/client/orders
GET /api/v1/companies/{companyID}/plugins/giftcards/client/orders
GET /api/v1/companies/{companyID}/plugins/giftcards/client/orders/{itemID}
```

| Route | Credential | Client method |
|---|---|---|
| Gift cards for sale | Key | `bookla.giftCards.list()` |
| Buy one (guest or signed in) | Key with `client`, or access token | `bookla.giftCards.purchase({ giftCardID, amount?, client?, metaData? })` |
| My gift cards | Access token | `bookla.giftCards.myPurchases()` |
| One of mine | Access token | `bookla.giftCards.myPurchase(itemId)` |

Spending a gift card has no route of its own: its code goes in the booking's `code` (`codes.md`) or a membership purchase's `code` (`memberships.md`).

## Gift cards for sale

`GET .../client/giftcards` answers an array:

```json
[
  {
    "id": "00000000-0000-4000-8000-0000000000a0",
    "title": "Spa gift card",
    "amountType": "custom",
    "amount": 5000,
    "minAmount": 2000,
    "maxAmount": 20000,
    "currency": "EUR",
    "taxRate": 21,
    "taxInclusive": true,
    "validityDuration": "P365D",
    "active": true,
    "metaData": {}
  }
]
```

- `amountType: "fixed"`: the card costs `amount`. Show the price; the customer picks nothing.
- `amountType: "custom"`: the customer chooses the value between `minAmount` and `maxAmount`. `amount`, when not `0`, is a suggested value to pre-fill. Offer a few preset buttons inside the range plus a free field.
- `validityDuration` is how long a bought card can be used, in days and hours (`P365D` is a year). Name it as in `memberships.md`, "Durations": "valid for 1 year".
- Show only cards on sale now: hide one whose `availableTo` is before now or whose `availableFrom` is after now, or that is not `active`.
- An empty list is `[]`. With the Gift Cards plugin off the call fails with `403`: hide the gift cards section.

## Buy

`POST .../client/orders`:

```json
{
  "giftCardID": "00000000-0000-4000-8000-0000000000a0",
  "amount": 7500,
  "client": { "email": "jane@example.com", "firstName": "Jane", "lastName": "Doe" },
  "metaData": { "recipientName": "Anna", "message": "Happy birthday!" }
}
```

- `amount` only for `custom` cards, in hundredths of the currency unit. Sending it for a `fixed` card is refused.
- A guest sends `client` (`email` required) with the key; a signed-in customer sends the token and no `client`. The buyer owns the card.
- `metaData` carries anything the site asks for, such as the recipient's name and a message. The business sees it.

Answer (`200`):

```json
{
  "item": {
    "id": "00000000-0000-4000-8000-0000000000a1",
    "giftCardId": "00000000-0000-4000-8000-0000000000a0",
    "code": "A7K2-9QX4",
    "amount": 7500,
    "currency": "EUR",
    "validUntil": "2027-06-10T12:00:00Z",
    "status": "pending_payment"
  },
  "paymentURL": "https://checkout.example.com/pay/...",
  "expiresAt": "2026-06-10T12:30:00Z",
  "price": 7500,
  "currency": "EUR",
  "tax": 1302,
  "taxRate": 21,
  "taxInclusive": true
}
```

- Send the customer to `paymentURL`. The card becomes `active` when the payment succeeds, and only then can its code be spent.
- Do not show the code before the payment succeeds. After the return (`payment-return.md`), a signed-in customer sees it in `myPurchases()`. A guest gets it only by email: Bookla sends one when the business's Emails plugin has an active customer template for a purchased gift card. Without it, a guest buyer never learns the code: tell the user, and sell gift cards to signed-in customers only until the email exists.
- The guest's thank-you page shows what the purchase answer said: the card's name, `item.amount` in `item.currency`, and "We've emailed you the code". Keep them in `sessionStorage` before the redirect, as for a booking.
- If the Gift Cards plugin is off, the purchase fails with `500`. Check that `item.id` and `paymentURL` are present before redirecting; otherwise say gift cards are unavailable.

Errors are `400` with a message to show: the card was not found, the amount is missing or outside the range, or an amount was sent for a fixed card. `403` means a guest purchase without `client`.

## The customer's gift cards (signed in)

`GET .../client/orders` answers the customer's cards, with how they were spent:

```json
[
  {
    "id": "00000000-0000-4000-8000-0000000000a1",
    "giftCardName": "Spa gift card",
    "code": "A7K2-9QX4",
    "amount": 7500,
    "currency": "EUR",
    "validUntil": "2027-06-10T12:00:00Z",
    "status": "active",
    "balance": 5000,
    "usages": [
      { "id": "00000000-0000-4000-8000-0000000000a2", "amount": 2500, "currency": "EUR", "status": "used", "createdAt": "2026-07-01T09:00:00Z" }
    ]
  }
]
```

- **Balance**: `balance`, what is left on the card in its `currency`. Show it as it comes; never add up `usages`. When the booking a usage paid for is cancelled, rejected or not paid, the usage becomes `cancelled` and its money is back in `balance` (or part of it, when the business refunds only part). `balance` is on these two reads only, not on the purchase answer.
- Whether the card can still be spent also depends on `status` and `validUntil`: `balance` does not change when the card expires. Show "Expired on …" after `validUntil`.
- A usage with `subscriptionItemID` paid for a membership; others paid for bookings.
- **What the list holds**: only paid cards, in these statuses: `active` (usable until `validUntil`), `refunded`, `inactive`. A card still waiting for its payment (`pending_payment`) or whose payment failed (`failed`) is not listed: a just-bought card appears once the payment is confirmed.
- Show the code with a copy button, the balance and the expiry date. The code is like cash: show it only to its owner.
- `GET .../client/orders/{itemID}` returns one of the listed cards. It answers `404` for a card that is not theirs, and also for one whose payment is still pending or failed.

## Spending a card

The customer types the code at checkout (`codes.md`):

1. The code check answers `pluginNameSpace: "giftcards"`, the `price` still to pay, and the card's balance in `pluginResponse`.
2. Send the same `code` with the booking. If the card covers only part, the rest is paid through `paymentURL`.
3. For memberships, send the code with the purchase (`memberships.md`).

An expired card or one with no balance cannot be applied. Codes are not case-sensitive.
