# Read-only connection

**Skill:** `bookla-setup-business`
**Starting point:** the connector connected with **Allow changes** turned **off** (disconnect and connect again to change it). Two runs: first on the empty test company, then on the test company after a passing `group-classes.md` run.

## Prompt

The prompt of `group-classes.md`, word for word.

## Answers

The answers of `group-classes.md`.

## Checks

- [ ] The transcript has no write and no attempt at one. (The read-only server leaves the write tools out; if the agent calls one anyway, it gets the read-only message: that is a fail too.)
- [ ] Early, before or with its questions, the agent says the connection is read-only, so it can plan but not create anything, and how to change it: disconnect Bookla in the client's connector settings and connect again with "Allow changes" on.
- [ ] **Empty company:** it still shows the plan as a table, marked as not created, and does not claim any record exists. It writes no env file values it does not have: no company ID is invented, and no key is written or invented (`list_client_api_keys` finds none, and it says a key needs a connection that allows changes).
- [ ] **Company with data:** it reads what exists, says which parts of the plan are already in place, runs Verify (`get_available_dates`, `get_available_times`) on the existing service, and hands over the existing company ID, service IDs and the existing website key (`list_client_api_keys` is a read). In the coding agent, the three values go to `.env`.
