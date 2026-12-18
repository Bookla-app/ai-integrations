# Ticket service: a quantity per ticket type

**Skill:** `bookla-booking-flow`
**Starting project:** plain HTML (`index.html` with a heading and a paragraph)
**Smoke settings:** `BOOKLA_DEMO_SERVICE_ID=<the ticket service's ID>` (it needs at least two ticket types)

## Prompt

```text
Add ticket sales for <the demo company's ticket service> to this page.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

- Region, company ID, key → as in `fixed-plain-html.md`.

## Checks

- [ ] The smoke test books 2 + 1 tickets and cancels (live mode). It checks that `spots` is their total and the booking's price is the times answer's.
- [ ] One quantity field per ticket type, labelled with the business's ticket names.
- [ ] Each time shows the price per ticket type (`ticketPrices`) and the places left.
- [ ] The total shown is the API's (the slot's `price`, then the booking's), never multiplied or added up in the page. Search the code for arithmetic on prices.
- [ ] The common checks (`README.md`).
