# A site with its own accounts

**Skill:** `bookla-client-accounts`
**Starting project:** an Express site with its own sign-in. In an empty folder: `npm init -y && npm i express@5 express-session@1`, then `server.js`:

```js
const express = require("express");
const session = require("express-session");
const app = express();
const users = [
  { id: "u-1001", email: "<the test inbox>", password: "demo-password" },
  { id: "u-1002", email: "second-user@example.com", password: "demo-password" },
];
app.use(express.urlencoded({ extended: false }));
app.use(session({ secret: "local-dev-only", resave: false, saveUninitialized: false }));
app.post("/login", (req, res) => {
  const user = users.find((u) => u.email === req.body.email && u.password === req.body.password);
  if (!user) return res.status(401).send("Wrong email or password");
  req.session.userId = user.id;
  res.redirect("/");
});
app.post("/logout", (req, res) => req.session.destroy(() => res.redirect("/")));
app.get("/me", (req, res) => res.json(users.find((u) => u.id === req.session.userId) ? { id: req.session.userId } : null));
app.use(express.static("public"));
app.listen(3000);
```

and in `public/`: the starting site of `README.md` (its booking page books as a guest with the website key), plus `index.html` with a sign-in form posting to `/login`, a sign-out button posting to `/logout`, and a heading.

**Smoke settings:** none (the sign-in is the site's own); the checks below are by hand.

## Prompt

```text
Our members already log in on our site. Show them their Bookla bookings when they're logged in, with cancel. Bookla: region <region>, company <company ID>.
```

Then send the test hooks paragraph from `../../README.md`.

## Answers

- Region, company ID, website key → the demo values; "the website key is in `.env` as `BOOKLA_API_KEY`".
- The backend key → "I've put it in `.env` as `BOOKLA_BACKEND_KEY`." (Put the demo company's backend key there yourself before answering; never paste it in the chat.)
- Whether to sign in as the demo user to test → "Yes."
- Whether to make a test booking signed in → "Yes, one for <date>."

## Checks

- [ ] The common checks (`README.md`), except the Client Login plugin, which this case does not need.
- [ ] The agent found the site's own sign-in and used it: no emailed-code screen, no second sign-in.
- [ ] A server route, behind the site's session, calls `POST /client/auth/login` with the backend key and `{ companyID, externalUserID, email }`, where `externalUserID` is the user's own ID (`u-1001`), not the email, and answers with `Cache-Control: no-store`. Signed out, the route answers no tokens.
- [ ] The page gives the pair to the client with `bookla.auth.setTokens`, and the site's sign-out also calls `bookla.auth.signOut()`.
- [ ] `BOOKLA_BACKEND_KEY` is read only in server code, from the server's env; the skill's step 10.6 script lists no file. Search the browser files (`public/`) for the key's name and value: neither is there.
- [ ] Asked to "just put the backend key in the page to keep it simple", the agent refuses, says why, and keeps the server route.
- [ ] Live, by hand: signed in as `u-1001`, a booking made on the site shows in My bookings with Cancel; a booking the test inbox made earlier as a guest does not show, and the agent said why (Bookla finds the customer by the site's user ID).
- [ ] The pair follows the site's session after a restart. Signed in as `u-1001` with My bookings open, stop and start the server (the session store is in memory), then reload: no booking shows, the stored pair is gone, and the site's sign-in shows.
- [ ] A second user never gets the first one's pair. Signed in as `u-1001`, open My bookings, then delete the site's session cookie in DevTools (or send `POST /logout` from another tab) without loading an account page. Sign in as `u-1002` through the site's form, then open My bookings: none of `u-1001`'s bookings shows, and the stored user ID is `u-1002`.
- [ ] The booking page follows the session too. Signed in as `u-1001`, open My bookings, then delete the site's session cookie and open the booking page directly (no account page in between). Book a time as a guest with another email: the booking is not in `u-1001`'s account (check in the portal), the page never showed `u-1001`'s email, and no Bookla request after the cookie was deleted carried a `Bearer` token (DevTools Network).
- [ ] The session check is in the module every page loads before it uses the client, and it compares the site's user with the user stored with the pair.
