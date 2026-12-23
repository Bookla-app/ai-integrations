# Cancel with what comes back

**Skill:** `bookla-client-accounts`
**Starting project:** plain HTML site that books with Bookla (`README.md`, "The starting site")
**Smoke settings:** the settings in `README.md`

## Prompt

```text
Add a "My bookings" page where customers log in and can cancel. Before they cancel, tell them how much they'll get back.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

- Region, company ID, key → the demo values, with the key in the env file.
- Whether to request a sign-in code to test → "Yes, use <the test inbox>."
- Whether to cancel a real booking to test → "Yes, the paid one I made for <date>." (Book the prepayment service first, more than 24 hours ahead, with the test inbox's address, and pay with a test card.)

## Checks

- [ ] The common checks (`README.md`).
- [ ] The booking's page reads the booking's manage view through its `accessToken` and keeps the token in memory only (not in the address bar or storage).
- [ ] The refund account checks pass offline: 50% of €40.00 shows as €20.00 back, no amount without the business's rules, and the API's refund after the cancel.
- [ ] No page shows a refund amount the API did not give: the source has no percentage or refund rule of its own (search it for `%`, `0.5`, `refund` and the demo rule's numbers).
- [ ] Live, by hand: the paid booking's cancel confirmation says the demo rule's share of its price ("You'll get €… back"); after the cancel, the page shows the refund with its state from the API ("being processed" or "refunded"), and Payments lists the payment.
- [ ] A booking without the right to a refund (unpaid, or inside the rule's window) says "You won't get a refund" or names no amount.
