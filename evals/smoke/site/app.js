// The booking page of the hand-written smoke-test site: service → the type's choices → day →
// time (the stay, for `days`) → details and code → book → done, or the payment page.
import config from "./config.js";
import { BooklaError, createBooklaClient, dayRangeInZone, formatInZone, formatMoney, parseDuration } from "./bookla-client.js";
import { STATUS_TEXT, zoneCity } from "./status-text.js";

const bookla = createBooklaClient(config);
const $ = (id) => document.getElementById(id);
const DAY = 86_400_000;
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
let state = {};

function showError(err, text) {
  const box = $("error");
  if (text) box.textContent = text;
  else if (err instanceof BooklaError && err.status === 409) box.textContent = "Sorry, that time was just taken. Please choose another.";
  else if (err instanceof BooklaError && err.status === 0) box.textContent = "Can't reach the booking service. Check your connection.";
  else box.textContent = "Something went wrong. Please try again.";
  box.hidden = false;
  if (err) console.error(err);
}

const clearError = () => ($("error").hidden = true);
const hide = (...ids) => ids.forEach((id) => ($(id).hidden = true));

function show(stepId, focus = true) {
  const section = $(stepId);
  section.hidden = false;
  if (focus) section.querySelector("h2").focus();
}

function choice(label, testId, onPick, ariaLabel) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.dataset.testid = testId;
  if (ariaLabel) button.setAttribute("aria-label", ariaLabel);
  button.setAttribute("aria-pressed", "false");
  button.addEventListener("click", () => {
    for (const other of button.parentElement.children) other.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-pressed", "true");
    onPick();
  });
  return button;
}

/** A labelled number field; a change fetches the days again, since they depend on it. */
function numberField(label, testId, value, min, onChange) {
  const wrap = document.createElement("label");
  const input = document.createElement("input");
  Object.assign(input, { type: "number", min: String(min), value: String(value), required: true });
  input.dataset.testid = testId;
  input.addEventListener("change", () => {
    onChange(Math.max(min, Math.floor(Number(input.value) || 0)));
    loadDates(false);
  });
  wrap.append(`${label} `, input);
  return wrap;
}

const minutesOf = (duration) => parseDuration(duration).totalSeconds / 60;
const isoMinutes = (min) => `PT${Math.floor(min / 60) ? `${Math.floor(min / 60)}H` : ""}${min % 60 ? `${min % 60}M` : ""}`;
const lengthLabel = (min) => [Math.floor(min / 60) && `${Math.floor(min / 60)} h`, min % 60 && `${min % 60} min`].filter(Boolean).join(" ");
const localDay = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: state.timeZone }).format(new Date(ms));
const nonZero = (tickets) => Object.fromEntries(Object.entries(tickets).filter(([, q]) => q > 0));
const money = (amount) => formatMoney(amount, state.service.settings?.currency);

async function loadServices() {
  try {
    const services = await bookla.services.list();
    const usable = config.serviceId ? services.filter((s) => s.id === config.serviceId) : services;
    $("services-loading").hidden = true;
    if (!usable.length) {
      $("services").textContent = "No services can be booked online right now.";
      return;
    }
    for (const service of usable) $("services").append(choice(service.name, "service", () => pickService(service)));
  } catch (err) {
    $("services-loading").hidden = true;
    showError(err);
  }
}

/** The type's choices before the times (ux-rules.md, "What each service type needs"). */
function pickService(service) {
  clearError();
  const settings = service.settings ?? {};
  state = { service, timeZone: service.timeZone || "UTC", spots: 1, nights: 1, tickets: {} };
  const box = $("choices");
  box.replaceChildren();
  if (service.type === "flexible") {
    const first = minutesOf(settings.duration || "PT1H");
    const step = minutesOf(settings.timeInterval || settings.duration || "PT1H");
    const lengths = [first, first + step, first + 2 * step];
    state.duration = isoMinutes(first);
    for (const min of lengths) {
      const button = choice(lengthLabel(min), "duration", () => {
        state.duration = isoMinutes(min);
        loadDates(false);
      });
      if (min === first) button.setAttribute("aria-pressed", "true");
      box.append(button);
    }
  } else if (service.type === "group") {
    box.append(numberField("Places", "spots", 1, 1, (n) => (state.spots = n)));
  } else if (service.type === "ticket") {
    service.tickets.forEach((ticket, i) => {
      state.tickets[ticket.id] = i === 0 ? 1 : 0;
      box.append(numberField(ticket.name, "ticket", state.tickets[ticket.id], 0, (n) => (state.tickets[ticket.id] = n)));
    });
  } else if (service.type === "days") {
    box.append(numberField("Nights", "nights", 1, 1, (n) => (state.nights = n)));
  }
  $("step-choices").hidden = !box.children.length;
  loadDates(true);
}

/** What the times and dates requests need for the type. */
function extras() {
  const { type } = state.service;
  if (type === "flexible") return { duration: state.duration };
  if (type === "group") return { spots: state.spots };
  if (type === "ticket") return { tickets: nonZero(state.tickets) };
  return {};
}

async function loadDates(focus) {
  clearError();
  Object.assign(state, { day: null, slot: null, code: null, codePrice: null });
  hide("step-time", "step-details", "step-done");
  $("dates").replaceChildren("Loading days…");
  show("step-date", focus);
  const now = Date.now();
  try {
    const answer = await bookla.services.dates(state.service.id, { from: iso(now), to: iso(now + 30 * DAY), ...extras() });
    const listed = [...new Set(Object.values(answer.dates ?? {}).flat())].sort();
    $("dates").replaceChildren();
    // For `days`, the dates answer is only a hint (UTC days): offer every day from tomorrow.
    const days = state.service.type === "days" ? Array.from({ length: 30 }, (_, i) => localDay(now + (i + 1) * DAY)) : listed;
    if (!days.length) return void ($("dates").textContent = "No free days in the next 30 days.");
    for (const day of days) {
      const label = formatInZone(`${day}T12:00:00Z`, "UTC", undefined, { weekday: "short", day: "numeric", month: "short" });
      $("dates").append(choice(label, "date", () => (state.service.type === "days" ? checkStay(day) : pickDay(day))));
    }
  } catch (err) {
    $("dates").replaceChildren();
    if (err instanceof BooklaError && err.status === 409) return showError(err, "This choice isn't available. Please choose another.");
    showError(err);
  }
}

function listSlots(answer, label) {
  const slots = Object.entries(answer.times ?? {})
    .flatMap(([resourceId, list]) => list.map((slot) => ({ resourceId, slot })))
    .sort((a, b) => a.slot.startTime.localeCompare(b.slot.startTime));
  $("times").replaceChildren();
  if (!slots.length) return void ($("times").textContent = "Nothing free. Please choose another day.");
  for (const { resourceId, slot } of slots) {
    const text = label(slot);
    $("times").append(choice(text, "time", () => pickTime(resourceId, slot), text));
  }
  $("live").textContent = `${slots.length} options`;
}

async function fetchTimes(request, label) {
  $("times").replaceChildren("Loading…");
  show("step-time");
  $("time-zone-note").textContent = `Times are shown in ${zoneCity(state.timeZone)} time.`;
  try {
    listSlots(await bookla.services.times(state.service.id, request), label);
  } catch (err) {
    $("times").replaceChildren();
    // Some empty windows answer 404 instead of an empty map.
    if (err instanceof BooklaError && err.status === 404) return void ($("times").textContent = "Nothing free. Please choose another day.");
    showError(err);
  }
}

function pickDay(day) {
  clearError();
  state.day = day;
  hide("step-details");
  const at = (slot) => formatInZone(slot.startTime, state.timeZone, undefined, { hour: "2-digit", minute: "2-digit" });
  const left = (slot) => (slot.spotsAvailable === undefined ? "" : `, ${slot.spotsAvailable} places left`);
  return fetchTimes({ ...dayRangeInZone(day, state.timeZone), ...extras() }, (slot) => `${at(slot)}${slot.price ? `, ${money(slot.price.amount)}` : ""}${left(slot)}`);
}

/** A stay is checked as one window: from the check-in day's start, nights × 24 hours. */
function checkStay(day) {
  clearError();
  state.day = day;
  hide("step-details");
  const from = dayRangeInZone(day, state.timeZone).from;
  const nights = state.nights;
  const label = (slot) => `Check-in ${day}, ${nights} night${nights > 1 ? "s" : ""}${slot.price ? `, ${money(slot.price.amount)}` : ""}`;
  return fetchTimes({ from, to: iso(Date.parse(from) + nights * DAY) }, label);
}

function pickTime(resourceId, slot) {
  clearError();
  Object.assign(state, { resourceId, slot, code: null, codePrice: null });
  // The places can't go above what the chosen time has left.
  const spots = document.querySelector('[data-testid="spots"]');
  if (spots && slot.spotsAvailable !== undefined) spots.max = String(slot.spotsAvailable);
  $("summary").textContent = `${state.service.name}, ${formatInZone(slot.startTime, state.timeZone)}`;
  $("code").value = "";
  $("code-error").hidden = true;
  renderPrice();
  show("step-details");
}

function renderPrice() {
  const amount = state.slot.price?.amount;
  $("price-line").hidden = amount === undefined;
  if (amount === undefined) return;
  $("price").textContent = money(state.codePrice ?? amount);
  $("price-before").textContent = state.codePrice !== null && state.codePrice < amount ? money(amount) : "";
}

/** The booking the customer is about to make, as the API takes it. */
function bookingRequest() {
  const { service, slot, resourceId } = state;
  const base = { serviceID: service.id, resourceID: resourceId, startTime: slot.startTime };
  if (service.type === "days") return { ...base, spots: 1, duration: `P${state.nights}D` };
  if (service.type === "flexible") return { ...base, spots: 1, duration: state.duration };
  if (service.type === "group") return { ...base, spots: state.spots };
  if (service.type === "ticket") {
    const tickets = nonZero(state.tickets);
    return { ...base, tickets, spots: Object.values(tickets).reduce((a, b) => a + b, 0) };
  }
  return { ...base, spots: 1 };
}

$("code-apply").addEventListener("click", async () => {
  const code = $("code").value.trim();
  $("code-error").hidden = true;
  Object.assign(state, { code: null, codePrice: null });
  if (!code) return renderPrice();
  try {
    const check = await bookla.codes.validate(code, bookingRequest());
    if (check.canApply) Object.assign(state, { code, codePrice: check.price });
    else $("code-error").hidden = false;
    $("live").textContent = check.canApply ? "Code applied" : "This code can't be used for this booking";
  } catch (err) {
    showError(err);
  }
  renderPrice();
});

$("details").addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();
  const form = new FormData(event.currentTarget);
  const email = String(form.get("email") ?? "").trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    showError(null, "Enter a valid email address.");
    $("email").focus();
    return;
  }
  const button = event.currentTarget.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const booking = await bookla.bookings.create({
      ...bookingRequest(),
      ...(state.code ? { code: state.code } : {}),
      client: {
        email,
        firstName: String(form.get("firstName") ?? "").trim() || undefined,
        lastName: String(form.get("lastName") ?? "").trim() || undefined,
      },
    });
    if (booking.paymentURL) {
      // The return page reads these; the token stays out of the URL and out of localStorage.
      sessionStorage.setItem("bookla-booking", JSON.stringify({ id: booking.id, accessToken: booking.accessToken, paymentURL: booking.paymentURL }));
      window.location.assign(booking.paymentURL);
      return;
    }
    $("status").textContent = STATUS_TEXT[booking.status] ?? booking.status;
    const when = (t) => formatInZone(t, state.timeZone);
    $("when").textContent =
      state.service.type === "days"
        ? `${state.service.name}: check-in ${when(booking.startTime)}, check-out ${when(booking.endTime)} (${zoneCity(state.timeZone)} time)`
        : `${state.service.name}, ${when(booking.startTime)} (${zoneCity(state.timeZone)} time)`;
    $("paid").textContent = booking.price !== undefined && booking.currency ? `Price: ${formatMoney(booking.price, booking.currency)}` : "";
    $("manage-link").href = `./manage.html#${encodeURIComponent(booking.accessToken)}`;
    hide("step-service", "step-choices", "step-date", "step-time", "step-details");
    show("step-done");
  } catch (err) {
    // A taken time: reload the choices' times first (that clears old messages), then say why.
    if (err instanceof BooklaError && err.status === 409) await (state.service.type === "days" ? checkStay(state.day) : pickDay(state.day));
    showError(err);
  } finally {
    button.disabled = false;
  }
});

loadServices();
