// Words shared by the booking, return and manage pages.

// What each booking status is called on a customer's screen (bookings.md, "Statuses").
export const STATUS_TEXT = {
  pending: "Awaiting confirmation",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  finished: "Completed",
  rejected: "Declined",
  no_show: "Missed",
  failed: "Payment not completed",
};

/** The zone named by its city, as customers say it: "Europe/Riga" is "Riga" (ux-rules.md). */
export const zoneCity = (timeZone) => timeZone.split("/").pop().replaceAll("_", " ");
