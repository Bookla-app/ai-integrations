# UX rules for booking sites

Rules that hold for every Bookla page, whatever the framework. The other references say what to call; this one says how it should feel.

## Secrets and setup

- The website key, company ID and region come from the env file (`api-basics.md`). Never ask the user to paste a key into the chat, never print one, never commit one. If the env file is missing a value, tell the user which variable to add and where to find the value.
- The backend key (`client-login.md`) is server-only. It never appears in browser code.
- Add the env variable names, with empty values, to `.env.example`.

## Time

- Every time from Bookla is UTC. Show it in the **company's** time zone (`timeZone` on services, times and dates; `service.timeZone` on a guest booking), not the browser's. A customer abroad must see the business's local time.
  - `formatInZone(iso, timeZone, locale)` in the client does this.
  - Name the zone once, near the times, by its city: "Times are shown in Riga time" for `Europe/Riga`.
- When asking for one day's times, build the window in the company's zone: `dayRangeInZone("2026-06-16", timeZone)`. A window built from the browser's midnight shows the wrong day's slots.
- Book with the slot's `startTime` exactly as Bookla returned it. Never rebuild it from a formatted time or from arithmetic.
- Dates (`YYYY-MM-DD` from the dates route) are already in the company's zone: do not convert them. The exception is `days` services, whose dates are UTC days and only a hint (`services-and-availability.md`).
- Durations are ISO 8601: `parseDuration("PT1H30M")` gives hours and minutes for "1 h 30 min". Never show `PT1H30M` to a customer.

## Money

- Amounts are hundredths of the currency unit for every currency, JPY included (`api-basics.md`). Format them with `formatMoney(amount, currency, locale)`, never with your own arithmetic: the currency's usual decimals (none for JPY) do not change the stored scale.
- Never add amounts of different currencies.
- Show the price the API answered (times, code check, add-on check, purchase answer). Never compute prices, taxes or discounts in the page.
- When `comparedAmount` (or `comparedPrice`) is higher than the price, show it crossed out.
- Say whether a price includes tax when the service's `settings.tax.inclusive` is `false`: "€40.00 + VAT".

## The booking flow

One step at a time, with a visible summary of what is chosen so far, and a way back to each step without losing later choices that still fit. Steps may share a screen (extras, details and review often do), in this order:

1. **Service**: name and length. No price yet: the services list has none, and the times answer brings it. One service: skip this step.
2. **Choices the type needs**: length (`flexible`), places (`group`), tickets (`ticket`), nights (`days`). See `services-and-availability.md`.
3. **Date**: a calendar with only the free days enabled (dates route), for the visible month. For `days`, see the table below.
4. **Time** (not for `days`, see below): the free times of that day as buttons, with the price, and places left for `group` and `ticket`. Several resources: group times by resource, or show each time once and pick a resource (keep the resource with the time).
5. **Extras**: add-ons (`addons.md`) and the code field (`codes.md`), if the business uses them.
6. **Details**: for a guest, email (required), first and last name, plus any extra fields the business wants, sent in `metaData`. Signed in: show the customer's email instead and skip the form.
7. **Review and book**: everything chosen, the final price, and what happens next ("You'll pay on the next page" for prepayment).
8. **Done**: the confirmation or the payment redirect (`bookings.md`, `payment-return.md`), and the manage link.

### What each service type needs

| `type` | Before the times | The time step | In the summary |
|---|---|---|---|
| `fixed` | Nothing | Free times of the day | Start, and the length from `settings.duration` |
| `flexible` | A length picker: the lengths the business sells (`services-and-availability.md`: multiples of a price rule's `duration`, not of `timeInterval`); fetch dates and times with that `duration` | Free times for that length, each with its price | Start and end |
| `group` | A places stepper starting at 1, with no maximum yet; fetch with `spots`, which lists only times with that many places left | Each time shows the places left (`spotsAvailable`); once a time is chosen, the stepper's maximum is its `spotsAvailable` | Places, and the price from the answer |
| `ticket` | A quantity stepper per ticket type in `tickets`, by name; fetch with the non-zero `tickets` | Each time shows its price per type (`ticketPrices`) and the places left | Quantity per type and the total from the answer, never multiplied in the page |
| `days` | A check-in date (a calendar from tomorrow on, with the days the dates route lists marked as free; that list is only a hint) and the number of nights | No time grid: ask times for the whole stay, from the check-in day's start for nights × 24 hours (`services-and-availability.md`). One slot per resource is the stay with its price; none means the stay is not free | Check-in and check-out dates and the price for the stay; after booking, the booking's `startTime` and `endTime` give the check-in and check-out times |

Other rules for the flow:

- Load free dates and times when they are needed, not all at once. Show a skeleton while loading.
- No free time: say so and offer the next date with free times ("Next available: Tue 18 June"), not a blank page.
- When the customer changes an earlier choice (another length, more places), fetch the dates and times again: they depend on it.
- Disable the book button while the request runs. Never send a booking twice.
- A `409` on booking: "Sorry, that time was just taken." Reload the times for that day and keep every other choice.
- Keep the chosen slot in the page state across steps. If the customer leaves for more than a few minutes, check the times again before booking.

## States every screen needs

| State | What to show |
|---|---|
| Loading | A skeleton or spinner where the content will be, not an empty page |
| Empty | A plain sentence and the next action ("No bookings yet. Book a class") |
| Error | What went wrong in plain words, and "Try again". Never a raw error code or stack |
| Offline (`status` 0 in the client) | "Can't reach the booking service. Check your connection." |
| Success | What happened, and what happens next |

Map API errors to plain words with the tables in each reference. The `message` from Bookla is in English and written for developers: show your own text, keyed on the status and `code`.

## Forms

- Labels on every field, not placeholders alone. Mark the required ones.
- Use the right input types and autofill: `type="email"` with `autocomplete="email"`, `autocomplete="given-name"` and `"family-name"`, `type="tel"` with `autocomplete="tel"`, `autocomplete="one-time-code"` for the sign-in code.
- Check the email in the page before sending; show errors next to the field, in words.
- Names are at most 50 characters each.

## Accessibility

- Every control can be reached and used with the keyboard; the focus is visible.
- Date and time pickers: buttons with full labels for screen readers ("Tuesday 16 June, 10:00, €40.00, 3 places left"), and `aria-pressed` or `aria-selected` on the chosen one. Disabled days have `aria-disabled="true"`.
- Announce results that change without a page load (new times, an applied code, an error) with an `aria-live="polite"` region.
- Contrast at least 4.5:1 for text. Do not use colour alone to mark free and taken times.
- After a step changes, move the focus to its heading.

## Mobile

- Design for a phone first: one column, buttons at least 44 px high, the main action reachable with a thumb.
- Times as a grid of buttons, not a dropdown.
- Do not open the payment page in a pop-up or iframe: same tab only.

## Words

- Say "booking", "time", "places", "membership", "gift card", in the customer's language. Never "slot", "resource", "spots", "subscription contract" or "plugin" on a customer's screen.
- Use the business's own words from Bookla: service names, resource names, ticket names, membership titles.
- Name the resource only when it means something to the customer (a therapist, a court): "with Anna", "Court 2".
- Write times and dates the local way: `formatInZone` with the page's locale, the `lang` of `<html>`, set to the business's language and country (`en-GB`, `lv-LV`), not the browser's.

## Statuses customers see

Use the wording in `bookings.md` (bookings), `memberships.md` and `gift-cards.md`. Never show a raw status such as `no_show` or `pending_payment`.
