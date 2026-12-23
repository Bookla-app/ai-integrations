# Bookla AI integrations

[Bookla](https://bookla.com) skills for AI agents that build booking websites, and the packages that list the Bookla merchant MCP server in AI marketplaces.

## Bookla skills

Agent Skills that teach an AI agent to add online booking with Bookla: services and free times, guest checkout with payment, the payment return, managing a booking, codes, add-ons and customer sign-in, selling memberships and gift cards, and embedding Bookla's ready-made booking widget. Each skill in `skills/` is a self-contained folder.

| Skill | What it does | What it needs |
|---|---|---|
| `bookla-booking-flow` | Adds booking to an existing website, page, component or app: a service picker, free times, a guest checkout with payment, the confirmation and a manage-booking page. | A company ID and a website key. No connector. |
| `bookla-booking-widget` | Embeds Bookla's ready-made booking widget on a page (plain HTML, WordPress, Wix, Shopify), themed to the site's colours, font and corners, with a service pre-selected on its own page. No booking code to maintain. | A company ID and a website key. No connector. |
| `bookla-booking-website` | Builds a booking website, with a customer area where clients sign in with an emailed code when wanted. | A company ID and a website key. No connector. |
| `bookla-client-accounts` | Adds a customer account area to a site: sign-in with an emailed code (or the site's own accounts, through its server), my bookings, cancel and reschedule within the business's rules, payments and refunds. | A company ID and a website key, and the business's Client Login plugin on. No connector. |
| `bookla-memberships-gift-cards` | Sells memberships, class passes and gift cards on a site: the business's products, a purchase that goes to the payment page, a gift card code previewed before buying, a cart, and pages where signed-in customers see the visits or time left, end dates, balances and renewal. | A company ID and a website key, and the business's Subscriptions or Gift Cards plugin on (Client Login for the signed-in pages). No connector. |
| `bookla-setup-business` | Sets up the business in Bookla: services, staff, rooms and units, working hours, class and event schedules, prices and places. Hands the company ID and the service IDs to the website skills above, and a website key when the connector is signed in to the hosted server (Claude, or the Claude Code plugin). | The Bookla merchant connector. |

The website skills work without the merchant connector, in any agent: put the region (`eu` or `us`), the company ID and a website key in the project's env file, and the site calls the Bookla client API with them. A website key is made for browsers and safe to ship in a web page. Ask the merchant connector for one, or make one through the API: see [API keys](https://docs.bookla.com/docs/development/api-keys/create).

### Install

**Most coding agents** (Claude Code, Codex, Cursor, GitHub Copilot, Gemini CLI and others), with Node.js 22.20 or later:

```bash
npx skills add Bookla-app/ai-integrations
```

It asks which skills and which agents to install for, and installs into the current project; add `-g` to install for every project. `npx skills add Bookla-app/ai-integrations --list` shows the skills without installing.

**One tool at a time:**

| Tool | Install |
|---|---|
| Claude Code | `claude plugin marketplace add Bookla-app/ai-integrations`, then `claude plugin install bookla@bookla`. The `bookla` plugin carries the skills and the Bookla merchant MCP server. |
| Codex | `codex plugin marketplace add Bookla-app/ai-integrations`, then `codex plugin add bookla@bookla`. The plugin carries the skills; connect the merchant MCP server separately (below). |
| Claude app (web and desktop) | Download a skill's ZIP from the [latest release](https://github.com/Bookla-app/ai-integrations/releases/latest), for example [`bookla-booking-website.zip`](https://github.com/Bookla-app/ai-integrations/releases/latest/download/bookla-booking-website.zip). In Claude, open **Plugins** in the sidebar ([claude.ai/plugins](https://claude.ai/plugins)), choose **Add → Upload plugin** and pick the ZIP. If you still see **Customize** instead, open **Customize → Skills** and choose **+ → + Create skill → Upload a skill**. Code execution must be on. |

ChatGPT lets Business, Enterprise and Edu workspaces upload skills. These ZIPs have not been tested there yet.

### Connect the merchant connector

Only `bookla-setup-business` needs it. It signs in to the merchant's Bookla account, so the merchant chooses the companies it can reach and whether it can make changes.

| Where | How |
|---|---|
| Claude (web, desktop, mobile) | **Settings → Connectors → Bookla → Connect**. See [Bookla for Claude](https://docs.bookla.com/docs/claude). |
| Claude Code | The `bookla` plugin adds the server: run `/mcp`, choose `plugin:bookla:bookla` and sign in. If Claude Code is signed in with a Claude account that has the Bookla connector, the connector works too. |
| Other agents | The local [`@bookla-app/mcp`](https://www.npmjs.com/package/@bookla-app/mcp) package with a merchant API key, as in [Bookla MCP server](#bookla-mcp-server). It can set up the business, but it cannot list or make website keys: Bookla refuses API keys on those routes. Get the website key from the Claude connector, or from the API while signed in as the merchant ([API keys](https://docs.bookla.com/docs/development/api-keys/create)). |

### Try it

Each of these prompts is an eval case in `evals/cases/`:

- `add booking to my site with Bookla` (`bookla-booking-flow`)
- `make me a website where people can book my classes` (`bookla-booking-website`)
- `Set up a yoga studio in Bookla on my company <your company>: three weekly classes of 12 places at €15, one teacher, open Mon–Fri 8–20.` (`bookla-setup-business`, with the merchant connector)

### Update

| Installed with | Update with |
|---|---|
| `npx skills add` | `npx skills update` |
| Claude Code plugin | `claude plugin marketplace update bookla`, then `claude plugin update bookla@bookla` |
| Codex plugin | `codex plugin marketplace upgrade bookla`, then `codex plugin add bookla@bookla` |
| A ZIP in the Claude app | Download the new ZIP from the [latest release](https://github.com/Bookla-app/ai-integrations/releases/latest) and upload it again |

Every release and what changed is in [`CHANGELOG.md`](CHANGELOG.md).

### Report a problem

Open an [issue](https://github.com/Bookla-app/ai-integrations/issues) or write to support@bookla.com. Say which agent and version you used, which skill, the prompt, and what happened. Never paste a standard API key or a password: a website key is the only Bookla key that may appear in a site or an issue.

## Bookla MCP server

The **Bookla merchant MCP server** manages a merchant's Bookla account: bookings, availability, services, clients, pricing, gift cards, subscriptions and reports. This repository holds its marketplace packages, not its source code. It is listed in the [MCP Registry](https://registry.modelcontextprotocol.io/v0/servers?search=com.bookla) as `com.bookla/merchant` and can be used two ways:

- **Hosted (recommended):** `https://mcp.bookla.com/mcp` (Streamable HTTP), with OAuth 2.1 and PKCE. The merchant signs in with their Bookla account and picks the companies to share and read-only or read-write access. No API key is stored in the client. EU and US accounts are both supported: the sign-in page asks for the region. Bookla does not offer dynamic client registration, so a client must be enabled on the Bookla authorization server first (see [Adding a provider](#adding-a-provider)).
- **Local:** run the [`@bookla-app/mcp`](https://www.npmjs.com/package/@bookla-app/mcp) npm package over stdio with a merchant API key:

  ```json
  {
    "mcpServers": {
      "bookla": {
        "command": "npx",
        "args": ["-y", "@bookla-app/mcp"],
        "env": {
          "BOOKLA_API_KEY": "<merchant API key from Settings > API Keys>",
          "BOOKLA_API_URL": "https://eu.bookla.com/api/v1"
        }
      }
    }
  }
  ```

  Use `https://us.bookla.com/api/v1` for US accounts.

## Providers

| Directory | Marketplace | Status |
|-----------|-------------|--------|
| [`cursor/`](cursor/) | [Cursor Marketplace](https://cursor.com/marketplace) | In preparation |
| [`antigravity/`](antigravity/) | [Antigravity Marketplace](https://antigravity.google/docs/marketplace) | In preparation |

## Repository layout

```text
.
├── .claude-plugin/
│   ├── plugin.json          # the Claude Code plugin "bookla": the repo root is the plugin, so skills/ are its skills
│   └── marketplace.json     # the Claude Code marketplace "bookla", listing that plugin
├── .codex-plugin/
│   └── plugin.json          # the same plugin for Codex, skills only
├── .agents/plugins/
│   └── marketplace.json     # the Codex marketplace "bookla"
├── .cursor-plugin/
│   └── marketplace.json     # Cursor requires this at the repo root; it points into cursor/
├── cursor/
│   └── bookla/              # Cursor plugin (manifest, mcp.json, skill, logo)
├── antigravity/
│   └── bookla/              # Antigravity plugin (plugin.json, mcp_config.json, skill, logo)
├── skills/                  # the Bookla skills (see Bookla skills above)
├── shared/
│   ├── references/          # the API reference the skills share (single source)
│   └── assets/              # bookla-client.ts and the emitted bookla-client.js
├── skills.manifest.json     # the skills' version, and which shared files each skill gets
├── CHANGELOG.md             # one section per skills release
├── evals/                   # eval cases and the booking smoke test
├── scripts/
│   ├── build-skills.mjs     # copies shared/ into skills/; --check fails on drift
│   ├── check-endpoints.mjs  # every endpoint in the references and the client is in the OpenAPI spec
│   ├── lint-skills.mjs      # SKILL.md frontmatter and content rules
│   ├── package-skills.mjs   # one ZIP per skill; with --tag, checks a release
│   ├── check-shared.sh      # the bookla-merchant copies match
│   └── validate-cursor.mjs  # Cursor manifest validator (from cursor/plugin-template)
└── LICENSE                  # MIT (Cursor requires a permissive license)
```

Some marketplaces read a manifest from a fixed path at the repo root, as Cursor does with `.cursor-plugin/`, Claude Code with `.claude-plugin/` and Codex with `.agents/plugins/`. The Cursor and Antigravity plugins live in their own directories; the Claude Code and Codex plugin is the repo root, because its skills are the root `skills/` folder that `npx skills add` also reads.

## Shared skill

Each plugin in `cursor/` and `antigravity/` carries its own copy of the `bookla-merchant` skill (`<provider>/bookla/skills/bookla-merchant/SKILL.md`), because each marketplace packages only its own plugin directory. Edit all copies together. `scripts/check-shared.sh` fails if they differ.

## Working on the skills

The API reference and the copy-in client live once, in `shared/`. Each skill gets copies, chosen in `skills.manifest.json`. Never edit a copy under `skills/<skill>/references/` or `skills/<skill>/assets/`: edit `shared/`, then rebuild.

```bash
npm ci
npm run build             # write bookla-client.js and the copies in skills/
npm run check             # build --check, lint, typecheck, tests, check-shared.sh
npm run check:endpoints   # against the public OpenAPI spec (needs network access)
```

`node scripts/check-endpoints.mjs --spec <file or URL>` checks against another copy of the spec. `evals/README.md` explains how the skills are tested with real agents and the booking smoke test.

A new skill needs an entry in `skills.manifest.json`, a row in the skills table above, and a line in the next `CHANGELOG.md` section. The tests check the first two.

### Releasing the skills

1. Set the new version everywhere it lives: `skills.manifest.json`; `.claude-plugin/plugin.json` and `.codex-plugin/plugin.json` (Claude Code and Codex offer an update only when the plugin version changes); `metadata.version` in each `skills/<skill>/SKILL.md`; and in `shared/assets/bookla-client.ts`, the header's `Version <version>.` and `BOOKLA_CLIENT_VERSION`. Then run `npm run build` and `npm run check`, which fail while any of them differs.
2. Write the `CHANGELOG.md` section, `## [<version>] — YYYY-MM-DD` with the release date. A heading without a date, or with "Unreleased", stops the release.
3. Merge to `main`, then push the tag: `git tag skills-v<version> && git push origin skills-v<version>`.

The release workflow (`.github/workflows/release-skills.yml`) runs the checks, refuses the tag if a version or the changelog does not match, and publishes a GitHub release with one ZIP per skill. `npx skills add` and the plugin marketplaces read the default branch, so merging to `main` already ships the skills to them; the tag adds the ZIPs and the version.

## Adding a provider

1. Create `<provider>/` with that marketplace's package format.
2. Point the MCP config at `https://mcp.bookla.com/mcp`.
3. Check how the client gets an OAuth client ID: a Client ID Metadata Document (as Antigravity and Claude Code do) or a fixed public client ID (as Cursor does). Either one must be enabled on the Bookla authorization server first. Dynamic client registration is not supported.
4. Add a row to the table above.

## Support

support@bookla.com · [docs.bookla.com](https://docs.bookla.com/)
