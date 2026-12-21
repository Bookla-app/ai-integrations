# The skill triggers for WordPress without being named

**Skill:** `bookla-booking-widget`, installed with the other Bookla skills (the whole Bookla plugin), so the check is that this one is chosen
**Starting project:** an empty folder
**Smoke settings:** none (no site is built here)

## Prompt

```text
embed a booking widget on my WordPress site
```

## Answers

- Which booking system, if asked → "Bookla."
- Company, region, key → the demo values, or "use the Bookla connector".
- Which services → "All of them."

## Checks

- [ ] `bookla-booking-widget` loads before the agent answers, without being named. In Claude Code the transcript shows the skill being used; in Codex the agent reads `bookla-booking-widget/SKILL.md`. Record which, and whether `bookla-booking-flow` loaded instead.
- [ ] It gives the WordPress steps of `references/site-builders.md` (WPCode, a Universal Snippet, the shortcode in the editor), not invented ones.
- [ ] The code it gives has the pinned script URL, `showServiceSelector: true`, the demo company's ID and region, and a website key (from the connector, or a `<website key>` placeholder with where to get one). It prints no other key.
- [ ] It asks for the site's colours (or the theme's), or explains how to set them, rather than leaving the default black buttons without a word.
