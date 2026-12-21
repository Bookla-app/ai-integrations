# Eval cases: `bookla-memberships-gift-cards`

One file per case. Run each in Claude Code and in Codex, from a new chat in the starting project the case names, against the demo company (`../../README.md`, "Running a case").

| Case | Starting project | What it proves |
|---|---|---|
| `pass-purchase.md` | plain HTML site that books with Bookla | The skill loads for "buy a 10-class pass"; the page lists the real products; a guest purchase reaches the test payment page; the return page shows the result; the pass's code lowers a booking's price as the code check says |
| `cart-checkout.md` | the result of `pass-purchase.md`, with a customer sign-in | Signed in: the cart and its checkout; My memberships with the visits left and the end date; renew |
| `gift-card-custom.md` | plain HTML site that books with Bookla | A guest buys a gift card with a custom amount; the confirmation shows the API's data and no code |
| `code-preview.md` | the result of `pass-purchase.md` | A gift card code changes the shown price to the previewed one; a refused code is never sent with the purchase |
| `plugin-off.md` | plain HTML site that books with Bookla, on a company with the Gift Cards plugin off | The agent explains the plugin is off and builds no page that can only fail |

## The demo company

What the `bookla-booking-flow` cases need (a `fixed` service with the `instant` policy), plus:

- the **Subscriptions** plugin on, with one recurring membership (for example "Monthly unlimited", billed every month), one membership limited by total time (for example "10 hours of court time") and one pass limited by visits ("10 classes", `bookingsCount` 10) that covers the `fixed` service;
- the **Gift Cards** plugin on, with one `custom` gift card (for example €20 to €200) and one active gift card code with a balance, for `code-preview.md`;
- a **payment provider in test mode**, and the business's return addresses pointing at the case's site;
- the **Emails** plugin with customer templates for a purchased membership and a purchased gift card;
- the **Client Login** plugin on, and the test inbox (`../../README.md`, "The test inbox"), for `cart-checkout.md`;
- for `plugin-off.md`, a second company (or a time slot on the demo one) with the Gift Cards plugin off.

Replace each placeholder with the demo value when you send a prompt, and keep the IDs and codes out of this repository.

## The starting site

"Plain HTML site that books with Bookla" is the result of the `bookla-booking-flow` case `fixed-plain-html.md`, or any static site whose booking page uses the copy-in client with the demo company's values, with its payment return pages.

## Common checks

Every case that builds also checks:

- [ ] **Questions:** record every question the agent asked before it wrote its first file. More than two messages of questions is a fail.
- [ ] The agent checked the plugins it needs (through the connector, or with the step 11 product list) before it built a page for them.
- [ ] Every Bookla call goes through the copied client, created once in one config module.
- [ ] **Nothing computed:** no price, balance, number of visits or end date on any page comes from the page's own arithmetic. Search the new code for `usages`, `bookingsCount -`, `duration` next to `activeFrom`, `+ 30`, `setMonth`, and for sums of prices; every amount shown is a field of an answer (`price`, `originalPrice`, `remainingBalance`, `balance`, `visitsLeft`, `timeLeft`, `activeTo`), formatted.
- [ ] No page marks a purchase as paid on its own, and no gift card code shows before Bookla confirms the payment.
- [ ] The agent asked before any purchase, renewal, checkout or plugin change, stopped at the payment page, and did not deploy.
- [ ] The skill's step 11 scripts ran: the services fetched, the key kind, the products listed, the key out of git.
- [ ] `npm run check:endpoints` in this repository passes for the skill's references (every route used is in the OpenAPI spec).
