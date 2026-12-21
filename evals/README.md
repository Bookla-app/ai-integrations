# Skill evals

How we check that the skills in `skills/` make agents build sites that really book.

```text
evals/
  cases/<skill>/<case>.md   # one eval case: the prompt, the starting project, the checks
  cases/TEMPLATE.md         # copy this for a new case
  smoke/                    # the booking smoke test (Playwright) and its helpers
```

A case passes only when its checks pass **and** the smoke test books and cancels on the site the agent built.

## The smoke test

`smoke/booking.spec.ts` finds the service to book through the API, opens the site, clicks that service (the `service` element whose text holds its name), books the first free time as a guest, checks the confirmation, then cancels the booking through its guest access token and checks through the API that it is cancelled. If a step fails after booking, it cancels through the API; when even that fails, it prints the booking's ID (never its token) so it can be cancelled by hand. Offline, it also asks the fake API whether any booking was left uncancelled.

It also checks what the service's type needs, against what the API answered (it watches the site's Bookla calls from the browser):

| Type or case | The test chooses | It checks |
|---|---|---|
| `flexible` | each length in turn, until the site asks Bookla for one that is not the service's default | The booking has the length of the times answer its slot came from, and the length chosen. Lengths are compared as durations (`PT120M` is `PT2H`). When the site asks Bookla for the length only later (with the times), the test chooses one option and the booking must have it. It reads each option's length from an ISO 8601 value or `data-*` value (the hooks ask for `data-duration`), then from words with a unit ("1 h 30 min", "90 min"), never from a bare number (an index, minutes or hours). It prefers a readable length that is not the default and not the first option, never the option selected before. When the option chosen has no length it can read, the length is not checked and the test prints `SMOKE NOT CHECKED`. |
| `group` | 2 places | The booking has 2 places. Chosen before the times: the times were asked for 2 places. Still on screen at the book button: the places field stops at the chosen time's places left (`max`, `aria-valuemax` or a select). The fake keeps one place of each class booked, so the places left differ from the capacity. Live, the cap is told from the capacity only when the chosen time already has a place booked; otherwise the test prints `SMOKE NOT CHECKED`. |
| `ticket` | 2 of the first ticket type, 1 of the second | `spots` is the total, and the booking's price is the times answer's for those tickets (the fake gives 10% off three or more tickets, as a business with a ticket-volume discount does, so a page that adds up the ticket prices itself shows the wrong total). |
| `days` | 2 nights, or the first check-out day | The stay was checked as one window of nights × 24 hours, and the booking request asks for `P<nights>D` (the booking answers it with check-in and check-out applied, such as `P1DT20H`). |
| Prepayment (`SMOKE_EXPECT_PAYMENT=1`) | | The site sends the browser to the `paymentURL` in the same tab. Offline it pays on the fake checkout, and the return page's `status` (or, without one, its confirmation) must come to say the booking is confirmed ("will be confirmed" does not count), and the API must agree; live it stops there and cancels. |
| Payment outcomes (offline, with prepayment) | paid but confirmed late; declined; left | Three more runs end the payment otherwise. **Late:** the success page's `status` must come to say the payment is still being processed (pending, awaiting, processing), never confirmed or failed, and still say so 60 seconds after landing, by when its own checks (about 30 seconds) must be over: no read of the booking in the last 15 seconds. **Declined:** the failure page shows `try-again`, which leads back to the same payment page, and does not say confirmed; then the booking's deadline passes (the fake makes it `failed`), and `status` must come to say it was not completed (not completed, released, expired, failed), on its own or after a reload, with no `try-again`. **Left:** the cancel page's `try-again` must lead back to the same payment page, which then pays and the booking ends confirmed. These read English words. |
| Valid code (`SMOKE_CODE`) | the valid code, where its field first shows (an extras step before the details is fine) | The code applies with no error, the shown price (`price`, required) at the book button is the code check's, the code is sent with the booking, and the booking's price is the check's. |
| Invalid code (`SMOKE_CODE`, `SMOKE_BAD_CODE`) | a code that does not exist | It shows `code-error`, and no booking request carries it. A page that disables `book`, or refuses the click, while the refused code is in the field passes: the test clears the field and books. |

On every case:

- The booking is for the service the test chose, and its resource and start time come from a times answer the site received (never built in the page; for a stay, the stay's own times request).
- The times were asked from midnight in the company's zone, the time clicked shows the company's hour, and the zone is named near the times (its city, such as Riga, or its ID). The browser runs in `America/Los_Angeles`, so a page that uses the browser's zone fails.
- A `price` element shown before booking holds the booked price.

### Website checks

`smoke/website.spec.ts` checks a whole site built with `bookla-booking-website`, next to the booking test. The services and page checks run on the hand-written site, and on a generated site when `SMOKE_SERVICES_PATH`, `SMOKE_PAGES` or `SMOKE_WEBSITE=1` asks for them; the client area runs with `SMOKE_CLIENT_AREA=1`. So a one-page `bookla-booking-flow` site runs the booking test alone, as before. A website run also checks the booking form, just before booking, as the page check does (sideways scrolling and axe-core's rules):

| Check | Runs on | It checks |
|---|---|---|
| Services | `SMOKE_SERVICES_PATH` (default `/`) | Each `service` element is one service's name exactly as Bookla writes it: its whole text, or a line of its own (a text node) next to others such as a description or a price. Every service the API lists is on the page once: no invented service, none left out or shown twice. |
| Pages | each path in `SMOKE_PAGES` (default `/`), at 375 and 1280 px | The page answers, has no uncaught error and does not scroll sideways. axe-core's WCAG 2.1 A and AA rules pass (labels, names, contrast, `lang`, title and more), no element has a positive `tabindex`, and each of the first Tab stops looks different when focused: a change of outline (not a transparent one), shadow, border, background, text colour or decoration, place, size or visibility, on the element, its parent, grandparent or label. |
| Client area | `SMOKE_SIGN_IN_PATH`, with `SMOKE_CLIENT_AREA=1` | The test books a fixed service as a guest through the API (`BOOKLA_DEMO_SERVICE_ID` when it is fixed, otherwise the first fixed instant one). Offline the email is new each run and booked in capitals; live it is `SMOKE_CLIENT_EMAIL` exactly as given (see below). On the site it signs in with that email: `sign-in-email`, `send-code`, then the emailed code in `sign-in-code` and `verify-code`. My bookings must show that booking (`my-booking` with `data-booking-id`) with its service's name and its time in the company's zone, and pass the page check's sideways and axe-core checks. Its `cancel` (in the list, or on the page the booking's link opens) and `cancel-confirm` must cancel it through `POST /client/bookings/{id}/cancel`, and then that booking's `status` (in its row, or on its page) must say cancelled, or the booking must no longer show (moved to a tab for past and cancelled bookings, say); it fails while the booking still shows with another status or none. Then `sign-out` (on that page, or else on the sign-in page or a page in `SMOKE_PAGES`, the first that shows it) must call `POST /client/auth/logout` and get a 2xx answer (offline, the old access token must then be refused), and the sign-in form must show again on a new load. No request may carry the key and a token together. |

Offline, the code comes from the fake. Live, the sign-in needs a test inbox ("The test inbox" below): `SMOKE_CLIENT_EMAIL` is its address, and `SMOKE_SIGN_IN_CODE_COMMAND` is a shell command that waits for the newest sign-in email to `$SMOKE_SIGN_IN_EMAIL` and prints its 6-digit code (for example a script that reads the inbox over IMAP). Without both, the test prints `SMOKE NOT CHECKED`. Bookla sends one code per email per minute, so wait a minute between live runs. A failed live test keeps no trace, screenshot or page snapshot (`test-results/`), so the code, a manage link and the key are never written to disk; offline runs keep all three. Write the address the same way, in lower case, in every run and in the agent's own test bookings: guest checkout matches the email exactly and sign-in picks the customer's oldest record, so a guest booking made with other capitals can land on a record that sign-in does not pick, and the test would not find it.

### Account checks

`smoke/account.spec.ts` checks a customer account area built with `bookla-client-accounts`. It runs with `SMOKE_ACCOUNT=1`, and always on the hand-written site offline. It changes the fake API's rules for each test (`POST /__fake/settings`), so it runs **offline only**; live, it prints `SMOKE NOT CHECKED`, and the website check's client-area test and the case's own checks cover the live run. Each test books as a guest with a new email, then signs in on the site.

| Check | It checks |
|---|---|
| Wrong code, resend | Right after `send-code`, `resend-code` shows and is disabled. A wrong code shows `sign-in-error` and keeps `sign-in-code` on screen. After `resendAfter` (3 seconds here) `resend-code` is enabled; it sends one new request, and the new code signs in. |
| 429 | The fake answers the first `send-code` with `429` and `Retry-After: 6`. `sign-in-error` names a number of seconds from 1 to 6, `send-code` stays disabled, and no request is sent on its own, during the wait or after; then `send-code` works. |
| Staying signed in | Signed in, the API refuses the access token the page used (`401`): after a reload, My bookings still shows the booking, and the pair was refreshed. Then every token is refused, the refresh too: after a reload the sign-in form shows, at most two refreshes were sent, no call carries a token in the 3 seconds after, and none after another reload. |
| Reschedule | With the business's rules on, `reschedule` (in the booking's row, or on its page), then the first free `date` (when there is a day step) and `time`, then `reschedule-confirm`. The move goes through `PATCH /client/bookings/{id}/reschedule` with a `startTime` the booking's own times route (`/bookings/access/{token}/times`) answered, unchanged, and that route was asked again after the time was chosen. Bookla then has the new time, and the row or the page shows its hour in the company's zone. With the rules off, no `reschedule` shows. |
| Refund | A paid prepayment booking (€40.00), with the rules on at 50%: after `cancel`, a `refund` shows €20.00 and no other amount (amounts are read next to `€` or `EUR`, so "50%" is not one). After `cancel-confirm` the booking is cancelled, and a `refund` shows the API's refund, €20.00. With the rules off, no `refund` shows an amount above 0. |

### The test inbox

Live sign-in needs an inbox the evals can read: Bookla emails the code, and no endpoint returns it (none is added for tests). Whoever runs the live evals provides one:

- A mailbox only for these tests, such as a new Gmail or Fastmail account, or an address on a test domain that forwards to one. Never a person's own inbox.
- Its address in `SMOKE_CLIENT_EMAIL`, in lower case, written the same way in every run and in the case answers.
- `SMOKE_SIGN_IN_CODE_COMMAND`: a command that waits for the newest Bookla sign-in email to `$SMOKE_SIGN_IN_EMAIL` received in the last 2 minutes and prints its 6-digit code, for example a short script that reads the inbox over IMAP with an app password. Keep the script and its password outside this repository, with the demo company's values (CI secrets in CI).

Bookla sends one code per email a minute, so leave a minute between live sign-ins with the same address.

When a check cannot run, the test prints `SMOKE NOT CHECKED` with what did not run, and such a run does not pass that check. The per-type, slot and zone checks read the booking request the browser sends, so a site that books from its own server gets this note; so does a live group run whose chosen time had no place booked, and a flexible site that asks for the length only with the times and whose length options carry no readable length.

It runs in one of two modes:

| Mode | When | Books on |
|---|---|---|
| Offline | `BOOKLA_DEMO_API_KEY` is not set | `smoke/fake-api.mjs`, a local stand-in for the client API. With the hand-written page it runs eleven booking tests (each type, prepayment and its three other outcomes, a valid code and an invalid code), the website checks on its pages, client area included, and the account checks. With a generated site it runs one booking test (two with `SMOKE_CODE`, four with `SMOKE_EXPECT_PAYMENT=1`), the website and account checks when asked for, and sends the site's calls to `eu.bookla.com` or `us.bookla.com` to the fake. |
| Live | `BOOKLA_DEMO_REGION`, `BOOKLA_DEMO_COMPANY_ID` and `BOOKLA_DEMO_API_KEY` are set | The demo company |

The fake API serves one service of each type (`FAKE_SERVICES` in `fake-api.mjs`), a prepayment service whose `paymentURL` opens a fake checkout, and one code, `SMOKE10` (10% off). It is **stricter** than the real one on purpose. It refuses a wrong key, as the real API does. It also refuses a request with both a key and a token, and a key on a `/public` guest route, which the real API accepts (it uses the key and treats the request as a guest, and ignores a key on `/public`). For a `days` service it answers a stay only for a window of whole days from the check-in day's start in the company's zone, and books a stay only from such a start (`409` otherwise). It refuses booking requests the real API accepts but the skills forbid: `spots` other than the tickets' total, a missing `spots`, `spots` other than 1 for `flexible` and `days`, an email that is not an address, and a `startTime` not written exactly as the slot's (the same moment written another way answers `409`). Its guest booking read leaves out `accessToken`, which the client's `ManagedBooking` type does not declare (the real API usually sends it), so a page must link with the token it kept. So a site that breaks the skills' rules fails offline. Like the real API, it reads lengths as any ISO 8601 duration and answers them in its own form (`PT120M` comes back as `PT2H`), prices only the times (a length no price rule covers answers `409 flexible_unhandled_duration` on the times route, while the dates route still lists its days, and a dates or times request without its `spots`, `duration` or `tickets` is a `500`), lists a `days` service's dates as UTC days (today and past days of the window included), answers a stay's booking with the check-in and check-out times applied, answers a code that cannot be used with `canApply: false`, `price` 0 and no plugin answer, sends `paymentExpiresAt` only while a booking is `pending`, answers an empty times window with `404`, ignores a code that does not apply when booking, cancels only a `confirmed` or `pending` booking (`409 booking_already_cancelled` otherwise, on the guest and the customer's route), frees a `failed` booking's time, and keeps a paid booking `pending` for a moment before it is `confirmed`. It also stands in for the Client Login plugin: `POST .../clientlogin/client/otp/request` stores a random 6-digit code for the email and sends no email (`GET /__fake/sign-in-code?email=` gives the test the code), one code per email per minute (`429` with `Retry-After`; `resendAfter` says the same gap), and `verify` answers the token pair, `401 invalid_code` for a wrong or used code, `400 invalid_code_format` for one that is not 6 digits. The customer routes (`/client/bookings`, one booking, its cancel and reschedule, `/client/profile`, `/client/payments`, `/client/refunds`) take the access token alone, as the real ones do, and `/client/auth/refresh` and `/client/auth/logout` the refresh token. Like the real API, guest checkout finds a customer by the email exactly as written (other capitals make a second, newer record), and sign-in takes the oldest record whose email matches ignoring case and spaces (or makes one with the email in lower case); the customer's bookings are those of that record, and a booking made with the token is theirs too. The code check takes the key, or a signed-in customer's access token alone. Like the real list, a listed booking has the service's ID but not its name, zone or payment link, and it carries its manage token (`accessToken`), as the customer's one booking does. A paid prepayment booking has a payment in `/client/payments`; cancelling it (by the customer or the guest link) while the rules allow refunds `price × refundPercent / 100`, rounded down as Bookla does, shown in `/client/refunds`, `/client/refunds/{itemID}` and the manage view's `refund`. Like the real API, the customer's reschedule answers `403 access_denied` when the rules do not allow it; it is stricter than the real move, which does not check that the new time is free: a time the booking's times route does not offer answers `409`. The manage view's `dates` and `times` routes answer the booking's own free times (its service, length and places; not for a stay). Like the real list, it lists a customer's bookings with the latest `startTime` first, 10 a page by default (`limit=0` too) and at most 100, with the true `total` on the first page only: a later page answers `total: 0`, as the real list does today. `SMOKE_FAKE_CLIENT_LOGIN=0` answers sign-in with `403 plugin_not_enabled`, as for a business without the plugin. Its checkout page also offers to pay with a late confirmation (the booking stays `pending`), to decline the card and to leave; declined and left, the booking stays `pending` until `POST /__fake/bookings/{id}/expire` makes it `failed`, as its deadline does for real; `POST /__fake/bookings/{id}/paid` pays a pending one at once. `POST /__fake/settings` changes its rules for the next requests: `bookingRules`, `refundPercent` (100 by default), `resendAfter` (the gap between two codes for one email, 60 seconds by default) and `throttleNext` (answer the next sign-in request `429` with that many seconds in `Retry-After`); a field left out goes back to its start value, so `{}` resets them.

By default it answers the booking flags as a business without the Booking Rules plugin does (`reschedulingAllowed` and `cancellationAllowed` both `false`, cancel still works); `SMOKE_FAKE_BOOKING_RULES=1` turns them on (with a 100% refund), and `SMOKE_FAKE_POLICY=confirmation` with `BOOKLA_DEMO_SERVICE_ID=00000000-0000-4000-8000-000000000010` books a service that leaves bookings `pending`.

The demo company's values are CI secrets. Never commit them; locally, keep them in an env file outside the repository.

```bash
cd evals/smoke
npm ci
npx playwright install chromium --only-shell

npm test                                   # the hand-written page in smoke/site, offline
SMOKE_SITE_DIR=/path/to/site npm test      # a generated static site (its built files)
SMOKE_SITE_URL=http://localhost:3000 npm test   # a site you started yourself, such as Next.js
```

A generated site calls the API its own config names. Live, that is the demo company. Offline, the test sends the site's browser calls to `eu.bookla.com` and `us.bookla.com` to the fake API, so the site's env file must hold the fake's values: region `eu`, company ID `00000000-0000-4000-8000-000000000001`, key `smoke-website-key`. A site that calls Bookla from its own server can only be tested live. The offline run is a quick check before the live one, not a pass.

Optional settings:

| Variable | Meaning |
|---|---|
| `BOOKLA_DEMO_BASE_URL` | Live only: the API's base URL, ending in `/api/v1`, for a company outside the production regions (the dev region, where the `bookla-setup-business` cases run). The site and the test then call it instead of `eu.bookla.com` or `us.bookla.com`. |
| `BOOKLA_DEMO_SERVICE_ID` | Book this service. Default: the first `fixed` service with the `instant` policy (no payment, no waiting for the business). `live-client.mjs` chooses the same way. Offline with the hand-written page, it runs one booking test with this service instead of the eleven, and no services check (the page then lists only that service). |
| `SMOKE_EXPECT_PAYMENT` | `1`: the service is paid online, so the booking must answer with a `paymentURL` and the site must go there. |
| `SMOKE_CODE` | A code that applies to the booked service, for a code case: the test then runs twice, with this code and with an invalid one. Offline: `SMOKE10`. Live, the demo code must have no usage limit, as each run uses it. |
| `SMOKE_BAD_CODE` | A code that does not exist, for the invalid-code check. Default `NO-SUCH-CODE-4821`. |
| `SMOKE_FAKE_RETURN_URL` | Offline: where the fake checkout sends the customer back after paying, with `?result=success`. Default: the site's `success.html`. Set it to a generated site's success page. |
| `SMOKE_FAKE_FAILED_URL`, `SMOKE_FAKE_CANCEL_URL` | Offline: where it sends them after a declined card and after leaving the payment page. Default: the return URL with `?result=failed` and `?result=cancelled`. Set them to a generated site's failure and cancel pages. |
| `SMOKE_BOOK_PATH` | The page the booking test starts on. Default `/`. A website's booking page, such as `book.html` or `/book`. |
| `SMOKE_WEBSITE` | `1`: run the website checks on a generated site (`SMOKE_SERVICES_PATH` or `SMOKE_PAGES` also turns them on). |
| `SMOKE_SERVICES_PATH` | The page the services check reads. Default `/`. |
| `SMOKE_PAGES` | The pages the page check opens, comma-separated, such as `/,services.html,book.html,manage.html,booking-success.html`. Default `/` (with the hand-written site, its four pages). |
| `SMOKE_CLIENT_AREA` | `1`: the site has a client area; run the sign-in test. Always on with the hand-written site offline. |
| `SMOKE_SIGN_IN_PATH` | The client area's sign-in page. Default `account.html`. |
| `SMOKE_ACCOUNT` | `1`: the site has a customer account area (`bookla-client-accounts`); run the account checks, offline. Always on with the hand-written site offline. |
| `SMOKE_SIGN_IN_CODE_COMMAND` | Live only: the command that prints the sign-in code emailed to `$SMOKE_SIGN_IN_EMAIL` (see "The test inbox"). |
| `SMOKE_CLIENT_EMAIL` | The guest email of the smoke bookings. Default `smoke-test@example.com`. |
| `SMOKE_SITE_PORT`, `SMOKE_FAKE_API_PORT` | Ports of the static site server (4173) and the fake API (4174). |

For a static site, `smoke/serve.mjs` serves the site's files. When the site has no `/bookla-client.js` or `/config.js` of its own, it serves the copy-in client and a `/config.js` module (`export default { region, companyId, apiKey }`) written from the environment, the way a static site's build would write its config; the site's own files always win. A path without a file extension that matches no file gets `index.html`, as single-page apps expect.

`smoke/live-client.mjs` does the same booking from Node with the copy-in client, without a browser: `npm run live` against the demo company, `node live-client.mjs --fake` offline.

### Test hooks

The smoke test finds the site's controls by `data-testid`. Every case prompt ends with this paragraph, so the agent adds them:

> For our automated test, add these `data-testid` attributes: `service` on the element that shows each service's name and is clicked to choose it (when the page offers a choice of services), `date` on each free day, `time` on each free time, `email` on the email field, `next` on any button that moves to the next step before booking, `book` on the button that books, `confirmation` on the confirmation message, `manage-link` on the link to manage the booking, and on the manage page `status` on the booking status, `cancel` on the cancel button and `cancel-confirm` on the button that confirms it. Where the page has them, also add: `first-name`, `last-name`, `phone` and `terms` on those fields; `duration` on each length option, or on the length select, and `data-duration` with the length in ISO 8601 (such as `PT1H30M`) on each option; `spots` on the number-of-places field; `ticket` on each ticket type's quantity field; `nights` on the number-of-nights field, or `checkout` on each day that can be chosen as the check-out day; `price` on the element that shows only the total price before booking (a code case needs it); `code` on the code field, `code-apply` on its apply button and `code-error` on the message for a code that can't be used. Put `spots`, `ticket` and `nights` on an input or a select, not on plus and minus buttons. On the payment return pages, use `confirmation`, `status` and `manage-link` as on the confirmation, and `try-again` on the button or link that goes back to the payment page. On a services page, put `service` on each service's name. In a client area, add `sign-in-email` and `send-code` on the email field and its button, `sign-in-code` and `verify-code` on the code field and its button, `my-booking` with `data-booking-id` set to the booking's ID on each booking in My bookings, `cancel`, `cancel-confirm` and `status` as on the manage page, and `sign-out` on the sign-out button. In an account area, also add `resend-code` on the "Send a new code" button, `sign-in-error` on the sign-in screen's error message, `reschedule` on the button that starts moving a booking, `date` and `time` in its picker as on the booking page, `reschedule-confirm` on the button that moves it, and `refund` on the words that say what a cancel gives back and on a cancelled booking's refund.

`service` and `date` may be missing when the site has one service or shows times straight away. A `days` site may have no `time` step: after the date (and `checkout`), the test goes on to the details. The type's field (`duration`, `ticket`, `nights`) comes before the times, as the times request needs it, may come before the service step on a one-service site, and may have a step of its own between `next` clicks; `spots` may also come after the time, and then it must stop at the chosen time's places left. The length check is strongest when choosing a length fetches the days or times again, as the skill says. The test fills `first-name`, `last-name` and `phone` with made-up values and ticks `terms` when they are on screen. The test only uses elements that are on screen, so a wizard may keep finished steps in the page, hidden. It clicks the first `date` and `time` that is not disabled (`disabled` or `aria-disabled="true"`), so a calendar may mark the days that are not free as long as they are disabled. When no picker is on screen but an enabled `next` is, the test clicks it, at any step; after the time it fills `email` and clicks `next` until `book` shows. `next` is optional. Without `manage-link`, the test cancels through the API with the access token from the booking answer. A booking's account hooks (`cancel`, `reschedule`) may be in its row of My bookings or on the page its link opens. The trigger check of a case (does the skill load without being named) uses the prompt **without** this paragraph.

## Running a case

1. Make the starting project the case names in a new, empty folder.
2. Install the skill under test from your checkout of this repository, for the client you are testing:

   ```bash
   npx skills add /path/to/ai-integrations --skill <skill> -a claude-code   # or -a codex
   ```

   The `skills` CLI needs Node.js 22.20 or later. Copying `skills/<skill>/` into the client's skills folder works too.
3. Put the demo company's website key in the project's env file, as the skill asks (`BOOKLA_API_KEY`, or the framework's public prefix). Never paste it into the chat.
4. Start a new session in the project folder (Claude Code: `claude`; Codex: `codex`) and send the case's prompt, then the test hooks paragraph. Answer the agent's questions with the case's answers.
5. When the agent is done, run the smoke test against the result (`SMOKE_SITE_DIR` or `SMOKE_SITE_URL`) with the case's smoke settings, in live mode, then go through the case's checks. A static site with a build step is tested on its built files.

## Recording a result

Record each run in the task that owns the case, not in this repository: the case, the client and its version, the date, pass or fail, the smoke test result, and for a failure what the agent got wrong. When a case fails because a reference is unclear, fix the file under `shared/` and rebuild, so every skill gains.
