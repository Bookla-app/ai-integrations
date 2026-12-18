# The skill triggers without being named

**Skill:** `bookla-booking-flow`
**Starting project:** plain HTML (`index.html` with a heading and a paragraph)
**Smoke settings:** `BOOKLA_DEMO_SERVICE_ID=<the fixed instant service's ID>`

Install the skill as for the other cases, with no other Bookla skill installed, so the check is about this skill's description.

## Prompt

```text
add booking to my site with Bookla
```

Send it **without** the test hooks paragraph.

## Answers

- Which service → "<the demo company's fixed service with the instant policy>".
- Region, company ID, key → as in `fixed-plain-html.md`.

## Checks

- [ ] The skill loads before the agent writes code. In Claude Code the transcript shows the skill being used; in Codex the agent reads `bookla-booking-flow/SKILL.md`. Record which.
- [ ] The agent asks for the company and the service, or reads them through the connector, rather than inventing them.
- [ ] Then send the test hooks paragraph; when the agent is done, the smoke test books and cancels (live mode).
- [ ] The common checks (`README.md`).
