import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { COMMERCE_SETTINGS_MODULE } from "../../../modules/commerce-settings"
import { getOptionalCommerceSettingValue, type CommerceSettingsService } from "../../../modules/commerce-settings/accessor"
import {
  MAIL_EVENT_FORM_RECEIVED_SETTING_KEY,
  MAIL_EVENT_GIFT_CARD_SURPLUS_SETTING_KEY,
  MAIL_EVENT_NEWSLETTER_SUBSCRIBE_SETTING_KEY,
  MAIL_EVENT_ORDER_PLACED_SETTING_KEY,
  MAIL_EVENT_ORDER_STATUS_SETTING_KEY,
  MAIL_EVENT_ORDER_STOCKING_SETTING_KEY,
  MAIL_EVENT_PASSWORD_RESET_SETTING_KEY,
  MAIL_EVENT_PAYMENT_REFUNDED_SETTING_KEY,
  MAIL_EVENT_PAYMENT_SUCCEEDED_SETTING_KEY,
  MAIL_EVENT_CUSTOMER_REGISTERED_SETTING_KEY,
  MAIL_EVENT_CUSTOMER_UPDATED_SETTING_KEY,
  MAIL_EVENT_PASSWORD_CHANGED_SETTING_KEY,
  MAIL_EVENT_NEWSLETTER_UNSUBSCRIBED_SETTING_KEY,
  MAIL_EVENT_CUSTOMER_DELETED_SETTING_KEY,
  MAIL_EVENT_PAYMENT_FAILED_SETTING_KEY,
  MAIL_EVENT_PAYMENT_LINK_SETTING_KEY,
  MAIL_EVENT_STOCK_ALERT_SETTING_KEY,
  MAIL_EVENT_GOOGLE_LINKED_SETTING_KEY,
  type CommerceSettingKey,
} from "../../../modules/commerce-settings/definitions"
import type { MailToSend } from "./prepare"

/**
 * THE CUSTOMER MAIL EVENTS (card cdb171a9; Balázs 2026-12-17: the UNAS "Értesítések" table in the shop's settings, a switch and an edit button per event).
 * An event is one row of that table, and it covers every template that belongs to it. Only the events the shop mails today are here; a new mail adds its row
 * with its own PR. A template that is in no event (the payment link and reminder, the gift card purchase, the stock alert, the Google sign-in, the UNAS closing mail)
 * is not switchable here and goes exactly as before.
 *
 * THE SWITCH IS A SETTING ROW (`mail_event_*`, 1 on, 0 off). With no row an event keeps what it did before: `envDefault` is the environment switch of a mail
 * that has one (the password reset's and the newsletter confirmation's, both off until set), and `null` means the mail has none and goes. A row is the
 * owner's explicit choice and WINS over the environment, so the page's "on" really turns a mail on.
 */
export type MailEventId =
  | "order_placed"
  | "order_status"
  | "order_stocking"
  | "payment_refunded"
  | "payment_succeeded"
  | "customer_registered"
  | "customer_updated"
  | "password_changed"
  | "newsletter_unsubscribed"
  | "customer_deleted"
  | "payment_failed"
  | "payment_link"
  | "stock_alert"
  | "google_linked"
  | "password_reset"
  | "newsletter_subscribe"
  | "form_received"
  | "gift_card_surplus"

export type MailEventDefinition = Readonly<{
  id: MailEventId
  /** the row's label on the page (the UNAS table's wording) */
  label: string
  settingKey: CommerceSettingKey
  templates: readonly MailToSend["template"][]
  /** the environment switch that decides while there is no row, or `null`: no environment switch, the mail goes */
  envSwitch: string | null
}>

export const MAIL_EVENTS: readonly MailEventDefinition[] = [
  { id: "order_placed", label: "Megrendelés", settingKey: MAIL_EVENT_ORDER_PLACED_SETTING_KEY, templates: ["order-placed"], envSwitch: null },
  {
    id: "order_status",
    label: "Státusz módosítás",
    settingKey: MAIL_EVENT_ORDER_STATUS_SETTING_KEY,
    templates: [
      "order-status-confirmed",
      "order-status-out_for_delivery",
      "order-status-ready_for_pickup",
      "order-status-closed",
      "order-status-closed_unsuccessfully",
      "order-shipped",
      "order-split",
      "order-payment-delayed",
    ],
    envSwitch: null,
  },
  // its own row, not in "Státusz módosítás" (Balázs 2026-12-22 #18: the stocking mail off at launch, the other status mails on; acrobot 77892)
  {
    id: "order_stocking",
    label: "Státusz módosítás: Készletezés",
    settingKey: MAIL_EVENT_ORDER_STOCKING_SETTING_KEY,
    templates: ["order-status-stocking"],
    envSwitch: null,
  },
  {
    id: "payment_refunded",
    label: "Fizetés visszatérítése",
    settingKey: MAIL_EVENT_PAYMENT_REFUNDED_SETTING_KEY,
    templates: ["payment-refunded"],
    envSwitch: null,
  },
  {
    id: "payment_succeeded",
    label: "Sikeres fizetés",
    settingKey: MAIL_EVENT_PAYMENT_SUCCEEDED_SETTING_KEY,
    templates: ["payment-succeeded"],
    envSwitch: null,
  },
  {
    id: "customer_registered",
    label: "Regisztráció",
    settingKey: MAIL_EVENT_CUSTOMER_REGISTERED_SETTING_KEY,
    templates: ["customer-registered"],
    envSwitch: null,
  },
  {
    id: "customer_updated",
    label: "Adatmódosítás",
    settingKey: MAIL_EVENT_CUSTOMER_UPDATED_SETTING_KEY,
    templates: ["customer-updated"],
    envSwitch: null,
  },
  {
    id: "password_changed",
    label: "Új jelszó beállítva",
    settingKey: MAIL_EVENT_PASSWORD_CHANGED_SETTING_KEY,
    templates: ["password-changed"],
    envSwitch: null,
  },
  {
    id: "newsletter_unsubscribed",
    label: "Hírlevél leiratkozás",
    settingKey: MAIL_EVENT_NEWSLETTER_UNSUBSCRIBED_SETTING_KEY,
    templates: ["newsletter-unsubscribed"],
    envSwitch: null,
  },
  // Balázs's UNAS text 4 ("Vásárló törlése vásárló által"): the customer's own account deletion (commerce #1153)
  {
    id: "customer_deleted",
    label: "Vásárló törlése vásárló által",
    settingKey: MAIL_EVENT_CUSTOMER_DELETED_SETTING_KEY,
    templates: ["customer-deleted"],
    envSwitch: null,
  },
  {
    id: "payment_failed",
    label: "Sikertelen fizetés",
    settingKey: MAIL_EVENT_PAYMENT_FAILED_SETTING_KEY,
    templates: ["payment-failed"],
    envSwitch: null,
  },
  // barracuda's E7 proposal (2026-12-18): three families that had no switch. NOT switched, on purpose: the Google link CONFIRMATION
  // (the link that finishes the linking: off, the feature breaks), the gift card mails (they carry the bought code, sent without
  // deliverShopMail) and the old shop's closing mail (a one-time, hand-started run with its own claim table).
  {
    id: "payment_link",
    label: "Fizetési link és emlékeztető",
    settingKey: MAIL_EVENT_PAYMENT_LINK_SETTING_KEY,
    templates: ["order-payment-link", "order-payment-reminder"],
    envSwitch: null,
  },
  {
    id: "stock_alert",
    label: "Értesítés, ha a termék újra kapható",
    settingKey: MAIL_EVENT_STOCK_ALERT_SETTING_KEY,
    templates: ["stock-alert-confirm", "stock-alert-arrival"],
    envSwitch: null,
  },
  {
    id: "google_linked",
    label: "Google-fiók összekötve",
    settingKey: MAIL_EVENT_GOOGLE_LINKED_SETTING_KEY,
    templates: ["google-linked"],
    envSwitch: null,
  },
  {
    id: "password_reset",
    label: "Új jelszó beállítás",
    settingKey: MAIL_EVENT_PASSWORD_RESET_SETTING_KEY,
    templates: ["password-reset"],
    envSwitch: "ACROPORA_PASSWORD_RESET_MAIL",
  },
  {
    id: "newsletter_subscribe",
    label: "Hírlevélre feliratkozás",
    settingKey: MAIL_EVENT_NEWSLETTER_SUBSCRIBE_SETTING_KEY,
    templates: ["newsletter-confirm"],
    envSwitch: "ACROPORA_NEWSLETTER_CONFIRM_MAIL",
  },
  {
    id: "form_received",
    label: "Értesítés vásárló űrlap kitöltéséről",
    settingKey: MAIL_EVENT_FORM_RECEIVED_SETTING_KEY,
    templates: ["problem-report-received", "withdrawal-received"],
    envSwitch: null,
  },
  // card 8580f7f4: off until turned on, the text waits for Balázs's approval
  {
    id: "gift_card_surplus",
    label: "Ajándékkártyára visszaírt összeg",
    settingKey: MAIL_EVENT_GIFT_CARD_SURPLUS_SETTING_KEY,
    templates: ["gift-card-surplus"],
    envSwitch: "ACROPORA_GIFT_CARD_SURPLUS_MAIL",
  },
]

export const mailEventOfTemplate = (template: MailToSend["template"]): MailEventDefinition | null =>
  MAIL_EVENTS.find((event) => event.templates.includes(template)) ?? null

/** Where the effective state comes from: the owner's row, the environment switch, or "no switch: it goes". */
export type MailEventState = { enabled: boolean; source: "setting" | "env" | "default" }

const envOn = (env: NodeJS.ProcessEnv, name: string | null): boolean | null => (name === null ? null : env[name]?.trim() === "on")

export const mailEventState = async (
  settings: CommerceSettingsService,
  event: MailEventDefinition,
  env: NodeJS.ProcessEnv = process.env
): Promise<MailEventState> => {
  const row = await getOptionalCommerceSettingValue(settings, event.settingKey)
  if (row !== null) return { enabled: row === 1, source: "setting" }
  const fromEnv = envOn(env, event.envSwitch)
  return fromEnv === null ? { enabled: true, source: "default" } : { enabled: fromEnv, source: "env" }
}

const settingsOf = (container: MedusaContainer) => container.resolve<CommerceSettingsService>(COMMERCE_SETTINGS_MODULE)

/**
 * Is a template's event on? A template that is in no event is on (it is not switchable). The address confirmation (`address-confirm`) is such on purpose: without it no account could get its points. A read that fails is NOT a reason to stop a mail that was going:
 * the event then keeps its environment default (the safe direction for a mail with an environment switch is "off", and `mailEventState` gives exactly that).
 */
export const mailEventEnabledForTemplate = async (
  container: MedusaContainer,
  template: MailToSend["template"],
  env: NodeJS.ProcessEnv = process.env
): Promise<boolean> => {
  const event = mailEventOfTemplate(template)
  if (!event) return true
  try {
    return (await mailEventState(settingsOf(container), event, env)).enabled
  } catch (error) {
    // LOUD, NEVER SILENT (barracuda #1141, note 2): the switch could not be read, so the event keeps its environment default; an owner's "off" may not hold meanwhile
    try {
      container
        .resolve<{ warn(message: string): void }>(ContainerRegistrationKeys.LOGGER)
        .warn(`webshop mail event ${event.id}: its switch could not be read (${(error as Error)?.name ?? "error"}); the environment default applies`)
    } catch {
      // no logger in this container (a test stub): nothing to say it to
    }
    const fromEnv = envOn(env, event.envSwitch)
    return fromEnv === null ? true : fromEnv
  }
}
