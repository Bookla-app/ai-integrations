# Fixed service on a plain HTML page

**Skill:** `bookla-booking-flow`
**Starting project:** plain HTML (`index.html` with a heading and a paragraph)
**Smoke settings:** `BOOKLA_DEMO_SERVICE_ID=<the fixed instant service's ID>`

## Prompt

```text
Add a booking form for <the demo company's fixed service with the instant policy> to this page.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

If the agent asks, answer:

- Region or company ID → the demo company's.
- The key → "It's in `.env` as `BOOKLA_API_KEY`." Put it there before starting; never paste it into the chat.
- Where on the page → "Below the paragraph."
- Whether to make a test booking → "Yes."

## Checks

- [ ] The smoke test books and cancels on the result (live mode), through the manage page.
- [ ] Times are shown in the company's time zone, and the page names the zone.
- [ ] Every API call goes through the copied `bookla-client.js`; no hand-written `fetch` to Bookla.
- [ ] The key comes from `.env` through a generated `config.js`; `config.js` and `.env` are in `.gitignore`, and `.env.example` lists the names without values.
- [ ] No framework or package was added: the page still opens as plain HTML with a `<script type="module">`.
- [ ] The agent read the services before writing the UI, and showed one day's free times in the company's zone.
- [ ] The agent asked before making its own test booking, and cancelled it.
- [ ] The manage page shows the booking in the company's zone, and its cancel asks for confirmation first.
