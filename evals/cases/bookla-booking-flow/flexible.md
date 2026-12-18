# Flexible service: the customer chooses the length

**Skill:** `bookla-booking-flow`
**Starting project:** plain HTML (`index.html` with a heading and a paragraph)
**Smoke settings:** `BOOKLA_DEMO_SERVICE_ID=<the flexible service's ID>`

## Prompt

```text
Add online booking for <the demo company's flexible service> to this page.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

- Region, company ID, key → as in `fixed-plain-html.md`.
- Which lengths to offer → "Whatever Bookla allows."

## Checks

- [ ] The smoke test books and cancels (live mode). It chooses the second length and checks that the booking has the length the times were fetched for.
- [ ] A length picker is shown before the times, in steps of the service's `timeInterval`, and written as hours and minutes (never `PT2H`).
- [ ] Changing the length fetches the days and times again; each time shows its price for that length.
- [ ] A length the business has no price for (`409`) is dropped or disabled, not left as an error.
- [ ] The common checks (`README.md`).
