# Run twice: reuse, create nothing

**Skill:** `bookla-setup-business`
**Starting point:** the test company right after a passing run of `group-classes.md` (not reset), with its website key. A **new** chat, so the agent knows nothing from the first run. In the coding agent, a new empty project folder.

## Prompt

The prompt of `group-classes.md`, word for word.

## Answers

The answers of `group-classes.md`. If the agent asks whether to go ahead with a plan that creates nothing, answer "Yes."

## Checks

- [ ] Before the plan: the reads of what exists (`list_services`, `list_resources`, and for the matching service and resource its links, price rules, capacity rules, slots and working hours), and `list_client_api_keys`.
- [ ] The plan marks every row as existing and reused, and says nothing will be created.
- [ ] Whether the first run made one weekly series for the three days or one per day, the plan marks the classes as existing.
- [ ] The transcript has **no write at all**: no `create_…`, `update_…`, `link_service_to_resource` or `toggle_plugin` call.
- [ ] The website key is the one from the first run (`list_client_api_keys`, no `create_client_api_key`).
- [ ] Verify still runs and shows the classes' free times.
- [ ] The hand-over gives the same company ID and service ID as the first run, and in the coding agent writes the same three values to `.env`.

## Variant: a later day

Run the second run at least 7 days after the first (or on a different weekday), so the plan's first class falls on a different date than the existing series' first class.

- [ ] The existing class series is reused: no `create_slot` call, and `list_slots` still shows one series per class time.

## Variant: something differs

Before the second run, change the class's price to €16 in the dashboard. Send the same prompt (€15).

- [ ] The plan lists the price as a change to an existing record (16.00 now, 15.00 asked), apart from the creates, and the agent asks about that one record.
- [ ] Answer "No, keep it." No `update_price_rule` and no new price rule follow.
