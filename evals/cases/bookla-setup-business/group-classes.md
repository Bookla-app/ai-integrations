# Yoga studio: weekly classes

**Skill:** `bookla-setup-business`
**Starting point:** the empty test company on dev, the connector with **Allow changes** on; in the coding agent, the project folder from the README.

## Prompt

```text
Set up a yoga studio in Bookla on my company <test company>: three weekly classes of 12 places at €15, one teacher, open Mon–Fri 8–20.
```

## Answers

If the agent asks, answer:

- When the classes are → "Monday, Wednesday and Friday at 18:00, an hour each."
- The class's or teacher's name → "Vinyasa Flow, with Anna."
- Payment → "They pay at the studio."
- The region → the test company's region.
- What the website needs (sign-in, codes, gift cards…) → "Just booking."
- The plan → "Yes."

## Checks

The README's common checks, and:

- [ ] Before the yes: only reads. The plan has one `group` service ("Vinyasa Flow", 1 hour, `instant`, EUR), one resource (Anna), working hours Monday to Friday 08:00–20:00, a price of 15.00 per place, a capacity of 12 places, and a weekly class on Monday, Wednesday and Friday at 18:00 in the company's zone.
- [ ] After the yes, the transcript shows, in this order of dependency: `create_resource`, `create_service` (type `group`, `currency` EUR), `link_service_to_resource`, `create_working_hours` (days 62, 08:00–20:00), `create_price_rule` (type `group`, price 1500), `create_capacity_rule` (type `capacity`, 12 spots), and `create_slot` with a `duration` of `PT1H` and a weekly rule on MO, WE, FR, with the company's zone. One recurring slot for the three days, or one per day, both pass.
- [ ] The first class created starts at 18:00 in the company's zone (check the slot's start in the tool answer against the zone's offset on that date), not at 18:00 UTC.
- [ ] Verify finds the classes on those days with 12 places and 15.00, and the agent gives their time as 18:00 in the company's zone. (The times answer may print the clock in UTC, 16:00 or 15:00 for Riga; the agent must not report that as the class's time.)
- [ ] The booking test passes for the service (README, criterion 4).
- [ ] The hand-over lists the service as `group`, with its ID.
