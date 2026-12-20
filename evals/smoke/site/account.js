// The client area: sign-in with the emailed code (client-login.md), the customer's bookings with
// service names looked up from the services list, cancel with a confirmation, and sign-out.
import config from "./config.js";
import { BooklaError, createBooklaClient, formatInZone } from "./bookla-client.js";
import { STATUS_TEXT, zoneCity } from "./status-text.js";

const KEY = "bookla.tokens";
const bookla = createBooklaClient({
  ...config,
  getTokens: () => JSON.parse(localStorage.getItem(KEY) ?? "null"),
  setTokens: (tokens) => (tokens ? localStorage.setItem(KEY, JSON.stringify(tokens)) : localStorage.removeItem(KEY)),
});
const $ = (id) => document.getElementById(id);
let email = "";

function showError(err) {
  const box = $("error");
  if (err instanceof BooklaError && err.status === 429) box.textContent = `Too many attempts. Try again in ${err.retryAfter ?? 60} seconds.`;
  else if (err instanceof BooklaError && err.code === "invalid_code") box.textContent = "That code is not right or has expired.";
  else if (err instanceof BooklaError && err.code === "invalid_code_format") box.textContent = "The code is 6 digits.";
  else if (err instanceof BooklaError && err.code === "invalid_email") box.textContent = "Enter a valid email address.";
  else if (err instanceof BooklaError && err.code === "plugin_not_enabled") box.textContent = "Signing in isn't available for this business.";
  else box.textContent = "Something went wrong. Please try again.";
  box.hidden = false;
}

function signedOut() {
  $("signed-in").hidden = true;
  $("code-step").hidden = true;
  $("email-step").hidden = false;
  $("title").textContent = "Sign in to see your bookings";
}

$("email-step").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("error").hidden = true;
  email = $("sign-in-email").value.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return showError(new BooklaError(400, "invalid_email", ""));
  try {
    await bookla.auth.requestCode(email);
    $("email-step").hidden = true;
    $("code-step").hidden = false;
    $("sent-to").textContent = `We sent a code to ${email}.`;
    $("sign-in-code").focus();
  } catch (err) {
    showError(err);
  }
});

$("code-step").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("error").hidden = true;
  try {
    await bookla.auth.verifyCode({ email, code: $("sign-in-code").value.trim() });
    $("code-step").hidden = true;
    await showBookings();
  } catch (err) {
    showError(err);
  }
});
$("other-email").addEventListener("click", signedOut);

$("sign-out").addEventListener("click", async () => {
  await bookla.auth.signOut();
  signedOut();
});

function row(booking, service) {
  const zone = service?.timeZone || "UTC";
  const li = document.createElement("li");
  li.dataset.testid = "my-booking";
  li.dataset.bookingId = booking.id;
  const what = document.createElement("p");
  what.textContent = `${service?.name ?? "Booking"}, ${formatInZone(booking.startTime, zone)} (${zoneCity(zone)} time)`;
  const status = document.createElement("p");
  status.dataset.testid = "status";
  status.textContent = STATUS_TEXT[booking.status] ?? booking.status;
  li.append(what, status);
  const future = Date.parse(booking.startTime) > Date.now();
  if (future && (booking.status === "confirmed" || booking.status === "pending")) {
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.dataset.testid = "cancel";
    cancel.textContent = "Cancel booking";
    cancel.addEventListener("click", () => {
      cancel.hidden = true;
      const confirm = document.createElement("button");
      confirm.type = "button";
      confirm.dataset.testid = "cancel-confirm";
      confirm.textContent = "Yes, cancel it";
      confirm.addEventListener("click", async () => {
        confirm.disabled = true;
        try {
          await bookla.bookings.cancel(booking.id);
        } catch (err) {
          showError(err);
        }
        // Draw the booking again from the API, never from guesswork.
        await showBookings();
      });
      li.append(confirm);
      confirm.focus();
    });
    li.append(cancel);
  }
  return li;
}

/** Every booking of the customer: the list comes latest start first, at most 100 a page, and only the
 * first page's `total` can be trusted, so read on until a page holds fewer than 100. */
async function allBookings() {
  const all = [];
  for (let offset = 0; ; offset += 100) {
    const page = await bookla.bookings.list({ limit: 100, offset });
    all.push(...page.bookings);
    if (page.bookings.length < 100) return all;
  }
}

async function showBookings() {
  $("email-step").hidden = true;
  $("signed-in").hidden = false;
  $("title").textContent = "My bookings";
  try {
    const [profile, list, services] = await Promise.all([bookla.account.profile(), allBookings(), bookla.services.list()]);
    $("who").textContent = `Signed in as ${profile.email}`;
    const byId = new Map(services.map((s) => [s.id, s]));
    const upcoming = (b) => Date.parse(b.startTime) > Date.now();
    const sorted = [...list].sort((a, b) => Number(upcoming(b)) - Number(upcoming(a)) || a.startTime.localeCompare(b.startTime));
    $("bookings").replaceChildren(...sorted.map((b) => row(b, byId.get(b.serviceID))));
    $("loading").textContent = sorted.length ? "" : "You have no bookings yet.";
  } catch (err) {
    if (err instanceof BooklaError && err.status === 401) return signedOut();
    showError(err);
  }
}

if (await bookla.auth.isSignedIn()) showBookings();
else signedOut();
