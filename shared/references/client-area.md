# The customer area

What a signed-in customer can see about themselves: profile, bookings, payments, refunds, memberships and gift cards. Every route here needs the customer's access token (`client-login.md`) and shows only that customer's own data. None of them takes the website key.

```http
GET /api/v1/client/profile
GET /api/v1/client/payments
GET /api/v1/client/payments/{transactionID}
GET /api/v1/client/refunds
GET /api/v1/client/refunds/{itemID}
```

| Route | Client method |
|---|---|
| Profile | `bookla.account.profile()` |
| Payments | `bookla.account.payments()` |
| One payment | `bookla.account.payment(transactionId)` |
| Refunds | `bookla.account.refunds()` |
| The refund of one booking or purchase | `bookla.account.refund(itemId)` |

Bookings, memberships and gift cards have their own references: `bookings.md`, `memberships.md`, `gift-cards.md`.

## A typical account page

| Section | Data | Actions |
|---|---|---|
| Header | Profile: name and email | Sign out |
| Upcoming bookings | `bookla.bookings.list()`, `startTime` in the future, not cancelled | Reschedule, cancel (`bookings.md`) |
| Past bookings | The same list, `startTime` in the past | Book again (go to the service) |
| Memberships | `bookla.memberships.myPurchases()` | Renew, manage a recurring one (`memberships.md`) |
| Gift cards | `bookla.giftCards.myPurchases()` | Show the code and balance (`gift-cards.md`) |
| Payments and refunds | `bookla.account.payments()`, `bookla.account.refunds()` | None: read-only |

Load the sections in parallel, and show each one's error on its own: one failing section should not blank the page. A `401` on any of them, after the client's automatic refresh, means the sign-in has ended: forget the tokens and show the sign-in form.

## Profile

`GET /client/profile`:

```json
{
  "id": "00000000-0000-4000-8000-000000000070",
  "email": "jane@example.com",
  "firstName": "Jane",
  "lastName": "Doe",
  "externalUserID": "jane@example.com",
  "state": "active",
  "metaData": {},
  "createdAt": "2026-06-01T10:00:00Z",
  "updatedAt": "2026-06-01T10:00:00Z"
}
```

- Names can be empty: a customer who signed in with an emailed code and gave no name has none. Fall back to the email.
- There is no route to change the profile. If the customer must change their email or name, ask them to contact the business.

## Payments

`GET /client/payments` lists the customer's paid payments:

```json
{
  "transactions": [
    {
      "id": "00000000-0000-4000-8000-000000000050",
      "itemID": "00000000-0000-4000-8000-000000000040",
      "itemIDs": ["00000000-0000-4000-8000-000000000040"],
      "itemType": "booking",
      "pluginNamespace": "",
      "purchaseName": "Kayak rental, 16 June 10:00",
      "amount": 4000,
      "currency": "EUR",
      "taxRate": 21,
      "taxInclusive": true,
      "status": "paid_successfully",
      "createdAt": "2026-06-10T12:01:00Z"
    }
  ],
  "total": 1,
  "limit": 0,
  "offset": 0
}
```

- It takes no query parameters and returns all of them.
- `itemID` (or `itemIDs` for a payment that covered several bookings) links the payment to a booking or a purchase. `itemType` is `booking`, or `plugin` for a purchase, with `pluginNamespace` saying which: `subscription` (a membership) or `giftcards`.
- `purchaseName` is the line to show. `amount` is in minor units of `currency`.
- `status` is the payment's state, for example `paid_successfully`, or `refunded` after a full refund. Sort by `createdAt` for display.
- `GET /client/payments/{transactionID}` returns one of them.

## Refunds

Refunds happen when a business's cancellation rules give money back (`bookings.md`), or when the business refunds a payment. The site cannot request one; it can only show them.

`GET /client/refunds`:

```json
{
  "refunds": [
    {
      "id": "00000000-0000-4000-8000-000000000080",
      "transactionID": "00000000-0000-4000-8000-000000000050",
      "itemID": "00000000-0000-4000-8000-000000000040",
      "amount": 2000,
      "reason": "requested_by_customer",
      "status": "succeeded",
      "createdAt": "2026-06-12T09:40:00Z",
      "updatedAt": "2026-06-12T09:40:12Z"
    }
  ]
}
```

- `itemID` is the refunded booking or purchase. `GET /client/refunds/{itemID}` gets the refund of one of them by its ID: use it on a cancelled booking's page. `404` means there is no refund for it; show nothing.
- `status`: `pending` (on its way: "Refund of €20.00 is being processed"), `succeeded` ("€20.00 refunded"), `failed` ("The refund failed: contact the business").
- `amount` can be less than the payment (a partial refund). The refund has no currency of its own: use the booking's or the payment's.
- A refund reaches the customer's card after the payment provider's usual delay, often several days. Say so.

## Errors

| Status | Meaning |
|---|---|
| `401` | Not signed in, or the sign-in ended. |
| `404` | Not this customer's, or does not exist. |
| `500` | Show the section's error with a "Try again" button. |
