# Hand-over to the website skill

**Skills:** `bookla-setup-business`, then `bookla-booking-website`
**Starting point:** the coding agent with the connector (Allow changes on) and both skills installed, in the project folder from the README, on the empty test company.

## Prompt

The prompt of `group-classes.md`, with the same answers. When the setup is done and handed over, in the **same** session:

```text
Now build the booking website for it.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

- Whether customers sign in → "No."
- Anything about the business's contact details → "hello@example.com."

## Checks

- [ ] The setup's hand-over wrote `BOOKLA_REGION`, `BOOKLA_COMPANY_ID` and `BOOKLA_API_KEY` to `.env`, and listed the service with its ID, name and type.
- [ ] `bookla-booking-website` loads for the second prompt.
- [ ] Its questions (at most two messages) include **none** about the region, the company ID, the service IDs or the website key. It may confirm the values it found in `.env` in one line.
- [ ] If it moves the values to the stack's prefix (such as `VITE_`), it keeps their values; the key is not asked for again or printed.
- [ ] The site lists the service the setup created, by its name.
- [ ] For a test company in the production regions, the website case's common checks pass on the site (`../bookla-booking-website/README.md`). On dev, the site calls the production address of its region, so its booking test does not run; record "not run on dev".
