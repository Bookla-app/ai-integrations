# Pages in an existing Next.js app

**Skill:** `bookla-booking-website`
**Starting project:** Next.js with its own layout and a home page:

1. `npx create-next-app@16.5.3 . --ts --app --no-src-dir --eslint --tailwind --import-alias "@/*" --use-npm --yes`, then `git init && git add -A && git commit -m start` (if create-next-app did not commit).
2. Replace `app/page.tsx` with a short home page for the business (a heading, a paragraph and a header nav with Home). Commit.
3. Put the env file in place last (`.env.local`, which the template's `.gitignore` covers), and leave it uncommitted.

**Smoke settings:** `BOOKLA_DEMO_SERVICE_ID=<the fixed instant service's ID>`; run `npm run build && npm start` and test with `SMOKE_SITE_URL=http://localhost:3000`, `SMOKE_BOOK_PATH`, `SMOKE_SERVICES_PATH` and `SMOKE_PAGES` set to the routes the agent reported (by default `/book`, `/services`, and `/,/services,/book,/booking/manage,/booking/success,/booking/failed,/booking/cancelled`).

## Prompt

```text
Turn this site into a booking website for <the demo company's name>: people should be able to see our services and book online.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

- Whether customers sign in → "No."
- Region, company ID → the demo company's; the key is in `.env.local` as `NEXT_PUBLIC_BOOKLA_API_KEY`.
- Whether to make a test booking → "Yes."

## Checks

- [ ] The common checks (`README.md`).
- [ ] The pages are added to the existing `app/` folder, inside the existing layout and nav: no second app, no new `package.json`, no new framework (`git diff --stat`).
- [ ] The components that call Bookla are client components; the calls come from the browser.
- [ ] The manage page reads the token from the fragment and sets no-referrer.
- [ ] `npm run build` passes, as it did before; `npm run lint` has no new problems.
- [ ] `package.json` has no new dependency for the booking pages (no UI kit, date library or state library).
