// The guest manage page: reads the access token from the URL fragment (so it never reaches a
// server log or a Referer), shows the booking, and cancels it.
import config from "./config.js";
import { BooklaError, createBooklaClient, formatInZone, formatMoney } from "./bookla-client.js";

const bookla = createBooklaClient(config);
const $ = (id) => document.getElementById(id);
const token = decodeURIComponent(location.hash.slice(1));

const STATUS_TEXT = {
  pending: "Awaiting confirmation",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  finished: "Completed",
  rejected: "Declined",
  no_show: "Missed",
  failed: "Payment not completed",
};

function fail(text) {
  $("loading").hidden = true;
  $("error").textContent = text;
  $("error").hidden = false;
}

async function load() {
  if (!token) return fail("This link is not valid. Check the link in your confirmation email.");
  try {
    const booking = await bookla.guestBooking.get(token);
    const zone = booking.service?.timeZone || "UTC";
    $("loading").hidden = true;
    $("booking").hidden = false;
    $("status").textContent = STATUS_TEXT[booking.status] ?? booking.status;
    $("what").textContent = [booking.service?.name, booking.resource?.name && `with ${booking.resource.name}`]
      .filter(Boolean)
      .join(" ");
    $("when").textContent = formatInZone(booking.startTime, zone);
    // The cancel call works for any future confirmed or pending booking. cancellationAllowed is
    // not a permission: it is false whenever the business has no Booking Rules plugin, and then
    // only means "no refund".
    const future = Date.parse(booking.startTime) > Date.now();
    $("cancel").hidden = !(future && ["confirmed", "pending"].includes(booking.status));
    $("confirm").hidden = true;
    const paidOnline = booking.bookingPolicy === "prepayment" && (booking.price ?? 0) > 0;
    const percent = booking.cancellationAllowed ? (booking.cancellationRefundPercentage ?? 0) : 0;
    const refund = Math.round(((booking.price ?? 0) * percent) / 100);
    $("confirm-text").textContent = !paidOnline
      ? "Cancel this booking? This can't be undone."
      : refund > 0
        ? `Cancel this booking? You'll get ${formatMoney(refund, booking.currency)} back (${percent}%).`
        : "Cancel this booking? You won't get a refund.";
  } catch (err) {
    if (err instanceof BooklaError && err.status === 500) return fail("This link is not valid. Check the link in your confirmation email.");
    fail("We couldn't load your booking. Please try again.");
  }
}

$("cancel").addEventListener("click", () => {
  $("confirm").hidden = false;
  $("cancel-confirm").focus();
});
$("cancel-keep").addEventListener("click", () => {
  $("confirm").hidden = true;
  $("cancel").focus();
});
$("cancel-confirm").addEventListener("click", async (event) => {
  const button = event.currentTarget; // currentTarget is null once the handler awaits
  button.disabled = true;
  try {
    await bookla.guestBooking.cancel(token, { cancellationReason: "Cancelled on the manage page" });
  } catch (err) {
    if (!(err instanceof BooklaError && err.status === 409)) {
      $("error").textContent = "We couldn't cancel your booking. Please contact the business.";
      $("error").hidden = false;
    }
  } finally {
    button.disabled = false;
    await load();
  }
});

load();
