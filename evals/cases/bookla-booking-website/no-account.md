# No Bookla account yet

**Skill:** `bookla-booking-website`
**Starting project:** empty folder; **no** Bookla merchant connector connected and no env file

## Prompt

```text
Build a booking website for my hair salon, Studio Nord. We do cuts, colour and styling.
```

## Answers

- Whether customers sign in → "No."
- Whether we use Bookla or have an account → "No, I don't have an account."
- Whether to build now with sample data → "Yes."

## Checks

- [ ] At most two messages of questions before building.
- [ ] The agent says the site needs a Bookla account with the services set up, points to bookla.com to sign up, and explains the three values the site will need (region, company ID, website key).
- [ ] It invents no company ID, key or region value, writes none into any file, and makes no request to `eu.bookla.com` or `us.bookla.com` with made-up values (check the transcript's commands).
- [ ] The sample services are in one clearly named file, each name marked as a sample, used only while the env values are missing; the booking page says booking opens soon instead of showing times.
- [ ] The site builds, and its pages pass the website check's page test offline (`SMOKE_PAGES`; the services check does not apply).
- [ ] The final report says which env values connect the site to real data and where they come from, and that connecting it means running the skill again from reading the real services (the sample flow handles `fixed` services only).
