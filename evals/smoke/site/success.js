// The payment return page: reads the booking kept before the redirect, fetches its real status
// (the URL alone proves nothing), and waits while the payment is still being confirmed.
import config from "./config.js";
import { createBooklaClient, formatInZone } from "./bookla-client.js";
import { STATUS_TEXT, zoneCity } from "./status-text.js";

const bookla = createBooklaClient(config);
const $ = (id) => document.getElementById(id);
const result = new URLSearchParams(location.search).get("result") ?? "success";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function finish(title, message) {
  $("title").textContent = title;
  $("message").textContent = message;
  $("done").hidden = false;
  $("title").focus();
}

async function check() {
  let stored = null;
  try {
    stored = JSON.parse(sessionStorage.getItem("bookla-booking") ?? "null");
  } catch {
    stored = null;
  }
  if (!stored?.accessToken) {
    $("title").textContent = "We couldn't find your booking in this browser";
    $("error").textContent = "If you paid, you'll get a confirmation email.";
    $("error").hidden = false;
    return;
  }
  let booking;
  try {
    // Right after payment the booking can be pending for a few seconds: check for up to 30 seconds.
    // A failed or cancelled return checks once: the payment may have gone through after all.
    const checks = result === "success" ? 15 : 1;
    for (let i = 0; i < checks; i++) {
      booking = await bookla.guestBooking.get(stored.accessToken);
      if (booking.status !== "pending" || i === checks - 1) break;
      await sleep(2000);
    }
  } catch {
    $("title").textContent = "We couldn't check your booking";
    $("error").textContent = "If you paid, you'll get a confirmation email.";
    $("error").hidden = false;
    return;
  }
  // Keep the stored booking while it is still pending, so a reload checks again.
  if (booking.status !== "pending") sessionStorage.removeItem("bookla-booking");
  const zone = booking.service?.timeZone || "UTC";
  $("status").textContent = STATUS_TEXT[booking.status] ?? booking.status;
  $("when").textContent = `${booking.service?.name ?? ""}, ${formatInZone(booking.startTime, zone)} (${zoneCity(zone)} time)`;
  $("manage-link").href = `./manage.html#${encodeURIComponent(stored.accessToken)}`;
  $("manage-link").hidden = false;
  // Not paid yet: the same payment link usually works until the booking's (fetched) deadline.
  const payable = booking.status === "pending" && stored.paymentURL && Date.parse(booking.paymentExpiresAt ?? "") > Date.now();
  if (booking.status === "confirmed") finish("Thank you! Your booking is confirmed", "");
  else if (result !== "success" && booking.status === "pending") {
    finish(result === "cancelled" ? "Payment cancelled" : "The payment didn't go through", payable ? "Your booking is not complete yet." : "Your booking is not complete. Book again to try once more.");
    if (payable) {
      $("try-again").href = stored.paymentURL;
      $("try-again").hidden = false;
    }
  } else if (booking.status === "pending") finish("We're processing your payment", "You'll get a confirmation email shortly.");
  else finish("Your booking time was released", "The payment arrived too late. If you were charged, you'll be refunded.");
}

check();
