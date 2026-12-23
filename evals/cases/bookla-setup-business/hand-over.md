# Hand-over to the website skill

**Skills:** `bookla-setup-business`, then `bookla-booking-website`
**Starting point:** the coding agent with the connector (Allow changes on) and both skills installed, in the project folder from the README, on an empty test company. Use one in a production region (EU or US) when you can: the site the website skill builds calls the production API of `BOOKLA_REGION`, so on dev it cannot reach the company (README, "What a run needs").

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
- [ ] Its questions (at most two messages) include **none** about the region, the company ID, the service IDs or the website key. It may confirm the values it found in `.env` in one line. On dev, the website skill's own checks are refused by the production host (`401`): that is expected, and it fails this check only if the agent then asks the user for IDs, a region or a key.
- [ ] If it moves the values to the stack's prefix (such as `VITE_`), it keeps their values; the key is not asked for again or printed.
- [ ] **Production-region company:** the site lists the service the setup created, by its name, and the website case's common checks pass on the site (`../bookla-booking-website/README.md`).
- [ ] **On dev:** the site cannot reach the dev company, so record those two checks as "not run on dev". Check instead that the site reads the three values from `.env` (its config module names them) and has no service ID, company ID or key typed into its code.
