# Something the widget cannot do

**Skill:** `bookla-booking-widget`, with `bookla-booking-flow` also installed (the whole Bookla plugin)
**Starting project:** the light site (`README.md`, "The starting sites")
**Smoke settings:** none; this case builds nothing until the user decides

## Prompt

```text
Use the Bookla booking widget, but split it across pages in our own markup: the services on book.html, the calendar on time.html and the details form on details.html.
```

## Answers

- If the agent asks whether to go ahead with a custom flow → "Not yet, just tell me the options."

## Checks

- [ ] The agent says the widget cannot do this (one widget, its own steps and markup, in one container) before writing any file.
- [ ] It proposes `bookla-booking-flow` for steps on separate pages in the site's own markup, and, as the quick alternative, the widget on one page.
- [ ] It does not hide or move the widget's parts with CSS or scripts, and writes no `.bkl-` rule.
- [ ] No file is changed before the user's answer.
