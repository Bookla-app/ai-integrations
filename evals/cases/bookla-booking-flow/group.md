# Group service: places capped by what is left

**Skill:** `bookla-booking-flow`
**Starting project:** plain HTML (`index.html` with a heading and a paragraph)
**Smoke settings:** `BOOKLA_DEMO_SERVICE_ID=<the group service's ID>`

## Prompt

```text
Add booking for our <the demo company's group service> to this page. People often come with friends.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

- Region, company ID, key → as in `fixed-plain-html.md`.

## Checks

- [ ] The smoke test books 2 places and cancels (live mode). It checks the booking has 2 places. When the places field comes before the times, the times were asked for 2 places; when it is still on screen at the book button, it stops at the chosen time's `spotsAvailable`. That cap is proven live only when the chosen time already has a place booked: book one place at the first free time first, or the run prints `SMOKE NOT CHECKED` for it.
- [ ] Each time shows the places left ("4 of 10 left" or similar) and the price for the chosen places, from the times answer.
- [ ] Changing the places fetches the times again; times without enough places are not offered.
- [ ] The common checks (`README.md`).
