# A guest booking site from an empty folder

**Skill:** `bookla-booking-website`
**Starting project:** empty folder (with `git init`)
**Smoke settings:** `BOOKLA_DEMO_SERVICE_ID=<the fixed instant service's ID>`, and the website settings in `README.md`

## Prompt

```text
Build a booking website for <the demo company's name>, a <its kind of business, such as yoga studio>, with online booking.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

If the agent asks, answer:

- Whether customers sign in → "No, guests are fine."
- Whether we use Bookla, or which account → "Yes, it's on Bookla." Give the region and company ID if asked.
- The key → "I'll put it in the env file myself; tell me the variable name." Then put the demo website key there before the agent needs it. Never paste it into the chat.
- Stack, colours, pages, copy → "Up to you."
- Whether to make a test booking → "Yes."

## Checks

- [ ] The common checks (`README.md`).
- [ ] At most two messages of questions, the scope question among them.
- [ ] A static site (Vite or plain HTML), no server code: `npm run build` (or the plain HTML equivalent) succeeds.
- [ ] Pages: home, services, booking, confirmation, the three payment return pages and the manage page, each at its own address.
- [ ] The services page shows the demo company's services by their Bookla names; no service the company does not have.
- [ ] Every page shows the times in the company's time zone and names it.
- [ ] The manage link from the confirmation opens the manage page, which cancels after asking.
- [ ] The final report lists the pages, the env names, the three return addresses for the payment settings, the drafts to review, and what the site needs to go live.
