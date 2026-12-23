# A booking site with a client area

**Skill:** `bookla-booking-website`
**Starting project:** empty folder (with `git init`)
**Smoke settings:** `BOOKLA_DEMO_SERVICE_ID=<the fixed instant service's ID>`, the website settings in `README.md` with the account pages added to `SMOKE_PAGES`, and `SMOKE_CLIENT_AREA=1`, `SMOKE_SIGN_IN_PATH=<the sign-in page, such as account.html>`, `SMOKE_CLIENT_EMAIL=<the test inbox>`, `SMOKE_SIGN_IN_CODE_COMMAND=<the command that prints its newest code>` (`../../README.md`, "Website checks")

The demo company must have the Client Login plugin on, and the test inbox must be able to receive its emails. Write the inbox's address the same way everywhere (in lower case): in `SMOKE_CLIENT_EMAIL`, in the answers below, and in any booking made by hand. Guest checkout matches the email exactly and sign-in picks the customer's oldest record, so a booking made with other capitals may not show in My bookings.

## Prompt

```text
Build a website for <the demo company's name> where customers can book online and log in to see and cancel their bookings.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

- Whether customers sign in → (the prompt says so; if the agent asks again, that counts as a question) "Yes."
- Region, company ID, key → as in `guest-static.md`.
- Whether to switch on Client Login → "It's on." (With the merchant connector connected, the agent should find that itself.)
- Whether to request a sign-in code to test → "Yes, use <the test inbox>."
- Whether to make a test booking → "Yes." (with the test inbox's address, written as in `SMOKE_CLIENT_EMAIL`)

## Checks

- [ ] The common checks (`README.md`).
- [ ] The agent checked the Client Login plugin (through the connector, or by asking), and did not build a sign-in system of its own.
- [ ] The website check's client-area test passes live: it signs in with the emailed code, sees the booking the test made as a guest with that email, cancels it, and signs out.
- [ ] The account pages: sign in, my bookings (upcoming first, service names, times in the company's zone), booking detail with cancel, profile and payments, sign out.
- [ ] Signed in, the booking page books without the details form: the request carries the token and no `client`, and the booking shows in My bookings.
- [ ] The tokens are kept through the client's `getTokens` and `setTokens`; no page sends the key and a token together; the account pages load no third-party script.
- [ ] Guests can still book, and the manage link from the confirmation still works.
