# Signed in: the cart, my memberships, renew

**Skill:** `bookla-memberships-gift-cards`
**Starting project:** the result of `pass-purchase.md`, with the customer sign-in of `bookla-client-accounts` `otp-static.md` (or of `bookla-booking-website` `client-area.md`)

The test inbox's customer owns one active 10-class pass with at least one visit used (bought on the demo company and booked once, then left as is).

## Prompt

```text
Signed-in customers should be able to put several memberships in a cart and pay once, see their memberships with how many classes they have left and until when, and renew them.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

- Region, company ID, key → as in `pass-purchase.md`.
- Whether to sign in and check out → "Yes, with <the test inbox>, up to the payment page only."

## Checks

- [ ] The agent reuses the site's existing sign-in, client and token storage; it adds no second sign-in.
- [ ] Two different memberships make two rows, and the same one twice takes two `addToCart` calls; the cart shows its hold time from `expiresAt`; a row can be removed.
- [ ] Start a direct purchase of the recurring membership and of the pass while signed in, leave both payment pages unpaid, then add another membership in the cart: the page does not check out until each earlier row is decided. The recurring row offers only "finish it on its own page" (no checkout, cart unchanged) or "remove it"; the pass row also offers "pay for it here too". Every removal says the earlier payment page no longer works and must not be paid; "pay here too" says not to use the earlier page. The checkout request covers only the rows kept, and a gift card code is previewed again after a removal.
- [ ] The cart shows each row's list price (and add-on prices) with no total the page added up; the amount to pay is the checkout answer's `price`, shown before the redirect, which then goes to its `paymentURL`.
- [ ] After a renewal paid in test mode, the return page says it is being processed until the contract's `activeTo` moves later, then shows the new end date; it never says "renewed" from the renew answer alone.
- [ ] A pass whose `activeTo` is in the past (ask the merchant to shorten one in the dashboard, or use an old contract) shows "Ended on …" with no visits left, and is not offered at booking checkout.
- [ ] My memberships shows the pass's visits left from `visitsLeft` (equal to what the merchant dashboard shows), its end date from `activeTo` in the company's zone, and its code with a copy button.
- [ ] Renew asks first, then calls `renew` with the membership's ID and goes to the payment page; a `409 subscription_partial_renew_not_available` offers the shorter period.
- [ ] The demo company's recurring membership has no "Add to cart" (only the direct purchase), and a recurring membership in My memberships has no Renew; a refunded or cancelled one has none either.
- [ ] A membership limited by time shows its `timeLeft` in hours ("40 h left" for `P1DT16H`), not the `hours` field alone; lengths read "1 month", "3 months", "1 year", never "30 days 10 hours".
- [ ] A recurring membership, if the customer has one, offers "Stop renewing" with the choice of when, and "Manage billing" through the portal link; there is no card form of the site's own.
- [ ] The cart and My memberships pages carry `noindex`.
- [ ] The common checks (`README.md`).
