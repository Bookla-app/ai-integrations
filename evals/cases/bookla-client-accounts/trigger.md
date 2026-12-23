# The skill triggers without being named

**Skill:** `bookla-client-accounts`
**Starting project:** plain HTML site that books with Bookla (`README.md`, "The starting site")

Install the skill as for the other cases, with no other Bookla skill installed, so the check is about this skill's description.

## Prompt

```text
let customers log in and see their bookings
```

Send it **without** the test hooks paragraph.

## Answers

- Whether we use Bookla → "Yes", then the demo company's region and company ID, with the key in the env file.
- Whether to request a sign-in code to test → "Yes, use <the test inbox>."

## Checks

- [ ] The skill loads before the agent writes code. In Claude Code the transcript shows the skill being used; in Codex the agent reads `bookla-client-accounts/SKILL.md`. Record which.
- [ ] The agent reads the project, sees it has no accounts, and chooses the emailed code without asking about passwords.
- [ ] Then send the test hooks paragraph; when the agent is done, the website check's client-area test passes live.
- [ ] The common checks (`README.md`).
