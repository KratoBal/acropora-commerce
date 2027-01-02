import {
  authenticate,
  defineMiddlewares,
  validateAndTransformBody,
  validateAndTransformQuery,
} from "@medusajs/framework/http";

import { AdminPostPickupSkip } from "./admin/order-attention/pickup-skip/validators";
import {
  allowClientCustomerMetadata,
  refuseCustomerMetadataUpdate,
} from "./refuse-client-customer-metadata";
import {
  AdminGetCommerceSettingsParams,
  AdminUpdateCommerceSetting,
  AdminUpsertCommerceSetting,
} from "./admin/commerce-settings/validators";
import { AdminPutShippingPaymentRules } from "./admin/shipping-payment-rules/validators";
import { AdminStorefrontRevalidate } from "./admin/storefront-revalidate/validators";
import { AdminIssueGiftCard } from "./admin/gift-cards/validators";
import { AdminPutGiftCardDesigns } from "./admin/gift-card-designs/validators";
import {
  AdminGetShippingAttributesParams,
  AdminShippingAttributeFlags,
  AdminUpsertShippingAttribute,
} from "./admin/shipping-attributes/validators";
import {
  StoreGetPaymentOptionsParams,
  StorePostPaymentOptions,
} from "./store/payment-options/validators";
import { StoreGetShippingClassParams } from "./store/shipping-class/validators";
import { StorePostSutyerakQuestion } from "./store/sutyerak/questions/validators";
import { PostSutyerakOffers } from "./sutyerak/offers/validators";
import { StoreGetTaxLookupParams } from "./store/tax-lookup/validators";
import { StoreGetProductShippingParams } from "./store/product-shipping/validators";
import { StoreGetShippingLinesParams } from "./store/shipping-lines/validators";
import { StoreGetCartHoldsParams } from "./store/cart-holds/validators";
import { StoreGetPickupShortageParams } from "./store/pickup-shortage/validators";
import { AdminPutProductKnowledge } from "./admin/product-knowledge/validators";
import {
  AdminPutBrand,
  AdminPutProductBrand,
} from "./admin/brands/validators";
import { AdminPutUrlRedirects } from "./admin/url-redirects/validators";
import { AdminPutLandingPage } from "./admin/landing-pages/validators";
import { AdminPutHomepageContent } from "./admin/homepage-content/validators";
import { AdminPostCustomerText } from "./admin/customer-texts/validators";
import {
  AdminResendOrderStatusNotification,
  AdminTransitionOrderBusinessStatus,
} from "./admin/order-business-status/validators";
import { AdminClearShippingTracking, AdminOrderShippingNotice } from "./admin/order-shipping-notice/validators";
import { AdminPostOrderSplit } from "./admin/order-split/validators";
import { AdminPostOrderCustomLine } from "./admin/orders/[id]/custom-lines/validators";
import { AdminPostOrderStockSettlement } from "./admin/order-stock-settlement/validators";
import { StorePostCartNotes } from "./store/cart-notes/validators";
import { StorePostCartLocale } from "./store/cart-locale/validators";
import { StorePostNewsletterSubscription, StorePostNewsletterToken } from "./store/newsletter-subscriptions/validators";
import { StorePostStockAlert, StorePostStockAlertToken } from "./store/stock-alerts/validators";
import { AdminPutLivestockArrivals } from "./admin/livestock-arrivals/validators";
import { AdminPostOrderNotes } from "./admin/order-notes/validators";
import { AdminPostFailedRefundNoteReopen, AdminPostFailedRefundNoteSettle } from "./admin/order-failed-refund-note/validators"
import { AdminPostManualRefundSettle, AdminPostTransferRefund } from "./admin/order-manual-refund/validators"
import { AdminDeleteCustomerAccount } from "./admin/customers/[id]/delete-account/validators";
import { AdminGetLoyaltyParams, AdminPostLoyaltyAdjustment } from "./admin/loyalty/validators";
import { StoreGetLoyaltyParams } from "./store/customers/me/loyalty/validators";
import {
  AdminGetOrderPickupPointsParams,
  AdminPostOrderPickupPoint,
  AdminPostOrderShippingMethod,
} from "./admin/order-shipping/validators";
import { AdminGetWebshopMailOutboxParams, AdminPostWebshopMailDiscard } from "./admin/webshop-mail/outbox/validators";
import { AdminGetTestMailsParams } from "./admin/test-mails/validators";
import { announceSelfDataChange } from "./store/customers/me/self-data-changed";
import {
  AdminRecordTransferReceipt,
  AdminReleaseOrderPaymentHold,
  AdminSendOrderPaymentLink,
  AdminSwitchOrderToTransfer,
} from "./admin/order-payment/validators";
import { StoreOrderPaymentEmptyBody } from "./store/order-payment/validators";
import {
  AdminAddStaffCartItem,
  AdminChangeStaffCartContact,
  AdminCreateStaffCart,
  AdminSendStaffCartLink,
  AdminSetStaffCartLine,
} from "./admin/staff-carts/validators";
import { StoreOpenStaffCartLink, StoreViewStaffCartLink } from "./store/staff-cart-link/validators";
import { StoreChangePassword } from "./store/customers/me/password/validators";
import { StoreDeleteAccount } from "./store/customers/me/delete/validators";
import { StorePostAddressConfirm } from "./store/customers/me/address-confirmation/validators";
import { StoreGetFoxpostPickupPointsParams } from "./store/foxpost/pickup-points/validators";
import { StoreGetGlsPickupPointsParams } from "./store/gls/pickup-points/validators";
import { StoreGetMplPickupPointsParams } from "./store/mpl/pickup-points/validators";
import { StorePostCartGiftCardPurchase } from "./store/carts/[id]/gift-card-purchase/validators";
import { refuseClientSessionData } from "./refuse-client-session-data";
import { refuseClientCartMetadata } from "./refuse-client-cart-metadata";
import { refuseStockCartComplete } from "./refuse-stock-cart-complete";
import { refuseOrderTransfer, refuseStockReturn } from "./refuse-order-transfer";
import { storePaymentCollection } from "./public-payment";
import { storeCartMetadata } from "./store-cart-metadata";
import { guardOrderRead } from "./order-read-guard";
import { storeOrderMetadata } from "./store-order-metadata";
import {
  guestRoutesAddressAttempts,
  guestUnsuccessfulLookups,
  guestOrderAddressAttempts,
  guestOrderNumberAttempts,
  guestInvoiceAddressAttempts,
  guestInvoiceNumberAttempts,
  paymentLinkCompleteAttempts,
  staffCartLinkOpenAttempts,
  staffCartLinkViewAttempts,
  paymentLinkReadAttempts,
  paymentLinkSessionAttempts,
  guestProblemAddressAttempts,
  guestProblemNumberAttempts,
  guestWithdrawalAddressAttempts,
  guestWithdrawalNumberAttempts,
  promotionAttempts,
  paymentFailedAttempts,
  adminResetAttempts,
  customerResetAttempts,
  adminSignInAttempts,
  signInAttempts,
  signUpAttempts,
} from "./attempt-limits";
import { limitDirectCaller, limitDirectGuest, limitDirectSignIn } from "./direct-caller-limits";
import { unasImportedReset, unasImportedSignUp, unasLazySignIn } from "./unas-lazy-password";
import { StorePostGuestOrderLookup } from "./store/guest-orders/lookup/validators";
import { StorePostGuestInvoice } from "./store/guest-orders/invoice/validators";
import { StorePostGuestProblem } from "./store/guest-orders/problem/validators";
import { StorePostGuestProblemPhoto } from "./store/guest-orders/problem-photos/validators";
import { StorePostGuestWithdrawal } from "./store/guest-orders/withdrawal/validators";
import { StorePostCustomerWithdrawal } from "./store/customers/me/orders/[order_id]/withdrawal/validators";
import { requireLongPassword } from "./password-rules";
import { adminBehindDoor, closedBehindDoor } from "./admin-door";
import { refuseStaleSignIn } from "./refuse-stale-sign-in";
import {
  atAdminDoor,
  atCustomerDoor,
  atEitherDoor,
  closePasswordDoors,
  closeVerificationDoors,
  hideAdminPassword,
  hideCustomerPassword,
  oneSpellingOfAddress,
} from "./password-doors";
import { StorePostAszfElfogadas } from "./store/carts/[id]/aszf-elfogadas/validators";
import { StorePostGoogleLoginComplete, StorePostGoogleLoginConfirm } from "./store/google-login/validators";
import { StorePostCartGiftCard } from "./store/carts/[id]/gift-card/validators"
import { StorePostCartLoyaltyPoints } from "./store/carts/[id]/loyalty-points/validators";
import { StorePostSutiHozzajarulas } from "./store/customers/me/suti-hozzajarulas/validators";
import {
  refuseShippingDiscountExceptCoupon,
  refuseShippingDiscountOnUpdate,
} from "./refuse-shipping-discount";
import { orderEditConfirmKeepsHold } from "./order-edit-confirm-keeps-hold";
import { captureOnlyOrderTotal } from "./capture-only-order-total";
import {
  aszfBeforeCardSession,
  aszfBeforeCardStart,
  aszfBeforePlaceOrder,
} from "./require-aszf-acceptance";
import { cardMinimumBeforeSession } from "./require-card-minimum"
import { phoneBeforeCardSession, phoneBeforeCardStart, phoneBeforePlaceOrder } from "./require-delivery-phone";
import { giftCardSaleBeforeCardStart, giftCardSaleBeforeSession } from "./refuse-gift-card-sale";
import { paymentSessionUnderSplitLock } from "./payment-session-split-lock";

export default defineMiddlewares({
  routes: [
    // the admin only through its own address (admin-door.ts); before anything reads the sign-in
    { matcher: "/admin", middlewares: [adminBehindDoor] },
    { matcher: "/cloud", middlewares: [closedBehindDoor] },
    // Medusa's roles: an admin sign-in's too, and off in this shop today
    { matcher: "/rbac", middlewares: [closedBehindDoor] },
    // a sign-in that no longer stands is taken off the request before any route reads it (refuse-stale-sign-in.ts): no `method`, every path below
    { matcher: "/admin", middlewares: [refuseStaleSignIn] },
    { matcher: "/store", middlewares: [refuseStaleSignIn] },
    { matcher: "/auth", middlewares: [refuseStaleSignIn] },
    {
      matcher: "/admin/shipping-attributes",
      method: "GET",
      middlewares: [
        validateAndTransformQuery(AdminGetShippingAttributesParams, {}),
      ],
    },
    {
      matcher: "/admin/shipping-attributes",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminUpsertShippingAttribute)],
    },
    {
      matcher: "/admin/shipping-attributes/:id",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminShippingAttributeFlags)],
    },
    {
      matcher: "/admin/brands/:os_brand_id",
      method: "PUT",
      middlewares: [validateAndTransformBody(AdminPutBrand)],
    },
    {
      matcher: "/admin/product-brands/:product_id",
      method: "PUT",
      middlewares: [validateAndTransformBody(AdminPutProductBrand)],
    },
    {
      matcher: "/admin/landing-pages/:os_landing_id",
      method: "PUT",
      middlewares: [validateAndTransformBody(AdminPutLandingPage)],
    },
    {
      matcher: "/admin/homepage-content",
      method: "PUT",
      middlewares: [validateAndTransformBody(AdminPutHomepageContent)],
    },
    {
      matcher: "/admin/customer-texts",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminPostCustomerText)],
    },
    {
      // the OS sends a product's two texts twice (joined in `description`, each
      // again in `metadata`): 20 000 characters each come to 160-240 kB, over
      // the default 100 kB. 2 MB is Medusa's own limit for its batch routes.
      matcher: "/admin/products",
      method: "POST",
      bodyParser: { sizeLimit: "2mb" },
    },
    {
      matcher: "/admin/products/:id",
      method: "POST",
      bodyParser: { sizeLimit: "2mb" },
    },
    {
      matcher: "/admin/product-knowledge/:product_id",
      method: "PUT",
      middlewares: [validateAndTransformBody(AdminPutProductKnowledge)],
    },
    {
      // the whole list in one body (stage: 1901 rows, about 300 kB); the
      // default JSON limit is 100 kB
      matcher: "/admin/url-redirects",
      method: "PUT",
      bodyParser: { sizeLimit: "5mb" },
      middlewares: [validateAndTransformBody(AdminPutUrlRedirects)],
    },
    {
      matcher: "/admin/commerce-settings",
      method: "GET",
      middlewares: [
        validateAndTransformQuery(AdminGetCommerceSettingsParams, {}),
      ],
    },
    {
      matcher: "/admin/commerce-settings",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminUpsertCommerceSetting)],
    },
    {
      matcher: "/admin/commerce-settings/:key",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminUpdateCommerceSetting)],
    },
    {
      // the payment matrix, whole (card e0e2378b)
      matcher: "/admin/shipping-payment-rules",
      method: "PUT",
      middlewares: [validateAndTransformBody(AdminPutShippingPaymentRules)],
    },
    {
      // one storefront revalidation by hand (card 54bb3779)
      matcher: "/admin/storefront-revalidate",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminStorefrontRevalidate)],
    },
    {
      // the gift card designs, the whole list (card fc2b3d19, S3)
      matcher: "/admin/gift-card-designs",
      method: "PUT",
      middlewares: [validateAndTransformBody(AdminPutGiftCardDesigns)],
    },
    {
      // issuing a gift card (card 495c0007)
      matcher: "/admin/gift-cards",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminIssueGiftCard)],
    },
    {
      // Medusa's confirm would cancel an uncaptured card hold; it runs with the hold kept.
      // Runs after the admin authentication (the loader applies it to /admin first).
      matcher: "/admin/order-edits/:id/confirm",
      method: "POST",
      middlewares: [orderEditConfirmKeepsHold],
    },
    {
      // no `method`: the matcher is a prefix, so the list, the read and the transfer routes all pass (card 31c4bff2)
      matcher: "/store/orders",
      middlewares: [storeOrderMetadata],
    },
    {
      // the customer's record can carry their orders (`?fields=*orders`), with the same metadata
      matcher: "/store/customers/me",
      middlewares: [storeOrderMetadata],
    },
    // Medusa's order transfer is closed (card 39812cc5; refuse-order-transfer.ts): no `method`, so a prefix that covers all four.
    { matcher: "/store/orders/:id/transfer", middlewares: [refuseOrderTransfer] },
    { matcher: "/store/returns", middlewares: [refuseStockReturn] },
    {
      // Medusa's order read has no authentication: only the order's customer, or the
      // storefront's view signature for this order, reads it (audit A6b, order-read-guard.ts).
      matcher: "/store/orders/:id",
      method: "GET",
      middlewares: [
        authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true }),
        guardOrderRead,
      ],
    },
    {
      // the pickup half of a mixed cart, for the shipped order's confirmation page
      // (card a4be01b3): the same readers as the order itself
      matcher: "/store/order-pickup-state/:id",
      method: "GET",
      middlewares: [
        authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true }),
        guardOrderRead,
      ],
    },
    {
      // "Do not retry this pickup order" (audit P1/6; pickup-retry-skip.ts).
      matcher: "/admin/order-attention/pickup-skip",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminPostPickupSkip)],
    },
    {
      // no `method`: a prefix, so every cart answer passes (card de7f8151)
      matcher: "/store/carts",
      middlewares: [storeCartMetadata],
    },
    // no `method`, for the same reason
    { matcher: "/store/payment-collections", middlewares: [storePaymentCollection] },
    {
      // The ÁSZF record is the server's (aszf-record.ts); the stock cart and line writes
      // carry no metadata from the client (audit A4).
      matcher: "/store/carts/:id/aszf-elfogadas",
      method: "POST",
      middlewares: [validateAndTransformBody(StorePostAszfElfogadas)],
    },
    {
      // a gift card on the cart (card 495c0007): the code is the only input
      matcher: "/store/carts/:id/gift-card",
      method: "POST",
      middlewares: [validateAndTransformBody(StorePostCartGiftCard)],
    },
    {
      // the signed-in customer's points on their own cart (card dfb79916): the customer is the session's, never the body's
      matcher: "/store/carts/:id/loyalty-points",
      method: "DELETE",
      middlewares: [authenticate("customer", ["session", "bearer"])],
    },
    {
      // a guest reaches the route only to be told "switched off" (409) or "sign in" (401): the cart page names the points to a guest on the latter
      matcher: "/store/carts/:id/loyalty-points",
      method: "GET",
      middlewares: [authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true })],
    },
    {
      matcher: "/store/carts/:id/loyalty-points",
      method: "POST",
      middlewares: [
        authenticate("customer", ["session", "bearer"]),
        validateAndTransformBody(StorePostCartLoyaltyPoints),
      ],
    },
    {
      // finishing a Google sign-in (card 28d69de0): the caller holds the callback's token, an auth identity with no customer yet
      matcher: "/store/google-login/complete",
      method: "POST",
      middlewares: [
        authenticate("customer", ["bearer"], { allowUnregistered: true }),
        validateAndTransformBody(StorePostGoogleLoginComplete),
      ],
    },
    {
      // the link of the Google confirmation mail was opened: the token in the body is the credential
      matcher: "/store/google-login/confirm",
      method: "POST",
      middlewares: [validateAndTransformBody(StorePostGoogleLoginConfirm)],
    },
    {
      // The registration's ÁSZF record is the server's (customer-aszf-record.ts; audit A4, customer twin).
      matcher: "/store/customers/me/aszf-elfogadas",
      method: "POST",
      middlewares: [validateAndTransformBody(StorePostAszfElfogadas)],
    },
    {
      // The signed-in customer's cookie decision; the time is the server's (customer-cookie-consent.ts, card d5515c7d).
      matcher: "/store/customers/me/suti-hozzajarulas",
      method: "POST",
      middlewares: [validateAndTransformBody(StorePostSutiHozzajarulas)],
    },
    {
      matcher: "/store/customers",
      method: "POST",
      middlewares: [allowClientCustomerMetadata],
    },
    {
      matcher: "/store/customers/me",
      method: "POST",
      middlewares: [refuseCustomerMetadataUpdate, announceSelfDataChange],
    },
    // the customer's OWN address changes: the "data changed" mail listens to these, not to the module's address events (commerce #1180)
    { matcher: "/store/customers/me/addresses", method: "POST", middlewares: [announceSelfDataChange] },
    { matcher: "/store/customers/me/addresses/:address_id", method: ["POST", "DELETE"], middlewares: [announceSelfDataChange] },
    ...[
      "/store/carts",
      "/store/carts/:id",
      "/store/carts/:id/line-items",
      "/store/carts/:id/line-items/:line_id",
    ].map((matcher) => ({
      matcher,
      method: "POST" as const,
      middlewares: [refuseClientCartMetadata],
    })),
    // THE PASSWORD DOORS (card e619174d; password-doors.ts). Bound to the SAME parameterised paths as Medusa's routes: a guard on
    // the written path missed an encoded letter, a GET with a body and an invented actor, all of which reached the password check.
    { matcher: "/auth/:actor_type/:auth_provider", middlewares: [closePasswordDoors] },
    { matcher: "/auth/verification", middlewares: [closeVerificationDoors] },
    {
      // Attempt limits (audit P1/8; attempt-limits.ts), counted per address. The sign-in is the stock route. The admin's is
      // counted too (card 4e13af79): DISABLE_MEDUSA_ADMIN was not set when it was found open to any number of tries.
      matcher: "/auth/:actor_type/:auth_provider",
      method: "POST",
      middlewares: [
        // a caller that is not the storefront, counted by its own address BEFORE the per-address limit: a refused one uses up nobody's tries
        atEitherDoor(limitDirectSignIn),
        atCustomerDoor(signInAttempts),
        atCustomerDoor(oneSpellingOfAddress("email")),
        // the lazy UNAS password transfer (V1 K6) runs UNDER the attempt limit: a failed old-password check is a counted try
        atCustomerDoor(unasLazySignIn),
        atCustomerDoor(hideAdminPassword),
        atAdminDoor(adminSignInAttempts),
        atAdminDoor(hideCustomerPassword),
      ],
    },
    {
      // A reset REQUEST mails a link on every try (cards 4e13af79 and 7bfca4eb).
      matcher: "/auth/:actor_type/:auth_provider/reset-password",
      method: "POST",
      middlewares: [atCustomerDoor(limitDirectCaller), atAdminDoor(adminResetAttempts), atCustomerDoor(customerResetAttempts), atCustomerDoor(oneSpellingOfAddress("identifier")), atCustomerDoor(unasImportedReset)],
    },
    {
      // Both doors: the identity is one per address whatever the actor, so a sign-up at the admin's door (the invite's acceptance
      // uses it) holds a customer's address just as the customer's does (password-rules.ts for the length).
      matcher: "/auth/:actor_type/:auth_provider/register",
      method: "POST",
      middlewares: [atEitherDoor(limitDirectCaller), atEitherDoor(signUpAttempts), atEitherDoor(requireLongPassword), atEitherDoor(oneSpellingOfAddress("email", { signUp: true })), atEitherDoor(unasImportedSignUp)],
    },
    {
      matcher: "/auth/:actor_type/:auth_provider/update",
      method: "POST",
      middlewares: [atEitherDoor(requireLongPassword)],
    },
    {
      // the card-refused report: counted per cart, before the Stripe read (card cdb171a9)
      matcher: "/store/carts/:id/payment-failed",
      method: "POST",
      middlewares: [paymentFailedAttempts],
    },
    // a discount code on any route that takes one (attempt-limits.ts, card bfd9d55d)
    ...["/store/carts", "/store/carts/:id", "/store/carts/:id/promotions"].map((matcher) => ({
      matcher,
      method: "POST" as const,
      middlewares: [promotionAttempts],
    })),
    {
      // No ÁSZF acceptance on the cart: no shared PaymentIntent (aszf-guard.ts).
      matcher: "/store/carts/:id/stripe-start",
      method: "POST",
      middlewares: [giftCardSaleBeforeCardStart, aszfBeforeCardStart, phoneBeforeCardStart],
    },
    {
      // Medusa's own completion is open on the Store API and nothing in the shop uses it: no re-pricing, no gates
      // (refuse-stock-cart-complete.ts; card ae3b5c4d).
      matcher: "/store/carts/:id/complete",
      method: "POST",
      middlewares: [refuseStockCartComplete],
    },
    {
      // No ÁSZF acceptance on the cart: no order, unless a card is already held.
      matcher: "/store/carts/:id/complete-split",
      method: "POST",
      middlewares: [aszfBeforePlaceOrder, phoneBeforePlaceOrder],
    },
    {
      // A card payment is captured for its order's current total; a smaller
      // amount only through an order edit (admin-capture-guard.ts).
      matcher: "/admin/payments/:id/capture",
      method: "POST",
      middlewares: [captureOnlyOrderTotal],
    },
    {
      // The OS's notice that a parcel exists: the "Feladtuk" mail (order-shipping-notice).
      matcher: "/admin/order-shipping-notice/:order_id",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminOrderShippingNotice)],
    },
    {
      // The OS cancelled the parcel at the carrier: its number off the customer's page (card 16852913).
      matcher: "/admin/order-shipping-notice/:order_id/clear",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminClearShippingTracking)],
    },
    {
      matcher: "/admin/order-business-status/:order_id",
      method: "POST",
      middlewares: [
        validateAndTransformBody(AdminTransitionOrderBusinessStatus),
      ],
    },
    {
      // "Értesítő újraküldése": the mail of one status change again.
      matcher: "/admin/order-business-status/:order_id/resend-notification",
      method: "POST",
      middlewares: [
        validateAndTransformBody(AdminResendOrderStatusNotification),
      ],
    },
    {
      // "Megjött az előre utalás" (bb3a6bd5): the bank-transfer session captured.
      matcher: "/admin/order-payment/:order_id/transfer-receipt",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminRecordTransferReceipt)],
    },
    {
      // "Csúszik a szállítás": the card hold released, the order waiting for payment.
      matcher: "/admin/order-payment/:order_id/release-hold",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminReleaseOrderPaymentHold)],
    },
    {
      // "Fizetési link küldése": the link for what the order owes now.
      matcher: "/admin/order-payment/:order_id/payment-link",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminSendOrderPaymentLink)],
    },
    {
      // "Átállítás előre utalásra" (card d31a66a3): a placed order switched to bank transfer for a deposit.
      matcher: "/admin/order-payment/:order_id/switch-to-transfer",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminSwitchOrderToTransfer)],
    },
    {
      // B56: the payment page's summary; counted per order of a token this server signed (attempt-limits.ts, paymentLinkKeyOf)
      matcher: "/store/order-payment/:token",
      method: "GET",
      middlewares: [paymentLinkReadAttempts],
    },
    {
      // The payment page's Stripe session; the token in the path is all it takes. Counted per order, before the body is validated.
      matcher: "/store/order-payment/:token/session",
      method: "POST",
      middlewares: [paymentLinkSessionAttempts, validateAndTransformBody(StoreOrderPaymentEmptyBody)],
    },
    {
      matcher: "/store/order-payment/:token/complete",
      method: "POST",
      middlewares: [paymentLinkCompleteAttempts, validateAndTransformBody(StoreOrderPaymentEmptyBody)],
    },
    // a telephone order's cart, built for the customer (staff-carts); the admin's sign-in or the OS's key, like every /admin route
    {
      matcher: "/admin/staff-carts",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminCreateStaffCart)],
    },
    {
      matcher: "/admin/staff-carts/:id/items",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminAddStaffCartItem)],
    },
    {
      matcher: "/admin/staff-carts/:id/items/:line_id",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminSetStaffCartLine)],
    },
    {
      matcher: "/admin/staff-carts/:id/contact",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminChangeStaffCartContact)],
    },
    {
      matcher: "/admin/staff-carts/:id/link",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminSendStaffCartLink)],
    },
    {
      // the customer's side of the link; counted per cart of a token this server sealed, before the body is validated
      matcher: "/store/staff-cart-link",
      method: "POST",
      middlewares: [staffCartLinkViewAttempts, validateAndTransformBody(StoreViewStaffCartLink)],
    },
    {
      matcher: "/store/staff-cart-link/open",
      method: "POST",
      middlewares: [staffCartLinkOpenAttempts, validateAndTransformBody(StoreOpenStaffCartLink)],
    },
    {
      // the checkout's two notes (card d3b54954)
      matcher: "/store/cart-notes/:cart_id",
      method: "POST",
      middlewares: [validateAndTransformBody(StorePostCartNotes)],
    },
    {
      // the language the customer orders in (card d5c6befd)
      matcher: "/store/cart-locale/:cart_id",
      method: "POST",
      middlewares: [validateAndTransformBody(StorePostCartLocale)],
    },
    {
      // the guest order page (V1.1): the attempt limits count BEFORE the body is validated, like sign-in
      matcher: "/store/guest-orders/lookup",
      method: "POST",
      middlewares: [guestOrderAddressAttempts, guestOrderNumberAttempts, guestRoutesAddressAttempts, limitDirectGuest, guestUnsuccessfulLookups, validateAndTransformBody(StorePostGuestOrderLookup)],
    },
    {
      // V1.1: the guest's invoice link; the attempt limits count BEFORE the body is validated, like the lookup
      matcher: "/store/guest-orders/invoice",
      method: "POST",
      middlewares: [guestInvoiceAddressAttempts, guestInvoiceNumberAttempts, guestRoutesAddressAttempts, limitDirectGuest, guestUnsuccessfulLookups, validateAndTransformBody(StorePostGuestInvoice)],
    },
    {
      // V1.2: one photo per call, as base64 text: 5 MB is about 7 MB of text, the default body limit is 100 kB
      matcher: "/store/guest-orders/problem-photos",
      method: "POST",
      bodyParser: { sizeLimit: "8mb" },
      middlewares: [guestProblemAddressAttempts, guestProblemNumberAttempts, guestRoutesAddressAttempts, limitDirectGuest, guestUnsuccessfulLookups, validateAndTransformBody(StorePostGuestProblemPhoto)],
    },
    {
      matcher: "/store/guest-orders/problem",
      method: "POST",
      middlewares: [guestProblemAddressAttempts, guestProblemNumberAttempts, guestRoutesAddressAttempts, limitDirectGuest, guestUnsuccessfulLookups, validateAndTransformBody(StorePostGuestProblem)],
    },
    {
      // V0.3: the withdrawal declaration; the attempt limits count BEFORE the body is validated, like the report
      matcher: "/store/guest-orders/withdrawal",
      method: "POST",
      middlewares: [guestWithdrawalAddressAttempts, guestWithdrawalNumberAttempts, guestRoutesAddressAttempts, limitDirectGuest, guestUnsuccessfulLookups, validateAndTransformBody(StorePostGuestWithdrawal)],
    },
    {
      // V0.3: the signed-in customer's withdrawal declaration (the session opens the order; the stock /store/customers/me* middleware requires it)
      matcher: "/store/customers/me/orders/:order_id/withdrawal",
      method: "POST",
      middlewares: [validateAndTransformBody(StorePostCustomerWithdrawal)],
    },
    {
      matcher: "/store/newsletter-subscriptions",
      method: "POST",
      middlewares: [validateAndTransformBody(StorePostNewsletterSubscription)],
    },
    {
      // the double opt-in's two links (d707cf5f): the storefront's pages post the token
      matcher: "/store/newsletter-subscriptions/confirm",
      method: "POST",
      middlewares: [validateAndTransformBody(StorePostNewsletterToken)],
    },
    {
      matcher: "/store/newsletter-subscriptions/unsubscribe",
      method: "POST",
      middlewares: [validateAndTransformBody(StorePostNewsletterToken)],
    },
    {
      // V2.6 S4a: the OS's whole set of the live animals on their way
      matcher: "/admin/livestock-arrivals",
      method: "PUT",
      middlewares: [validateAndTransformBody(AdminPutLivestockArrivals)],
    },
    {
      // "Szólj, ha jön hasonló" (V2.4, card 0c1265d2) and its two links, the newsletter's double opt-in
      matcher: "/store/stock-alerts",
      method: "POST",
      middlewares: [validateAndTransformBody(StorePostStockAlert)],
    },
    {
      matcher: "/store/stock-alerts/confirm",
      method: "POST",
      middlewares: [validateAndTransformBody(StorePostStockAlertToken)],
    },
    {
      matcher: "/store/stock-alerts/unsubscribe",
      method: "POST",
      middlewares: [validateAndTransformBody(StorePostStockAlertToken)],
    },
    {
      // the hand refund settled by a person: who and when, on the mark of the unsuccessful close (card abf3f8f4)
      matcher: "/admin/order-manual-refund/:order_id/settle",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminPostManualRefundSettle)],
    },
    {
      // a card refund the bank sent back, put right by a person, or that taken back (card a8daad20)
      matcher: "/admin/order-failed-refund-note/:order_id/settle",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminPostFailedRefundNoteSettle)],
    },
    {
      matcher: "/admin/order-failed-refund-note/:order_id/reopen",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminPostFailedRefundNoteReopen)],
    },
    {
      // the bank transfer of a canceled order sent back by hand (card 30372fb9)
      matcher: "/admin/order-manual-refund/:order_id/transfer",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminPostTransferRefund)],
    },
    {
      // the order page's two note pencils (card d3b54954)
      matcher: "/admin/order-notes/:order_id",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminPostOrderNotes)],
    },
    {
      // a placed order's pickup point, changed from the OS (card d3b54954, S1)
      matcher: "/admin/order-shipping/:order_id/points",
      method: "GET",
      middlewares: [validateAndTransformQuery(AdminGetOrderPickupPointsParams, {})],
    },
    {
      matcher: "/admin/order-shipping/:order_id/point",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminPostOrderPickupPoint)],
    },
    {
      // a test shop's collected mails (task teszt-levelgyujto-commerce)
      matcher: "/admin/test-mails",
      method: "GET",
      middlewares: [validateAndTransformQuery(AdminGetTestMailsParams, {})],
    },
    {
      // the shop's mails that did not go (Levélsablonok)
      matcher: "/admin/webshop-mail/outbox",
      method: "GET",
      middlewares: [validateAndTransformQuery(AdminGetWebshopMailOutboxParams, {})],
    },
    {
      // a stuck mail thrown away from the OS (card ab9a3cff)
      matcher: "/admin/webshop-mail/outbox/:id/discard",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminPostWebshopMailDiscard)],
    },
    {
      // a placed order split into two linked orders (card 0a14f739, C/3)
      matcher: "/admin/order-split/:order_id",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminPostOrderSplit)],
    },
    {
      // the invoiced lines' reservations leave the stock, and come back on a storno (card 24a40d20)
      matcher: "/admin/order-stock-settlement/:order_id",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminPostOrderStockSettlement)],
    },
    {
      matcher: "/admin/order-stock-settlement/:order_id/restore",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminPostOrderStockSettlement)],
    },
    {
      // a line with its own name and price on a placed order, from the OS (card 551c792e)
      matcher: "/admin/orders/:id/custom-lines",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminPostOrderCustomLine)],
    },
    {
      // a placed order's shipping method changed from the OS (card 0a14f739, C/2)
      matcher: "/admin/order-shipping/:order_id/method",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminPostOrderShippingMethod)],
    },
    {
      matcher: "/store/payment-options",
      method: "GET",
      middlewares: [
        validateAndTransformQuery(StoreGetPaymentOptionsParams, {}),
      ],
    },
    {
      matcher: "/store/payment-options",
      method: "POST",
      middlewares: [validateAndTransformBody(StorePostPaymentOptions)],
    },
    {
      matcher: "/store/customers/me/password",
      method: "POST",
      middlewares: [validateAndTransformBody(StoreChangePassword)],
    },
    {
      // the mailed link that confirms the account's address (task megerositett-cim); the stock /store/customers/me* middleware requires the session
      matcher: "/store/customers/me/address-confirmation/confirm",
      method: "POST",
      middlewares: [validateAndTransformBody(StorePostAddressConfirm)],
    },
    {
      // the customer's own account deletion (Balázs's mail text 4, 2026-12-17)
      matcher: "/store/customers/me/delete",
      method: "POST",
      middlewares: [validateAndTransformBody(StoreDeleteAccount)],
    },
    {
      // an account deleted by the staff at the customer's request (card 73bc282f)
      matcher: "/admin/customers/:id/delete-account",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminDeleteCustomerAccount)],
    },
    {
      // the loyalty ledger (card dfb79916): a manual credit or debit from the OS, and the two reads
      matcher: "/admin/loyalty/adjustments",
      method: "POST",
      middlewares: [validateAndTransformBody(AdminPostLoyaltyAdjustment)],
    },
    {
      matcher: "/admin/loyalty/:customer_id",
      method: "GET",
      middlewares: [validateAndTransformQuery(AdminGetLoyaltyParams, {})],
    },
    {
      // the customer's own points; the stock /store/customers/me* middleware requires the session
      matcher: "/store/customers/me/loyalty",
      method: "GET",
      middlewares: [validateAndTransformQuery(StoreGetLoyaltyParams, {})],
    },
    {
      matcher: "/store/foxpost/pickup-points",
      method: "GET",
      middlewares: [
        validateAndTransformQuery(StoreGetFoxpostPickupPointsParams, {}),
      ],
    },
    {
      matcher: "/store/gls/pickup-points",
      method: "GET",
      middlewares: [
        validateAndTransformQuery(StoreGetGlsPickupPointsParams, {}),
      ],
    },
    {
      matcher: "/store/carts/:id/gift-card-purchase",
      method: "POST",
      middlewares: [
        validateAndTransformBody(StorePostCartGiftCardPurchase),
      ],
    },
    {
      matcher: "/store/mpl/pickup-points",
      method: "GET",
      middlewares: [
        validateAndTransformQuery(StoreGetMplPickupPointsParams, {}),
      ],
    },
    {
      // 790da0cd: a discount comes off the products only, never the shipping;
      // 2cc0fb18: except a free-shipping coupon, which can be CREATED (never changed into)
      matcher: "/admin/promotions",
      method: "POST",
      middlewares: [refuseShippingDiscountExceptCoupon],
    },
    {
      matcher: "/admin/promotions/:id",
      method: "POST",
      middlewares: [refuseShippingDiscountOnUpdate],
    },
    {
      matcher: "/store/payment-collections/:id/payment-sessions",
      method: "POST",
      middlewares: [refuseClientSessionData, giftCardSaleBeforeSession, aszfBeforeCardSession, phoneBeforeCardSession, cardMinimumBeforeSession, paymentSessionUnderSplitLock],
    },
    {
      matcher: "/store/shipping-class",
      method: "GET",
      middlewares: [validateAndTransformQuery(StoreGetShippingClassParams, {})],
    },
    {
      // the company's name and address from its tax number (acrobot 75504): the signed-in customer's id is the caller key, a guest has none here
      matcher: "/store/tax-lookup",
      method: "GET",
      middlewares: [
        authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true }),
        validateAndTransformQuery(StoreGetTaxLookupParams, {}),
      ],
    },
    {
      // the shop's chat (card 99a83bee): the storefront's page load asks whether it is on and who is signed in
      matcher: "/store/sutyerak",
      method: "GET",
      middlewares: [authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true })],
    },
    {
      // the AI service asks this back while it answers; the route itself checks its token
      matcher: "/sutyerak/offers",
      method: "POST",
      middlewares: [validateAndTransformBody(PostSutyerakOffers)],
    },
    {
      // twenty earlier messages of 4000 characters come with a question; the default JSON limit is 100 kB
      matcher: "/store/sutyerak/questions",
      method: "POST",
      bodyParser: { sizeLimit: "400kb" },
      middlewares: [
        authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true }),
        validateAndTransformBody(StorePostSutyerakQuestion),
      ],
    },
    {
      // card eedb3e4e: the shipping fees of one product for its page, without a cart
      matcher: "/store/product-shipping",
      method: "GET",
      middlewares: [validateAndTransformQuery(StoreGetProductShippingParams, {})],
    },
    {
      // the delivery fees and free-shipping thresholds of one shipping class, for the cart page's free-shipping bar
      matcher: "/store/shipping-lines",
      method: "GET",
      middlewares: [validateAndTransformQuery(StoreGetShippingLinesParams, {})],
    },
    {
      // V2.3 S2: a unique piece's hold, for the product page and the cart
      matcher: "/store/cart-holds",
      method: "GET",
      middlewares: [validateAndTransformQuery(StoreGetCartHoldsParams, {})],
    },
    {
      // V2.5 slice B: which cart line has no stock at the pickup location, for the shipping step
      matcher: "/store/pickup-shortage",
      method: "GET",
      middlewares: [validateAndTransformQuery(StoreGetPickupShortageParams, {})],
    },
  ],
});
