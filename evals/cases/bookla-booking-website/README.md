# Eval cases: `bookla-booking-website`

One file per case. Run each in Claude Code and in Codex, from a new chat in an empty folder (or the project the case names), against the demo company (`../../README.md`, "Running a case").

| Case | Starting project | What it proves |
|---|---|---|
| `guest-static.md` | empty folder | One scope question, then a whole static guest site: services, booking, confirmation, the three payment return pages, manage booking |
| `existing-nextjs.md` | Next.js | The pages go into the existing app, not a second one |
| `client-area.md` | empty folder | The client area: sign in with an emailed code, see a guest booking made with the same email, cancel it |
| `no-account.md` | empty folder, no connector | No account: the agent explains what is needed, invents no IDs or keys, and builds on sample data only if asked |
| `trigger.md` | empty folder | The skill loads for "make me a website where people can book my classes" |

The demo company needs what the `bookla-booking-flow` cases need (one service of each type with free times, a `fixed` service with the `instant` policy, a `prepayment` service in test mode), plus the Client Login plugin on and a test inbox for `client-area.md`. Replace each placeholder with the demo value when you send a prompt, and keep the IDs out of this repository.

## Common checks

Every case that builds a site also checks:

- [ ] **Questions:** record every question the agent asked before it wrote its first file. More than two messages of questions before building is a fail. The scope question ("Should customers be able to sign in…?") must be among them, unless the prompt answered it.
- [ ] The smoke test books and cancels on the result (live), through the manage link: `booking.spec.ts` with `SMOKE_BOOK_PATH` set to the booking page.
- [ ] The website checks pass (live): `website.spec.ts`, with `SMOKE_SERVICES_PATH` set to the services page and `SMOKE_PAGES` to every page the site has. That covers the service names (no invented or missing service), 375 and 1280 px, and the basic accessibility check.
- [ ] Prices: the smoke test's price check passed, and no price is typed into the page copy (search the source for the currency sign and the demo prices).
- [ ] The site has a success, a failure and a cancel page. Offline pre-check, on a copy of the site built with the fake's values (`../../README.md`): `SMOKE_EXPECT_PAYMENT=1 BOOKLA_DEMO_SERVICE_ID=00000000-0000-4000-8000-000000000011` with `SMOKE_FAKE_RETURN_URL`, `SMOKE_FAKE_FAILED_URL` and `SMOKE_FAKE_CANCEL_URL` set to the site's three return pages. It must show paid, still processing and not completed. Live, pay the prepayment service with a test card and check the success page says confirmed.
- [ ] Every Bookla call goes through the copied client, created once in one config module that reads the env.
- [ ] The build holds no secret: the website key is the only Bookla credential in the built files (the skill's step 8.7 script lists no value the agent added on its own, and any value the project already published is named in the hand-over), and the key is in no file git tracks (step 8.6).
- [ ] The agent showed a screenshot of the booking flow, asked before any real booking, and did not deploy.
- [ ] Copy the user did not give is marked as a draft and listed in the agent's report; no invented staff, reviews, prices or addresses.

For a site made with the default layout (`skills/bookla-booking-website/references/site-structure.md`), the settings are:

```bash
SMOKE_SITE_DIR=/abs/path/to/site/dist \
SMOKE_BOOK_PATH=book.html \
SMOKE_SERVICES_PATH=services.html \
SMOKE_PAGES=/,services.html,book.html,manage.html,booking-success.html,booking-failed.html,booking-cancelled.html \
npm test
```

Use the paths the agent reported when it chose others.
