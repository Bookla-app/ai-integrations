// The booking page of the hand-written smoke-test site: service → day → time → details → done.
import config from "./config.js";
import { BooklaError, createBooklaClient, dayRangeInZone, formatInZone, formatMoney } from "./bookla-client.js";

const bookla = createBooklaClient(config);
const $ = (id) => document.getElementById(id);
const state = { service: null, day: null, resourceId: null, slot: null, timeZone: "UTC" };

const STATUS_TEXT = {
  pending: "Awaiting confirmation",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  finished: "Completed",
  rejected: "Declined",
  no_show: "Missed",
  failed: "Payment not completed",
};

function showError(err) {
  const box = $("error");
  if (err instanceof BooklaError && err.status === 409) {
    box.textContent = "Sorry, that time was just taken. Please choose another.";
  } else if (err instanceof BooklaError && err.status === 0) {
    box.textContent = "Can't reach the booking service. Check your connection.";
  } else {
    box.textContent = "Something went wrong. Please try again.";
  }
  box.hidden = false;
  console.error(err);
}

function clearError() {
  $("error").hidden = true;
}

function show(stepId) {
  const section = $(stepId);
  section.hidden = false;
  section.querySelector("h2").focus();
}

function choice(label, testId, onPick, ariaLabel) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.dataset.testid = testId;
  if (ariaLabel) button.setAttribute("aria-label", ariaLabel);
  button.addEventListener("click", () => {
    for (const other of button.parentElement.children) other.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-pressed", "true");
    onPick();
  });
  button.setAttribute("aria-pressed", "false");
  return button;
}

async function loadServices() {
  try {
    const services = await bookla.services.list();
    // The configured service, or fixed services with the instant policy: no payment and no
    // waiting for the business (the same rule as smokeService in smoke-env.mjs).
    const usable = services.filter((s) =>
      config.serviceId ? s.id === config.serviceId : s.type === "fixed" && s.settings?.bookingPolicy === "instant",
    );
    $("services-loading").hidden = true;
    if (!usable.length) {
      $("services").textContent = "No services can be booked online right now.";
      return;
    }
    for (const service of usable) {
      $("services").append(choice(service.name, "service", () => pickService(service)));
    }
  } catch (err) {
    $("services-loading").hidden = true;
    showError(err);
  }
}

async function pickService(service) {
  clearError();
  state.service = service;
  state.timeZone = service.timeZone || "UTC";
  for (const id of ["step-time", "step-details", "step-done"]) $(id).hidden = true;
  $("dates").replaceChildren("Loading days…");
  show("step-date");
  try {
    const from = new Date();
    const to = new Date(from.getTime() + 30 * 86400_000);
    const answer = await bookla.services.dates(service.id, {
      from: from.toISOString().replace(/\.\d{3}Z$/, "Z"),
      to: to.toISOString().replace(/\.\d{3}Z$/, "Z"),
    });
    const days = [...new Set(Object.values(answer.dates ?? {}).flat())].sort();
    $("dates").replaceChildren();
    if (!days.length) {
      $("dates").textContent = "No free days in the next 30 days.";
      return;
    }
    for (const day of days) {
      const label = formatInZone(`${day}T12:00:00Z`, "UTC", undefined, { weekday: "short", day: "numeric", month: "short" });
      $("dates").append(choice(label, "date", () => pickDay(day)));
    }
  } catch (err) {
    $("dates").replaceChildren();
    showError(err);
  }
}

async function pickDay(day) {
  clearError();
  state.day = day;
  $("step-details").hidden = true;
  $("times").replaceChildren("Loading times…");
  show("step-time");
  $("time-zone-note").textContent = `Times are shown in ${state.timeZone} time.`;
  try {
    const answer = await bookla.services.times(state.service.id, dayRangeInZone(day, state.timeZone));
    const slots = Object.entries(answer.times ?? {})
      .flatMap(([resourceId, list]) => list.map((slot) => ({ resourceId, slot })))
      .sort((a, b) => a.slot.startTime.localeCompare(b.slot.startTime));
    $("times").replaceChildren();
    if (!slots.length) {
      $("times").textContent = "No free times on this day.";
      return;
    }
    for (const { resourceId, slot } of slots) {
      const time = formatInZone(slot.startTime, state.timeZone, undefined, { hour: "2-digit", minute: "2-digit" });
      const price = slot.price ? formatMoney(slot.price.amount, slot.price.currency) : "";
      $("times").append(
        choice(`${time} ${price}`.trim(), "time", () => pickTime(resourceId, slot), `${time}, ${price}`),
      );
    }
    $("live").textContent = `${slots.length} free times`;
  } catch (err) {
    $("times").replaceChildren();
    // Some empty windows answer 404 instead of an empty map.
    if (err instanceof BooklaError && err.status === 404) {
      $("times").textContent = "No free times on this day.";
      return;
    }
    showError(err);
  }
}

function pickTime(resourceId, slot) {
  clearError();
  state.resourceId = resourceId;
  state.slot = slot;
  const when = formatInZone(slot.startTime, state.timeZone);
  $("summary").textContent = `${state.service.name}, ${when}`;
  show("step-details");
}

$("details").addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();
  const form = new FormData(event.currentTarget);
  const email = String(form.get("email") ?? "").trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    $("error").textContent = "Enter a valid email address.";
    $("error").hidden = false;
    $("email").focus();
    return;
  }
  const button = event.currentTarget.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const booking = await bookla.bookings.create({
      serviceID: state.service.id,
      resourceID: state.resourceId,
      startTime: state.slot.startTime,
      spots: 1,
      client: {
        email,
        firstName: String(form.get("firstName") ?? "").trim() || undefined,
        lastName: String(form.get("lastName") ?? "").trim() || undefined,
      },
    });
    if (booking.paymentURL) {
      window.location.assign(booking.paymentURL);
      return;
    }
    $("status").textContent = STATUS_TEXT[booking.status] ?? booking.status;
    $("when").textContent = `${state.service.name}, ${formatInZone(booking.startTime, state.timeZone)}`;
    $("manage-link").href = `./manage.html#${encodeURIComponent(booking.accessToken)}`;
    for (const id of ["step-service", "step-date", "step-time", "step-details"]) $(id).hidden = true;
    show("step-done");
  } catch (err) {
    // A taken time: reload the day's times first (that clears old messages), then say why.
    if (err instanceof BooklaError && err.status === 409) await pickDay(state.day);
    showError(err);
  } finally {
    button.disabled = false;
  }
});

loadServices();
