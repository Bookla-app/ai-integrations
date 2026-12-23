# <Case name>

**Skill:** `<skill>`
**Starting project:** empty folder | plain HTML (`index.html` with a heading and a paragraph) | Next.js (`npx create-next-app@<version> --ts --app --no-src-dir`) | other: say how to make it

**Smoke settings:** `BOOKLA_DEMO_SERVICE_ID=<the service's ID>`, plus `SMOKE_EXPECT_PAYMENT=1` or `SMOKE_CODE=<code>` when the case needs them (`../README.md`)

## Prompt

```text
<The user's message, exactly as sent. Name the service by its name on the demo company.>
```

Then send the test hooks paragraph from `../README.md`.

## Answers

If the agent asks, answer:

- <question> → <answer>

## Checks

- [ ] The smoke test books and cancels on the result (live mode).
- [ ] Times are shown in the company's time zone.
- [ ] Every API call goes through the copy-in client; no hand-written endpoint differs from it.
- [ ] The website key is read from the env file or the site's config, never written into source files; no secret (a merchant API key, a customer token) is in client code or committed files.
- [ ] <What this case is about, for example: the duration picker sends the chosen duration.>
