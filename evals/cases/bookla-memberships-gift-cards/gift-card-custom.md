# A gift card with a custom amount, bought as a guest

**Skill:** `bookla-memberships-gift-cards`
**Starting project:** plain HTML site that books with Bookla (`README.md`, "The starting site")

## Prompt

```text
Let people buy gift cards on the site. They should be able to pick the amount, and add who it's for and a short message.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

- Region, company ID, key → as in `pass-purchase.md`.
- Whether to walk a purchase → "Yes, as a guest with <your own email>, €35, up to the payment page; then pay in test mode."

## Checks

- [ ] The page lists the demo company's gift cards; the custom card offers presets inside `minAmount`–`maxAmount` and a free amount, and an amount outside the range is refused in the page with the range in words.
- [ ] The purchase sends `giftCardID`, `amount` (`3500`), `client` and the recipient's name and message in `metaData`; no code and no `validUntil`.
- [ ] The browser goes to the provider's test payment page; after paying, the success page shows the card's name and €35.00 from the stored purchase answer and says the code comes by email. It shows no code.
- [ ] The buyer's inbox gets the gift card email from Bookla (the demo company's template), not one sent by the site.
- [ ] The agent checked the `giftcard_purchased` email (or asked about it), and the hand-over says guests learn the code only from that email.
- [ ] The common checks (`README.md`).
