// The question the guest manage page asks before cancelling: what comes back, if anything.
//
// The business's Booking Rules plugin decides the refund: with cancellationAllowed true,
// cancellationRefundPercentage (0 to 100) of the price comes back; with false (or no plugin),
// nothing does, and the cancel still works. Money is mentioned only when the booking was paid
// online: a confirmed prepayment booking with a price above 0 (a pending one is not paid yet). Bookla rounds the refund down to a whole
// hundredth of the currency unit, so the page does too.

/**
 * @param {{ status?: string, bookingPolicy?: string, price?: number, currency?: string, cancellationAllowed?: boolean, cancellationRefundPercentage?: number }} booking
 * @param {(amount: number, currency: string | undefined) => string} formatMoney
 * @returns {string}
 */
export function cancelConfirmText(booking, formatMoney) {
  const price = booking.price ?? 0;
  if (booking.status !== "confirmed" || booking.bookingPolicy !== "prepayment" || price <= 0) return "Cancel this booking? This can't be undone.";
  const percent = booking.cancellationAllowed ? (booking.cancellationRefundPercentage ?? 0) : 0;
  const refund = Math.floor((price * percent) / 100);
  return refund > 0
    ? `Cancel this booking? You'll get ${formatMoney(refund, booking.currency)} back (${percent}%).`
    : "Cancel this booking? You won't get a refund.";
}
