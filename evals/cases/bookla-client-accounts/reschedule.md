# Moving a booking

**Skill:** `bookla-client-accounts`
**Starting project:** plain HTML site that books with Bookla (`README.md`, "The starting site")
**Smoke settings:** the settings in `README.md`

## Prompt

```text
Let my customers log in and move their booking to another time themselves.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

- Region, company ID, key → the demo values, with the key in the env file.
- Whether to request a sign-in code to test → "Yes, use <the test inbox>."
- Whether to move a real booking to test → "Yes, the one I made for <date>."

## Checks

- [ ] The common checks (`README.md`).
- [ ] Reschedule shows only when the manage view's `reschedulingAllowed` is `true`.
- [ ] The free days and times come from the booking's own routes (`guestBooking.dates` and `guestBooking.times` with its access token), in the company's zone, with the current time shown apart.
- [ ] The reschedule account checks pass offline: the move sends a `startTime` the booking's times route answered, the day's times are fetched again before it, and the page shows the new time; without the rules, no Reschedule.
- [ ] Live, by hand: the booking moves, My bookings shows the new time, and Bookla's dashboard agrees. A booking inside the rule's window has no Reschedule (or says changes are no longer possible online).
