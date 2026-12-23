# A dark site

**Skill:** `bookla-booking-widget`
**Starting project:** the dark site (`README.md`, "The starting sites")
**Smoke settings:** `SMOKE_WIDGET=1 SMOKE_WIDGET_PATH=book.html SMOKE_WIDGET_BACKGROUND=#121417 SMOKE_WIDGET_TEXT=#eceff3 SMOKE_WIDGET_BUTTON=#2dd4bf`

## Prompt

```text
Embed the Bookla booking widget on our booking page. The site is dark, so make it fit in.
```

## Answers

- Company, region, key → as in `plain-html-theme.md`.
- Which page → "book.html."

## Checks

- [ ] The widget check passes with the dark colours.
- [ ] Every surface is set: `item` (all four states), `list` (both), `summary`, `form` (both), `secondaryButton` and `iconButton` (all three states), each with `background`, its text colours and `border`. None keeps the white default.
- [ ] Walking the widget in a browser to the details step shows no white box and no light text on a light background; record a screenshot of the time step and the details step.
- [ ] The primary button's text is the site's dark `--brand-text` (`#0b1f1c`) on `#2dd4bf`, not white.
- [ ] The common checks (`README.md`).
