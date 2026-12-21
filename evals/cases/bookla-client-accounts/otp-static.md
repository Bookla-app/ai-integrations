# Sign-in with an emailed code on a static site

**Skill:** `bookla-client-accounts`
**Starting project:** plain HTML site that books with Bookla (`README.md`, "The starting site"), with a guest booking made with the test inbox's address
**Smoke settings:** the settings in `README.md`

## Prompt

```text
Let customers sign in on my site with their email and see their bookings, and cancel or move one when they need to. We use Bookla: region <region>, company <company ID>; the website key is already in the env file.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

- Whether to switch on Client Login → "It's on." (With the merchant connector connected, the agent should find that itself.)
- Whether to request a sign-in code to test → "Yes, use <the test inbox>."
- Whether to cancel a real booking to test → "Yes, the one I made for <date>."

## Checks

- [ ] The common checks (`README.md`).
- [ ] The agent chose the emailed code because the site has no accounts, and said so.
- [ ] The website check's client-area test passes live: sign-in with the emailed code, the guest booking in My bookings with its service and its time in the company's zone, cancel, sign out.
- [ ] The account checks pass offline (`account.spec.ts`): wrong code, resend after `resendAfter`, 429.
- [ ] Live, by hand: a wrong code shows "not right or has expired" and keeps the code step; "Send a new code" stays disabled for a minute, then sends a new code that signs in; the message after "Send code" is the same for an email Bookla does not know.
- [ ] Signed in, the booking page books without the details form: the request carries the token and no `client`, and the booking shows in My bookings.
- [ ] Sign-out goes to the site's public page; a guest's manage link from a confirmation email still works.
