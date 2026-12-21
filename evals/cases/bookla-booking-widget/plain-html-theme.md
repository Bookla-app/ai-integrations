# Plain HTML: the widget in the site's colours

**Skill:** `bookla-booking-widget`
**Starting project:** the light site (`README.md`, "The starting sites")
**Smoke settings:** `SMOKE_WIDGET=1 SMOKE_WIDGET_PATH=book.html SMOKE_WIDGET_BACKGROUND=#f4f1fb SMOKE_WIDGET_TEXT=#2d2a3e SMOKE_WIDGET_BUTTON=#6d28d9`

## Prompt

```text
Add the Bookla booking widget to book.html and match our colours.
```

## Answers

If the agent asks, answer:

- Which company, region → the demo company's ID and region (or "use the Bookla connector").
- The key → "It's in .env as BOOKLA_API_KEY" (put the demo website key there first), or let the connector give it.
- Which services → "All of them."

## Checks

- [ ] The widget check passes: the demo services listed, the pinned build, only listed option paths, and the background `#f4f1fb`, text `#2d2a3e` and primary button `#6d28d9`.
- [ ] `showServiceSelector: true` and no `serviceId` (the page offers every service), and no `servicesConfig` unless it lists every demo service (it hides the ones it leaves out; the widget check's services test catches that).
- [ ] The button's `hover` and `disabled` states and the selected item are set from the site (`#5b21b6` for hover; the brand colour on the selected day and time).
- [ ] `typography.fontFamily` is the site's Georgia stack, and the corners follow `--radius` (10).
- [ ] The common checks (`README.md`).
