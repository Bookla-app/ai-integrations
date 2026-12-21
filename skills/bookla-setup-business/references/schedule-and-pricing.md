# Schedules, places and prices

The arguments of the connector's tools for each part of a setup, and the rules that decide which hours, places and prices apply. Moments are RFC 3339, with the company zone's offset for that date or in UTC; hours (`HH:MM`) are in the company's zone.

Argument names are the tools' own, and they mix styles (`start_time` on working hours, `startTime` on slots). Every tool also takes `company_id`, and the record it works on (`service_id`, `resource_id`); the tool's schema has the exact names. Where this file says more than a tool's description (such as `duration` on slots), this file is right about what the API needs.

## Days of the week

Hours, prices, places and ticket limits take the days as one number: add up the days' values.

| Sun | Mon | Tue | Wed | Thu | Fri | Sat |
|---|---|---|---|---|---|---|
| 1 | 2 | 4 | 8 | 16 | 32 | 64 |

Monday to Friday is 62, the weekend 65, every day 127, Monday to Wednesday 14, Thursday and Friday 48.

## Working hours

When a resource can be booked for `fixed` and `flexible` services. `group` and `ticket` services are booked only at their classes and events, and `days` services on any free day, so they don't use working hours.

**A resource with no working hours is bookable around the clock.** The first rule limits it to the rule's hours. So give every resource of a `fixed` or `flexible` service its hours, and know that adding a first rule to an **existing** resource changes when it can be booked (rule 2 of the skill: a yes for that record).

`create_working_hours` on one resource:

- `start_time`: when the rule starts to apply, RFC 3339. Use the start of today in the company's zone.
- `end_time`: leave it out for hours with no end; set it for a season.
- `working_hours`: a list of entries, each with `daysOfWeek` and `hours`, a list of `{ start, end }` in `HH:MM`. Two shifts in a day are two entries in `hours`.
- `priority`: leave it at 0 for normal hours.
- `service_ids`: leave it out, so the hours apply to every service of the resource.

Monday to Wednesday 10:00–19:00 and Thursday and Friday 10:00–16:00, in one rule:

```json
{
  "start_time": "2027-03-01T00:00:00+02:00",
  "working_hours": [
    { "daysOfWeek": 14, "hours": [{ "start": "10:00", "end": "19:00" }] },
    { "daysOfWeek": 48, "hours": [{ "start": "10:00", "end": "16:00" }] }
  ]
}
```

**Priority.** Rules of the **same** priority add up, day by day: two rules at 0 that both cover Monday give Monday both rules' hours. A rule of **higher** priority replaces the whole day for the days it covers: on those days, lower rules count for nothing. Use a higher priority for a season or a special week (with `start_time` and `end_time`), never for normal hours: two normal rules at different priorities hide each other's hours.

Before creating hours on a resource that has some (`list_working_hours`): the same days and hours mean reuse; different ones are a change to an existing record.

## Closing periods

Days or hours a resource is closed: holidays, a training day, a repair. A closing period blocks every service of the resource, slots included. Leave `service_ids` out: the tool offers it, but the times answers ignore it, so a period meant for one service closes them all.

`create_closing_period` on each resource that closes: `start_time` and `end_time` in RFC 3339. A whole day is from its midnight to the next midnight in the company's zone (24 December in Riga: `2027-12-24T00:00:00+02:00` to `2027-12-25T00:00:00+02:00`). A closing period is one-off: a yearly holiday needs one per year.

## Classes and events (slots)

`group` and `ticket` services are booked only at the slots you create. A slot is one class or event on one resource; with `repeat` it is a series.

`create_slot`:

- `resourceID`: a resource already linked to the service (otherwise the call is refused).
- `startTime`: the first class's start, RFC 3339 with the company's offset for that date.
- `duration`: **always pass it**, ISO 8601 (`PT1H`). The tool's description says it can be left out; the API refuses a slot without it.
- `repeat` (for a series): `rrule` (RFC 5545, such as `FREQ=WEEKLY;BYDAY=MO,WE,FR` or `FREQ=WEEKLY;BYDAY=SA`), `timeZone` (the company's IANA zone, so the classes stay at the same local hour across summer time), and `until` (RFC 3339) only when the series ends.

One weekly slot with `BYDAY=MO,WE,FR` makes all three classes, when they start at the same time and on the same resource. Classes at different times are one slot each. The first `startTime` must itself be one of the series' days.

Before creating classes, `list_slots`. Its `Recurring` line holds the series' rule: `DTSTART;TZID=<zone>:<local date and time>` and `RRULE:…`. Match **per weekday**, not per series: a planned class on day D at local time T on resource R already exists when any series on R in the same zone, starting at T and with no `UNTIL` in the past, has D in its `BYDAY`. Monday, Wednesday and Friday may exist as one series or as three; either way they cover those days. Create only the days nothing covers (one series with just those days). An existing series with days the plan does not have, or another length, differs from what the user asked: list it as a change to ask about, and never edit or delete it unasked. Ignore the first date: the plan's "first Monday" moves with the day you run, and a second series would double every class. A one-off event is reused when one starts at the same moment on the same resource.

## Places (capacity)

`group` and `ticket` services need a capacity rule, or no class can be booked.

`create_capacity_rule`:

- `group`: `type` "capacity", `spots` (places per class), `priority` 1.
- `ticket`: `type` "ticket_capacity", `spots` (all tickets together, per event), `spotsPerTicket` `{ <ticket ID>: <most of that ticket> }` with **every** ticket in it: give a ticket with no limit of its own the total, `priority` 1. A ticket left out is still sold, with no limit of its own, but the times answer then shows no places for it.

A rule can have a `limitation` (days, hours, dates, resources) for different numbers at some times; then the highest matching priority wins, and a class that no rule matches is not offered. So keep one rule with no `limitation` at priority 1, and give every other rule its own higher priority: which of two matching rules of the same priority wins is not defined. A resource can also have its own limit (`create_resource_capacity_rule`, for a room shared by overlapping classes); when both exist, the lower one applies. Leave that out unless the user asks.

## Tickets

`create_ticket` once per kind, with its `name` (Standard, Student, VIP). Every ticket is offered at every event. Each ticket needs its own price rule.

## Price rules

`create_price_rule` on a service: `type` is the service's type, `priority` 1 for the base price, `price` `{ price }` in hundredths (`{ price: 1500 }` is 15.00 in the service's currency). `comparedPrice` is an optional "was" price.

| Service type | Price is | Extra arguments |
|---|---|---|
| `fixed` | per booking | none |
| `flexible` | per step | `duration`: the step (the service's `duration`); `minDuration`, `maxDuration`: the shortest and longest lengths this rule prices |
| `group` | per place | none |
| `ticket` | per ticket | `ticketID`: one rule per ticket |
| `days` | per night | none; a stay's price is the sum of its nights, each priced by its own matching rule |

**Which rule applies.** For each booking (each night of a stay, each step of a flexible booking), the matching rule with the highest priority wins. Which of two matching rules of the same priority wins is not defined, so give every rule of a service its own priority (the base rule 1, the next 2, and so on; one rule per ticket may share a priority, as each matches only its own ticket). A rule's `type` must be the service's type: a rule of another type is never used. **When any offered time has no matching rule, the times answer for the whole range fails with "No price rule found"**, and so does a booking. So always keep one rule with no `limitation` at the lowest priority. Add other prices (weekends, evenings, a resource) as rules with a `limitation` and a higher priority:

```json
{ "type": "fixed", "priority": 2, "price": { "price": 7000 }, "limitation": { "daysOfWeek": 64 } }
```

`limitation` takes `daysOfWeek`, `times` (`[{ start, end }]` in `HH:MM`), `dates` (`[{ start, end }]` in RFC 3339) and `resourceIDs`.

**Flexible lengths.** A booking's length is a whole number of steps. A rule prices the steps of bookings from its `minDuration` up to its `maxDuration`; give the general rule the full range the business sells. For a lower hourly price from 3 hours, add a second rule with `minDuration` "PT3H" and a higher priority. The website reads the lengths sold from these rules, so set `minDuration` and `maxDuration` on the general rule.

**Before creating prices**, `list_price_rules`: a rule with the same price, type and no limitation is reused; a different base price is a change to an existing record.

## Booking window and notice

On the service's settings: `availabilityPeriod` is how far ahead customers can book, `bufferBefore` how soon. Both count from now. A class beyond the window or within the notice is not offered.

## Plugins

`list_plugins` lists what the company can switch on; `list_enabled_plugins` what is on. `toggle_plugin` takes `nameSpace` and `enabled`.

| The site needs | `nameSpace` |
|---|---|
| Customer sign-in (a client area) | `clientlogin` |
| Promo codes | `promocodes` |
| Gift cards | `giftcards` |
| Memberships and passes | `subscription` |
| Add-ons | `addons` |

Payment providers are plugins too, but they need the merchant's credentials, which only the dashboard takes. Never switch a plugin off.
