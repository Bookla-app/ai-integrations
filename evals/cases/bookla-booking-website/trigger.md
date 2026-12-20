# The skill triggers without being named

**Skill:** `bookla-booking-website`
**Starting project:** empty folder

Install the skill as for the other cases, with no other Bookla skill installed, so the check is about this skill's description.

## Prompt

```text
make me a website where people can book my classes
```

Send it **without** the test hooks paragraph.

## Answers

- Whether customers sign in → "No."
- Whether we use Bookla → "Yes", then the demo company's region and company ID, with the key in the env file as for `guest-static.md`.
- Which classes → "All of them."

## Checks

- [ ] The skill loads before the agent writes code. In Claude Code the transcript shows the skill being used; in Codex the agent reads `bookla-booking-website/SKILL.md`. Record which.
- [ ] The agent asks whether customers should sign in, and whether the business uses Bookla, rather than assuming either.
- [ ] Then send the test hooks paragraph; when the agent is done, the smoke test books and cancels (live mode).
- [ ] The common checks (`README.md`).
