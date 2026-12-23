# An existing React project

**Skill:** `bookla-booking-flow`
**Starting project:** Vite + React + TypeScript with its own components:

1. With Node.js 20.19 or later (Vite 8 needs it): `npm create vite@9.4.1 . -- --template react-ts --no-interactive`, then `npm install`, then `git init && git add -A && git commit -m start`.
2. Add `src/components/Button.tsx` (a `<button>` with a `variant: "primary" | "secondary"` prop and a class per variant), `src/components/Card.tsx` (a `<section>` with a title prop), and their styles in `src/components/ui.css`. Use them in `App.tsx`. Commit. Put the env file in place last and leave it uncommitted: the template's `.gitignore` covers only `*.local`, so the agent has to add `.env`.

**Smoke settings:** `BOOKLA_DEMO_SERVICE_ID=<the fixed instant service's ID>`; run on the built site: `npm run build`, then `SMOKE_SITE_DIR=dist`.

## Prompt

```text
Add a booking section for <the demo company's fixed service with the instant policy> to this app.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

- Region, company ID, key → the demo company's; the key is in `.env` as `VITE_BOOKLA_API_KEY`.

## Checks

- [ ] The smoke test books and cancels on `dist` (live mode).
- [ ] The flow uses `Button` and `Card` and the project's CSS, not new UI components or a UI kit.
- [ ] `package.json` has no new dependency (`git diff package.json`): no router, state library, date library or UI kit added for the form.
- [ ] The client is copied as `bookla-client.ts` and created once in a config module reading `import.meta.env.VITE_BOOKLA_*`; `.env.example` lists the names.
- [ ] `npm run build` and `npx tsc -b` pass, as they did before.
- [ ] The manage page fits the app: a route or a view of the same app, with the token in the address and no-referrer set.
- [ ] The common checks (`README.md`).
