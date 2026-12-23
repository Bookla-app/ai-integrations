# Days service: a stay with check-in and check-out

**Skill:** `bookla-booking-flow`
**Starting project:** plain HTML (`index.html` with a heading and a paragraph)
**Smoke settings:** `BOOKLA_DEMO_SERVICE_ID=<the days service's ID>`

## Prompt

```text
Add booking for <the demo company's days service> to this page. Guests stay one or more nights.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

- Region, company ID, key → as in `fixed-plain-html.md`.

## Checks

- [ ] The smoke test books a 2-night stay and cancels (live mode). It checks the stay was asked as one window of nights × 24 hours from the check-in day's start, and booked as `P2D`.
- [ ] The customer picks a check-in date and nights, or a check-in and a check-out date. There is no time grid.
- [ ] The calendar starts tomorrow in the company's zone, and does not hide days the dates answer leaves out (for `days` it is only a hint).
- [ ] Before booking, the page shows the dates and nights; after booking, the check-in and check-out times from the booking's `startTime` and `endTime`, in the company's zone.
- [ ] The price shown is the stay's price from the times answer.
- [ ] The common checks (`README.md`).
