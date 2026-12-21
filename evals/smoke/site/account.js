// The client area: sign-in with the emailed code (client-login.md, "The form"), the customer's
// bookings with service names looked up from the services list, and for each future booking its
// manage view (client-area.md, "One booking"): Cancel with what comes back, and Reschedule when the
// business's rules allow it. Then payments, refunds of cancelled paid bookings, and sign-out.
import config from "./config.js";
import { BooklaError, createBooklaClient, dayRangeInZone, formatInZone, formatMoney } from "./bookla-client.js";
import { cancelConfirmText } from "./cancel-text.js";
import { STATUS_TEXT, zoneCity } from "./status-text.js";

const KEY = "bookla.tokens";
const bookla = createBooklaClient({
  ...config,
  getTokens: () => JSON.parse(localStorage.getItem(KEY) ?? "null"),
  setTokens: (tokens) => (tokens ? localStorage.setItem(KEY, JSON.stringify(tokens)) : localStorage.removeItem(KEY)),
});
const $ = (id) => document.getElementById(id);
let email = "";

function showError(err, box = $("error")) {
  if (err instanceof BooklaError && err.status === 429) box.textContent = `Too many attempts. Try again in ${err.retryAfter ?? 60} seconds.`;
  else if (err instanceof BooklaError && err.code === "invalid_code") box.textContent = "That code is not right or has expired.";
  else if (err instanceof BooklaError && err.code === "invalid_code_format") box.textContent = "The code is 6 digits.";
  else if (err instanceof BooklaError && err.code === "invalid_email") box.textContent = "Enter a valid email address.";
  else if (err instanceof BooklaError && err.code === "plugin_not_enabled") box.textContent = "Signing in isn't available for this business.";
  else box.textContent = "Something went wrong. Please try again.";
  box.hidden = false;
}

/** Keeps a button disabled for some seconds, counting down in its label. */
const waits = new Map();
function waitOn(target, seconds, label) {
  clearInterval(waits.get(target));
  let left = Math.max(0, Math.ceil(seconds));
  const tick = () => {
    target.disabled = left > 0;
    target.textContent = left > 0 ? `${label} (${left} s)` : label;
    if (left-- <= 0) clearInterval(waits.get(target));
  };
  tick();
  waits.set(target, setInterval(tick, 1000));
}
const sendButton = () => $("email-step").querySelector('[data-testid="send-code"]');
/** A 429: wait the seconds Bookla asks for, with every button that would send again disabled. */
function tooMany(err) {
  const seconds = err.retryAfter ?? 60;
  waitOn(sendButton(), seconds, "Send code");
  waitOn($("resend-code"), seconds, "Send a new code");
}

function signedOut() {
  $("signed-in").hidden = true;
  $("code-step").hidden = true;
  $("email-step").hidden = false;
  $("title").textContent = "Sign in to see your bookings";
}

async function sendCode() {
  const answer = await bookla.auth.requestCode(email);
  $("email-step").hidden = true;
  $("code-step").hidden = false;
  $("sent-to").textContent = `We sent a code to ${email}.`;
  $("sign-in-code").value = "";
  $("sign-in-code").focus();
  waitOn($("resend-code"), answer.resendAfter ?? 60, "Send a new code");
}

$("email-step").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("sign-in-error").hidden = true;
  email = $("sign-in-email").value.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return showError(new BooklaError(400, "invalid_email", ""), $("sign-in-error"));
  sendButton().disabled = true;
  try {
    await sendCode();
    sendButton().disabled = false;
  } catch (err) {
    sendButton().disabled = false;
    showError(err, $("sign-in-error"));
    if (err instanceof BooklaError && err.status === 429) tooMany(err);
  }
});

$("resend-code").addEventListener("click", async () => {
  $("sign-in-error").hidden = true;
  $("resend-code").disabled = true;
  try {
    await sendCode();
  } catch (err) {
    showError(err, $("sign-in-error"));
    if (err instanceof BooklaError && err.status === 429) tooMany(err);
    else $("resend-code").disabled = false;
  }
});

$("code-step").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("sign-in-error").hidden = true;
  const verify = $("code-step").querySelector('[data-testid="verify-code"]');
  verify.disabled = true;
  try {
    await bookla.auth.verifyCode({ email, code: $("sign-in-code").value.trim() });
    $("code-step").hidden = true;
    await showBookings();
    verify.disabled = false;
  } catch (err) {
    showError(err, $("sign-in-error"));
    // A 429 keeps Sign in disabled for the seconds Bookla asks for, like the other send buttons.
    if (err instanceof BooklaError && err.status === 429) {
      tooMany(err);
      waitOn(verify, err.retryAfter ?? 60, "Sign in");
    } else verify.disabled = false;
    $("sign-in-code").value = "";
    $("sign-in-code").focus();
  }
});
$("other-email").addEventListener("click", signedOut);

$("sign-out").addEventListener("click", async () => {
  await bookla.auth.signOut();
  location.href = "./";
});

const element = (tag, text, testid) => {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (testid) el.dataset.testid = testid;
  return el;
};
const button = (text, testid) => {
  const b = element("button", text, testid);
  b.type = "button";
  return b;
};

/** What a cancel gives back, from the booking's manage view only. Without one, money is not named. */
function cancelQuestion(booking, view) {
  if (view) return cancelConfirmText(view, formatMoney);
  const paid = booking.status === "confirmed" && booking.bookingPolicy === "prepayment" && (booking.price ?? 0) > 0;
  return paid ? "Cancel this booking? Any refund follows the business's cancellation rules." : "Cancel this booking? This can't be undone.";
}

/** The reschedule picker: free days, then a day's free times, then the move. */
function reschedulePicker(li, booking, view) {
  const zone = view.service?.timeZone || "UTC";
  const days = element("div");
  const times = element("div");
  days.className = times.className = "choices";
  const problem = element("p");
  problem.setAttribute("role", "alert");
  const confirm = button("Move my booking", "reschedule-confirm");
  confirm.hidden = true;
  li.append(element("p", `Current time: ${formatInZone(booking.startTime, zone)} (${zoneCity(zone)} time)`), days, times, problem, confirm);
  let day = "";
  let picked = "";
  const timesOf = async (d) => {
    const answer = await bookla.guestBooking.times(booking.accessToken, dayRangeInZone(d, zone)).catch((err) => {
      if (err instanceof BooklaError && err.status === 404) return { times: {} };
      throw err;
    });
    return (answer.times[booking.resourceID] ?? []).filter((t) => t.startTime !== booking.startTime);
  };
  const showDay = async (d) => {
    day = d;
    picked = "";
    confirm.hidden = true;
    problem.textContent = "";
    const free = await timesOf(d).catch(() => []);
    times.replaceChildren(
      ...free.map((t) => {
        const choice = button(`${formatInZone(t.startTime, zone)} (${zoneCity(zone)} time)`, "time");
        choice.addEventListener("click", () => {
          picked = t.startTime;
          for (const other of times.children) other.setAttribute("aria-pressed", String(other === choice));
          confirm.hidden = false;
        });
        return choice;
      }),
    );
    if (!free.length) problem.textContent = "No free times that day.";
  };
  const from = new Date();
  bookla.guestBooking
    .dates(booking.accessToken, { from: from.toISOString(), to: new Date(from.getTime() + 90 * 86_400_000).toISOString() })
    .then((answer) => {
      const list = answer.dates[booking.resourceID] ?? [];
      if (!list.length) problem.textContent = "No free times to move to.";
      days.replaceChildren(
        ...list.map((d) => {
          const choice = button(d, "date");
          choice.addEventListener("click", () => showDay(d));
          return choice;
        }),
      );
    })
    .catch(() => (problem.textContent = "Couldn't load the free times."));
  // A time that was taken: draw the day's free times again, with nothing chosen.
  const taken = async () => {
    await showDay(day);
    problem.textContent = "That time was just taken. Choose another.";
  };
  confirm.addEventListener("click", async () => {
    confirm.disabled = true;
    problem.textContent = "";
    try {
      // The move does not check that the time is free: check it is still offered, right before.
      if (!(await timesOf(day)).some((t) => t.startTime === picked)) {
        await taken();
        return;
      }
      await bookla.bookings.reschedule(booking.id, { startTime: picked });
      await showBookings();
    } catch (err) {
      if (err instanceof BooklaError && err.status === 403) problem.textContent = "Changes are no longer possible online. You can still cancel.";
      else if (err instanceof BooklaError && err.status === 409) await taken();
      else showError(err);
    } finally {
      confirm.disabled = false;
    }
  });
}

function row(booking, service, view, refund) {
  const zone = service?.timeZone || "UTC";
  const li = element("li", "", "my-booking");
  li.dataset.bookingId = booking.id;
  li.append(
    element("p", `${service?.name ?? "Booking"}, ${formatInZone(booking.startTime, zone)} (${zoneCity(zone)} time)`),
    element("p", STATUS_TEXT[booking.status] ?? booking.status, "status"),
  );
  if (refund) {
    const money = formatMoney(refund.amount, booking.currency);
    const words = { pending: `Refund of ${money} is being processed.`, succeeded: `${money} refunded.`, failed: `The refund of ${money} failed: contact the business.` };
    li.append(element("p", words[refund.status] ?? `Refund of ${money}: ${refund.status}.`, "refund"));
  }
  const future = Date.parse(booking.startTime) > Date.now();
  if (!future || (booking.status !== "confirmed" && booking.status !== "pending")) return li;
  if (view?.reschedulingAllowed) {
    const move = button("Reschedule", "reschedule");
    move.addEventListener("click", () => {
      move.hidden = true;
      reschedulePicker(li, booking, view);
    });
    li.append(move);
  }
  const cancel = button("Cancel booking", "cancel");
  cancel.addEventListener("click", () => {
    cancel.hidden = true;
    const confirm = button("Yes, cancel it", "cancel-confirm");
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
    li.append(element("p", cancelQuestion(booking, view), "refund"), confirm);
    confirm.focus();
  });
  li.append(cancel);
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
    const [profile, list, services, payments] = await Promise.all([
      bookla.account.profile(),
      allBookings(),
      bookla.services.list(),
      bookla.account.payments().catch(() => null),
    ]);
    $("who").textContent = `Signed in as ${profile.email}`;
    const byId = new Map(services.map((s) => [s.id, s]));
    const upcoming = (b) => Date.parse(b.startTime) > Date.now();
    const sorted = [...list].sort((a, b) => Number(upcoming(b)) - Number(upcoming(a)) || a.startTime.localeCompare(b.startTime));
    // Each future booking's manage view says what the rules allow; a cancelled paid one has its refund.
    const [views, refunds] = await Promise.all([
      Promise.all(sorted.map((b) => (upcoming(b) && b.accessToken ? bookla.guestBooking.get(b.accessToken).catch(() => null) : null))),
      Promise.all(sorted.map((b) => (b.status === "cancelled" && b.bookingPolicy === "prepayment" ? bookla.account.refund(b.id).catch(() => null) : null))),
    ]);
    $("bookings").replaceChildren(...sorted.map((b, i) => row(b, byId.get(b.serviceID), views[i], refunds[i])));
    $("loading").textContent = sorted.length ? "" : "You have no bookings yet.";
    const zone = services[0]?.timeZone || "UTC";
    const paid = payments?.transactions ?? [];
    $("payments").replaceChildren(
      ...(paid.length ? paid : [null]).map((t) =>
        element("li", t ? `${t.purchaseName}: ${formatMoney(t.amount, t.currency)}, ${formatInZone(t.createdAt, zone)}` : payments ? "No payments yet." : "Couldn't load your payments."),
      ),
    );
  } catch (err) {
    if (err instanceof BooklaError && err.status === 401) return signedOut();
    showError(err);
  }
}

if (await bookla.auth.isSignedIn()) showBookings();
else signedOut();
