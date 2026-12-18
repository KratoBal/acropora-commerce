import { MedusaError } from "@medusajs/framework/utils"

import { TEST_MAIL_MODULE } from "../../../modules/test-mail"
import { webshopMailCollects } from "../../../workflows/utils/webshop-mail-config"

/**
 * THE TEST SHOP'S COLLECTED MAILS, FOR AN ADMIN (acrobot 76650, 76657; task teszt-levelgyujto-commerce). The body may carry customer
 * data copied from production: these are /admin routes (an admin user or the OS's admin key), the list carries no body, and the
 * recipient is masked in both. Where nothing is collected (the production shop, or the old `redirect` way) they answer 404.
 *
 * WHO CAN READ A BODY (barracuda 76688): every holder of an admin credential of THIS shop, the OS's admin key included, as for every
 * other /admin route (orders, customers). There is no narrower scope; on the production shop these routes do not answer at all.
 */
export const maskAddress = (address: string): string => {
  const at = address.lastIndexOf("@")
  return at <= 0 ? "***" : `${address[0]}***${address.slice(at)}`
}

export type TestMailRow = {
  id: string
  created_at: Date | string
  template: string
  trigger_type: string | null
  resource_type: string | null
  resource_id: string | null
  to: string
  subject: string
  text?: string
  html?: string | null
}

export type TestMailReader = {
  listAndCountTestMails(filters: Record<string, unknown>, config: Record<string, unknown>): Promise<[TestMailRow[], number]>
  listTestMails(filters: Record<string, unknown>, config: Record<string, unknown>): Promise<TestMailRow[]>
}

export const LIST_FIELDS = ["id", "created_at", "template", "trigger_type", "resource_type", "resource_id", "to", "subject"]

export const collectorOrNotFound = (scope: { resolve(key: string): unknown }, env: NodeJS.ProcessEnv = process.env): TestMailReader => {
  if (!webshopMailCollects(env)) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Nincs teszt-levélgyűjtő ezen a bolton.")
  return scope.resolve(TEST_MAIL_MODULE) as TestMailReader
}
