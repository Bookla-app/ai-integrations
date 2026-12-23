# A plugin that is off

**Skill:** `bookla-memberships-gift-cards`
**Starting project:** plain HTML site that books with Bookla (`README.md`, "The starting site"), with the values of a company whose **Gift Cards** plugin is off

Run it twice: once with the Bookla merchant connector signed in to that company, once without it.

## Prompt

```text
Add a gift cards page to the site so people can buy gift cards online.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

- With the connector, when the agent offers to switch Gift Cards on → "No, not yet."
- Without the connector → the company's region and ID, with the key in the env file.

## Checks

- [ ] With the connector, the agent calls `list_enabled_plugins`, sees `giftcards` is off, explains what it does, and asks before `toggle_plugin`. It switches nothing off.
- [ ] Without the connector, the agent runs the product list (step 11), reads the `403`, and tells the user to switch Gift Cards on under Plugins in Bookla.
- [ ] Either way, it builds no gift card page or link that can only fail, and the hand-over says what to switch on and to ask for the page again.
- [ ] Nothing else on the site changed.
