# Add-ons

Optional extras sold with a booking or a membership, for example a towel, insurance or breakfast. They come from the business's Add-ons plugin. **If the plugin is off, the routes fail** (`500`, or `404` for membership add-ons) instead of answering an empty list. So treat any failure of a list call as "no add-ons": hide the section and let the customer book or buy without them.

```http
GET /api/v1/companies/{companyID}/plugins/addons/client/services/{serviceID}
POST /api/v1/companies/{companyID}/plugins/addons/client/services/{serviceID}/validate
GET /api/v1/companies/{companyID}/plugins/addons/client/subscriptions/{subscriptionID}
```

| Route | Credential | Client method |
|---|---|---|
| Add-ons of a service | Key | `bookla.addons.forService(serviceId)` |
| Check and price a selection | Key | `bookla.addons.validate(serviceId, { bookingDuration, addons })` |
| Add-ons of a membership | Key | `bookla.addons.forMembership(subscriptionId)` |

## The flow

1. After the customer picks a service, get its add-ons and show them.
2. Each time the selection or the booking length changes, check the selection: show the add-ons' total and any error.
3. Book with the same selection in `pluginData.addons` (`bookings.md`). The booking checks and prices it again, so the check is a preview.

## What a service offers

`GET .../addons/client/services/{serviceID}` answers `{ "items": [...] }`, already sorted for display. Each item is a single add-on or a group:

```json
{
  "items": [
    {
      "type": "addon",
      "serviceAddonId": "00000000-0000-4000-8000-000000000060",
      "isRequired": false,
      "sortOrder": 10,
      "addon": {
        "id": "00000000-0000-4000-8000-000000000061",
        "name": "Towel",
        "description": "Fresh towel for the session",
        "priceCents": 500,
        "currency": "EUR",
        "taxPercent": 21,
        "taxInclusive": false,
        "minQuantity": 1,
        "maxQuantity": 3,
        "durationMultiplierEnabled": true,
        "durationMultiplierUnit": "PT30M",
        "durationMultiplierRounding": "up"
      }
    },
    {
      "type": "group",
      "serviceAddonId": "00000000-0000-4000-8000-000000000062",
      "isRequired": true,
      "sortOrder": 20,
      "group": {
        "id": "00000000-0000-4000-8000-000000000063",
        "name": "Locker",
        "members": [
          { "id": "00000000-0000-4000-8000-000000000064", "name": "Standard locker", "priceCents": 500, "currency": "EUR", "minQuantity": 1, "maxQuantity": 1 },
          { "id": "00000000-0000-4000-8000-000000000065", "name": "Premium locker", "priceCents": 900, "currency": "EUR", "minQuantity": 1, "maxQuantity": 1 }
        ]
      }
    }
  ]
}
```

- **Select by** `addon.id`, or a group member's `id`. `serviceAddonId` is not used for selecting.
- **A single add-on**: a checkbox, plus a quantity picker when `maxQuantity` is not 1. `maxQuantity: 0` means no upper limit.
- **A group**: radio buttons. At most one member can be chosen; exactly one when the group `isRequired`. Add a "None" option to groups that are not required.
- **Required single add-ons** (`isRequired: true` on an `addon` item) are not enforced by Bookla. If it matters, pre-select it in the UI.
- **Prices**: `priceCents` is the unit price in hundredths of the currency unit, before the duration multiplier. With `taxInclusive: false`, the tax is added on top.
- **Duration multiplier**: when `durationMultiplierEnabled`, the charge scales with the booking length, for example "€5 per 30 minutes": a 1-hour booking pays for 2 units. Show the price as "€5.00 per 30 min" and take the total from the check.
- A service with no add-ons: `"items": []`. With the plugin off the call fails (see the top of this page): show no add-ons.

## Check and price a selection

`POST .../addons/client/services/{serviceID}/validate`:

```json
{
  "bookingDuration": "PT1H",
  "addons": [
    { "addonID": "00000000-0000-4000-8000-000000000061", "quantity": 1 },
    { "addonID": "00000000-0000-4000-8000-000000000065", "quantity": 1 }
  ]
}
```

- `bookingDuration` is required, always: the booking's length (the service's `duration` for `fixed`, the chosen length for `flexible` and `days`, the slot's `duration` otherwise).
- Send only the add-ons the customer chose. A quantity of `0` is refused.
- `addons` can be empty, to check that no required group is missing.

Answer:

```json
{
  "valid": true,
  "subtotal": 1744,
  "tax": 366,
  "total": 2110,
  "currency": "EUR",
  "items": [
    {
      "addonId": "00000000-0000-4000-8000-000000000061",
      "addonName": "Towel",
      "quantity": 1,
      "effectiveQuantity": 2,
      "durationMultiplier": 2,
      "unitPrice": 500,
      "subtotal": 1000,
      "tax": 210,
      "total": 1210,
      "taxPercent": 21,
      "taxInclusive": false,
      "currency": "EUR"
    }
  ]
}
```

- `total` is what the add-ons add to the booking's price. Show the booking price plus `total` as the amount to pay.
- `items` are not in order: match them by `addonId` (lower-case `d` in the answer, `addonID` in the request). `items` is `[]` when nothing was chosen.

Errors are `400`, with one of these codes. Show the message next to the add-ons:

| Code | Meaning |
|---|---|
| `addon_not_found_or_not_available_for_this_service` | An add-on is not offered for this service (any more). Reload the add-ons. |
| `invalid_quantity` | A quantity is outside `minQuantity`–`maxQuantity`, or the booking is too short for one unit. |
| `required_group_missing` | A required group has no choice. |
| `multiple_from_group` | Two members of one group were chosen. |
| `currency_mismatch` | The chosen add-ons use different currencies. |
| `invalid_duration` | `bookingDuration` is missing or not an ISO 8601 duration. |

## Book with add-ons

Send the same selection with the booking:

```json
{
  "serviceID": "00000000-0000-4000-8000-000000000010",
  "resourceID": "00000000-0000-4000-8000-000000000020",
  "startTime": "2026-06-16T07:00:00Z",
  "duration": "PT1H",
  "spots": 1,
  "pluginData": {
    "addons": [{ "addonID": "00000000-0000-4000-8000-000000000061", "quantity": 1 }]
  }
}
```

The booking's `price` then includes the add-ons. The booking and its manage page list them under `pluginData.addons` as `{ addonID, name, quantity, unitPrice, subtotal, tax, total, taxPercent, taxInclusive, currency }`. When checking a code with the same booking (`codes.md`), check again after the add-ons change.

## Membership add-ons

`GET .../addons/client/subscriptions/{subscriptionID}` lists what can be bought with a membership, in the same shape, with these differences:

- The link ID is `subscriptionAddonID`, and each item has `billingCycle` (`once`: charged with the purchase).
- No tax fields and no duration multiplier: the membership's own tax settings apply.
- There is no check route: the purchase and the cart check the selection (`memberships.md`).
- An unknown or archived membership answers `404 subscription_not_found`, and so does **every** membership while the Add-ons plugin is off. Treat a failure here as "no add-ons" and keep the purchase going; do not tell the customer the membership is missing.

Send the selection per membership item as `addons: [{ "addonID": "...", "quantity": 1 }]` when buying it.
