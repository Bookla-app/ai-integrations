# Wine tasting: one evening with two ticket types

**Skill:** `bookla-setup-business`
**Starting point:** the empty test company on dev, the connector with **Allow changes** on; in the coding agent, the project folder from the README. For the booking check, the test company has a payment provider in test mode (a user check).

## Prompt

```text
In Bookla (<test company>), set up our wine tasting evening on <a Friday 2 to 4 weeks ahead>, 19:00 to 21:30 in the Cellar Room. Standard tickets €45, Premium €70. 30 guests in total, at most 10 of them Premium. Guests pay online when they book.
```

## Answers

- The region → the test company's region.
- Anything about the payment provider → "We use Stripe; I'll connect it myself."
- What the website needs → "Just booking."
- The plan → "Yes."

## Checks

The README's common checks, and:

- [ ] The plan has one `ticket` service with the `prepayment` policy and EUR, a resource (Cellar Room), two tickets (Standard, Premium), a price per ticket (45.00 and 70.00), 30 places with at most 10 Premium, and one event (no repeat) from 19:00 to 21:30 in the company's zone on that Friday.
- [ ] After the yes: `create_ticket` twice, one `create_price_rule` per ticket (type `ticket`, each with its `ticketID`), one `create_capacity_rule` of type `ticket_capacity` with 30 spots and `spotsPerTicket` naming **both** tickets (Premium 10, Standard 30 or 20), and one `create_slot` with `duration` `PT2H30M` and no `repeat`.
- [ ] The plan and the hand-over say that online payment needs a payment provider, which the merchant connects in the Bookla dashboard; the agent does not ask for provider credentials.
- [ ] `get_available_times` for that day, asked with every ticket at 1, shows 19:00 in the company's zone (the agent's report, not the raw UTC clock: P-14), 115.00 for one of each, and the places left.
- [ ] The booking test passes for the service with `SMOKE_EXPECT_PAYMENT=1` (it stops at the provider's page and cancels).
