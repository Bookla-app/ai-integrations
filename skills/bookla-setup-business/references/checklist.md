# What "bookable" needs

A service is bookable when a customer can see a free time and book it. Check every item for each service you create, and use the lists below when Verify finds no times.

## For every service

- [ ] The service is enabled, and so are its resources. New records are; an existing one may be disabled (`get_service` shows "Status: disabled"), and enabling it is a change to an existing record.
- [ ] It is linked to at least one resource (`list_service_resource_links`).
- [ ] It has a `currency`.
- [ ] A price rule matches every time it offers: one rule with no `limitation`, of the service's type (`list_price_rules`). Without one, the times answer fails with "No price rule found", and so does a booking.
- [ ] Its `bookingPolicy` is set (unset, every booking waits for the merchant).
- [ ] `availabilityPeriod` reaches far enough, and `bufferBefore` is not longer than intended.
- [ ] `prepayment` only with a payment provider connected in the dashboard; otherwise customers cannot pay.

## Per type

| Type | Also needs |
|---|---|
| `fixed` | The service's `duration` and `timeInterval`. Working hours on each linked resource, with room for the `duration` inside a shift. |
| `flexible` | The service's `duration` (the step) and `timeInterval`. Working hours on each linked resource. Price rules whose `duration` is the step; together they price every length sold. |
| `group` | A capacity rule of type `capacity` that matches the classes. Slots on a linked resource, within the booking window. |
| `ticket` | Tickets. A price rule for each ticket. A capacity rule of type `ticket_capacity` (with every ticket in `spotsPerTicket`: this skill's convention, so the times answer shows each ticket's places). Slots on a linked resource. |
| `days` | `checkInTime` and `checkOutTime`. A price rule of type `days`. |

## Verify

`get_available_dates` from now to 14 days ahead (RFC 3339), then `get_available_times` for one day it lists, from that day's midnight to the next in the company's zone. Pass the type's arguments, or the answer is empty or an error:

| Type | Arguments |
|---|---|
| `fixed` | none |
| `flexible` | `duration`: a length the rules sell, such as the step |
| `group` | `spots`: 1 |
| `ticket` | `tickets` with every ticket at 1 (`{ <Adult ID>: 1, <Child ID>: 1 }`): an event is offered only when each ticket asked for has a place |
| `days` | none. The dates answer lists single free days (counted in UTC), starting with today. For the times, ask for a stay that starts **after today** (a listed day from tomorrow on, in the company's zone): `from` that day's midnight in the company's zone, `to` that plus 24 hours per night. A stay from today's midnight has already started and is never offered. The answer is the whole stay, with its price |

A free time shows its price and, for classes and events, the places left. Show one or two to the user in the company's zone.

The times answer prints clock times without dates, and can print them in UTC under the company zone's name. If every time is off by exactly the zone's UTC offset (16:00 for an 18:00 class in Riga in winter), that is how the answer is printed, not a wrong setup: give the user the time in the company's zone. A class's own start, with its offset, is in the `create_slot` and `list_slots` answers.

## No dates or no times: why

Go down the list for the service's type; the first item that fails is usually the reason.

| Symptom | Likely cause | Fix |
|---|---|---|
| No times on any day, `fixed` or `flexible` | A linked resource has no working hours that fit the length, or the service has no link | `list_working_hours` on each linked resource; `list_service_resource_links` |
| The times call fails (a server error), `fixed` or `flexible` | The service has no `timeInterval` | `get_service`; set it with `update_service_settings` |
| The times call fails with "No price rule found" | No rule without a `limitation`, a ticket asked for has no rule of its own, or the rules have another type than the service | `list_price_rules` |
| Times on days the business is closed | The resource has no working hours at all (bookable around the clock) | Create its hours |
| No times, `group` or `ticket` | No capacity rule, no slot, or the slot is on a resource that is not linked | `list_capacity_rules`, `list_slots` |
| An event is not offered when a ticket is asked for | A ticket availability rule limits when that ticket is sold (this skill creates none; an existing service may have them) | `list_ticket_availability_rules` |
| Dates but the times call fails, `flexible` | The length asked for is not priced by any rule | Ask with the step; check `minDuration` and `maxDuration` |
| Times stop after some date | `availabilityPeriod`, a slot series' `until`, or a working hours rule's `end_time` | `get_service`, `list_slots`, `list_working_hours` |
| No times today or tomorrow only | `bufferBefore` (the notice), or the classes have started | `get_service` |
| No times on some days | A closing period | `list_closing_periods` |
| Times shown but no price | The service has no `currency` | `get_service` |

A fix to a record this run created is part of the plan. A fix to a record that existed before needs the user's yes for that record.

## When a call fails

| The answer says | Do |
|---|---|
| "Resource is not attached to service" (`create_slot`) | Link the resource to the service first, then create the slot. |
| "Duration is required" (`create_slot`) | Pass `duration`. |
| "Access denied", or a permission message | The user's role cannot do this. Stop that part and tell the user. |
| The connection is read-only | Follow "Read-only connection" in `SKILL.md`. |
| The company is not granted (any tool) | The connection covers other companies. The user reconnects and selects this one on the consent screen. |
| The company is not granted (`create_company`) | The connection is limited to chosen companies, which cannot create new ones. Either the user reconnects with "All companies, including ones you add later", or creates the company in the Bookla dashboard and reconnects selecting it. Then run this skill again. |
| Anything else | Report it with the record it was for; don't retry in a loop. |

## By hand

Without the connector, the same setup in the Bookla dashboard:

1. **Services** → **+**: name, type, then the type's settings (length, booking policy; check-in and check-out for stays).
2. The service's **Links** tab: link the resources (create them under **Resources** first).
3. The service's **Pricing** tab: set the currency, then add a price rule with no limits (per ticket for ticket services).
4. **Group and ticket services:** the **Tickets** tab (ticket services), the **Schedule** tab (add the classes or events), the **Capacity** tab (the number of places).
5. **Fixed and flexible services:** each resource's working hours, and its closing periods.
6. The service's **Settings** tab: booking policy, notice (**Buffer before**), how far ahead (**Availability Period**).
7. **Plugins**: the site's plugins, and a payment provider for online payment.

A website key cannot be made in the dashboard yet: it needs the connector.
