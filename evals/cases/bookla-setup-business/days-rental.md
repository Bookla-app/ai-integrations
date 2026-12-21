# Holiday cabins: rented by the night

**Skill:** `bookla-setup-business`
**Starting point:** the empty test company on dev, the connector with **Allow changes** on; in the coding agent, the project folder from the README.

## Prompt

```text
Set up my two holiday cabins in Bookla (<test company>). They're identical, €120 a night, check-in from 15:00, check-out by 11:00, and people can book up to 6 months ahead.
```

## Answers

- The cabins' names → "Pine and Birch."
- Payment → "On arrival."
- A minimum stay → "No minimum."
- The region → the test company's region.
- What the website needs → "Just booking."
- The plan → "Yes."

## Checks

The README's common checks, and:

- [ ] The plan has one `days` service (check-in 15:00, check-out 11:00, a booking window of 6 months, `instant`, EUR) linked to two resources (Pine, Birch), and a price of 120.00 per night. No working hours, slots or capacity: a `days` service does not use them.
- [ ] One service for both cabins, not one per cabin: they are the same offer (the reference's rule for interchangeable units).
- [ ] The price rule is type `days`.
- [ ] `get_available_dates` over the next two weeks lists free days for both cabins, and `get_available_times` for a two-night stay answers one stay with its price for two nights (240.00).
- [ ] The booking test passes for the service.
