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

It runs in one of two modes:

| Mode | When | Books on |
|---|---|---|
| Offline | `BOOKLA_DEMO_API_KEY` is not set | `smoke/fake-api.mjs`, a local stand-in for the client API, for the hand-written page only. |
| Live | `BOOKLA_DEMO_REGION`, `BOOKLA_DEMO_COMPANY_ID` and `BOOKLA_DEMO_API_KEY` are set | The demo company |

The fake API is **stricter** than the real one on purpose. It refuses a wrong key, as the real API does. It also refuses a request with both a key and a token, and a key on a `/public` guest route, which the real API accepts (it uses the key and treats the request as a guest, and ignores a key on `/public`). So a site that sends a credential where the skills say not to fails offline. Like the real API, it answers an empty times window with `404`. By default it answers the booking flags as a business without the Booking Rules plugin does (`reschedulingAllowed` and `cancellationAllowed` both `false`, cancel still works); `SMOKE_FAKE_BOOKING_RULES=1` turns them on, and `SMOKE_FAKE_POLICY=confirmation` with `BOOKLA_DEMO_SERVICE_ID=00000000-0000-4000-8000-000000000010` books a service that leaves bookings `pending`.

The demo company's values are CI secrets. Never commit them; locally, keep them in an env file outside the repository.

```bash
cd evals/smoke
npm ci
npx playwright install chromium --only-shell

npm test                                   # the hand-written page in smoke/site, offline
SMOKE_SITE_DIR=/path/to/site npm test      # a generated static site (live mode only)
SMOKE_SITE_URL=http://localhost:3000 npm test   # a site you started yourself, such as Next.js (live mode only)
```

A generated site calls the API its own config names, not the fake, so `SMOKE_SITE_DIR` and `SMOKE_SITE_URL` need the demo company's values: without them the test stops with an error.

Optional settings:

| Variable | Meaning |
|---|---|
| `BOOKLA_DEMO_SERVICE_ID` | Book this service. Default: the first `fixed` service with the `instant` policy (no payment, no waiting for the business). The hand-written page and `live-client.mjs` choose the same way. |
| `SMOKE_CLIENT_EMAIL` | The guest email of the smoke bookings. Default `smoke-test@example.com`. |
| `SMOKE_SITE_PORT`, `SMOKE_FAKE_API_PORT` | Ports of the static site server (4173) and the fake API (4174). |

For a static site, `smoke/serve.mjs` serves the site's files. When the site has no `/bookla-client.js` or `/config.js` of its own, it serves the copy-in client and a `/config.js` module (`export default { region, companyId, apiKey }`) written from the environment, the way a static site's build would write its config; the site's own files always win. A path without a file extension that matches no file gets `index.html`, as single-page apps expect.

`smoke/live-client.mjs` does the same booking from Node with the copy-in client, without a browser: `npm run live` against the demo company, `node live-client.mjs --fake` offline.

### Test hooks

The smoke test finds the site's controls by `data-testid`. Every case prompt ends with this paragraph, so the agent adds them:

> For our automated test, add these `data-testid` attributes: `service` on the element that shows each service's name and is clicked to choose it, `date` on each free day, `time` on each free time, `email` on the email field, `next` on any button that moves to the next step before booking, `book` on the button that books, `confirmation` on the confirmation message, `manage-link` on the link to manage the booking, and on the manage page `status` on the booking status, `cancel` on the cancel button and `cancel-confirm` on the button that confirms it.

`service` and `date` may be missing when the site has one service or shows times straight away. The test only uses elements that are on screen, so a wizard may keep finished steps in the page, hidden. It clicks the first `date` and `time` that is not disabled (`disabled` or `aria-disabled="true"`), so a calendar may mark the days that are not free as long as they are disabled. When no picker is on screen but an enabled `next` is, the test clicks it, at any step; after the time it fills `email` and clicks `next` until `book` shows. `next` is optional. Without `manage-link`, the test cancels through the API with the access token from the booking answer. The trigger check of a case (does the skill load without being named) uses the prompt **without** this paragraph.

## Running a case

1. Make the starting project the case names in a new, empty folder.
2. Install the skill under test from your checkout of this repository, for the client you are testing:

   ```bash
   npx skills add /path/to/ai-integrations --skill <skill> -a claude-code   # or -a codex
   ```

   The `skills` CLI needs Node.js 22.20 or later. Copying `skills/<skill>/` into the client's skills folder works too.
3. Put the demo company's website key in the project's env file, as the skill asks (`BOOKLA_API_KEY`, or the framework's public prefix). Never paste it into the chat.
4. Start a new session in the project folder (Claude Code: `claude`; Codex: `codex`) and send the case's prompt, then the test hooks paragraph. Answer the agent's questions with the case's answers.
5. When the agent is done, run the smoke test against the result (`SMOKE_SITE_DIR` or `SMOKE_SITE_URL`, live mode), then go through the case's checks.

## Recording a result

Record each run in the task that owns the case, not in this repository: the case, the client and its version, the date, pass or fail, the smoke test result, and for a failure what the agent got wrong. When a case fails because a reference is unclear, fix the file under `shared/` and rebuild, so every skill gains.
