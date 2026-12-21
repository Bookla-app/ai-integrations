# Changelog

The Bookla skills in `skills/` are released together, with one version. The version is in `skills.manifest.json`, `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, the `metadata.version` of each `skills/<skill>/SKILL.md`, and the header and `BOOKLA_CLIENT_VERSION` of `shared/assets/bookla-client.ts`. Each release is the git tag `skills-v<version>`. The release workflow refuses a tag when any of them differs, or when the section below still says "Unreleased".

The Cursor and Antigravity packages have their own versions in their manifests and are not part of these releases.

## [0.1.0] — Unreleased

The first release.

### Skills

- `bookla-booking-flow`: adds online booking to an existing website, page, component or app, for every Bookla service type.
- `bookla-booking-widget`: embeds Bookla's ready-made booking widget on a page or in a site builder, at a pinned script version, themed to match the site.
- `bookla-booking-website`: builds a booking website, with a customer area where clients sign in with an emailed code when wanted.
- `bookla-client-accounts`: adds a customer account area to a site: sign-in with an emailed code or the site's own accounts, my bookings, cancel and reschedule within the business's rules, payments and refunds.
- `bookla-memberships-gift-cards`: sells memberships, class passes and gift cards on a site, with the gift card code previewed before buying, a cart, and the customer's memberships and gift cards with what is left on them.
- `bookla-setup-business`: sets up a business in Bookla through the Bookla merchant connector (services, schedules, prices and places) and hands the IDs and the website key to the website skills.

### Install

- `npx skills add Bookla-app/ai-integrations` for most coding agents.
- A Claude Code plugin marketplace: the `bookla` plugin carries the skills and the Bookla merchant MCP server.
- A Codex plugin marketplace: the `bookla` plugin carries the skills.
- One ZIP per skill on each GitHub release, for upload into the Claude app.
