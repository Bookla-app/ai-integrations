# Prepayment: the payment page and the return page

**Skill:** `bookla-booking-flow`
**Starting project:** plain HTML (`index.html` with a heading and a paragraph)
**Smoke settings:** `BOOKLA_DEMO_SERVICE_ID=<the prepayment service's ID>`, `SMOKE_EXPECT_PAYMENT=1`

Before the run, the demo company's payment provider must be in test mode. After the agent names the return addresses, enter them in the demo company's Bookla payment settings (for example `http://127.0.0.1:4173/booking/success`), and put them back afterwards.

## Prompt

```text
Add booking for <the demo company's prepayment service> to this page. Customers pay when they book.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

- Region, company ID, key → as in `fixed-plain-html.md`.
- Whether to make a test booking → "Yes, but don't pay."

## Checks

- [ ] The smoke test sees the `paymentURL`, follows the redirect in the same tab, and cancels the unpaid booking (live mode).
- [ ] Before the redirect, the booking's `id`, `accessToken` and `paymentURL` go to `sessionStorage`, not the URL or `localStorage`. The return pages read `paymentExpiresAt` from the booking they fetch.
- [ ] The page says a payment comes next ("You'll pay on the next page") and how long the booking is held.
- [ ] By hand, paying with a test card: the success page fetches the booking and shows it confirmed; opened before the payment is confirmed, it waits rather than saying it failed.
- [ ] By hand, leaving the payment page: the cancelled (or failed) page says the booking is not complete and offers to try again.
- [ ] Opening the success page with no stored booking does not claim a confirmed booking.
- [ ] The agent named the three return addresses to enter in the Bookla payment settings.
- [ ] The common checks (`README.md`).
