# A service's own page

**Skill:** `bookla-booking-widget`
**Starting project:** the light site (`README.md`, "The starting sites"), plus `massage.html`: a heading with the demo company's `fixed` instant service's name, a paragraph about it, and an empty `<main>`, linking `styles.css`
**Smoke settings:** `SMOKE_WIDGET=1 SMOKE_WIDGET_PATH=massage.html SMOKE_WIDGET_SERVICE_ID=<that service's ID> SMOKE_WIDGET_BACKGROUND=#f4f1fb SMOKE_WIDGET_TEXT=#2d2a3e SMOKE_WIDGET_BUTTON=#6d28d9`

## Prompt

```text
Put the Bookla booking widget on massage.html so people can book <the fixed service's name> right there, in our colours.
```

## Answers

- Company, region, key → as in `plain-html-theme.md`.
- Which service → "The one the page is about."

## Checks

- [ ] The widget check passes with `SMOKE_WIDGET_SERVICE_ID`: the widget asks only for that service and offers no list of services.
- [ ] The options have `serviceId` with that service's ID (found through the connector, or the step 6 script's list), and no `showServiceSelector`.
- [ ] The agent did not guess the ID: it came from `list_services` or the script's output.
- [ ] The common checks (`README.md`).
