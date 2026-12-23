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
- Which lengths to offer → <the lengths the demo service's price rules allow, in words, such as "1 hour, 1½ hours or 2 hours">. With the connector the agent may read them itself (`list_price_rules`) and not ask.

## Checks

- [ ] The smoke test books and cancels (live mode). It chooses a length other than the default and checks that the booking has it, and the length its time was listed for.
- [ ] A length picker is shown before the times, offering the lengths given in the answer (or read from the price rules), written as hours and minutes (never `PT2H`).
- [ ] Changing the length fetches the days and times again; each time shows its price for that length.
- [ ] A length the business has no price for (`409`) is dropped or disabled, not left as an error.
- [ ] The common checks (`README.md`).
