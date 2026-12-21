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
// Generated from bookla-client.ts by the Bookla skills build. Types are in JSDoc comments.
// Use it as an ES module: import { createBooklaClient } from './bookla-client.js'
/** The version of this file. */
export const BOOKLA_CLIENT_VERSION = "0.1.0";
// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
/**
 * The region of the merchant's Bookla account.
 * @typedef {"eu" | "us"} Region
 */
/**
 * The five kinds of service. Each needs its own booking UI.
 * @typedef {"fixed" | "flexible" | "group" | "ticket" | "days"} ServiceType
 */
/**
 * What happens after a booking is created.
 * @typedef {"instant" | "confirmation" | "prepayment" | "deposit"} BookingPolicy
 */
/**
 * The state of a booking.
 * @typedef {"pending" | "confirmed" | "finished" | "cancelled" | "no_show" | "rejected" | "failed"} BookingStatus
 */
/**
 * Free-form key/value data.
 * @typedef {Record<string, unknown>} Metadata
 */
/**
 * The signed-in customer's token pair.
 * @typedef {object} BooklaTokens
 * @property {string} accessToken Sent as `Authorization: Bearer` on the customer's routes. Valid for 24 hours.
 * @property {string} refreshToken Used only to refresh the pair and to sign out. Valid for 30 days.
 * @property {number} [expiresIn] Seconds the access token was valid for when it was issued.
 * @property {string} [expiresAt] When the access token expires (RFC 3339).
 */
/**
 * Options for createBooklaClient.
 * @typedef {object} BooklaClientOptions
 * @property {Region} region `eu` or `us`: where the merchant's Bookla account is.
 * @property {string} apiKey The website key (a client API key), read from the site's config.
 * @property {string} companyId The company the site books for.
 * @property {() => BooklaTokens | null | Promise<BooklaTokens | null>} [getTokens] Reads the signed-in customer's tokens, for example from localStorage. Without it, tokens live in memory.
 * @property {(tokens: BooklaTokens | null) => void | Promise<void>} [setTokens] Stores tokens after sign-in or refresh, and `null` after sign-out or a failed refresh.
 * @property {string} [baseUrl] Replaces `https://<region>.bookla.com/api/v1`, for example with a test server.
 * @property {typeof fetch} [fetch] A fetch implementation, for tests or runtimes without a global fetch.
 */
/**
 * Tax settings of a service.
 * @typedef {object} ServiceTax
 * @property {number} rate Percent, for example 21.
 * @property {boolean} inclusive True when prices already include the tax.
 */
/**
 * Settings of a service. Only the fields that apply to its type are present.
 * @typedef {object} ServiceSettings
 * @property {string} [currency] ISO 4217 code of the service's prices.
 * @property {BookingPolicy} [bookingPolicy]
 * @property {string} [duration] ISO 8601 duration of a `fixed` booking, for example `PT1H`.
 * @property {string} [timeInterval] ISO 8601 step between start times, for example `PT30M`.
 * @property {string} [bufferBefore]
 * @property {string} [bufferAfter]
 * @property {ServiceTax} [tax]
 */
/**
 * A ticket type of a `ticket` service, for example Adult or Child.
 * @typedef {object} Ticket
 * @property {string} id
 * @property {string} name
 */
/**
 * A resource as listed inside a service.
 * @typedef {object} ResourceSummary
 * @property {string} id
 * @property {string} companyID
 * @property {string} name
 * @property {string} [color]
 * @property {string} [createdAt]
 * @property {string} [updatedAt]
 */
/**
 * A bookable service.
 * @typedef {object} Service
 * @property {string} id
 * @property {string} companyID
 * @property {string} name
 * @property {ServiceType} type
 * @property {string} [color]
 * @property {string} [timeZone] The company's IANA time zone, for example `Europe/Riga`.
 * @property {ServiceSettings} [settings]
 * @property {Metadata} [metaData]
 * @property {ResourceSummary[]} [resources] The resources that can perform the service.
 * @property {Ticket[]} [tickets] `ticket` services only.
 * @property {string} [createdAt]
 * @property {string} [updatedAt]
 */
/**
 * A service as listed inside a resource.
 * @typedef {object} ServiceSummary
 * @property {string} id
 * @property {string} companyID
 * @property {string} name
 * @property {ServiceType} type
 * @property {string} [color]
 * @property {ServiceSettings} [settings]
 * @property {Metadata} [metaData]
 * @property {string} [createdAt]
 * @property {string} [updatedAt]
 */
/**
 * A staff member, room or other thing that performs services.
 * @typedef {object} Resource
 * @property {string} id
 * @property {string} companyID
 * @property {string} name
 * @property {string} [color]
 * @property {ServiceSummary[]} [services]
 * @property {string} [createdAt]
 * @property {string} [updatedAt]
 */
/**
 * The body of the times and dates requests.
 * @typedef {object} AvailabilityRequest
 * @property {string} from Start of the window (RFC 3339).
 * @property {string} to End of the window (RFC 3339).
 * @property {string[]} [resourceIDs] Limit the search to these resources. Leave out to search all.
 * @property {string} [duration] Required for `flexible` (for example `PT2H`) and `days` (for example `P2D`).
 * @property {number} [spots] Required for `group`: the number of places wanted.
 * @property {Record<string, number>} [tickets] Required for `ticket`: ticket ID to quantity.
 */
/**
 * A price. Amounts are hundredths of the currency unit for every currency (1050 = 10.50; JPY too).
 * @typedef {object} Price
 * @property {number} amount Hundredths of the currency unit, for every currency (JPY too): 1050 is 10.50.
 * @property {number} [comparedAmount] The price before a discount, to show crossed out when it is greater than `amount`.
 * @property {string} [currency] Missing when the service has no currency set.
 */
/**
 * A free start time.
 * @typedef {object} TimeSlot
 * @property {string} startTime
 * @property {string} duration
 * @property {Price} [price] Missing when the service has no currency set (then there is nothing to pay).
 * @property {number} [spotsAvailable] `group` and `ticket` only.
 * @property {number} [totalSpots]
 * @property {number} [bookedSpots]
 * @property {Record<string, Price>} [ticketPrices] `ticket` only: ticket ID to price.
 * @property {Record<string, number>} [totalSpotsPerTicket]
 * @property {Record<string, number>} [bookedSpotsPerTicket]
 */
/**
 * Free start times, keyed by resource ID.
 * @typedef {object} TimesResponse
 * @property {Record<string, TimeSlot[]>} times
 * @property {string} timeZone The company's IANA time zone. Show times in it.
 */
/**
 * Days with at least one free start time (`YYYY-MM-DD`), keyed by resource ID.
 * @typedef {object} DatesResponse
 * @property {Record<string, string[]>} dates
 * @property {string} timeZone
 */
/**
 * The customer of a guest booking or purchase.
 * @typedef {object} GuestClient
 * @property {string} email
 * @property {string} [firstName]
 * @property {string} [lastName]
 * @property {string} [id] Your own ID for the customer.
 * @property {string} [booklaID] An existing Bookla client. When set, the other fields are ignored.
 */
/**
 * An add-on and how many.
 * @typedef {object} AddonSelection
 * @property {string} addonID
 * @property {number} quantity
 */
/**
 * Data for plugins, sent with a booking.
 * @typedef {object} BookingPluginData
 * @property {AddonSelection[]} [addons]
 */
/**
 * The body of a booking request.
 * @typedef {object} BookingRequest
 * @property {string} [companyID] Defaults to the client's company.
 * @property {string} serviceID
 * @property {string} resourceID The resource key of the chosen slot in the times response.
 * @property {string} startTime The chosen slot's `startTime`, unchanged.
 * @property {number} spots 1 for fixed, flexible and days; the number of places for group; the total of tickets for ticket.
 * @property {string} [duration] `flexible` and `days` only.
 * @property {Record<string, number>} [tickets] `ticket` only: ticket ID to quantity.
 * @property {string} [code] A promo, gift card or membership code that passed codes.validate.
 * @property {GuestClient} [client] Guests only. Leave out when the customer is signed in.
 * @property {Metadata} [metaData]
 * @property {BookingPluginData} [pluginData]
 * @property {string} [customPurchaseDescription] Shown by the payment provider instead of the generated description.
 */
/**
 * One ticket type on a booking.
 * @typedef {object} BookingTicket
 * @property {number} spots
 * @property {number} price
 * @property {number} [comparedPrice]
 */
/**
 * A booking.
 * @typedef {object} Booking
 * @property {string} id
 * @property {string} companyID
 * @property {string} serviceID
 * @property {string} resourceID
 * @property {string[]} [relatedResourceIDs]
 * @property {string} startTime
 * @property {string} endTime
 * @property {string} duration
 * @property {number} price Final price in hundredths of the currency unit, after codes and with add-ons.
 * @property {string} [currency] Missing when the service has no currency set.
 * @property {number} spots
 * @property {ServiceType} type
 * @property {BookingPolicy} bookingPolicy
 * @property {BookingStatus} status
 * @property {Metadata} [metaData]
 * @property {string} [createdAt]
 * @property {Record<string, BookingTicket>} [tickets]
 * @property {string} [paymentURL] Present when the customer must pay: send them there.
 * @property {string} [paymentExpiresAt] A pending prepayment booking is released at this time unless it is paid.
 * @property {Metadata} [pluginData]
 * @property {string} [accessToken] Lets a guest view, reschedule and cancel this booking. Treat it like a password. A signed-in customer's bookings have it too: guestBooking.get(accessToken) says what the rules allow now.
 */
/**
 * A page of the customer's bookings.
 * @typedef {object} BookingList
 * @property {number} total
 * @property {number} limit
 * @property {number} offset
 * @property {Booking[]} bookings
 */
/**
 * The result of a bulk booking.
 * @typedef {object} BulkBookingResult
 * @property {Booking[]} bookings
 * @property {string} [paymentURL] One payment for all bookings, when payment is needed.
 * @property {string} [transactionID]
 * @property {number} [totalAmount]
 * @property {string} [currency]
 */
/**
 * Paging for the customer's bookings.
 * @typedef {object} ListOptions
 * @property {number} [limit]
 * @property {number} [offset]
 */
/**
 * A new time for a booking.
 * @typedef {object} RescheduleRequest
 * @property {string} startTime A `startTime` from the times response, unchanged.
 * @property {"single" | "upcoming"} [recurringUpdateStrategy] Recurring bookings only: move this one, or this and the later ones.
 */
/**
 * A time window for the guest reschedule picker.
 * @typedef {object} TimeWindow
 * @property {string} from
 * @property {string} to
 */
/**
 * The service of a booking opened by its access token.
 * @typedef {object} ManagedService
 * @property {string} id
 * @property {string} [companyID]
 * @property {string} name
 * @property {ServiceType} type
 * @property {string} [color]
 * @property {string} [timeZone]
 * @property {Ticket[]} [tickets]
 */
/**
 * The resource of a booking opened by its access token.
 * @typedef {object} ManagedResource
 * @property {string} id
 * @property {string} name
 * @property {string} [color]
 */
/**
 * The merchant's contact details. Every field can be missing.
 * @typedef {object} ContactDetails
 * @property {string} [email]
 * @property {string} [phone]
 * @property {string} [additionalDetails]
 */
/**
 * A refund attached to a cancelled booking.
 * @typedef {object} BookingRefund
 * @property {string} id
 * @property {number} amount
 * @property {string} status
 * @property {string} [createdAt]
 */
/**
 * A booking opened by its access token, with what the guest may do.
 * @typedef {object} ManagedBooking
 * @property {string} id
 * @property {string} companyID
 * @property {string} serviceID
 * @property {string} resourceID
 * @property {string} startTime
 * @property {string} endTime
 * @property {string} duration
 * @property {number} price
 * @property {string} [currency] Missing when the service has no currency set.
 * @property {number} spots
 * @property {ServiceType} type
 * @property {BookingPolicy} bookingPolicy
 * @property {BookingStatus} status
 * @property {Record<string, BookingTicket>} [tickets]
 * @property {Metadata} [metaData]
 * @property {Metadata} [pluginData]
 * @property {string} [paymentURL]
 * @property {string} [paymentExpiresAt]
 * @property {boolean} [reschedulingAllowed] Whether a reschedule would be accepted now. Always false when the business has no Booking Rules plugin.
 * @property {boolean} [cancellationAllowed] True for a future confirmed booking when the business has the Booking Rules plugin, false otherwise. Not a permission: the cancel call works either way (see guest-manage-booking.md).
 * @property {number} [cancellationRefundPercentage] 0 to 100: the refund on cancelling now. Only prepayment and deposit bookings get money back.
 * @property {ManagedService} [service]
 * @property {ManagedResource} [resource]
 * @property {ContactDetails} [contactDetails]
 * @property {BookingRefund} [refund]
 * @property {string} [createdAt]
 */
/**
 * The body of codes.validate: the booking the customer is about to make.
 * @typedef {object} CodeCheckRequest
 * @property {string} [companyID] Defaults to the client's company.
 * @property {string} serviceID
 * @property {string} resourceID
 * @property {string} startTime
 * @property {number} spots
 * @property {string} [duration]
 * @property {Record<string, number>} [tickets]
 */
/**
 * Whether a code applies to a booking, and the price with it.
 * @typedef {object} CodeCheckResult
 * @property {boolean} canApply
 * @property {number} price The booking price with the code, in hundredths of the currency unit.
 * @property {string} [clientID] The customer the code belongs to; the nil UUID (all zeros) when it has no owner and on every canApply false.
 * @property {string} [clientEmail]
 * @property {string} [pluginNameSpace] Which kind of code it is, `promocodes`, `giftcards` or `subscription` (a membership); empty when the code cannot be used.
 * @property {unknown} [pluginResponse]
 */
/**
 * The body of codes.validatePromoCode.
 * @typedef {object} PromoCodeCheckRequest
 * @property {string} code
 * @property {string[]} [serviceIDs]
 * @property {number} bookingAmount Required: the price to discount, in hundredths of the currency unit, above 0.
 * @property {string} bookingDate Required: when the booking would start, RFC 3339.
 * @property {string} currency Required: the ISO 4217 code of bookingAmount.
 * @property {string} [clientID]
 */
/**
 * The answer of codes.validatePromoCode.
 * @typedef {object} PromoCodeCheckResult
 * @property {boolean} valid
 * @property {number} [discountAmount]
 * @property {string} [errorMessage]
 * @property {Metadata} [promoCode]
 */
/**
 * An add-on of a service.
 * @typedef {object} Addon
 * @property {string} id
 * @property {string} name
 * @property {string} [description]
 * @property {number} priceCents Hundredths of the currency unit.
 * @property {string} currency
 * @property {number} [taxPercent]
 * @property {boolean} [taxInclusive]
 * @property {number} minQuantity
 * @property {number} maxQuantity
 * @property {number} [sortOrder]
 * @property {boolean} [isRequired]
 * @property {boolean} [durationMultiplierEnabled] When true, the price scales with the booking's length.
 * @property {string} [durationMultiplierUnit] ISO 8601 unit of the multiplier, for example `PT1H`.
 * @property {"up" | "down" | "nearest"} [durationMultiplierRounding]
 * @property {Metadata} [metadata]
 */
/**
 * A choose-one group of add-ons.
 * @typedef {object} AddonGroup
 * @property {string} id
 * @property {string} name
 * @property {string} [description]
 * @property {number} [sortOrder]
 * @property {boolean} [isRequired] When true, exactly one member must be chosen.
 * @property {Addon[]} members
 */
/**
 * One entry of a service's add-on list: an add-on or a group.
 * @typedef {object} ServiceAddonItem
 * @property {"addon" | "group"} type
 * @property {string} serviceAddonId
 * @property {boolean} [isRequired]
 * @property {number} [sortOrder]
 * @property {Addon} [addon]
 * @property {AddonGroup} [group]
 */
/**
 * A service's add-ons.
 * @typedef {object} ServiceAddons
 * @property {ServiceAddonItem[]} items
 */
/**
 * The body of addons.validate.
 * @typedef {object} AddonCheckRequest
 * @property {string} bookingDuration The booking's ISO 8601 duration. Required.
 * @property {AddonSelection[]} addons
 */
/**
 * One priced add-on line.
 * @typedef {object} AddonLine
 * @property {string} addonId
 * @property {string} addonName
 * @property {string} currency
 * @property {number} quantity
 * @property {number} effectiveQuantity quantity times the duration multiplier.
 * @property {number} [durationMultiplier]
 * @property {number} unitPrice
 * @property {number} subtotal
 * @property {number} tax
 * @property {number} total
 * @property {number} [taxPercent]
 * @property {boolean} [taxInclusive]
 */
/**
 * Prices of an add-on choice.
 * @typedef {object} AddonCheckResult
 * @property {boolean} valid Whether the selection is valid. (With the add-ons plugin off, the call fails instead.)
 * @property {number} subtotal
 * @property {number} tax
 * @property {number} total
 * @property {string} currency
 * @property {AddonLine[] | null} items
 * @property {string[]} [errors]
 */
/**
 * An add-on offered with a membership.
 * @typedef {object} MembershipAddon
 * @property {string} id
 * @property {string} name
 * @property {string} [description]
 * @property {number} priceCents
 * @property {string} currency
 * @property {number} minQuantity
 * @property {number} maxQuantity
 * @property {number} [sortOrder]
 * @property {Metadata} [metadata]
 */
/**
 * A choose-one group of membership add-ons.
 * @typedef {object} MembershipAddonGroup
 * @property {string} id
 * @property {string} name
 * @property {string} [description]
 * @property {number} [sortOrder]
 * @property {boolean} [isRequired]
 * @property {MembershipAddon[]} members
 */
/**
 * One entry of a membership's add-on list.
 * @typedef {object} MembershipAddonItem
 * @property {"addon" | "group"} type
 * @property {string} subscriptionAddonID
 * @property {boolean} [isRequired]
 * @property {number} [sortOrder]
 * @property {string} [billingCycle]
 * @property {MembershipAddon} [addon]
 * @property {MembershipAddonGroup} [group]
 */
/**
 * A membership's add-ons.
 * @typedef {object} MembershipAddons
 * @property {MembershipAddonItem[]} items
 */
/**
 * The answer to a sign-in code request. The same for every valid email.
 * @typedef {object} CodeRequestResult
 * @property {boolean} sent
 * @property {number} expiresIn Seconds the code works.
 * @property {number} resendAfter Seconds before another code can be asked for.
 */
/**
 * The body of auth.verifyCode.
 * @typedef {object} VerifyCodeRequest
 * @property {string} email
 * @property {string} code The 6 digits from the email.
 * @property {string} [firstName] Used only when this sign-in creates the customer.
 * @property {string} [lastName]
 */
/**
 * The signed-in customer.
 * @typedef {object} Profile
 * @property {string} id
 * @property {string} email
 * @property {string} [firstName]
 * @property {string} [lastName]
 * @property {string} [externalUserID]
 * @property {string} [state]
 * @property {Metadata} [metaData]
 * @property {string} [createdAt]
 * @property {string} [updatedAt]
 */
/**
 * A payment of the signed-in customer.
 * @typedef {object} Payment
 * @property {string} id
 * @property {number} amount
 * @property {string} currency
 * @property {string} status
 * @property {string} [itemID]
 * @property {string[]} [itemIDs]
 * @property {string} [itemType]
 * @property {string} [pluginNamespace] For `plugin` items: `subscription` (memberships) or `giftcards`.
 * @property {string} [providerType]
 * @property {string} [referenceID]
 * @property {string} [purchaseName]
 * @property {number} [taxRate]
 * @property {boolean} [taxInclusive]
 * @property {string} [createdAt]
 * @property {string} [updatedAt]
 */
/**
 * The signed-in customer's payments.
 * @typedef {object} PaymentList
 * @property {Payment[]} transactions
 * @property {number} total
 * @property {number} limit
 * @property {number} offset
 */
/**
 * A refund of the signed-in customer.
 * @typedef {object} Refund
 * @property {string} id
 * @property {string} transactionID
 * @property {string} itemID The refunded booking or purchase.
 * @property {number} amount
 * @property {string} [reason]
 * @property {string} status `pending`, `succeeded` or `failed`.
 * @property {string} createdAt
 * @property {string} [updatedAt]
 */
/**
 * The signed-in customer's refunds, newest first.
 * @typedef {object} RefundList
 * @property {Refund[]} refunds
 */
/**
 * A membership, pass or package for sale.
 * @typedef {object} Membership
 * @property {string} id
 * @property {string} title
 * @property {number} price
 * @property {number} [comparedPrice]
 * @property {string} currency
 * @property {string} [duration] ISO 8601 validity, for example `P1M`.
 * @property {string} [availableFrom]
 * @property {string} [availableTo]
 * @property {boolean} [recurringEnabled] True for auto-renewing memberships. Codes and add-ons do not work with them.
 * @property {string} [recurringInterval]
 * @property {number} [recurringIntervalCount]
 * @property {string[]} [serviceIDs]
 * @property {string[]} [resourceIDs]
 * @property {Metadata} [limitations]
 * @property {Metadata} [metaData]
 */
/**
 * One membership in a purchase or cart request.
 * @typedef {object} MembershipItemRequest
 * @property {string} subscriptionID
 * @property {AddonSelection[]} [addons]
 * @property {Metadata} [metaData]
 */
/**
 * The body of a membership purchase or its code preview.
 * @typedef {object} MembershipPurchaseRequest
 * @property {MembershipItemRequest[]} items
 * @property {string} [code] A gift card code for the whole purchase. Not for recurring memberships.
 * @property {GuestClient} [client] Guests only. Leave out when the customer is signed in.
 */
/**
 * An add-on bought with a membership.
 * @typedef {object} PurchasedAddon
 * @property {string} addonID
 * @property {string} name
 * @property {number} quantity
 * @property {number} unitPriceCents
 * @property {number} [subtotalCents]
 * @property {number} [taxCents]
 * @property {number} totalPriceCents
 * @property {string} currency
 * @property {number} [taxPercent]
 * @property {boolean} [taxInclusive]
 * @property {string} [billingCycle]
 */
/**
 * A bought membership (a contract).
 * @typedef {object} MembershipContract
 * @property {string} id
 * @property {string} subscriptionID
 * @property {string} status For example `pending_payment`, `active`, `failed`, `awaiting_refund`, `refunded`, `expired`.
 * @property {string} [clientID]
 * @property {string} [code] The code that books with this membership.
 * @property {string} [activeFrom]
 * @property {string} [activeTo] When the membership ends. Absent while `pending_payment` and after `failed`. Never add `duration` to `activeFrom` yourself.
 * @property {string} [expiresAt] The payment deadline of a `pending_payment` purchase.
 * @property {string} [duration]
 * @property {Metadata} [limitations]
 * @property {number} [visitsLeft] Visits left now, for an `active` membership limited by visits. Only on myPurchases and myPurchase.
 * @property {string} [timeLeft] Booking time left now (ISO 8601, for example `PT5H30M`), for an `active` membership limited by total time. Only on myPurchases and myPurchase.
 * @property {PurchasedAddon[]} [addons]
 * @property {Metadata} [metaData]
 */
/**
 * What a code paid.
 * @typedef {object} AppliedCode
 * @property {string} type The plugin that took the code, for example `giftcards`.
 * @property {string} code Masked, safe to show.
 * @property {string} [reference]
 * @property {number} amount Hundredths of the currency unit, tax included.
 * @property {number} remainingBalance
 * @property {string} currency
 */
/**
 * The result of a membership purchase or checkout.
 * @typedef {object} MembershipPurchaseResult
 * @property {MembershipContract[]} items
 * @property {number} price What is left to pay, in hundredths of the currency unit. 0 when a gift card paid it all.
 * @property {string} currency
 * @property {number} [tax]
 * @property {number} [taxRate]
 * @property {boolean} [taxInclusive]
 * @property {string} [paymentURL] Send the customer here when set. Empty when there is nothing to pay.
 * @property {string} [expiresAt]
 * @property {number} [addonsPrice]
 * @property {AppliedCode | null} [appliedCode]
 */
/**
 * The price of a purchase with a code, without buying.
 * @typedef {object} CodePreview
 * @property {number} originalPrice
 * @property {number} price
 * @property {string} currency
 * @property {number} [tax]
 * @property {number} [taxRate]
 * @property {boolean} [taxInclusive]
 * @property {number} [addonsPrice]
 * @property {AppliedCode | null} [appliedCode]
 */
/**
 * The signed-in customer's membership cart.
 * @typedef {object} MembershipCart
 * @property {MembershipContract[]} items
 * @property {string} [expiresAt]
 */
/**
 * The body of memberships.renew.
 * @typedef {object} RenewRequest
 * @property {string[]} ids Contract IDs from memberships.myPurchases.
 * @property {boolean} [allowPartialRenewal]
 */
/**
 * A gift card for sale.
 * @typedef {object} GiftCard
 * @property {string} id
 * @property {string} title
 * @property {number} amount The price of a `fixed` card, or the suggested amount of a `custom` one.
 * @property {"fixed" | "custom"} [amountType] `custom` cards let the buyer pick an amount between minAmount and maxAmount.
 * @property {number} [minAmount]
 * @property {number} [maxAmount]
 * @property {string} currency
 * @property {number} [taxRate]
 * @property {boolean} [taxInclusive]
 * @property {string} [validityDuration] ISO 8601 validity after purchase, for example `P1Y`.
 * @property {string} [availableFrom]
 * @property {string} [availableTo]
 * @property {boolean} [active]
 * @property {Metadata} [metaData]
 */
/**
 * The body of giftCards.purchase.
 * @typedef {object} GiftCardPurchaseRequest
 * @property {string} giftCardID
 * @property {number} [amount] `custom` cards only, in hundredths of the currency unit.
 * @property {Metadata} [metaData] For example the recipient's name and a message.
 * @property {GuestClient} [client] Guests only. Leave out when the customer is signed in.
 */
/**
 * A use of a gift card.
 * @typedef {object} GiftCardUsage
 * @property {string} id
 * @property {string} [purchaseId]
 * @property {string} [reservationId] The booking it paid for.
 * @property {string} [subscriptionItemID] The membership contract it paid for.
 * @property {string} status `used` or `cancelled`.
 * @property {number} amount
 * @property {string} currency
 * @property {string} [createdAt]
 */
/**
 * A bought gift card.
 * @typedef {object} GiftCardOrder
 * @property {string} id
 * @property {string} giftCardId
 * @property {string} [clientId]
 * @property {string} [code] The code to redeem, for example `A7K2-9QX4`.
 * @property {number} amount
 * @property {string} currency
 * @property {string} status `pending_payment`, `active`, `inactive`, `failed` or `refunded`.
 * @property {string} [validUntil]
 * @property {string} [expiresAt]
 * @property {string} [giftCardName]
 * @property {number} [balance] What is left on the card, in hundredths of `currency`. Only on myPurchases and myPurchase, not on the purchase answer.
 * @property {GiftCardUsage[]} [usages]
 * @property {Metadata} [metaData]
 * @property {string} [createdAt]
 * @property {string} [updatedAt]
 */
/**
 * The result of a gift card purchase.
 * @typedef {object} GiftCardPurchaseResult
 * @property {GiftCardOrder} item
 * @property {string} [paymentURL] Send the buyer here to pay.
 * @property {string} [expiresAt]
 * @property {number} price
 * @property {string} currency
 * @property {number} [tax]
 * @property {number} [taxRate]
 * @property {boolean} [taxInclusive]
 */
/**
 * Whether a payment return URL really came from Bookla.
 * @typedef {object} RedirectCheck
 * @property {boolean} valid
 * @property {string} [reason] Why not, for example `signature_expired` or `signature_mismatch`.
 */
/**
 * The parts of an ISO 8601 duration.
 * @typedef {object} DurationParts
 * @property {number} years
 * @property {number} months
 * @property {number} weeks
 * @property {number} days
 * @property {number} hours
 * @property {number} minutes
 * @property {number} seconds
 * @property {number | null} totalSeconds Total seconds, counting a day as 86,400 seconds. Null when the duration has years or months.
 */
/**
 * An RFC 3339 window.
 * @typedef {object} DayRange
 * @property {string} from
 * @property {string} to
 */
// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------
/**
 * HTTP methods the API uses.
 * @typedef {"GET" | "POST" | "PATCH" | "DELETE"} HttpMethod
 */
/**
 * Which credential a route takes. Exactly one is sent per request:
 * `key` the website key; `token` the customer's access token; `keyOrToken` the token when signed in,
 * otherwise the key; `refresh` the refresh token; `none` nothing (guest manage links, payment return).
 * @typedef {"key" | "token" | "keyOrToken" | "refresh" | "none"} AuthMode
 */
/**
 * One route: method, path under /api/v1, credential.
 * @typedef {readonly [ HttpMethod, string, AuthMode ]} Endpoint
 */
/** Every route the client calls, by method name. Paths are relative to /api/v1. */
export const ENDPOINTS = /** @satisfies {Record<string, Endpoint>} */ (/** @type {const} */ ({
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
}));
/**
 * A method name of the client, for example `services.list`.
 * @typedef {keyof typeof ENDPOINTS} EndpointName
 */
// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------
/** Every failed call throws this. */
export class BooklaError extends Error {
    /**
     * @param {number} status The HTTP status, or 0.
     * @param {string} code The API's error code.
     * @param {string} message A human-readable message.
     * @param {unknown} [details] Extra data from the API.
     * @param {number} [retryAfter] Seconds to wait before trying again.
     */
    constructor(status, code, message, details, retryAfter) {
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
/**
 * Values for a request's query string. Arrays repeat the key.
 * @typedef {Record<string, string | number | boolean | string[] | undefined>} QueryValues
 */
/**
 * The parts of one call.
 * @typedef {object} CallParams
 * @property {Record<string, string>} [path]
 * @property {QueryValues} [query]
 * @property {unknown} [body]
 */
const REFRESH_MARGIN_MS = 30000;
/**
 * Creates a client for one company.
 * @param {BooklaClientOptions} options Region, website key, company, and optional token storage.
 * @returns The client, with one method per API route grouped by topic.
 */
export function createBooklaClient(options) {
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
    /** @type {typeof fetch} */
    const fetchFn = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    /** @type {BooklaTokens | null} */
    let memoryTokens = null;
    /** @type {() => BooklaTokens | null | Promise<BooklaTokens | null>} */
    const readTokens = options.getTokens ?? (() => memoryTokens);
    /** @type {(tokens: BooklaTokens | null) => void | Promise<void>} */
    const writeTokens = options.setTokens ??
        ((tokens) => {
            memoryTokens = tokens;
        });
    /** @type {Promise<BooklaTokens | null> | null} */
    let refreshing = null;
    /** Above 0 while signOut runs: a refresh that lands then ends its new pair instead of storing it. */
    let signingOut = 0;
    /**
     * Sends one HTTP request with exactly one credential.
     * @param {HttpMethod} method The HTTP method.
     * @param {string} url The full URL.
     * @param {{ key?: string; bearer?: string }} credential What to authenticate with.
     * @param {unknown} body A JSON body, if any.
     * @returns {Promise<Response>} The raw response.
     */
    async function send(method, url, credential, body) {
        /** @type {Record<string, string>} */
        const headers = { Accept: "application/json" };
        if (credential.key)
            headers["x-api-key"] = credential.key;
        if (credential.bearer)
            headers["Authorization"] = `Bearer ${credential.bearer}`;
        /** @type {RequestInit} */
        const init = { method, headers };
        if (body !== undefined) {
            headers["Content-Type"] = "application/json";
            init.body = JSON.stringify(body);
        }
        try {
            return await fetchFn(url, init);
        }
        catch (err) {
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
     * @returns {Promise<BooklaTokens | null>} The new pair, or null when there is none (signed out, or the refresh was refused).
     */
    function refreshTokens() {
        if (!refreshing) {
            refreshing = (async () => {
                const current = await readTokens();
                if (!current || !current.refreshToken)
                    return null;
                const res = await send("POST", baseUrl + ENDPOINTS["auth.refresh"][1], { bearer: current.refreshToken }, undefined);
                if (!res.ok) {
                    if (res.status === 400 || res.status === 401 || res.status === 403) {
                        // A refresh ends the old pair at once. If another tab or client refreshed meanwhile, the
                        // store holds a newer pair: keep it instead of signing the customer out.
                        const latest = await readTokens();
                        if (latest && latest.refreshToken && latest.refreshToken !== current.refreshToken)
                            return latest;
                        await writeTokens(null);
                        return null;
                    }
                    await parseResponse(res); // throws: the answer is not ok
                    return null;
                }
                // An answer that is not a token pair (a proxy's HTML page, an empty object) is an error, and the
                // stored pair is kept: storing it would sign the customer out without saying so.
                const fresh = asTokens(await parseResponse(res), res.status);
                // The customer may have signed out (here or in another tab) while this refresh ran. Then the
                // new pair must not be stored: end it on the server and keep what the store holds now.
                const latest = await readTokens();
                if (signingOut > 0 || !latest || latest.refreshToken !== current.refreshToken) {
                    await send("POST", baseUrl + ENDPOINTS["auth.signOut"][1], { bearer: fresh.refreshToken }, undefined).catch(() => undefined);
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
     * @template [T=unknown]
     * @param {EndpointName} name The method name, a key of ENDPOINTS.
     * @param {CallParams} [params] Path values, query and body.
     * @returns {Promise<T>} The parsed JSON answer; undefined for 204.
     */
    async function call(name, params = {}) {
        const [method, template, auth] = ENDPOINTS[name];
        const url = baseUrl + fillPath(template, { companyID: options.companyId, ...params.path }) + toQuery(params.query);
        if (auth === "none")
            return parseResponse(await send(method, url, {}, params.body));
        if (auth === "key")
            return parseResponse(await send(method, url, { key: options.apiKey }, params.body));
        if (auth === "refresh") {
            const tokens = await readTokens();
            if (!tokens || !tokens.refreshToken)
                throw notSignedIn();
            return parseResponse(await send(method, url, { bearer: tokens.refreshToken }, params.body));
        }
        let tokens = await readTokens();
        if (tokens && isExpired(tokens)) {
            const stored = tokens;
            try {
                tokens = await refreshTokens();
            }
            catch (err) {
                // Bookla could not refresh (a server error, no network); the tokens are kept. Use the access
                // token while it still works, otherwise report that failure, not a sign-out.
                if (hasRunOut(stored))
                    throw err;
                tokens = stored;
            }
        }
        if (!tokens) {
            if (auth === "token")
                throw notSignedIn();
            return parseResponse(await send(method, url, { key: options.apiKey }, params.body));
        }
        let res = await send(method, url, { bearer: tokens.accessToken }, params.body);
        if (res.status === 401) {
            // Another call may have refreshed while this one was in flight (a refresh ends the old pair):
            // retry with the stored pair if it is newer, and refresh only if it is not.
            const latest = await readTokens();
            const next = latest && latest.accessToken !== tokens.accessToken ? latest : await refreshTokens();
            if (next)
                res = await send(method, url, { bearer: next.accessToken }, params.body);
        }
        return parseResponse(res);
    }
    /**
     * Adds the client's company to a body that has none.
     * @template {{ companyID?: string }} B
     * @param {B} body A request body with an optional companyID.
     * @returns {B} The body with companyID set.
     */
    function withCompany(body) {
        return { ...body, companyID: body.companyID ?? options.companyId };
    }
    const services = {
        /**
         * Lists the company's services.
         * @returns {Promise<Service[]>} The services.
         */
        list: () => call("services.list"),
        /**
         * Gets one service.
         * @param {string} serviceId The service.
         * @returns {Promise<Service>} The service.
         */
        get: (serviceId) => call("services.get", { path: { serviceID: serviceId } }),
        /**
         * Free start times in a window, keyed by resource ID.
         * @param {string} serviceId The service.
         * @param {AvailabilityRequest} request The window, plus duration, spots or tickets as the service type needs.
         * @returns {Promise<TimesResponse>} The times and the company's time zone.
         */
        times: (serviceId, request) => call("services.times", { path: { serviceID: serviceId }, body: request }),
        /**
         * Days with at least one free start time, keyed by resource ID.
         * @param {string} serviceId The service.
         * @param {AvailabilityRequest} request The same body as times.
         * @returns {Promise<DatesResponse>} The dates and the company's time zone.
         */
        dates: (serviceId, request) => call("services.dates", { path: { serviceID: serviceId }, body: request }),
    };
    const resources = {
        /**
         * Lists the company's resources.
         * @returns {Promise<Resource[]>} The resources, each with its services.
         */
        list: () => call("resources.list"),
        /**
         * Gets one resource.
         * @param {string} resourceId The resource.
         * @returns {Promise<Resource>} The resource.
         */
        get: (resourceId) => call("resources.get", { path: { resourceID: resourceId } }),
    };
    const bookings = {
        /**
         * Creates a booking: as a guest with `client`, or as the signed-in customer without it.
         * @param {BookingRequest} request The chosen slot and booking details.
         * @returns {Promise<Booking>} The booking. Redirect to paymentURL when it is set.
         */
        create: (request) => call("bookings.create", { body: withCompany(request) }),
        /**
         * Creates several bookings paid with one payment.
         * @param {BookingRequest[]} requests The bookings, all for this company.
         * @returns {Promise<BulkBookingResult>} The bookings and one paymentURL.
         */
        createBulk: (requests) => call("bookings.createBulk", { body: { bookings: requests.map((r) => withCompany(r)) } }),
        /**
         * The signed-in customer's bookings, the latest start first.
         * @param {ListOptions} [list] Paging: 10 a page by default, at most 100.
         * @returns {Promise<BookingList>} One page of bookings; read on with `offset` until a page holds fewer than `limit` (take `total` from the first page only: later pages can answer `0`).
         */
        list: (list = {}) => call("bookings.list", { query: { limit: list.limit, offset: list.offset } }),
        /**
         * One booking of the signed-in customer.
         * @param {string} bookingId The booking.
         * @returns {Promise<Booking>} The booking.
         */
        get: (bookingId) => call("bookings.get", { path: { bookingID: bookingId } }),
        /**
         * Cancels a booking of the signed-in customer. Refunds follow the merchant's rules.
         * @param {string} bookingId The booking.
         * @param {Metadata} [metaData] Optional data, for example a reason.
         * @returns {Promise<Booking>} The cancelled booking.
         */
        cancel: (bookingId, metaData) => call("bookings.cancel", { path: { bookingID: bookingId }, body: metaData ? { metaData } : {} }),
        /**
         * Moves a booking of the signed-in customer to a new start time on the same resource.
         * @param {string} bookingId The booking.
         * @param {RescheduleRequest} request The new start time.
         * @returns {Promise<Booking>} The moved booking.
         */
        reschedule: (bookingId, request) => call("bookings.reschedule", { path: { bookingID: bookingId }, body: request }),
    };
    const guestBooking = {
        /**
         * Opens a booking by its access token. Sends no credentials.
         * @param {string} accessToken The booking's access token.
         * @returns {Promise<ManagedBooking>} The booking with what the guest may do.
         */
        get: (accessToken) => call("guestBooking.get", { path: { accessToken } }),
        /**
         * Free start times to move the booking to.
         * @param {string} accessToken The booking's access token.
         * @param {TimeWindow} window The window to search.
         * @returns {Promise<TimesResponse>} Times keyed by the booking's resource.
         */
        times: (accessToken, window) => call("guestBooking.times", { path: { accessToken }, query: { from: window.from, to: window.to } }),
        /**
         * Days with free start times to move the booking to.
         * @param {string} accessToken The booking's access token.
         * @param {TimeWindow} window The window to search.
         * @returns {Promise<DatesResponse>} Dates keyed by the booking's resource.
         */
        dates: (accessToken, window) => call("guestBooking.dates", { path: { accessToken }, query: { from: window.from, to: window.to } }),
        /**
         * Moves the booking. Open it again afterwards: the answer is the bare booking.
         * @param {string} accessToken The booking's access token.
         * @param {string} startTime A startTime from guestBooking.times, unchanged.
         * @returns {Promise<Booking>} The moved booking.
         */
        reschedule: (accessToken, startTime) => call("guestBooking.reschedule", { path: { accessToken }, body: { startTime } }),
        /**
         * Cancels the booking, refunding prepaid bookings by the merchant's rules. Confirm with the guest first.
         * @param {string} accessToken The booking's access token.
         * @param {Metadata} [metaData] Optional data, for example `{ cancellationReason }`.
         * @returns {Promise<Booking>} The cancelled booking.
         */
        cancel: (accessToken, metaData) => call("guestBooking.cancel", { path: { accessToken }, body: metaData ? { metaData } : {} }),
    };
    const codes = {
        /**
         * Checks a promo, gift card or membership code against the booking the customer is about to make.
         * @param {string} code The code as typed.
         * @param {CodeCheckRequest} request The booking: service, resource, start time, spots and so on.
         * @returns {Promise<CodeCheckResult>} Whether it applies and the price with it.
         */
        validate: (code, request) => call("codes.validate", { path: { code }, body: { ...withCompany(request), code } }),
        /**
         * Checks a promo code alone. Prefer codes.validate, which checks every kind of code against the real booking.
         * @param {PromoCodeCheckRequest} request The code and what it would apply to.
         * @returns {Promise<PromoCodeCheckResult>} Whether it is valid and the discount.
         */
        validatePromoCode: (request) => call("codes.validatePromoCode", { body: request }),
    };
    const addons = {
        /**
         * Add-ons and add-on groups of a service.
         * @param {string} serviceId The service.
         * @returns {Promise<ServiceAddons>} The add-ons, in display order.
         */
        forService: (serviceId) => call("addons.forService", { path: { serviceID: serviceId } }),
        /**
         * Checks and prices an add-on choice. Call it when the choice or the duration changes.
         * @param {string} serviceId The service.
         * @param {AddonCheckRequest} request The booking's duration and the chosen add-ons.
         * @returns {Promise<AddonCheckResult>} The priced lines and totals.
         */
        validate: (serviceId, request) => call("addons.validate", { path: { serviceID: serviceId }, body: request }),
        /**
         * Add-ons offered with a membership.
         * @param {string} subscriptionId The membership.
         * @returns {Promise<MembershipAddons>} The add-ons, in display order.
         */
        forMembership: (subscriptionId) => call("addons.forMembership", { path: { subscriptionID: subscriptionId } }),
    };
    const auth = {
        /**
         * Emails a 6-digit sign-in code. Needs the Client Login plugin on the company.
         * @param {string} email The customer's email.
         * @returns {Promise<CodeRequestResult>} How long the code works and when another can be asked for.
         */
        requestCode: (email) => call("auth.requestCode", { body: { email } }),
        /**
         * Signs the customer in with the emailed code and stores the tokens.
         * @param {VerifyCodeRequest} request The email, the code, and names for a new customer.
         * @returns {Promise<BooklaTokens>} The tokens.
         */
        verifyCode: async (request) => {
            const tokens = asTokens(await call("auth.verifyCode", { body: request }), 200);
            await writeTokens(tokens);
            return tokens;
        },
        /**
         * Signs in a member of a site that uses Outseta, and stores the tokens. Needs the merchant's Outseta plugin.
         * @param {string} outsetaToken The member's Outseta access token.
         * @returns {Promise<BooklaTokens>} The tokens.
         */
        signInWithOutseta: async (outsetaToken) => {
            const tokens = asTokens(await call("auth.signInWithOutseta", { body: { token: outsetaToken } }), 200);
            await writeTokens(tokens);
            return tokens;
        },
        /**
         * Gets a new token pair now. The client also does this by itself when a token runs out.
         * Throws a BooklaError on any failure other than a refusal (no network, a server error, a rate
         * limit, or an answer that is not a token pair: code `invalid_response`); the tokens are kept then.
         * @returns {Promise<BooklaTokens | null>} The new tokens, or null when the customer is signed out.
         */
        refresh: () => refreshTokens(),
        /**
         * Signs out: ends this token pair on the server and forgets it here, even if the server call fails.
         * @returns {Promise<boolean>} True when the server confirmed.
         */
        signOut: async () => {
            // A refresh already on its way would store a newer pair after this: wait for it, so the pair
            // ended below is the newest one.
            if (refreshing)
                await refreshing.catch(() => null);
            signingOut++;
            try {
                await call("auth.signOut");
                return true;
            }
            catch {
                return false;
            }
            finally {
                await writeTokens(null);
                signingOut--;
            }
        },
        /**
         * Stores tokens your own backend got for its user (the backend exchange), or null to forget them.
         * @param {BooklaTokens | null} tokens The token pair, or null.
         * @returns {Promise<void>} Nothing.
         */
        setTokens: async (tokens) => {
            await writeTokens(tokens);
        },
        /**
         * The stored tokens, if any.
         * @returns {Promise<BooklaTokens | null>} The tokens or null.
         */
        getTokens: async () => (await readTokens()) ?? null,
        /**
         * Whether tokens are stored. It does not ask the server.
         * @returns {Promise<boolean>} True when signed in.
         */
        isSignedIn: async () => Boolean(await readTokens()),
    };
    const account = {
        /**
         * The signed-in customer's profile.
         * @returns {Promise<Profile>} The profile.
         */
        profile: () => call("account.profile"),
        /**
         * The signed-in customer's payments.
         * @returns {Promise<PaymentList>} The payments.
         */
        payments: () => call("account.payments"),
        /**
         * One payment of the signed-in customer.
         * @param {string} transactionId The payment.
         * @returns {Promise<Payment>} The payment.
         */
        payment: (transactionId) => call("account.payment", { path: { transactionID: transactionId } }),
        /**
         * The signed-in customer's refunds, newest first.
         * @returns {Promise<RefundList>} The refunds.
         */
        refunds: () => call("account.refunds"),
        /**
         * The refund of one booking or purchase. A 404 means it has none.
         * @param {string} itemId The booking or purchase.
         * @returns {Promise<Refund>} The refund.
         */
        refund: (itemId) => call("account.refund", { path: { itemID: itemId } }),
    };
    const memberships = {
        /**
         * Memberships, passes and packages for sale.
         * @param {string[]} [ids] Only these memberships, if given.
         * @returns {Promise<Membership[]>} The memberships.
         */
        list: (ids) => call("memberships.list", { query: { ids: ids && ids.length ? ids : undefined } }),
        /**
         * Buys memberships: as a guest with `client`, or as the signed-in customer.
         * @param {MembershipPurchaseRequest} request The memberships, add-ons and an optional gift card code.
         * @returns {Promise<MembershipPurchaseResult>} The contracts and what is left to pay.
         */
        purchase: (request) => call("memberships.purchase", { body: request }),
        /**
         * Prices a purchase with a code without buying.
         * @param {MembershipPurchaseRequest} request The same body as purchase, with `code`.
         * @returns {Promise<CodePreview>} The price before and after the code.
         */
        validatePurchaseCode: (request) => call("memberships.validatePurchaseCode", { body: request }),
        /**
         * The signed-in customer's memberships.
         * @returns {Promise<MembershipContract[]>} The contracts.
         */
        myPurchases: () => call("memberships.myPurchases"),
        /**
         * One membership of the signed-in customer.
         * @param {string} itemId The contract.
         * @returns {Promise<MembershipContract>} The contract.
         */
        myPurchase: (itemId) => call("memberships.myPurchase", { path: { itemID: itemId } }),
        /**
         * Renews memberships of the signed-in customer.
         * @param {RenewRequest} request The contract IDs.
         * @returns {Promise<MembershipPurchaseResult>} The renewed contracts and what is left to pay.
         */
        renew: (request) => call("memberships.renew", { body: request }),
        /**
         * The signed-in customer's cart.
         * @returns {Promise<MembershipCart>} The cart.
         */
        cart: () => call("memberships.cart"),
        /**
         * Adds memberships to the cart. The same membership twice in one call makes one row.
         * @param {MembershipItemRequest[]} items The memberships and their add-ons.
         * @returns {Promise<MembershipCart>} The cart.
         */
        addToCart: (items) => call("memberships.addToCart", { body: { items } }),
        /**
         * Removes a row from the cart.
         * @param {string} itemId The cart row.
         * @returns {Promise<MembershipCart>} The cart.
         */
        removeFromCart: (itemId) => call("memberships.removeFromCart", { path: { itemID: itemId } }),
        /**
         * Checks out the cart, with an optional gift card code.
         * @param {string} [code] A gift card code, if any.
         * @returns {Promise<MembershipPurchaseResult>} The contracts and what is left to pay.
         */
        checkout: (code) => call("memberships.checkout", { body: code ? { code } : {} }),
        /**
         * Prices the cart with a code without checking out.
         * @param {string} code The code.
         * @returns {Promise<CodePreview>} The price before and after the code.
         */
        validateCartCode: (code) => call("memberships.validateCartCode", { body: { code } }),
        /**
         * Cancels an auto-renewing membership.
         * @param {string} itemId The contract.
         * @param {boolean} cancelAtPeriodEnd True to keep it until the paid period ends; false to end it now.
         * @returns {Promise<void>} Nothing.
         */
        cancelRecurring: (itemId, cancelAtPeriodEnd) => call("memberships.cancelRecurring", {
            body: { company_id: options.companyId, item_id: itemId, cancel_at_period_end: cancelAtPeriodEnd },
        }),
        /**
         * A link to the payment provider's page where the customer manages an auto-renewing membership.
         * @param {string} itemId The contract.
         * @param {string} returnUrl Where the provider sends the customer back.
         * @returns {Promise<{ url: string }>} The link.
         */
        portalLink: (itemId, returnUrl) => call("memberships.portalLink", {
            body: { company_id: options.companyId, item_id: itemId, return_url: returnUrl },
        }),
    };
    const giftCards = {
        /**
         * Gift cards for sale.
         * @returns {Promise<GiftCard[]>} The gift cards.
         */
        list: () => call("giftCards.list"),
        /**
         * Buys a gift card: as a guest with `client`, or as the signed-in customer.
         * @param {GiftCardPurchaseRequest} request The card, the amount for custom cards, and the buyer.
         * @returns {Promise<GiftCardPurchaseResult>} The pending order and the paymentURL.
         */
        purchase: (request) => call("giftCards.purchase", { body: request }),
        /**
         * The signed-in customer's gift cards, with their uses.
         * @returns {Promise<GiftCardOrder[]>} The orders.
         */
        myPurchases: () => call("giftCards.myPurchases"),
        /**
         * One gift card of the signed-in customer.
         * @param {string} itemId The order.
         * @returns {Promise<GiftCardOrder>} The order.
         */
        myPurchase: (itemId) => call("giftCards.myPurchase", { path: { itemID: itemId } }),
    };
    const paymentReturn = {
        /**
         * Checks that the query of a payment return URL was signed by Bookla. Works only within 5 minutes of the redirect.
         * @param {string | URLSearchParams | Record<string, string>} params The return page's query: `location.search`, a URLSearchParams, or a plain object.
         * @returns {Promise<RedirectCheck>} Whether the signature is valid, and why not.
         */
        verify: (params) => call("paymentReturn.verify", { query: queryFromParams(params) }),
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
/**
 * The client returned by createBooklaClient.
 * @typedef {ReturnType<typeof createBooklaClient>} BooklaClient
 */
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
/**
 * Formats a Bookla amount as money. Bookla amounts are hundredths of the currency unit for every
 * currency, JPY included: 1050 is €10.50, and 105000 is ¥1,050.
 * @param {number} amount The amount as the API gives it.
 * @param {string | undefined} currency ISO 4217 code, for example `EUR`. Without one, the number alone is formatted.
 * @param {string} [locale] A BCP 47 locale; the user's when left out.
 * @returns {string} For example `€10.50`.
 */
export function formatMoney(amount, currency, locale) {
    const units = amount / 100;
    if (!currency)
        return new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(units);
    return new Intl.NumberFormat(locale, { style: "currency", currency }).format(units);
}
/**
 * Formats an RFC 3339 time in a time zone, normally the company's.
 * @param {string} iso The time, for example a slot's startTime.
 * @param {string} timeZone IANA zone from the API, for example `Europe/Riga`.
 * @param {string} [locale] A BCP 47 locale; the user's when left out.
 * @param {Intl.DateTimeFormatOptions} [format] Intl options; date and time by default.
 * @returns {string} The formatted time.
 */
export function formatInZone(iso, timeZone, locale, format = { dateStyle: "medium", timeStyle: "short" }) {
    return new Intl.DateTimeFormat(locale, { ...format, timeZone }).format(new Date(iso));
}
/**
 * Splits an ISO 8601 duration such as `PT1H30M` or `P2D`.
 * @param {string} iso The duration.
 * @returns {DurationParts} Its parts and total seconds.
 */
export function parseDuration(iso) {
    const match = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(iso);
    if (!match || iso === "P" || iso.endsWith("T")) {
        throw new RangeError(`Not an ISO 8601 duration: ${iso}`);
    }
    /**
     * @param {number} i
     * @returns {number}
     */
    const n = (i) => (match[i] ? Number(match[i]) : 0);
    const parts = {
        years: n(1),
        months: n(2),
        weeks: n(3),
        days: n(4),
        hours: n(5),
        minutes: n(6),
        seconds: n(7),
    };
    const totalSeconds = parts.years || parts.months
        ? null
        : ((parts.weeks * 7 + parts.days) * 24 + parts.hours) * 3600 + parts.minutes * 60 + parts.seconds;
    return { ...parts, totalSeconds };
}
/**
 * The start and end of a calendar day in a time zone, as UTC times for the times and dates requests.
 * @param {string} date The day, `YYYY-MM-DD`.
 * @param {string} timeZone IANA zone, normally the company's.
 * @returns {DayRange} `from` at 00:00:00 and `to` at 23:59:59 of that day in the zone.
 */
export function dayRangeInZone(date, timeZone) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (!match)
        throw new RangeError(`Not a YYYY-MM-DD date: ${date}`);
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
 * @param {string} template A path with `{name}` placeholders.
 * @param {Record<string, string>} values The values.
 * @returns {string} The path.
 */
function fillPath(template, values) {
    return template.replace(/\{(\w+)\}/g, (_whole, key) => {
        const value = values[key];
        if (value === undefined || value === "")
            throw new TypeError(`Missing ${key} for ${template}`);
        return encodeURIComponent(value);
    });
}
/**
 * Builds a query string, skipping undefined values.
 * @param {QueryValues | undefined} query The values.
 * @returns {string} `?a=1&b=2`, or an empty string.
 */
function toQuery(query) {
    if (!query)
        return "";
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
        if (value === undefined)
            continue;
        if (Array.isArray(value))
            value.forEach((v) => search.append(key, v));
        else
            search.append(key, String(value));
    }
    const text = search.toString();
    return text ? `?${text}` : "";
}
/**
 * Turns a return page's query into plain values.
 * @param {string | URLSearchParams | Record<string, string>} params `location.search`, a full URL, a URLSearchParams or an object.
 * @returns {QueryValues} The values.
 */
function queryFromParams(params) {
    /** @type {URLSearchParams} */
    let search;
    if (typeof params === "string") {
        search = /^https?:\/\//i.test(params) ? new URL(params).searchParams : new URLSearchParams(params);
    }
    else if (params instanceof URLSearchParams) {
        search = params;
    }
    else {
        search = new URLSearchParams(params);
    }
    /** @type {QueryValues} */
    const out = {};
    search.forEach((value, key) => {
        if (!(key in out))
            out[key] = value;
    });
    return out;
}
/**
 * Reads a response: JSON on success, a BooklaError otherwise.
 * @template [T=unknown]
 * @param {Response} res The response.
 * @returns {Promise<T>} The parsed body; undefined for 204 or an empty body.
 */
async function parseResponse(res) {
    const text = res.status === 204 ? "" : await res.text();
    /** @type {unknown} */
    let data = undefined;
    if (text) {
        try {
            data = JSON.parse(text);
        }
        catch {
            data = text;
        }
    }
    if (res.ok)
        return /** @type {T} */ (data);
    const body = data && typeof data === "object" ? (/** @type {Record<string, unknown>} */ (data)) : {};
    const code = typeof body["code"] === "string" && body["code"]
        ? body["code"]
        : typeof body["error"] === "string" && body["error"]
            ? body["error"]
            : `http_${res.status}`;
    const message = typeof body["message"] === "string" && body["message"]
        ? body["message"]
        : typeof data === "string" && data
            ? data
            : res.statusText || `HTTP ${res.status}`;
    throw new BooklaError(res.status, code, message, body["details"], retryAfterSeconds(res.headers.get("Retry-After")));
}
/**
 * Reads a Retry-After header, given in seconds or as an HTTP date.
 * @param {string | null} header The header value.
 * @returns {number | undefined} Seconds to wait, or undefined.
 */
function retryAfterSeconds(header) {
    if (!header)
        return undefined;
    const seconds = Number(header);
    if (Number.isFinite(seconds))
        return Math.max(0, Math.ceil(seconds));
    const at = Date.parse(header);
    return Number.isNaN(at) ? undefined : Math.max(0, Math.ceil((at - Date.now()) / 1000));
}
/**
 * Whether the access token has run out or is about to.
 * @param {BooklaTokens} tokens The stored tokens.
 * @returns {boolean} True when a refresh is due.
 */
function isExpired(tokens) {
    if (!tokens.expiresAt)
        return false;
    const at = Date.parse(tokens.expiresAt);
    return !Number.isNaN(at) && at - REFRESH_MARGIN_MS <= Date.now();
}
/**
 * Checks that an answer is a token pair before it is stored.
 * @throws BooklaError with code `invalid_response` when it is not one (the answer is not repeated: it may hold a token).
 * @param {unknown} data The parsed answer.
 * @param {number} status The answer's HTTP status, for the error.
 * @returns {BooklaTokens} The pair.
 */
function asTokens(data, status) {
    const pair = /** @type {Partial<BooklaTokens> | null} */ (data);
    if (pair &&
        typeof pair === "object" &&
        typeof pair.accessToken === "string" &&
        pair.accessToken !== "" &&
        typeof pair.refreshToken === "string" &&
        pair.refreshToken !== "") {
        return /** @type {BooklaTokens} */ (pair);
    }
    throw new BooklaError(status, "invalid_response", "Bookla's answer is not a token pair.");
}
/**
 * Whether the access token has really run out (no margin).
 * @param {BooklaTokens} tokens The stored tokens.
 * @returns {boolean} True when the access token can no longer be used.
 */
function hasRunOut(tokens) {
    if (!tokens.expiresAt)
        return false;
    const at = Date.parse(tokens.expiresAt);
    return !Number.isNaN(at) && at <= Date.now();
}
/**
 * The error for a customer route called while signed out.
 * @returns {BooklaError} The error.
 */
function notSignedIn() {
    return new BooklaError(401, "not_signed_in", "This needs a signed-in customer: sign in first.");
}
/**
 * The UTC time of 00:00 on a date in a time zone.
 * @param {number} year The year.
 * @param {number} month The month, 1 to 12.
 * @param {number} day The day; may overflow into the next month.
 * @param {string} timeZone The IANA zone.
 * @returns {number} Milliseconds since the epoch.
 */
function zonedMidnight(year, month, day, timeZone) {
    const guess = Date.UTC(year, month - 1, day);
    const first = guess - zoneOffset(guess, timeZone);
    const second = guess - zoneOffset(first, timeZone);
    return second;
}
/**
 * How far a time zone is ahead of UTC at an instant.
 * @param {number} instant Milliseconds since the epoch.
 * @param {string} timeZone The IANA zone.
 * @returns {number} The offset in milliseconds.
 */
function zoneOffset(instant, timeZone) {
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
    /**
     * @param {string} type
     * @returns {number}
     */
    const get = (type) => Number(parts.find((p) => p.type === type)?.value);
    const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
    return asUtc - Math.floor(instant / 1000) * 1000;
}
/**
 * Formats epoch milliseconds as RFC 3339 in UTC, without fractions.
 * @param {number} ms Milliseconds since the epoch.
 * @returns {string} For example `2026-06-15T22:00:00Z`.
 */
function toRfc3339(ms) {
    return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
}
