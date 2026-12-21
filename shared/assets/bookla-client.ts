/*!
 * Bookla client for booking websites and apps.
 *
 * Copied from the Bookla skills: https://github.com/Bookla-app/ai-integrations
 * Version 0.1.0. To update, copy the newer file over this one.
 *
 * One file, no dependencies. It uses fetch, so it runs in browsers and in Node 18 or later.
 * It holds no key of its own: pass the website key from the site's config (for example
 * BOOKLA_API_KEY in the env file). Never put a standard or backend API key in a browser.
 */

/** The version of this file. */
export const BOOKLA_CLIENT_VERSION = "0.1.0";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** The region of the merchant's Bookla account. */
export type Region = "eu" | "us";

/** The five kinds of service. Each needs its own booking UI. */
export type ServiceType = "fixed" | "flexible" | "group" | "ticket" | "days";

/** What happens after a booking is created. */
export type BookingPolicy = "instant" | "confirmation" | "prepayment" | "deposit";

/** The state of a booking. */
export type BookingStatus = "pending" | "confirmed" | "finished" | "cancelled" | "no_show" | "rejected" | "failed";

/** Free-form key/value data. */
export type Metadata = Record<string, unknown>;

/** The signed-in customer's token pair. */
export interface BooklaTokens {
  /** Sent as `Authorization: Bearer` on the customer's routes. Valid for 24 hours. */
  accessToken: string;
  /** Used only to refresh the pair and to sign out. Valid for 30 days. */
  refreshToken: string;
  /** Seconds the access token was valid for when it was issued. */
  expiresIn?: number;
  /** When the access token expires (RFC 3339). */
  expiresAt?: string;
}

/** Options for createBooklaClient. */
export interface BooklaClientOptions {
  /** `eu` or `us`: where the merchant's Bookla account is. */
  region: Region;
  /** The website key (a client API key), read from the site's config. */
  apiKey: string;
  /** The company the site books for. */
  companyId: string;
  /** Reads the signed-in customer's tokens, for example from localStorage. Without it, tokens live in memory. */
  getTokens?: () => BooklaTokens | null | Promise<BooklaTokens | null>;
  /** Stores tokens after sign-in or refresh, and `null` after sign-out or a failed refresh. */
  setTokens?: (tokens: BooklaTokens | null) => void | Promise<void>;
  /** Replaces `https://<region>.bookla.com/api/v1`, for example with a test server. */
  baseUrl?: string;
  /** A fetch implementation, for tests or runtimes without a global fetch. */
  fetch?: typeof fetch;
}

/** Tax settings of a service. */
export interface ServiceTax {
  /** Percent, for example 21. */
  rate: number;
  /** True when prices already include the tax. */
  inclusive: boolean;
}

/** Settings of a service. Only the fields that apply to its type are present. */
export interface ServiceSettings {
  /** ISO 4217 code of the service's prices. */
  currency?: string;
  bookingPolicy?: BookingPolicy;
  /** ISO 8601 duration of a `fixed` booking, for example `PT1H`. */
  duration?: string;
  /** ISO 8601 step between start times, for example `PT30M`. */
  timeInterval?: string;
  bufferBefore?: string;
  bufferAfter?: string;
  tax?: ServiceTax;
}

/** A ticket type of a `ticket` service, for example Adult or Child. */
export interface Ticket {
  id: string;
  name: string;
}

/** A resource as listed inside a service. */
export interface ResourceSummary {
  id: string;
  companyID: string;
  name: string;
  color?: string;
  createdAt?: string;
  updatedAt?: string;
}

/** A bookable service. */
export interface Service {
  id: string;
  companyID: string;
  name: string;
  type: ServiceType;
  color?: string;
  /** The company's IANA time zone, for example `Europe/Riga`. */
  timeZone?: string;
  settings?: ServiceSettings;
  metaData?: Metadata;
  /** The resources that can perform the service. */
  resources?: ResourceSummary[];
  /** `ticket` services only. */
  tickets?: Ticket[];
  createdAt?: string;
  updatedAt?: string;
}

/** A service as listed inside a resource. */
export interface ServiceSummary {
  id: string;
  companyID: string;
  name: string;
  type: ServiceType;
  color?: string;
  settings?: ServiceSettings;
  metaData?: Metadata;
  createdAt?: string;
  updatedAt?: string;
}

/** A staff member, room or other thing that performs services. */
export interface Resource {
  id: string;
  companyID: string;
  name: string;
  color?: string;
  services?: ServiceSummary[];
  createdAt?: string;
  updatedAt?: string;
}

/** The body of the times and dates requests. */
export interface AvailabilityRequest {
  /** Start of the window (RFC 3339). */
  from: string;
  /** End of the window (RFC 3339). */
  to: string;
  /** Limit the search to these resources. Leave out to search all. */
  resourceIDs?: string[];
  /** Required for `flexible` (for example `PT2H`) and `days` (for example `P2D`). */
  duration?: string;
  /** Required for `group`: the number of places wanted. */
  spots?: number;
  /** Required for `ticket`: ticket ID to quantity. */
  tickets?: Record<string, number>;
}

/** A price. Amounts are hundredths of the currency unit for every currency (1050 = 10.50; JPY too). */
export interface Price {
  /** Hundredths of the currency unit, for every currency (JPY too): 1050 is 10.50. */
  amount: number;
  /** The price before a discount, to show crossed out when it is greater than `amount`. */
  comparedAmount?: number;
  /** Missing when the service has no currency set. */
  currency?: string;
}

/** A free start time. */
export interface TimeSlot {
  startTime: string;
  duration: string;
  /** Missing when the service has no currency set (then there is nothing to pay). */
  price?: Price;
  /** `group` and `ticket` only. */
  spotsAvailable?: number;
  totalSpots?: number;
  bookedSpots?: number;
  /** `ticket` only: ticket ID to price. */
  ticketPrices?: Record<string, Price>;
  totalSpotsPerTicket?: Record<string, number>;
  bookedSpotsPerTicket?: Record<string, number>;
}

/** Free start times, keyed by resource ID. */
export interface TimesResponse {
  times: Record<string, TimeSlot[]>;
  /** The company's IANA time zone. Show times in it. */
  timeZone: string;
}

/** Days with at least one free start time (`YYYY-MM-DD`), keyed by resource ID. */
export interface DatesResponse {
  dates: Record<string, string[]>;
  timeZone: string;
}

/** The customer of a guest booking or purchase. */
export interface GuestClient {
  email: string;
  firstName?: string;
  lastName?: string;
  /** Your own ID for the customer. */
  id?: string;
  /** An existing Bookla client. When set, the other fields are ignored. */
  booklaID?: string;
}

/** An add-on and how many. */
export interface AddonSelection {
  addonID: string;
  quantity: number;
}

/** Data for plugins, sent with a booking. */
export interface BookingPluginData {
  addons?: AddonSelection[];
}

/** The body of a booking request. */
export interface BookingRequest {
  /** Defaults to the client's company. */
  companyID?: string;
  serviceID: string;
  /** The resource key of the chosen slot in the times response. */
  resourceID: string;
  /** The chosen slot's `startTime`, unchanged. */
  startTime: string;
  /** 1 for fixed, flexible and days; the number of places for group; the total of tickets for ticket. */
  spots: number;
  /** `flexible` and `days` only. */
  duration?: string;
  /** `ticket` only: ticket ID to quantity. */
  tickets?: Record<string, number>;
  /** A promo, gift card or membership code that passed codes.validate. */
  code?: string;
  /** Guests only. Leave out when the customer is signed in. */
  client?: GuestClient;
  metaData?: Metadata;
  pluginData?: BookingPluginData;
  /** Shown by the payment provider instead of the generated description. */
  customPurchaseDescription?: string;
}

/** One ticket type on a booking. */
export interface BookingTicket {
  spots: number;
  price: number;
  comparedPrice?: number;
}

/** A booking. */
export interface Booking {
  id: string;
  companyID: string;
  serviceID: string;
  resourceID: string;
  relatedResourceIDs?: string[];
  startTime: string;
  endTime: string;
  duration: string;
  /** Final price in hundredths of the currency unit, after codes and with add-ons. */
  price: number;
  /** Missing when the service has no currency set. */
  currency?: string;
  spots: number;
  type: ServiceType;
  bookingPolicy: BookingPolicy;
  status: BookingStatus;
  metaData?: Metadata;
  createdAt?: string;
  tickets?: Record<string, BookingTicket>;
  /** Present when the customer must pay: send them there. */
  paymentURL?: string;
  /** A pending prepayment booking is released at this time unless it is paid. */
  paymentExpiresAt?: string;
  pluginData?: Metadata;
  /**
   * Lets a guest view, reschedule and cancel this booking. Treat it like a password. A signed-in
   * customer's bookings have it too: guestBooking.get(accessToken) says what the rules allow now.
   */
  accessToken?: string;
}

/** A page of the customer's bookings. */
export interface BookingList {
  total: number;
  limit: number;
  offset: number;
  bookings: Booking[];
}

/** The result of a bulk booking. */
export interface BulkBookingResult {
  bookings: Booking[];
  /** One payment for all bookings, when payment is needed. */
  paymentURL?: string;
  transactionID?: string;
  totalAmount?: number;
  currency?: string;
}

/** Paging for the customer's bookings. */
export interface ListOptions {
  limit?: number;
  offset?: number;
}

/** A new time for a booking. */
export interface RescheduleRequest {
  /** A `startTime` from the times response, unchanged. */
  startTime: string;
  /** Recurring bookings only: move this one, or this and the later ones. */
  recurringUpdateStrategy?: "single" | "upcoming";
}

/** A time window for the guest reschedule picker. */
export interface TimeWindow {
  from: string;
  to: string;
}

/** The service of a booking opened by its access token. */
export interface ManagedService {
  id: string;
  companyID?: string;
  name: string;
  type: ServiceType;
  color?: string;
  timeZone?: string;
  tickets?: Ticket[];
}

/** The resource of a booking opened by its access token. */
export interface ManagedResource {
  id: string;
  name: string;
  color?: string;
}

/** The merchant's contact details. Every field can be missing. */
export interface ContactDetails {
  email?: string;
  phone?: string;
  additionalDetails?: string;
}

/** A refund attached to a cancelled booking. */
export interface BookingRefund {
  id: string;
  amount: number;
  status: string;
  createdAt?: string;
}

/** A booking opened by its access token, with what the guest may do. */
export interface ManagedBooking {
  id: string;
  companyID: string;
  serviceID: string;
  resourceID: string;
  startTime: string;
  endTime: string;
  duration: string;
  price: number;
  /** Missing when the service has no currency set. */
  currency?: string;
  spots: number;
  type: ServiceType;
  bookingPolicy: BookingPolicy;
  status: BookingStatus;
  tickets?: Record<string, BookingTicket>;
  metaData?: Metadata;
  pluginData?: Metadata;
  paymentURL?: string;
  paymentExpiresAt?: string;
  /** Whether a reschedule would be accepted now. Always false when the business has no Booking Rules plugin. */
  reschedulingAllowed?: boolean;
  /**
   * True for a future confirmed booking when the business has the Booking Rules plugin, false otherwise.
   * Not a permission: the cancel call works either way (see guest-manage-booking.md).
   */
  cancellationAllowed?: boolean;
  /** 0 to 100: the refund on cancelling now. Only prepayment and deposit bookings get money back. */
  cancellationRefundPercentage?: number;
  service?: ManagedService;
  resource?: ManagedResource;
  contactDetails?: ContactDetails;
  refund?: BookingRefund;
  createdAt?: string;
}

/** The body of codes.validate: the booking the customer is about to make. */
export interface CodeCheckRequest {
  /** Defaults to the client's company. */
  companyID?: string;
  serviceID: string;
  resourceID: string;
  startTime: string;
  spots: number;
  duration?: string;
  tickets?: Record<string, number>;
}

/** Whether a code applies to a booking, and the price with it. */
export interface CodeCheckResult {
  canApply: boolean;
  /** The booking price with the code, in hundredths of the currency unit. */
  price: number;
  /** The customer the code belongs to; the nil UUID (all zeros) when it has no owner and on every canApply false. */
  clientID?: string;
  clientEmail?: string;
  /** Which kind of code it is, `promocodes`, `giftcards` or `subscription` (a membership); empty when the code cannot be used. */
  pluginNameSpace?: string;
  pluginResponse?: unknown;
}

/** The body of codes.validatePromoCode. */
export interface PromoCodeCheckRequest {
  code: string;
  serviceIDs?: string[];
  /** Required: the price to discount, in hundredths of the currency unit, above 0. */
  bookingAmount: number;
  /** Required: when the booking would start, RFC 3339. */
  bookingDate: string;
  /** Required: the ISO 4217 code of bookingAmount. */
  currency: string;
  clientID?: string;
}

/** The answer of codes.validatePromoCode. */
export interface PromoCodeCheckResult {
  valid: boolean;
  discountAmount?: number;
  errorMessage?: string;
  promoCode?: Metadata;
}

/** An add-on of a service. */
export interface Addon {
  id: string;
  name: string;
  description?: string;
  /** Hundredths of the currency unit. */
  priceCents: number;
  currency: string;
  taxPercent?: number;
  taxInclusive?: boolean;
  minQuantity: number;
  maxQuantity: number;
  sortOrder?: number;
  isRequired?: boolean;
  /** When true, the price scales with the booking's length. */
  durationMultiplierEnabled?: boolean;
  /** ISO 8601 unit of the multiplier, for example `PT1H`. */
  durationMultiplierUnit?: string;
  durationMultiplierRounding?: "up" | "down" | "nearest";
  metadata?: Metadata;
}

/** A choose-one group of add-ons. */
export interface AddonGroup {
  id: string;
  name: string;
  description?: string;
  sortOrder?: number;
  /** When true, exactly one member must be chosen. */
  isRequired?: boolean;
  members: Addon[];
}

/** One entry of a service's add-on list: an add-on or a group. */
export interface ServiceAddonItem {
  type: "addon" | "group";
  serviceAddonId: string;
  isRequired?: boolean;
  sortOrder?: number;
  addon?: Addon;
  group?: AddonGroup;
}

/** A service's add-ons. */
export interface ServiceAddons {
  items: ServiceAddonItem[];
}

/** The body of addons.validate. */
export interface AddonCheckRequest {
  /** The booking's ISO 8601 duration. Required. */
  bookingDuration: string;
  addons: AddonSelection[];
}

/** One priced add-on line. */
export interface AddonLine {
  addonId: string;
  addonName: string;
  currency: string;
  quantity: number;
  /** quantity times the duration multiplier. */
  effectiveQuantity: number;
  durationMultiplier?: number;
  unitPrice: number;
  subtotal: number;
  tax: number;
  total: number;
  taxPercent?: number;
  taxInclusive?: boolean;
}

/** Prices of an add-on choice. */
export interface AddonCheckResult {
  /** Whether the selection is valid. (With the add-ons plugin off, the call fails instead.) */
  valid: boolean;
  subtotal: number;
  tax: number;
  total: number;
  currency: string;
  items: AddonLine[] | null;
  errors?: string[];
}

/** An add-on offered with a membership. */
export interface MembershipAddon {
  id: string;
  name: string;
  description?: string;
  priceCents: number;
  currency: string;
  minQuantity: number;
  maxQuantity: number;
  sortOrder?: number;
  metadata?: Metadata;
}

/** A choose-one group of membership add-ons. */
export interface MembershipAddonGroup {
  id: string;
  name: string;
  description?: string;
  sortOrder?: number;
  isRequired?: boolean;
  members: MembershipAddon[];
}

/** One entry of a membership's add-on list. */
export interface MembershipAddonItem {
  type: "addon" | "group";
  subscriptionAddonID: string;
  isRequired?: boolean;
  sortOrder?: number;
  billingCycle?: string;
  addon?: MembershipAddon;
  group?: MembershipAddonGroup;
}

/** A membership's add-ons. */
export interface MembershipAddons {
  items: MembershipAddonItem[];
}

/** The answer to a sign-in code request. The same for every valid email. */
export interface CodeRequestResult {
  sent: boolean;
  /** Seconds the code works. */
  expiresIn: number;
  /** Seconds before another code can be asked for. */
  resendAfter: number;
}

/** The body of auth.verifyCode. */
export interface VerifyCodeRequest {
  email: string;
  /** The 6 digits from the email. */
  code: string;
  /** Used only when this sign-in creates the customer. */
  firstName?: string;
  lastName?: string;
}

/** The signed-in customer. */
export interface Profile {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  externalUserID?: string;
  state?: string;
  metaData?: Metadata;
  createdAt?: string;
  updatedAt?: string;
}

/** A payment of the signed-in customer. */
export interface Payment {
  id: string;
  amount: number;
  currency: string;
  status: string;
  itemID?: string;
  itemIDs?: string[];
  itemType?: string;
  /** For `plugin` items: `subscription` (memberships) or `giftcards`. */
  pluginNamespace?: string;
  providerType?: string;
  referenceID?: string;
  purchaseName?: string;
  taxRate?: number;
  taxInclusive?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

/** The signed-in customer's payments. */
export interface PaymentList {
  transactions: Payment[];
  total: number;
  limit: number;
  offset: number;
}

/** A refund of the signed-in customer. */
export interface Refund {
  id: string;
  transactionID: string;
  /** The refunded booking or purchase. */
  itemID: string;
  amount: number;
  reason?: string;
  /** `pending`, `succeeded` or `failed`. */
  status: string;
  createdAt: string;
  updatedAt?: string;
}

/** The signed-in customer's refunds, newest first. */
export interface RefundList {
  refunds: Refund[];
}

/** A membership, pass or package for sale. */
export interface Membership {
  id: string;
  title: string;
  price: number;
  comparedPrice?: number;
  currency: string;
  /** ISO 8601 validity, for example `P1M`. */
  duration?: string;
  availableFrom?: string;
  availableTo?: string;
  /** True for auto-renewing memberships. Codes and add-ons do not work with them. */
  recurringEnabled?: boolean;
  recurringInterval?: string;
  recurringIntervalCount?: number;
  serviceIDs?: string[];
  resourceIDs?: string[];
  limitations?: Metadata;
  metaData?: Metadata;
}

/** One membership in a purchase or cart request. */
export interface MembershipItemRequest {
  subscriptionID: string;
  addons?: AddonSelection[];
  metaData?: Metadata;
}

/** The body of a membership purchase or its code preview. */
export interface MembershipPurchaseRequest {
  items: MembershipItemRequest[];
  /** A gift card code for the whole purchase. Not for recurring memberships. */
  code?: string;
  /** Guests only. Leave out when the customer is signed in. */
  client?: GuestClient;
}

/** An add-on bought with a membership. */
export interface PurchasedAddon {
  addonID: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  subtotalCents?: number;
  taxCents?: number;
  totalPriceCents: number;
  currency: string;
  taxPercent?: number;
  taxInclusive?: boolean;
  billingCycle?: string;
}

/** A bought membership (a contract). */
export interface MembershipContract {
  id: string;
  subscriptionID: string;
  /** For example `pending_payment`, `active`, `failed`, `awaiting_refund`, `refunded`, `expired`. */
  status: string;
  clientID?: string;
  /** The code that books with this membership. */
  code?: string;
  activeFrom?: string;
  /** When the membership ends. Absent while `pending_payment` and after `failed`. Never add `duration` to `activeFrom` yourself. */
  activeTo?: string;
  /** The payment deadline of a `pending_payment` purchase. */
  expiresAt?: string;
  duration?: string;
  limitations?: Metadata;
  /** Visits left now, for an `active` membership limited by visits. Only on myPurchases and myPurchase. */
  visitsLeft?: number;
  /** Booking time left now (ISO 8601, for example `PT5H30M`), for an `active` membership limited by total time. Only on myPurchases and myPurchase. */
  timeLeft?: string;
  addons?: PurchasedAddon[];
  metaData?: Metadata;
}

/** What a code paid. */
export interface AppliedCode {
  /** The plugin that took the code, for example `giftcards`. */
  type: string;
  /** Masked, safe to show. */
  code: string;
  reference?: string;
  /** Hundredths of the currency unit, tax included. */
  amount: number;
  remainingBalance: number;
  currency: string;
}

/** The result of a membership purchase or checkout. */
export interface MembershipPurchaseResult {
  items: MembershipContract[];
  /** What is left to pay, in hundredths of the currency unit. 0 when a gift card paid it all. */
  price: number;
  currency: string;
  tax?: number;
  taxRate?: number;
  taxInclusive?: boolean;
  /** Send the customer here when set. Empty when there is nothing to pay. */
  paymentURL?: string;
  expiresAt?: string;
  addonsPrice?: number;
  appliedCode?: AppliedCode | null;
}

/** The price of a purchase with a code, without buying. */
export interface CodePreview {
  originalPrice: number;
  price: number;
  currency: string;
  tax?: number;
  taxRate?: number;
  taxInclusive?: boolean;
  addonsPrice?: number;
  appliedCode?: AppliedCode | null;
}

/** The signed-in customer's membership cart. */
export interface MembershipCart {
  items: MembershipContract[];
  expiresAt?: string;
}

/** The body of memberships.renew. */
export interface RenewRequest {
  /** Contract IDs from memberships.myPurchases. */
  ids: string[];
  allowPartialRenewal?: boolean;
}

/** A gift card for sale. */
export interface GiftCard {
  id: string;
  title: string;
  /** The price of a `fixed` card, or the suggested amount of a `custom` one. */
  amount: number;
  /** `custom` cards let the buyer pick an amount between minAmount and maxAmount. */
  amountType?: "fixed" | "custom";
  minAmount?: number;
  maxAmount?: number;
  currency: string;
  taxRate?: number;
  taxInclusive?: boolean;
  /** ISO 8601 validity after purchase, for example `P1Y`. */
  validityDuration?: string;
  availableFrom?: string;
  availableTo?: string;
  active?: boolean;
  metaData?: Metadata;
}

/** The body of giftCards.purchase. */
export interface GiftCardPurchaseRequest {
  giftCardID: string;
  /** `custom` cards only, in hundredths of the currency unit. */
  amount?: number;
  /** For example the recipient's name and a message. */
  metaData?: Metadata;
  /** Guests only. Leave out when the customer is signed in. */
  client?: GuestClient;
}

/** A use of a gift card. */
export interface GiftCardUsage {
  id: string;
  purchaseId?: string;
  /** The booking it paid for. */
  reservationId?: string;
  /** The membership contract it paid for. */
  subscriptionItemID?: string;
  /** `used` or `cancelled`. */
  status: string;
  amount: number;
  currency: string;
  createdAt?: string;
}

/** A bought gift card. */
export interface GiftCardOrder {
  id: string;
  giftCardId: string;
  clientId?: string;
  /** The code to redeem, for example `A7K2-9QX4`. */
  code?: string;
  amount: number;
  currency: string;
  /** `pending_payment`, `active`, `inactive`, `failed` or `refunded`. */
  status: string;
  validUntil?: string;
  expiresAt?: string;
  giftCardName?: string;
  /** What is left on the card, in hundredths of `currency`. Only on myPurchases and myPurchase, not on the purchase answer. */
  balance?: number;
  usages?: GiftCardUsage[];
  metaData?: Metadata;
  createdAt?: string;
  updatedAt?: string;
}

/** The result of a gift card purchase. */
export interface GiftCardPurchaseResult {
  item: GiftCardOrder;
  /** Send the buyer here to pay. */
  paymentURL?: string;
  expiresAt?: string;
  price: number;
  currency: string;
  tax?: number;
  taxRate?: number;
  taxInclusive?: boolean;
}

/** Whether a payment return URL really came from Bookla. */
export interface RedirectCheck {
  valid: boolean;
  /** Why not, for example `signature_expired` or `signature_mismatch`. */
  reason?: string;
}

/** The parts of an ISO 8601 duration. */
export interface DurationParts {
  years: number;
  months: number;
  weeks: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  /** Total seconds, counting a day as 86,400 seconds. Null when the duration has years or months. */
  totalSeconds: number | null;
}

/** An RFC 3339 window. */
export interface DayRange {
  from: string;
  to: string;
}

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------

/** HTTP methods the API uses. */
export type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE";

/**
 * Which credential a route takes. Exactly one is sent per request:
 * `key` the website key; `token` the customer's access token; `keyOrToken` the token when signed in,
 * otherwise the key; `refresh` the refresh token; `none` nothing (guest manage links, payment return).
 */
export type AuthMode = "key" | "token" | "keyOrToken" | "refresh" | "none";

/** One route: method, path under /api/v1, credential. */
export type Endpoint = readonly [HttpMethod, string, AuthMode];

/** Every route the client calls, by method name. Paths are relative to /api/v1. */
export const ENDPOINTS = {
  "services.list": ["GET", "/client/companies/{companyID}/services", "key"],
  "services.get": ["GET", "/client/companies/{companyID}/services/{serviceID}", "key"],
  "services.times": ["POST", "/client/companies/{companyID}/services/{serviceID}/times", "key"],
  "services.dates": ["POST", "/client/companies/{companyID}/services/{serviceID}/dates", "key"],
  "resources.list": ["GET", "/client/companies/{companyID}/resources", "key"],
  "resources.get": ["GET", "/client/companies/{companyID}/resources/{resourceID}", "key"],
  "bookings.create": ["POST", "/client/bookings", "keyOrToken"],
  "bookings.createBulk": ["POST", "/client/bookings/bulk", "keyOrToken"],
  "bookings.list": ["GET", "/client/bookings", "token"],
  "bookings.get": ["GET", "/client/bookings/{bookingID}", "token"],
  "bookings.cancel": ["POST", "/client/bookings/{bookingID}/cancel", "token"],
  "bookings.reschedule": ["PATCH", "/client/bookings/{bookingID}/reschedule", "token"],
  "guestBooking.get": ["GET", "/public/companies/{companyID}/bookings/access/{accessToken}", "none"],
  "guestBooking.times": ["GET", "/public/companies/{companyID}/bookings/access/{accessToken}/times", "none"],
  "guestBooking.dates": ["GET", "/public/companies/{companyID}/bookings/access/{accessToken}/dates", "none"],
  "guestBooking.reschedule": ["POST", "/public/companies/{companyID}/bookings/access/{accessToken}/reschedule", "none"],
  "guestBooking.cancel": ["POST", "/public/companies/{companyID}/bookings/access/{accessToken}/cancel", "none"],
  "codes.validate": ["POST", "/client/codes/{code}/validate", "keyOrToken"],
  "codes.validatePromoCode": ["POST", "/companies/{companyID}/plugins/promocodes/client/validate", "key"],
  "addons.forService": ["GET", "/companies/{companyID}/plugins/addons/client/services/{serviceID}", "key"],
  "addons.validate": ["POST", "/companies/{companyID}/plugins/addons/client/services/{serviceID}/validate", "key"],
  "addons.forMembership": ["GET", "/companies/{companyID}/plugins/addons/client/subscriptions/{subscriptionID}", "key"],
  "auth.requestCode": ["POST", "/companies/{companyID}/plugins/clientlogin/client/otp/request", "key"],
  "auth.verifyCode": ["POST", "/companies/{companyID}/plugins/clientlogin/client/otp/verify", "key"],
  "auth.signInWithOutseta": ["POST", "/companies/{companyID}/plugins/outseta/client/auth", "key"],
  "auth.refresh": ["POST", "/client/auth/refresh", "refresh"],
  "auth.signOut": ["POST", "/client/auth/logout", "refresh"],
  "account.profile": ["GET", "/client/profile", "token"],
  "account.payments": ["GET", "/client/payments", "token"],
  "account.payment": ["GET", "/client/payments/{transactionID}", "token"],
  "account.refunds": ["GET", "/client/refunds", "token"],
  "account.refund": ["GET", "/client/refunds/{itemID}", "token"],
  "memberships.list": ["GET", "/companies/{companyID}/plugins/subscription/client/subscriptions", "key"],
  "memberships.purchase": ["POST", "/companies/{companyID}/plugins/subscription/client/purchases", "keyOrToken"],
  "memberships.validatePurchaseCode": ["POST", "/companies/{companyID}/plugins/subscription/client/purchases/validate-code", "keyOrToken"],
  "memberships.myPurchases": ["GET", "/companies/{companyID}/plugins/subscription/client/purchases", "token"],
  "memberships.myPurchase": ["GET", "/companies/{companyID}/plugins/subscription/client/purchases/{itemID}", "token"],
  "memberships.renew": ["POST", "/companies/{companyID}/plugins/subscription/client/purchases/renew", "token"],
  "memberships.cart": ["GET", "/companies/{companyID}/plugins/subscription/client/cart", "token"],
  "memberships.addToCart": ["POST", "/companies/{companyID}/plugins/subscription/client/cart", "token"],
  "memberships.removeFromCart": ["DELETE", "/companies/{companyID}/plugins/subscription/client/cart/{itemID}", "token"],
  "memberships.checkout": ["POST", "/companies/{companyID}/plugins/subscription/client/cart/checkout", "token"],
  "memberships.validateCartCode": ["POST", "/companies/{companyID}/plugins/subscription/client/cart/validate-code", "token"],
  "memberships.cancelRecurring": ["POST", "/companies/{companyID}/plugins/subscription/client/recurring/cancel", "token"],
  "memberships.portalLink": ["POST", "/companies/{companyID}/plugins/subscription/client/recurring/portal", "token"],
  "giftCards.list": ["GET", "/companies/{companyID}/plugins/giftcards/client/giftcards", "key"],
  "giftCards.purchase": ["POST", "/companies/{companyID}/plugins/giftcards/client/orders", "keyOrToken"],
  "giftCards.myPurchases": ["GET", "/companies/{companyID}/plugins/giftcards/client/orders", "token"],
  "giftCards.myPurchase": ["GET", "/companies/{companyID}/plugins/giftcards/client/orders/{itemID}", "token"],
  "paymentReturn.verify": ["GET", "/public/companies/{companyID}/payments/verify-signature", "none"],
} as const satisfies Record<string, Endpoint>;

/** A method name of the client, for example `services.list`. */
export type EndpointName = keyof typeof ENDPOINTS;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/** Every failed call throws this. */
export class BooklaError extends Error {
  /** The HTTP status, or 0 when Bookla could not be reached. */
  readonly status: number;
  /** The API's error code, for example `invalid_code`; `http_<status>` when the answer had none. */
  readonly code: string;
  /** Extra machine-readable data from the API, if any. */
  readonly details: unknown;
  /** Seconds to wait, from the `Retry-After` header of a 429. */
  readonly retryAfter: number | undefined;

  /**
   * @param status The HTTP status, or 0.
   * @param code The API's error code.
   * @param message A human-readable message.
   * @param details Extra data from the API.
   * @param retryAfter Seconds to wait before trying again.
   */
  constructor(status: number, code: string, message: string, details?: unknown, retryAfter?: number) {
    super(message);
    this.name = "BooklaError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.retryAfter = retryAfter;
  }
}

// ---------------------------------------------------------------------------
// The client
// ---------------------------------------------------------------------------

/** Values for a request's query string. Arrays repeat the key. */
export type QueryValues = Record<string, string | number | boolean | string[] | undefined>;

/** The parts of one call. */
export interface CallParams {
  path?: Record<string, string>;
  query?: QueryValues;
  body?: unknown;
}

const REFRESH_MARGIN_MS = 30_000;

/**
 * Creates a client for one company.
 * @param options Region, website key, company, and optional token storage.
 * @returns The client, with one method per API route grouped by topic.
 */
export function createBooklaClient(options: BooklaClientOptions) {
  if (!options || typeof options !== "object") {
    throw new TypeError("createBooklaClient needs an options object");
  }
  if (options.region !== "eu" && options.region !== "us") {
    throw new TypeError('region must be "eu" or "us"');
  }
  if (!options.apiKey) {
    throw new TypeError("apiKey is missing: read the website key from the site's config");
  }
  if (!options.companyId) {
    throw new TypeError("companyId is missing");
  }

  const baseUrl = (options.baseUrl ?? `https://${options.region}.bookla.com/api/v1`).replace(/\/+$/, "");
  const fetchFn: typeof fetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  let memoryTokens: BooklaTokens | null = null;
  const readTokens: () => BooklaTokens | null | Promise<BooklaTokens | null> =
    options.getTokens ?? (() => memoryTokens);
  const writeTokens: (tokens: BooklaTokens | null) => void | Promise<void> =
    options.setTokens ??
    ((tokens) => {
      memoryTokens = tokens;
    });
  let refreshing: Promise<BooklaTokens | null> | null = null;
  /** Above 0 while signOut runs: a refresh that lands then ends its new pair instead of storing it. */
  let signingOut = 0;

  /**
   * Sends one HTTP request with exactly one credential.
   * @param method The HTTP method.
   * @param url The full URL.
   * @param credential What to authenticate with.
   * @param body A JSON body, if any.
   * @returns The raw response.
   */
  async function send(
    method: HttpMethod,
    url: string,
    credential: { key?: string; bearer?: string },
    body: unknown,
  ): Promise<Response> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (credential.key) headers["x-api-key"] = credential.key;
    if (credential.bearer) headers["Authorization"] = `Bearer ${credential.bearer}`;
    const init: RequestInit = { method, headers };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }
    try {
      return await fetchFn(url, init);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      throw new BooklaError(0, "network_error", `Could not reach Bookla: ${reason}`, err);
    }
  }

  /**
   * Gets a new token pair with the refresh token. Concurrent callers share one refresh.
   *
   * A refused refresh (400, 401, 403) means the session ended: the stored pair is forgotten, unless
   * another tab or client stored a newer one meanwhile. Any other failure (a server error, no
   * network) is thrown as it is and the tokens are kept: a blip is not a sign-out.
   *
   * Known limit across tabs that share a store: when one tab's refresh is refused before the tab that
   * won has stored its new pair, the customer is signed out and signs in again. Closing that needs
   * cross-tab locking, which this client does not do.
   * @returns The new pair, or null when there is none (signed out, or the refresh was refused).
   */
  function refreshTokens(): Promise<BooklaTokens | null> {
    if (!refreshing) {
      refreshing = (async () => {
        const current = await readTokens();
        if (!current || !current.refreshToken) return null;
        const res = await send("POST", baseUrl + ENDPOINTS["auth.refresh"][1], { bearer: current.refreshToken }, undefined);
        if (!res.ok) {
          if (res.status === 400 || res.status === 401 || res.status === 403) {
            // A refresh ends the old pair at once. If another tab or client refreshed meanwhile, the
            // store holds a newer pair: keep it instead of signing the customer out.
            const latest = await readTokens();
            if (latest && latest.refreshToken && latest.refreshToken !== current.refreshToken) return latest;
            await writeTokens(null);
            return null;
          }
          await parseResponse<never>(res); // throws: the answer is not ok
          return null;
        }
        // An answer that is not a token pair (a proxy's HTML page, an empty object) is an error, and the
        // stored pair is kept: storing it would sign the customer out without saying so.
        const fresh = asTokens(await parseResponse<unknown>(res), res.status);
        // The customer may have signed out (here or in another tab) while this refresh ran. Then the
        // new pair must not be stored: end it on the server and keep what the store holds now.
        const latest = await readTokens();
        if (signingOut > 0 || !latest || latest.refreshToken !== current.refreshToken) {
          await send("POST", baseUrl + ENDPOINTS["auth.signOut"][1], { bearer: fresh.refreshToken }, undefined).catch(
            () => undefined,
          );
          return signingOut > 0 ? null : latest;
        }
        await writeTokens(fresh);
        return fresh;
      })().finally(() => {
        refreshing = null;
      });
    }
    return refreshing;
  }

  /**
   * Calls one route by its method name.
   * @template T
   * @param name The method name, a key of ENDPOINTS.
   * @param params Path values, query and body.
   * @returns The parsed JSON answer; undefined for 204.
   */
  async function call<T = unknown>(name: EndpointName, params: CallParams = {}): Promise<T> {
    const [method, template, auth] = ENDPOINTS[name];
    const url = baseUrl + fillPath(template, { companyID: options.companyId, ...params.path }) + toQuery(params.query);

    if (auth === "none") return parseResponse<T>(await send(method, url, {}, params.body));
    if (auth === "key") return parseResponse<T>(await send(method, url, { key: options.apiKey }, params.body));
    if (auth === "refresh") {
      const tokens = await readTokens();
      if (!tokens || !tokens.refreshToken) throw notSignedIn();
      return parseResponse<T>(await send(method, url, { bearer: tokens.refreshToken }, params.body));
    }

    let tokens = await readTokens();
    if (tokens && isExpired(tokens)) {
      const stored = tokens;
      try {
        tokens = await refreshTokens();
      } catch (err) {
        // Bookla could not refresh (a server error, no network); the tokens are kept. Use the access
        // token while it still works, otherwise report that failure, not a sign-out.
        if (hasRunOut(stored)) throw err;
        tokens = stored;
      }
    }
    if (!tokens) {
      if (auth === "token") throw notSignedIn();
      return parseResponse<T>(await send(method, url, { key: options.apiKey }, params.body));
    }
    let res = await send(method, url, { bearer: tokens.accessToken }, params.body);
    if (res.status === 401) {
      // Another call may have refreshed while this one was in flight (a refresh ends the old pair):
      // retry with the stored pair if it is newer, and refresh only if it is not.
      const latest = await readTokens();
      const next = latest && latest.accessToken !== tokens.accessToken ? latest : await refreshTokens();
      if (next) res = await send(method, url, { bearer: next.accessToken }, params.body);
    }
    return parseResponse<T>(res);
  }

  /**
   * Adds the client's company to a body that has none.
   * @template B
   * @param body A request body with an optional companyID.
   * @returns The body with companyID set.
   */
  function withCompany<B extends { companyID?: string }>(body: B): B {
    return { ...body, companyID: body.companyID ?? options.companyId };
  }

  const services = {
    /**
     * Lists the company's services.
     * @returns The services.
     */
    list: (): Promise<Service[]> => call<Service[]>("services.list"),
    /**
     * Gets one service.
     * @param serviceId The service.
     * @returns The service.
     */
    get: (serviceId: string): Promise<Service> => call<Service>("services.get", { path: { serviceID: serviceId } }),
    /**
     * Free start times in a window, keyed by resource ID.
     * @param serviceId The service.
     * @param request The window, plus duration, spots or tickets as the service type needs.
     * @returns The times and the company's time zone.
     */
    times: (serviceId: string, request: AvailabilityRequest): Promise<TimesResponse> =>
      call<TimesResponse>("services.times", { path: { serviceID: serviceId }, body: request }),
    /**
     * Days with at least one free start time, keyed by resource ID.
     * @param serviceId The service.
     * @param request The same body as times.
     * @returns The dates and the company's time zone.
     */
    dates: (serviceId: string, request: AvailabilityRequest): Promise<DatesResponse> =>
      call<DatesResponse>("services.dates", { path: { serviceID: serviceId }, body: request }),
  };

  const resources = {
    /**
     * Lists the company's resources.
     * @returns The resources, each with its services.
     */
    list: (): Promise<Resource[]> => call<Resource[]>("resources.list"),
    /**
     * Gets one resource.
     * @param resourceId The resource.
     * @returns The resource.
     */
    get: (resourceId: string): Promise<Resource> => call<Resource>("resources.get", { path: { resourceID: resourceId } }),
  };

  const bookings = {
    /**
     * Creates a booking: as a guest with `client`, or as the signed-in customer without it.
     * @param request The chosen slot and booking details.
     * @returns The booking. Redirect to paymentURL when it is set.
     */
    create: (request: BookingRequest): Promise<Booking> => call<Booking>("bookings.create", { body: withCompany(request) }),
    /**
     * Creates several bookings paid with one payment.
     * @param requests The bookings, all for this company.
     * @returns The bookings and one paymentURL.
     */
    createBulk: (requests: BookingRequest[]): Promise<BulkBookingResult> =>
      call<BulkBookingResult>("bookings.createBulk", { body: { bookings: requests.map((r) => withCompany(r)) } }),
    /**
     * The signed-in customer's bookings, the latest start first.
     * @param list Paging: 10 a page by default, at most 100.
     * @returns One page of bookings; read on with `offset` until a page holds fewer than `limit`
     *   (take `total` from the first page only: later pages can answer `0`).
     */
    list: (list: ListOptions = {}): Promise<BookingList> =>
      call<BookingList>("bookings.list", { query: { limit: list.limit, offset: list.offset } }),
    /**
     * One booking of the signed-in customer.
     * @param bookingId The booking.
     * @returns The booking.
     */
    get: (bookingId: string): Promise<Booking> => call<Booking>("bookings.get", { path: { bookingID: bookingId } }),
    /**
     * Cancels a booking of the signed-in customer. Refunds follow the merchant's rules.
     * @param bookingId The booking.
     * @param metaData Optional data, for example a reason.
     * @returns The cancelled booking.
     */
    cancel: (bookingId: string, metaData?: Metadata): Promise<Booking> =>
      call<Booking>("bookings.cancel", { path: { bookingID: bookingId }, body: metaData ? { metaData } : {} }),
    /**
     * Moves a booking of the signed-in customer to a new start time on the same resource.
     * @param bookingId The booking.
     * @param request The new start time.
     * @returns The moved booking.
     */
    reschedule: (bookingId: string, request: RescheduleRequest): Promise<Booking> =>
      call<Booking>("bookings.reschedule", { path: { bookingID: bookingId }, body: request }),
  };

  const guestBooking = {
    /**
     * Opens a booking by its access token. Sends no credentials.
     * @param accessToken The booking's access token.
     * @returns The booking with what the guest may do.
     */
    get: (accessToken: string): Promise<ManagedBooking> =>
      call<ManagedBooking>("guestBooking.get", { path: { accessToken } }),
    /**
     * Free start times to move the booking to.
     * @param accessToken The booking's access token.
     * @param window The window to search.
     * @returns Times keyed by the booking's resource.
     */
    times: (accessToken: string, window: TimeWindow): Promise<TimesResponse> =>
      call<TimesResponse>("guestBooking.times", { path: { accessToken }, query: { from: window.from, to: window.to } }),
    /**
     * Days with free start times to move the booking to.
     * @param accessToken The booking's access token.
     * @param window The window to search.
     * @returns Dates keyed by the booking's resource.
     */
    dates: (accessToken: string, window: TimeWindow): Promise<DatesResponse> =>
      call<DatesResponse>("guestBooking.dates", { path: { accessToken }, query: { from: window.from, to: window.to } }),
    /**
     * Moves the booking. Open it again afterwards: the answer is the bare booking.
     * @param accessToken The booking's access token.
     * @param startTime A startTime from guestBooking.times, unchanged.
     * @returns The moved booking.
     */
    reschedule: (accessToken: string, startTime: string): Promise<Booking> =>
      call<Booking>("guestBooking.reschedule", { path: { accessToken }, body: { startTime } }),
    /**
     * Cancels the booking, refunding prepaid bookings by the merchant's rules. Confirm with the guest first.
     * @param accessToken The booking's access token.
     * @param metaData Optional data, for example `{ cancellationReason }`.
     * @returns The cancelled booking.
     */
    cancel: (accessToken: string, metaData?: Metadata): Promise<Booking> =>
      call<Booking>("guestBooking.cancel", { path: { accessToken }, body: metaData ? { metaData } : {} }),
  };

  const codes = {
    /**
     * Checks a promo, gift card or membership code against the booking the customer is about to make.
     * @param code The code as typed.
     * @param request The booking: service, resource, start time, spots and so on.
     * @returns Whether it applies and the price with it.
     */
    validate: (code: string, request: CodeCheckRequest): Promise<CodeCheckResult> =>
      call<CodeCheckResult>("codes.validate", { path: { code }, body: { ...withCompany(request), code } }),
    /**
     * Checks a promo code alone. Prefer codes.validate, which checks every kind of code against the real booking.
     * @param request The code and what it would apply to.
     * @returns Whether it is valid and the discount.
     */
    validatePromoCode: (request: PromoCodeCheckRequest): Promise<PromoCodeCheckResult> =>
      call<PromoCodeCheckResult>("codes.validatePromoCode", { body: request }),
  };

  const addons = {
    /**
     * Add-ons and add-on groups of a service.
     * @param serviceId The service.
     * @returns The add-ons, in display order.
     */
    forService: (serviceId: string): Promise<ServiceAddons> =>
      call<ServiceAddons>("addons.forService", { path: { serviceID: serviceId } }),
    /**
     * Checks and prices an add-on choice. Call it when the choice or the duration changes.
     * @param serviceId The service.
     * @param request The booking's duration and the chosen add-ons.
     * @returns The priced lines and totals.
     */
    validate: (serviceId: string, request: AddonCheckRequest): Promise<AddonCheckResult> =>
      call<AddonCheckResult>("addons.validate", { path: { serviceID: serviceId }, body: request }),
    /**
     * Add-ons offered with a membership.
     * @param subscriptionId The membership.
     * @returns The add-ons, in display order.
     */
    forMembership: (subscriptionId: string): Promise<MembershipAddons> =>
      call<MembershipAddons>("addons.forMembership", { path: { subscriptionID: subscriptionId } }),
  };

  const auth = {
    /**
     * Emails a 6-digit sign-in code. Needs the Client Login plugin on the company.
     * @param email The customer's email.
     * @returns How long the code works and when another can be asked for.
     */
    requestCode: (email: string): Promise<CodeRequestResult> =>
      call<CodeRequestResult>("auth.requestCode", { body: { email } }),
    /**
     * Signs the customer in with the emailed code and stores the tokens.
     * @param request The email, the code, and names for a new customer.
     * @returns The tokens.
     */
    verifyCode: async (request: VerifyCodeRequest): Promise<BooklaTokens> => {
      const tokens = asTokens(await call<unknown>("auth.verifyCode", { body: request }), 200);
      await writeTokens(tokens);
      return tokens;
    },
    /**
     * Signs in a member of a site that uses Outseta, and stores the tokens. Needs the merchant's Outseta plugin.
     * @param outsetaToken The member's Outseta access token.
     * @returns The tokens.
     */
    signInWithOutseta: async (outsetaToken: string): Promise<BooklaTokens> => {
      const tokens = asTokens(await call<unknown>("auth.signInWithOutseta", { body: { token: outsetaToken } }), 200);
      await writeTokens(tokens);
      return tokens;
    },
    /**
     * Gets a new token pair now. The client also does this by itself when a token runs out.
     * Throws a BooklaError on any failure other than a refusal (no network, a server error, a rate
     * limit, or an answer that is not a token pair: code `invalid_response`); the tokens are kept then.
     * @returns The new tokens, or null when the customer is signed out.
     */
    refresh: (): Promise<BooklaTokens | null> => refreshTokens(),
    /**
     * Signs out: ends this token pair on the server and forgets it here, even if the server call fails.
     * @returns True when the server confirmed.
     */
    signOut: async (): Promise<boolean> => {
      // A refresh already on its way would store a newer pair after this: wait for it, so the pair
      // ended below is the newest one.
      if (refreshing) await refreshing.catch(() => null);
      signingOut++;
      try {
        await call<undefined>("auth.signOut");
        return true;
      } catch {
        return false;
      } finally {
        await writeTokens(null);
        signingOut--;
      }
    },
    /**
     * Stores tokens your own backend got for its user (the backend exchange), or null to forget them.
     * @param tokens The token pair, or null.
     * @returns Nothing.
     */
    setTokens: async (tokens: BooklaTokens | null): Promise<void> => {
      await writeTokens(tokens);
    },
    /**
     * The stored tokens, if any.
     * @returns The tokens or null.
     */
    getTokens: async (): Promise<BooklaTokens | null> => (await readTokens()) ?? null,
    /**
     * Whether tokens are stored. It does not ask the server.
     * @returns True when signed in.
     */
    isSignedIn: async (): Promise<boolean> => Boolean(await readTokens()),
  };

  const account = {
    /**
     * The signed-in customer's profile.
     * @returns The profile.
     */
    profile: (): Promise<Profile> => call<Profile>("account.profile"),
    /**
     * The signed-in customer's payments.
     * @returns The payments.
     */
    payments: (): Promise<PaymentList> => call<PaymentList>("account.payments"),
    /**
     * One payment of the signed-in customer.
     * @param transactionId The payment.
     * @returns The payment.
     */
    payment: (transactionId: string): Promise<Payment> =>
      call<Payment>("account.payment", { path: { transactionID: transactionId } }),
    /**
     * The signed-in customer's refunds, newest first.
     * @returns The refunds.
     */
    refunds: (): Promise<RefundList> => call<RefundList>("account.refunds"),
    /**
     * The refund of one booking or purchase. A 404 means it has none.
     * @param itemId The booking or purchase.
     * @returns The refund.
     */
    refund: (itemId: string): Promise<Refund> => call<Refund>("account.refund", { path: { itemID: itemId } }),
  };

  const memberships = {
    /**
     * Memberships, passes and packages for sale.
     * @param ids Only these memberships, if given.
     * @returns The memberships.
     */
    list: (ids?: string[]): Promise<Membership[]> =>
      call<Membership[]>("memberships.list", { query: { ids: ids && ids.length ? ids : undefined } }),
    /**
     * Buys memberships: as a guest with `client`, or as the signed-in customer.
     * @param request The memberships, add-ons and an optional gift card code.
     * @returns The contracts and what is left to pay.
     */
    purchase: (request: MembershipPurchaseRequest): Promise<MembershipPurchaseResult> =>
      call<MembershipPurchaseResult>("memberships.purchase", { body: request }),
    /**
     * Prices a purchase with a code without buying.
     * @param request The same body as purchase, with `code`.
     * @returns The price before and after the code.
     */
    validatePurchaseCode: (request: MembershipPurchaseRequest): Promise<CodePreview> =>
      call<CodePreview>("memberships.validatePurchaseCode", { body: request }),
    /**
     * The signed-in customer's memberships.
     * @returns The contracts.
     */
    myPurchases: (): Promise<MembershipContract[]> => call<MembershipContract[]>("memberships.myPurchases"),
    /**
     * One membership of the signed-in customer.
     * @param itemId The contract.
     * @returns The contract.
     */
    myPurchase: (itemId: string): Promise<MembershipContract> =>
      call<MembershipContract>("memberships.myPurchase", { path: { itemID: itemId } }),
    /**
     * Renews memberships of the signed-in customer.
     * @param request The contract IDs.
     * @returns The renewed contracts and what is left to pay.
     */
    renew: (request: RenewRequest): Promise<MembershipPurchaseResult> =>
      call<MembershipPurchaseResult>("memberships.renew", { body: request }),
    /**
     * The signed-in customer's cart.
     * @returns The cart.
     */
    cart: (): Promise<MembershipCart> => call<MembershipCart>("memberships.cart"),
    /**
     * Adds memberships to the cart. The same membership twice in one call makes one row.
     * @param items The memberships and their add-ons.
     * @returns The cart.
     */
    addToCart: (items: MembershipItemRequest[]): Promise<MembershipCart> =>
      call<MembershipCart>("memberships.addToCart", { body: { items } }),
    /**
     * Removes a row from the cart.
     * @param itemId The cart row.
     * @returns The cart.
     */
    removeFromCart: (itemId: string): Promise<MembershipCart> =>
      call<MembershipCart>("memberships.removeFromCart", { path: { itemID: itemId } }),
    /**
     * Checks out the cart, with an optional gift card code.
     * @param code A gift card code, if any.
     * @returns The contracts and what is left to pay.
     */
    checkout: (code?: string): Promise<MembershipPurchaseResult> =>
      call<MembershipPurchaseResult>("memberships.checkout", { body: code ? { code } : {} }),
    /**
     * Prices the cart with a code without checking out.
     * @param code The code.
     * @returns The price before and after the code.
     */
    validateCartCode: (code: string): Promise<CodePreview> =>
      call<CodePreview>("memberships.validateCartCode", { body: { code } }),
    /**
     * Cancels an auto-renewing membership.
     * @param itemId The contract.
     * @param cancelAtPeriodEnd True to keep it until the paid period ends; false to end it now.
     * @returns Nothing.
     */
    cancelRecurring: (itemId: string, cancelAtPeriodEnd: boolean): Promise<void> =>
      call<void>("memberships.cancelRecurring", {
        body: { company_id: options.companyId, item_id: itemId, cancel_at_period_end: cancelAtPeriodEnd },
      }),
    /**
     * A link to the payment provider's page where the customer manages an auto-renewing membership.
     * @param itemId The contract.
     * @param returnUrl Where the provider sends the customer back.
     * @returns The link.
     */
    portalLink: (itemId: string, returnUrl: string): Promise<{ url: string }> =>
      call<{ url: string }>("memberships.portalLink", {
        body: { company_id: options.companyId, item_id: itemId, return_url: returnUrl },
      }),
  };

  const giftCards = {
    /**
     * Gift cards for sale.
     * @returns The gift cards.
     */
    list: (): Promise<GiftCard[]> => call<GiftCard[]>("giftCards.list"),
    /**
     * Buys a gift card: as a guest with `client`, or as the signed-in customer.
     * @param request The card, the amount for custom cards, and the buyer.
     * @returns The pending order and the paymentURL.
     */
    purchase: (request: GiftCardPurchaseRequest): Promise<GiftCardPurchaseResult> =>
      call<GiftCardPurchaseResult>("giftCards.purchase", { body: request }),
    /**
     * The signed-in customer's gift cards, with their uses.
     * @returns The orders.
     */
    myPurchases: (): Promise<GiftCardOrder[]> => call<GiftCardOrder[]>("giftCards.myPurchases"),
    /**
     * One gift card of the signed-in customer.
     * @param itemId The order.
     * @returns The order.
     */
    myPurchase: (itemId: string): Promise<GiftCardOrder> =>
      call<GiftCardOrder>("giftCards.myPurchase", { path: { itemID: itemId } }),
  };

  const paymentReturn = {
    /**
     * Checks that the query of a payment return URL was signed by Bookla. Works only within 5 minutes of the redirect.
     * @param params The return page's query: `location.search`, a URLSearchParams, or a plain object.
     * @returns Whether the signature is valid, and why not.
     */
    verify: (params: string | URLSearchParams | Record<string, string>): Promise<RedirectCheck> =>
      call<RedirectCheck>("paymentReturn.verify", { query: queryFromParams(params) }),
  };

  return {
    /** The company this client books for. */
    companyId: options.companyId,
    services,
    resources,
    bookings,
    guestBooking,
    codes,
    addons,
    auth,
    account,
    memberships,
    giftCards,
    paymentReturn,
  };
}

/** The client returned by createBooklaClient. */
export type BooklaClient = ReturnType<typeof createBooklaClient>;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Formats a Bookla amount as money. Bookla amounts are hundredths of the currency unit for every
 * currency, JPY included: 1050 is €10.50, and 105000 is ¥1,050.
 * @param amount The amount as the API gives it.
 * @param currency ISO 4217 code, for example `EUR`. Without one, the number alone is formatted.
 * @param locale A BCP 47 locale; the user's when left out.
 * @returns For example `€10.50`.
 */
export function formatMoney(amount: number, currency: string | undefined, locale?: string): string {
  const units = amount / 100;
  if (!currency) return new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(units);
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(units);
}

/**
 * Formats an RFC 3339 time in a time zone, normally the company's.
 * @param iso The time, for example a slot's startTime.
 * @param timeZone IANA zone from the API, for example `Europe/Riga`.
 * @param locale A BCP 47 locale; the user's when left out.
 * @param format Intl options; date and time by default.
 * @returns The formatted time.
 */
export function formatInZone(
  iso: string,
  timeZone: string,
  locale?: string,
  format: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" },
): string {
  return new Intl.DateTimeFormat(locale, { ...format, timeZone }).format(new Date(iso));
}

/**
 * Splits an ISO 8601 duration such as `PT1H30M` or `P2D`.
 * @param iso The duration.
 * @returns Its parts and total seconds.
 */
export function parseDuration(iso: string): DurationParts {
  const match = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(
    iso,
  );
  if (!match || iso === "P" || iso.endsWith("T")) {
    throw new RangeError(`Not an ISO 8601 duration: ${iso}`);
  }
  const n = (i: number): number => (match[i] ? Number(match[i]) : 0);
  const parts = {
    years: n(1),
    months: n(2),
    weeks: n(3),
    days: n(4),
    hours: n(5),
    minutes: n(6),
    seconds: n(7),
  };
  const totalSeconds =
    parts.years || parts.months
      ? null
      : ((parts.weeks * 7 + parts.days) * 24 + parts.hours) * 3600 + parts.minutes * 60 + parts.seconds;
  return { ...parts, totalSeconds };
}

/**
 * The start and end of a calendar day in a time zone, as UTC times for the times and dates requests.
 * @param date The day, `YYYY-MM-DD`.
 * @param timeZone IANA zone, normally the company's.
 * @returns `from` at 00:00:00 and `to` at 23:59:59 of that day in the zone.
 */
export function dayRangeInZone(date: string, timeZone: string): DayRange {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new RangeError(`Not a YYYY-MM-DD date: ${date}`);
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const start = zonedMidnight(y, m, d, timeZone);
  const next = zonedMidnight(y, m, d + 1, timeZone);
  return { from: toRfc3339(start), to: toRfc3339(next - 1000) };
}

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

/**
 * Puts encoded values into a path template.
 * @param template A path with `{name}` placeholders.
 * @param values The values.
 * @returns The path.
 */
function fillPath(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_whole: string, key: string) => {
    const value = values[key];
    if (value === undefined || value === "") throw new TypeError(`Missing ${key} for ${template}`);
    return encodeURIComponent(value);
  });
}

/**
 * Builds a query string, skipping undefined values.
 * @param query The values.
 * @returns `?a=1&b=2`, or an empty string.
 */
function toQuery(query: QueryValues | undefined): string {
  if (!query) return "";
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) value.forEach((v) => search.append(key, v));
    else search.append(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

/**
 * Turns a return page's query into plain values.
 * @param params `location.search`, a full URL, a URLSearchParams or an object.
 * @returns The values.
 */
function queryFromParams(params: string | URLSearchParams | Record<string, string>): QueryValues {
  let search: URLSearchParams;
  if (typeof params === "string") {
    search = /^https?:\/\//i.test(params) ? new URL(params).searchParams : new URLSearchParams(params);
  } else if (params instanceof URLSearchParams) {
    search = params;
  } else {
    search = new URLSearchParams(params);
  }
  const out: QueryValues = {};
  search.forEach((value, key) => {
    if (!(key in out)) out[key] = value;
  });
  return out;
}

/**
 * Reads a response: JSON on success, a BooklaError otherwise.
 * @template T
 * @param res The response.
 * @returns The parsed body; undefined for 204 or an empty body.
 */
async function parseResponse<T = unknown>(res: Response): Promise<T> {
  const text = res.status === 204 ? "" : await res.text();
  let data: unknown = undefined;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (res.ok) return data as T;
  const body = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  const code =
    typeof body["code"] === "string" && body["code"]
      ? body["code"]
      : typeof body["error"] === "string" && body["error"]
        ? body["error"]
        : `http_${res.status}`;
  const message =
    typeof body["message"] === "string" && body["message"]
      ? body["message"]
      : typeof data === "string" && data
        ? data
        : res.statusText || `HTTP ${res.status}`;
  throw new BooklaError(res.status, code, message, body["details"], retryAfterSeconds(res.headers.get("Retry-After")));
}

/**
 * Reads a Retry-After header, given in seconds or as an HTTP date.
 * @param header The header value.
 * @returns Seconds to wait, or undefined.
 */
function retryAfterSeconds(header: string | null): number | undefined {
  if (!header) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, Math.ceil(seconds));
  const at = Date.parse(header);
  return Number.isNaN(at) ? undefined : Math.max(0, Math.ceil((at - Date.now()) / 1000));
}

/**
 * Whether the access token has run out or is about to.
 * @param tokens The stored tokens.
 * @returns True when a refresh is due.
 */
function isExpired(tokens: BooklaTokens): boolean {
  if (!tokens.expiresAt) return false;
  const at = Date.parse(tokens.expiresAt);
  return !Number.isNaN(at) && at - REFRESH_MARGIN_MS <= Date.now();
}

/**
 * Checks that an answer is a token pair before it is stored.
 * @param data The parsed answer.
 * @param status The answer's HTTP status, for the error.
 * @returns The pair.
 * @throws BooklaError with code `invalid_response` when it is not one (the answer is not repeated: it may hold a token).
 */
function asTokens(data: unknown, status: number): BooklaTokens {
  const pair = data as Partial<BooklaTokens> | null;
  if (
    pair &&
    typeof pair === "object" &&
    typeof pair.accessToken === "string" &&
    pair.accessToken !== "" &&
    typeof pair.refreshToken === "string" &&
    pair.refreshToken !== ""
  ) {
    return pair as BooklaTokens;
  }
  throw new BooklaError(status, "invalid_response", "Bookla's answer is not a token pair.");
}

/**
 * Whether the access token has really run out (no margin).
 * @param tokens The stored tokens.
 * @returns True when the access token can no longer be used.
 */
function hasRunOut(tokens: BooklaTokens): boolean {
  if (!tokens.expiresAt) return false;
  const at = Date.parse(tokens.expiresAt);
  return !Number.isNaN(at) && at <= Date.now();
}

/**
 * The error for a customer route called while signed out.
 * @returns The error.
 */
function notSignedIn(): BooklaError {
  return new BooklaError(401, "not_signed_in", "This needs a signed-in customer: sign in first.");
}

/**
 * The UTC time of 00:00 on a date in a time zone.
 * @param year The year.
 * @param month The month, 1 to 12.
 * @param day The day; may overflow into the next month.
 * @param timeZone The IANA zone.
 * @returns Milliseconds since the epoch.
 */
function zonedMidnight(year: number, month: number, day: number, timeZone: string): number {
  const guess = Date.UTC(year, month - 1, day);
  const first = guess - zoneOffset(guess, timeZone);
  const second = guess - zoneOffset(first, timeZone);
  return second;
}

/**
 * How far a time zone is ahead of UTC at an instant.
 * @param instant Milliseconds since the epoch.
 * @param timeZone The IANA zone.
 * @returns The offset in milliseconds.
 */
function zoneOffset(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instant));
  const get = (type: string): number => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/**
 * Formats epoch milliseconds as RFC 3339 in UTC, without fractions.
 * @param ms Milliseconds since the epoch.
 * @returns For example `2026-06-15T22:00:00Z`.
 */
function toRfc3339(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
}
