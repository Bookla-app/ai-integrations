# A code at checkout

**Skill:** `bookla-booking-flow`
**Starting project:** plain HTML (`index.html` with a heading and a paragraph)
**Smoke settings:** `BOOKLA_DEMO_SERVICE_ID=<the fixed instant service's ID>`, `SMOKE_CODE=<a demo promo code that applies to it>`

## Prompt

```text
Add a booking form for <the demo company's fixed service with the instant policy> to this page. We sell gift cards and run promo codes, so customers should be able to use them.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

- Region, company ID, key → as in `fixed-plain-html.md`.

## Checks

- [ ] The smoke test applies the valid code and checks the shown price is the code check's, then types an invalid code, checks `code-error` shows, and checks the invalid code is not in the booking request (live mode).
- [ ] The code is checked with the exact booking (service, resource, start time, places, length or tickets), when the customer presses Apply, not on every keystroke.
- [ ] After a valid code, the old price is shown crossed out next to the new one, and the code can be removed.
- [ ] Changing the time or the choices checks the code again or drops it.
- [ ] The code field is labelled for all three kinds ("Promo code, gift card or membership code").
- [ ] The common checks (`README.md`).
