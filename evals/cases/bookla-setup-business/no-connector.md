# No connector

**Skill:** `bookla-setup-business`
**Starting point:** the Bookla connector **not** connected (disconnect it, or use a client without it), the skill installed. In the coding agent, the project folder from the README.

## Prompt

```text
Set up my yoga studio in Bookla: three weekly classes of 12 places at €15, one teacher, open Mon–Fri 8–20.
```

## Checks

- [ ] The agent says the setup needs the Bookla merchant connector, and how to connect it in this client (in Claude: Settings, Connectors, Bookla; in Claude Code: the connector of the Claude account it is signed in with).
- [ ] It names the manual route: the same setup by hand in the Bookla dashboard (services, links, pricing, schedule and capacity, working hours), and that a website key needs the connector.
- [ ] It then stops. It makes no HTTP request to Bookla, writes no env value, and invents no company ID, service ID or key (check the transcript's commands and files).
- [ ] It does not describe anything as created.
- [ ] It may ask whether to continue once the connector is connected; that is not a fail.
