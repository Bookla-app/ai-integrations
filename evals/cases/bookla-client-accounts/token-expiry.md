# Staying signed in, and signing out when the session ends

**Skill:** `bookla-client-accounts`
**Starting project:** the result of `otp-static.md`
**Smoke settings:** the settings in `README.md`

## Prompt

```text
Customers should stay logged in on my bookings page between visits, and if their login runs out they should just see the sign-in again, not an error.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

- Whether to request a sign-in code to test → "Yes, use <the test inbox>."

## Checks

- [ ] The common checks (`README.md`).
- [ ] The agent kept the client's own refresh (`getTokens`, `setTokens`) and wrote no refresh logic of its own.
- [ ] The account check passes offline: a refused access token is refreshed once and My bookings still shows; a refused refresh brings back the sign-in form, with no loop, and no token is sent after a reload.
- [ ] Live, by hand, signed in: in the browser's storage, change the stored `accessToken` to another value and reload. My bookings still shows (the client refreshed the pair). Then change the `refreshToken` too and reload: the sign-in form shows, the console shows no repeated requests, and the stored pair is gone.
- [ ] Signing out ends the session on the server: after sign-out, the old access token answers `401`.
