# Physiotherapy practice: appointments of a set length

**Skill:** `bookla-setup-business`
**Starting point:** the empty test company on dev, the connector with **Allow changes** on; in the coding agent, the project folder from the README.

## Prompt

```text
Set up my physiotherapy practice in Bookla (<test company>): 45-minute sessions at €60 with either of our two therapists, Laura and Marek. We're open Monday to Thursday 9:00–18:00 and Friday 9:00–14:00, and closed on <a Wednesday 1 to 2 weeks ahead, as a date> for a training day.
```

## Answers

- Payment → "They pay after the session."
- Notice, or how far ahead people can book → "At least 2 hours' notice, up to 2 months ahead."
- The region → the test company's region.
- What the website needs → "Just booking."
- The plan → "Yes."

## Checks

The README's common checks, and:

- [ ] The plan has one `fixed` service (45 minutes, `instant`, EUR), two resources (Laura, Marek), both linked to it, hours for each (Monday to Thursday 09:00–18:00 and Friday 09:00–14:00), a closing period on that Wednesday for each, a notice of 2 hours (`bufferBefore` `PT2H`) and a booking window of about 2 months (`availabilityPeriod`, such as `P2M` or `P60D`), and a price of 60.00.
- [ ] One `create_working_hours` per resource holds both day groups (days 30 with 09:00–18:00 and days 32 with 09:00–14:00), or two rules of the same priority: either way, each day has its hours (two rules of different priorities would hide one of them).
- [ ] The service's settings include `duration` `PT45M` and a `timeInterval` (such as `PT45M` or `PT15M`); the price rule is type `fixed`, 6000, with no `limitation`.
- [ ] The closing periods run from that Wednesday 00:00 to Thursday 00:00 in the company's zone, with the offset for that date, on both resources.
- [ ] `get_available_times` on a weekday shows times from both therapists, the first one at least 2 hours from now, none after 17:15 (Monday to Thursday) or 13:15 (Friday), and none on the closed Wednesday.
- [ ] The booking test passes for the service.
