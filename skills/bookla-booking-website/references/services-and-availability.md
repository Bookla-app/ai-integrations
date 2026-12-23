# Services, resources and free times

How a site finds what it can sell and when. All routes here take the website key alone (`api-basics.md`), also when a customer is signed in.

```http
GET /api/v1/client/companies/{companyID}/services
GET /api/v1/client/companies/{companyID}/services/{serviceID}
POST /api/v1/client/companies/{companyID}/services/{serviceID}/dates
POST /api/v1/client/companies/{companyID}/services/{serviceID}/times
GET /api/v1/client/companies/{companyID}/resources
GET /api/v1/client/companies/{companyID}/resources/{resourceID}
```

| Route | Client method |
|---|---|
| List services | `bookla.services.list()` |
| One service | `bookla.services.get(serviceId)` |
| Dates | `bookla.services.dates(serviceId, request)` |
| Times | `bookla.services.times(serviceId, request)` |
| List resources | `bookla.resources.list()` |
| One resource | `bookla.resources.get(resourceId)` |

## Concepts

- **Service**: what the customer books, for example "60-minute massage" or "Kayak rental".
- **Resource**: who or what performs it, for example a therapist, a room or a kayak. A booking is always on one resource.
- **Ticket**: a priced kind of place on a `ticket` service, for example Adult and Child.

## Services

`GET .../services` returns a JSON **array** (not wrapped in an object):

```json
[
  {
    "id": "00000000-0000-4000-8000-000000000010",
    "companyID": "00000000-0000-4000-8000-000000000001",
    "name": "Kayak rental",
    "type": "flexible",
    "color": "#1E88E5",
    "timeZone": "Europe/Riga",
    "settings": {
      "currency": "EUR",
      "bookingPolicy": "prepayment",
      "duration": "PT1H",
      "timeInterval": "PT30M",
      "tax": { "rate": 21, "inclusive": true }
    },
    "resources": [{ "id": "00000000-0000-4000-8000-000000000020", "name": "Kayak 1", "color": "#43A047" }],
    "tickets": [],
    "metaData": {}
  }
]
```

- `settings` can hold `currency`, `bookingPolicy`, `duration`, `timeInterval`, `bufferBefore`, `bufferAfter` and `tax`, each only when the merchant set it. Nothing else of the merchant's settings is returned: how far ahead customers can book, check-in and check-out times and similar rules show only in what the dates and times answers contain. Never offer a day the dates answer does not list (except for `days` services, whose dates answer is only a hint: see below).
- `settings.bookingPolicy` says what happens after booking: see `bookings.md`.
- No `settings.currency` means the service has no prices: its times carry no `price`, and its bookings no `currency`.
- `metaData` is the merchant's own data, for example an image URL or a short description, if they set one.
- A malformed company or service ID gets `400`; a key of another company gets `403`.

## The five service types

The type decides the booking UI and what the times request needs.

| `type` | What the customer picks | Times and dates request needs | Booking needs |
|---|---|---|---|
| `fixed` | A start time; the length is the service's `duration` | nothing extra | `spots: 1` |
| `flexible` | A start time and a length | `duration`, for example `PT2H` | `duration`, `spots: 1` |
| `group` | A start time and a number of places | `spots` | `spots` = places |
| `ticket` | A start time and how many of each ticket | `tickets`: ticket ID to quantity | `tickets`, and `spots` = the total of tickets |
| `days` | Check-in and check-out dates | Times: the whole stay as the window (see below). Dates: nothing extra | `duration` in days, for example `P3D` for three nights, and `spots: 1` |

- **flexible**: offer the lengths the business sells. Its price rules set them: a rule prices whole multiples of its `duration`, between its `minDuration` and `maxDuration`, and rules add up (a 1-hour rule and a 30-minute rule cover 1½ hours). `settings.timeInterval` is the grid of start times, not a step of lengths: 1½ hours with only a 1-hour rule is refused. A website key cannot read price rules: read them once with the Bookla merchant connector (`list_price_rules`), or ask the user, and write the lengths into the site. Do not try lengths one by one on every visit. A length the prices do not cover gets `409 flexible_unhandled_duration`: drop that option.
- **days**: the times and dates requests ignore `duration`. To check a stay, ask times with `from` = the start of the check-in day in the company's time zone (`dayRangeInZone(checkIn, timeZone).from`) and `to` = `from` plus nights × 24 hours. That is the window the booking checks (`P3D` is 72 hours); the check-out day's start is an hour off across a daylight-saving change. The answer has at most one slot per resource: the whole stay, with its `price`. No slot (or `404`) means the stay is not free. Book with that slot's `startTime` and `duration` `P<nights>D`. The merchant's check-in and check-out times are applied when the booking is made: show the booking's `startTime` and `endTime` as the check-in and check-out. Before booking, show the chosen days and nights, not clock times.
- **days** calendar: the dates route lists single free days, not stays, and counts them in UTC, not in the company's time zone. It also lists past days and today, but a stay can only start after now, so today is never bookable. So for `days`: enable the days from tomorrow on (in the company's zone), mark the days the dates answer lists as free, and let the stay's times check decide. A day missing from the dates answer can still start a free stay, especially for businesses far east or west of UTC.
- **group** and **ticket**: the answer has places left (`spotsAvailable`), so the site can show "4 of 10 left".

## Resources

`GET .../resources` returns an array of resources, each with the `services` it performs. Show a resource picker only when the customer cares who or what they get (a therapist, a specific room). Otherwise search all resources and take the resource from the chosen time.

## Free times

`POST .../services/{serviceID}/times` takes a window and the type's extras, and returns free start times **keyed by resource ID**. It is a POST because it has a body; it creates nothing.

```json
{
  "from": "2026-06-15T21:00:00Z",
  "to": "2026-06-16T20:59:59Z",
  "resourceIDs": ["00000000-0000-4000-8000-000000000020"],
  "duration": "PT2H",
  "spots": 2,
  "tickets": { "00000000-0000-4000-8000-000000000031": 2 }
}
```

- `from` and `to` are required. Send `duration`, `spots` or `tickets` only when the type needs them (table above).
- `resourceIDs` is optional: leave it out to search every resource of the service.
- To ask for one calendar day, build the window in the company's time zone, not the browser's: `dayRangeInZone("2026-06-16", timeZone)` in the client does this.

Answer:

```json
{
  "timeZone": "Europe/Riga",
  "times": {
    "00000000-0000-4000-8000-000000000020": [
      {
        "startTime": "2026-06-16T07:00:00Z",
        "duration": "PT2H",
        "price": { "amount": 4000, "comparedAmount": 5000, "currency": "EUR" },
        "spotsAvailable": 4,
        "totalSpots": 10,
        "bookedSpots": 6
      }
    ]
  }
}
```

- The key of `times` is the resource to book. When several resources are free at the same time, either let the customer pick, or pick one and keep its ID with the slot.
- `price.amount` is what this booking would cost, in hundredths of the currency unit. Show `comparedAmount` crossed out when it is greater than `amount`. `price` is missing when the service has no currency.
- `spotsAvailable`, `totalSpots` and `bookedSpots` are present for `group` and `ticket`. `ticket` slots also have `ticketPrices` (ticket ID to price), `totalSpotsPerTicket` and `bookedSpotsPerTicket`.
- Slots in each list are sorted by `startTime`. Resources with no free time are left out. `"times": {}` is a normal answer meaning "nothing free"; some windows answer `404` ("No available times found") instead. Treat both as "no free times".
- Past times are left out.
- `409 no_price_rule_found`: the merchant has no price for this choice. Show "not available" and tell the user (the merchant may need to add a price).
- `409 flexible_unhandled_duration`: the `flexible` length asked for is outside the lengths the prices cover. Drop that length.
- Keep `startTime` exactly as returned. Book with that string; do not rebuild it from a formatted time.

## Free dates

`POST .../services/{serviceID}/dates` takes the same body and returns, per resource, the days (`YYYY-MM-DD`, in the company's time zone; UTC days for `days` services, see above) with at least one free time:

```json
{
  "timeZone": "Europe/Riga",
  "dates": { "00000000-0000-4000-8000-000000000020": ["2026-06-16", "2026-06-17"] }
}
```

The usual calendar flow:

1. Dates for the visible month: enable those days (for `days` services, see above). With several resources, a day is free when any resource has it.
2. The customer picks a day: times for that day, from `dayRangeInZone(day, timeZone)`.
3. The customer picks a time: keep the slot's `startTime`, its resource ID and its `price`.

A window of one month or a little more is a good size for dates. Ask for times one day (or one week) at a time.

## Tickets

A `ticket` service lists its ticket types in `tickets` (`[{ "id": "...", "name": "Adult" }]`). Let the customer choose a quantity per ticket (there are no times to fetch until one is chosen: start the first type at 1, or ask for the tickets before the dates), send the non-zero ones as `tickets` in the times request, and show `ticketPrices` per type. The booking sends the same `tickets` map and `spots` equal to their sum.
