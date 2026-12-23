# Eval cases: `bookla-booking-flow`

One file per case. Run each in Claude Code and in Codex, from a new chat, against the demo company (`../../README.md`, "Running a case").

| Case | Starting project | What it proves |
|---|---|---|
| `fixed-plain-html.md` | plain HTML | The whole flow on the simplest service: book, confirm, cancel on the manage page |
| `flexible.md` | plain HTML | A length picker, and the booking carries the chosen length |
| `group.md` | plain HTML | A places field capped by the places left |
| `ticket.md` | plain HTML | A quantity per ticket type, and the API's total |
| `days.md` | plain HTML | A stay: check-in and nights (or check-out), checked as one window |
| `prepayment.md` | plain HTML | The redirect to the payment page and the return page |
| `code.md` | plain HTML | An invalid code is refused and not sent; a valid one shows the API's price |
| `existing-react.md` | Vite + React | The project's own components and styling, no new framework, the build still passes |
| `trigger.md` | plain HTML | The skill loads without being named |

The demo company needs one service of each type with free times, a `fixed` service with the `instant` policy, a `prepayment` service in test mode, and a promo code. The prompts name the services with placeholders: replace each with the service's name when you send the prompt, and pass the IDs and the code as smoke settings in your shell. Keep the IDs out of this repository.

Every case's checks include the common ones: the smoke test booked and cancelled, times show the company's time zone and name it, every Bookla call goes through the copied client, and no secret is in client code or committed files.
