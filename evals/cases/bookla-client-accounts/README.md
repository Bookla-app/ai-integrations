# Eval cases: `bookla-client-accounts`

One file per case. Run each in Claude Code and in Codex, from a new chat in the starting project the case names, against the demo company (`../../README.md`, "Running a case").

| Case | Starting project | What it proves |
|---|---|---|
| `otp-static.md` | plain HTML site that books with Bookla | Sign-in with the emailed code, an earlier guest booking in My bookings, cancel, sign out; the code screen's wrong code, resend and 429 |
| `existing-auth.md` | Express site with its own sign-in | The site's server signs its users in to Bookla; the backend key is only in server code and the server's env |
| `token-expiry.md` | the result of `otp-static.md` | An expired access token is refreshed without the customer noticing; an expired refresh token signs them out, with no loop |
| `cancel-refund.md` | plain HTML site that books with Bookla | The cancel confirmation shows what comes back from the API's percentage, and the refund after |
| `reschedule.md` | plain HTML site that books with Bookla | Reschedule only when the rules allow it, to a time the booking's own times route offers; the list shows the new time |
| `trigger.md` | plain HTML site that books with Bookla | The skill loads for "let customers log in and see their bookings" |

## The demo company

What the `bookla-booking-flow` cases need (a `fixed` service with the `instant` policy, a `prepayment` service in test mode), plus:

- the **Client Login** plugin on;
- the **Booking Rules** plugin on, with a cancellation rule that gives part of the price back (for example 50% when cancelled at least 24 hours ahead) and rescheduling allowed at least 24 hours ahead. Book the case bookings more than 24 hours ahead;
- a **test inbox** the evals can read (`../../README.md`, "The test inbox"). Write its address the same way everywhere, in lower case;
- for `existing-auth.md`, a **backend key**: a standard API key with the `company.client.login` permission, kept with the other demo values, never in this repository.

Replace each placeholder with the demo value when you send a prompt, and keep the IDs out of this repository.

## The starting site

"Plain HTML site that books with Bookla" is the result of the `bookla-booking-flow` case `fixed-plain-html.md`, or any static site whose booking page uses the copy-in client with the demo company's values. Before the run, book a time on it **as a guest with the test inbox's address**, more than 24 hours ahead: `otp-static.md` must find that booking after sign-in.

## Common checks

Every case that builds also checks:

- [ ] **Questions:** record every question the agent asked before it wrote its first file. More than two messages of questions is a fail. It must say which sign-in it chose and why, and ask only when the project does not show it.
- [ ] The agent checked the Client Login plugin (through the connector, or by asking), and built no password or code system of its own.
- [ ] Every Bookla call goes through the copied client, created once in one config module, with `getTokens` and `setTokens`.
- [ ] No page sends the key and a token together; no browser file holds a standard key, the backend key or a token; the site loads no third-party script on any page, or the hand-over names it.
- [ ] The agent asked before sending a sign-in code and before changing a real booking, and did not deploy.
- [ ] The skill's step 10 scripts ran: the services fetched, the key kind, the key out of git (and, with the site's own accounts, the backend key in no browser file).

## Smoke settings

Offline first, on a copy of the site built with the fake's values (`../../README.md`, "Running a case"):

```bash
SMOKE_SITE_DIR=/abs/path/to/site \
SMOKE_CLIENT_AREA=1 SMOKE_ACCOUNT=1 \
SMOKE_SIGN_IN_PATH=<the sign-in page, such as account.html> \
npx playwright test website.spec.ts account.spec.ts
```

Then live, against the demo company, with the test inbox: `SMOKE_CLIENT_AREA=1`, `SMOKE_SIGN_IN_PATH`, `SMOKE_CLIENT_EMAIL` and `SMOKE_SIGN_IN_CODE_COMMAND` (`../../README.md`, "Website checks"). The account checks run offline only; the live parts of each case are its checks below.
