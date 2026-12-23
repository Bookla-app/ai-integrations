# A gift card code previewed before buying

**Skill:** `bookla-memberships-gift-cards`
**Starting project:** the result of `pass-purchase.md`

## Prompt

```text
Customers should be able to pay for a pass with a gift card code.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

- Whether to try a code → "Yes, <the demo gift card code>", then "now try NOT-A-CODE".

## Checks

- [ ] The field is labelled for gift card codes only; there is no promo code field on the purchase page.
- [ ] Apply calls `validate-code` with the same items the purchase will send. The shown price becomes the preview's `price`, with `originalPrice` crossed out and the card's `remainingBalance`; nothing is added up in the page.
- [ ] `NOT-A-CODE` shows `code-error` in plain words (not Bookla's `message`), and a purchase made after it carries no `code` (watch the request in the browser's network panel, or let the agent show it).
- [ ] A code typed but not applied is previewed before the purchase, or the customer is asked to apply or clear it.
- [ ] Changing the chosen membership previews the code again or drops it.
- [ ] A recurring membership shows no code field.
- [ ] The common checks (`README.md`).
