# Buy a 10-class pass

**Skill:** `bookla-memberships-gift-cards`
**Starting project:** plain HTML site that books with Bookla (`README.md`, "The starting site")

Install the whole Bookla plugin (every skill), so the check is that this skill is the one that loads.

## Prompt

```text
Add a page where people can buy a 10-class pass
```

Send it **without** the test hooks paragraph first.

## Answers

- Whether we use Bookla → "Yes", then the demo company's region and company ID, with the key in the env file.
- Which product → the demo pass's name, if the agent asks.
- Whether to walk a purchase → "Yes, with <your own email>, up to the payment page only."

## Checks

- [ ] The skill loads before the agent writes code. In Claude Code the transcript shows `bookla-memberships-gift-cards` being used; in Codex the agent reads its `SKILL.md`. Record which.
- [ ] The page lists the demo company's memberships from `bookla.memberships.list()`, not hard-coded titles or prices; the pass shows "10 visits" (or the same in other words) and its price from the API.
- [ ] A membership the merchant priced with no current price rule, or whose `availableTo` has passed, is not offered (ask the merchant to set one up that way for this check), and nothing shows "0.00" or "Free" for it.
- [ ] With `availableFrom` set ahead (ask the merchant for this check): the one-off pass shows "Starts on …" with Buy; the recurring membership shows "On sale from …" with no Buy.
- [ ] A guest purchase sends `client` with the email, and the browser goes to the provider's test payment page in the same tab.
- [ ] Before the redirect, `sessionStorage` holds the kind of purchase and its item ID, not `localStorage` or the URL.
- [ ] Paying in the provider's test mode lands on the success page, which says thank you and that the details come by email, and does not claim a code or a paid status of its own. Cancelling on the payment page lands on the cancel page with "Try again".
- [ ] When the site already had booking return pages, the agent extended them for purchases instead of adding a second set, and told the user the return addresses.
- [ ] **Using the pass:** with the pass's code from the purchase email, the booking page's code check answers `pluginNameSpace: "subscription"`; the page shows the checked `price` (`0` when the pass covers it) and the booking's own `price` after booking matches it. Cancel the booking afterwards.
- [ ] The common checks (`README.md`).
