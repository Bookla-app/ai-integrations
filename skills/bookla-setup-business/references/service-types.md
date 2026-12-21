# Service types

A **service** is what a customer books. A **resource** provides it: a staff member, a room, a court, a cabin. A service is bookable only through the resources linked to it, and its **type** decides how times are made and what the customer chooses.

## Choosing the type

| The business offers | Type | Times come from | The customer chooses |
|---|---|---|---|
| Appointments of a set length: a haircut, a massage, a consultation, a lesson | `fixed` | the resource's working hours, every `timeInterval` | a start time |
| Hire by the hour, the customer picks the length: a court, a studio, a boat | `flexible` | the resource's working hours | a length, then a start time |
| Classes or sessions at set times, with a number of places, one price per place | `group` | the classes you schedule (slots) | a class and how many places |
| Events or sessions at set times, with ticket kinds (Standard, Student, VIP) | `ticket` | the events you schedule (slots) | a session and how many of each ticket |
| Stays or rentals by the night or day: rooms, cabins, cars | `days` | the free days of each unit | check-in and check-out days |

Cases in between:

- **The same class at several times** is one `group` service with several classes (slots), not one service per time.
- **One treatment in two lengths at two prices** (a 30- and a 60-minute massage): one `fixed` service per length. Use `flexible` only when customers choose any length in steps.
- **Identical units** (two identical cabins, four courts): one service linked to every unit; the customer gets whichever is free. **Units that differ** in price or description and that customers choose between: one service per kind.
- **Private and group lessons** are two services: `fixed` for the private one, `group` for the class.
- **An event with one price** is a `group` service. Use `ticket` when there are ticket kinds with their own prices.
- **A class and a drop-in event that repeat on the same resource**: each is its own service with its own slots.

## Settings

`create_service` takes `name`, `type`, `color` (a hex code such as `#4F7CAC`; pick one) and `settings`. Nothing has a default on the server: a setting you leave out is unset, so send every setting the "Defaults" table below gives a value for (leave out the ones it says to). Settings can be changed later with `update_service_settings`, which also sets `tax` (`create_service` ignores it).

| Setting | Meaning | Types |
|---|---|---|
| `currency` | ISO 4217 code (`EUR`, `USD`). **Set it on create**: price rules need it, and without it the times carry no price. | all |
| `bookingPolicy` | `instant` (confirmed at once), `confirmation` (pending until the merchant confirms), `prepayment` (pending until paid online; needs a payment provider). Unset, bookings wait for the merchant as with `confirmation`. | all |
| `duration` | ISO 8601 (`PT45M`, `PT1H30M`). `fixed`: the appointment's length. `flexible`: the step customers book in (a booking is a whole number of steps). `group`, `ticket`: the default length of a class. | `fixed`, `flexible`, `group`, `ticket` |
| `timeInterval` | How often a start time is offered (`PT15M`: 10:00, 10:15, …), counted from the start of the working hours. **Required**: without it the times answer is an error. | `fixed`, `flexible` |
| `bufferBefore` | The notice needed: no booking starts sooner than this from now (`PT2H`) | `fixed`, `flexible`, `group`, `ticket` |
| `bufferAfter` | Time kept free after each booking, to tidy up (`PT10M`) | `fixed`, `flexible` |
| `availabilityPeriod` | How far ahead customers can book (`P30D`, `P3M`). Unset, there is no limit. | all |
| `checkInTime`, `checkOutTime` | `HH:MM`, when a stay starts and ends. They set the booking's times; they do not change which days are free. | `days` |
| `tax` | `{ rate: 21, inclusive: true }`, only through `update_service_settings` | all |

## Defaults

Use these when the user did not say otherwise, and show them in the plan:

| Setting | Default |
|---|---|
| `bookingPolicy` | `instant`; `prepayment` when the user says customers pay online when they book |
| `timeInterval` | the service's `duration` (back-to-back appointments) |
| `bufferBefore`, `bufferAfter` | none: leave them out |
| `availabilityPeriod` | `P3M` (three months ahead) |
| `checkInTime`, `checkOutTime` | `15:00`, `11:00` |
| Tax | none: leave it out, prices are what customers pay |
| A class series | no end date |

## What each type needs to be bookable

| Type | Needs |
|---|---|
| `fixed` | `duration` and `timeInterval`; a linked resource with working hours; a `fixed` price rule (per booking) |
| `flexible` | `duration` (the step) and `timeInterval`; a linked resource with working hours; `flexible` price rules whose `duration` is the step, with `minDuration` and `maxDuration` for the lengths sold |
| `group` | a linked resource; a capacity rule of type `capacity`; a class (slot) on that resource; a `group` price rule (per place) |
| `ticket` | a linked resource; tickets; a capacity rule of type `ticket_capacity`; an event (slot) on that resource; a `ticket` price rule for **each** ticket |
| `days` | a linked resource; `checkInTime` and `checkOutTime`; a `days` price rule (per night) |

`references/checklist.md` has the full list, and `references/schedule-and-pricing.md` the arguments.

## Examples

Each example lists the calls in the order of step 5. IDs come from the earlier answers.

**A Pilates class** (Tuesday and Thursday at 07:30 in Riga, 50 minutes, 8 places, €12, with Ilze; the studio opens 07:00–21:00 on weekdays):

1. `create_resource` — `name` "Ilze", `color` "#7A9E7E".
2. `create_service` — `name` "Morning Pilates", `type` "group", `color` "#4F7CAC", `settings` `{ currency: "EUR", bookingPolicy: "instant", duration: "PT50M", availabilityPeriod: "P3M" }`.
3. `link_service_to_resource` — the service and Ilze.
4. `create_working_hours` on Ilze with the opening hours, when the user gave them (classes do not need them, other services on Ilze do).
5. `create_price_rule` — `type` "group", `priority` 1, `price` `{ price: 1200 }`.
6. `create_capacity_rule` — `type` "capacity", `priority` 1, `spots` 8.
7. `create_slot` — `resourceID` Ilze, `startTime` the first Tuesday at 07:30 with Riga's offset for that date (`2027-03-02T07:30:00+02:00`; after 28 March it would be `+03:00`), `duration` "PT50M", `repeat` `{ rrule: "FREQ=WEEKLY;BYDAY=TU,TH", timeZone: "Europe/Riga" }`.

**Haircuts** (30 minutes, €25, with Toms or Elīna, a start every 15 minutes): two `create_resource`; `create_service` with `type` "fixed" and `settings` `{ currency: "EUR", bookingPolicy: "instant", duration: "PT30M", timeInterval: "PT15M", availabilityPeriod: "P3M" }`; two links; `create_working_hours` on each; `create_price_rule` with `type` "fixed", `priority` 1, `price` `{ price: 2500 }`.

**A court by the hour** (€20 an hour, 1 to 3 hours, every half hour): `create_service` with `type` "flexible" and `settings` `{ currency: "EUR", bookingPolicy: "instant", duration: "PT1H", timeInterval: "PT30M", availabilityPeriod: "P3M" }`; link and hours as above; `create_price_rule` with `type` "flexible", `priority` 1, `duration` "PT1H", `minDuration` "PT1H", `maxDuration` "PT3H", `price` `{ price: 2000 }`.

**A concert with two tickets** (one evening, Adult €20 and Child €8, 80 seats, at most 30 Child, paid online): `create_resource` (the hall); `create_service` with `type` "ticket" and `settings` `{ currency: "EUR", bookingPolicy: "prepayment", duration: "PT2H", availabilityPeriod: "P6M" }`; link; `create_ticket` twice; `create_price_rule` with `type` "ticket", `priority` 1, `ticketID` and the price, once per ticket; `create_capacity_rule` with `type` "ticket_capacity", `spots` 80, `spotsPerTicket` `{ <Adult ID>: 80, <Child ID>: 30 }`; one `create_slot` with `duration` "PT2H", the evening's start with the offset for that date, and no `repeat`. `availabilityPeriod` must reach the event.

**Three identical apartments** (€90 a night, check-in 14:00, check-out 12:00): three `create_resource`; `create_service` with `type` "days" and `settings` `{ currency: "EUR", bookingPolicy: "instant", checkInTime: "14:00", checkOutTime: "12:00", availabilityPeriod: "P1Y" }`; three links; `create_price_rule` with `type` "days", `priority` 1, `price` `{ price: 9000 }`.
