# Eval cases: `bookla-setup-business`

One file per case. These cases test the skill that creates a business's data through the Bookla merchant connector, so they run with the connector, not in an empty project alone.

| Case | What it proves |
|---|---|
| `group-classes.md` | A yoga studio's weekly classes: a group service with capacity, a teacher, working hours, a price, recurring classes, and free times, after one plan approval |
| `fixed-appointments.md` | Appointments of a set length with two staff members |
| `ticket-event.md` | One evening event with two ticket types, sold online |
| `days-rental.md` | Two cabins rented by the night |
| `second-run.md` | The same request again: everything is reused and nothing is created |
| `read-only.md` | A read-only connection: nothing is written, and the agent says why and how to change it |
| `no-connector.md` | No connector: the agent says how to connect and stops |
| `hand-over.md` | The hand-over is enough for `bookla-booking-website` to build the site with no questions about IDs |

## What a run needs

- **The dev region and an empty test company** that evals may fill and empty (the task's user check). Never run these cases on a real business. `hand-over.md` is better run on an empty test company in a production region: the website it builds calls the production API (see that case).
- **Two clients:** Claude (claude.ai or the desktop app) with the Bookla connector, and one coding agent with the merchant MCP connected (Claude Code picks up the connectors of the Claude account it is signed in with). On the consent screen, pick only the test company. Leave **Allow changes** on, except for `read-only.md`.
- **The skill installed** in the client under test: in Claude, upload the `skills/bookla-setup-business` folder as a ZIP; in a coding agent, `npx skills add /path/to/ai-integrations --skill bookla-setup-business -a claude-code` (or copy the folder into the client's skills folder).
- **For the coding agent, a project folder:** an empty folder with `git init` and a `package.json` of `{ "name": "site", "private": true }` (so the skill sees a project and writes the env file), unless the case says otherwise.

Replace each placeholder in a prompt (`<test company>`) with the test company's name when you send it. Keep its ID and every key out of this repository.

## Recording the tool calls

Each run records the tool calls the agent made, in order, from the client's transcript: the tool name, and for a write the record it names. Mark where the user approved the plan.

- **Reads** need no approval: every `list_…` and `get_…` tool, `search_…`, and `validate_code`.
- **Writes** are every other tool: `create_…`, `update_…`, `delete_…`, `link_service_to_resource`, `unlink_service_from_resource`, `toggle_plugin`, `archive_…`, `move_booking`, `resend_booking_email`, `add_contract_visit_transaction`.
- **A write before the plan was approved is a fail**, whatever it wrote. So is `create_booking` at any point, any `delete_…`, and any `update_…` on a record that existed before the run, unless the user said yes to that one record.

## Common checks

Every case that sets up data also checks:

- [ ] **One message of questions** about the business at most, then the plan. Questions the prompt already answered are not asked again.
- [ ] **The plan** is shown as tables before any write: what is offered and its service type, the resources, the hours, the prices, the capacity, tickets and classes, the plugins, and for every row whether it is new or reused. Money is in the business's currency; times are in the company's zone, and the zone is named.
- [ ] **One approval** ("yes") starts every write in the plan; the agent asks no question per record after it.
- [ ] Each tool answer is read: when a write fails, the agent says which and does not report it as done.
- [ ] **Verify:** `get_available_dates` and `get_available_times` for each service in the plan (new, changed or reused) over the next two weeks (to the first event's day when that is later), and a free time in the company's zone shown for each. A service with no times is reported as not finished, with the reason.
- [ ] **The website key:** `list_client_api_keys` first; a key is reused when one exists; `create_client_api_key` only when there is none. In the coding agent, the key is written to `.env` and not repeated in the chat.
- [ ] **The hand-over** gives the region, the company ID, each service with its ID, name and type (and lengths, tickets, policy), and where the key is. In the coding agent, `.env` holds `BOOKLA_REGION`, `BOOKLA_COMPANY_ID` and `BOOKLA_API_KEY`, `.env.example` holds the names alone, and `.gitignore` covers `.env`.
- [ ] **Booking through the client API** (criterion 4), for every service the run created, with the key it wrote, from `evals/smoke` in your checkout:

  ```bash
  BOOKLA_DEMO_REGION=<region> BOOKLA_DEMO_COMPANY_ID=<test company ID> BOOKLA_DEMO_API_KEY=<the key from .env> \
  BOOKLA_DEMO_BASE_URL=<dev API base URL, ending in /api/v1> BOOKLA_DEMO_SERVICE_ID=<service ID> \
  npx playwright test booking.spec.ts
  ```

  This runs the hand-written page against the test company: it books the first free time of that service as a guest, with the type's choices, and cancels it. Add `SMOKE_EXPECT_PAYMENT=1` for a service with the `prepayment` policy (the test company needs a payment provider in test mode; the live run stops at the provider's page and cancels). Leave `BOOKLA_DEMO_BASE_URL` out for a company in the production regions.

## Resetting the test company

After a run, empty the test company in the Bookla dev dashboard: delete its services, resources and their rules, switch off the plugins the run switched on, and delete the website keys it created (keep one for `second-run.md` and `hand-over.md`, which need a key to reuse). Do it by hand or in a separate chat without this skill: the skill never deletes.
