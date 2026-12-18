import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { TEST_MAIL_MODULE } from "../modules/test-mail"
import { webshopMailCollects } from "../workflows/utils/webshop-mail-config"

/** How long a collected test mail is kept (acrobot 76657: 30 days). */
export const TEST_MAIL_RETENTION_DAYS = 30

type Collector = {
  listTestMails(filters: Record<string, unknown>, config: Record<string, unknown>): Promise<{ id: string }[]>
  deleteTestMails(ids: string[]): Promise<void>
}

/**
 * THE TEST SHOP'S COLLECTED MAILS, KEPT 30 DAYS (task teszt-levelgyujto-commerce, second PR). Once a day the older rows go, 500 at a
 * time. On the production shop it returns at once: there is no collector to ask (the module is not loaded).
 */
export const purgeCollectedMails = async (
  container: Pick<MedusaContainer, "resolve">,
  now: Date = new Date(),
  env: NodeJS.ProcessEnv = process.env
): Promise<number> => {
  if (!webshopMailCollects(env)) return 0
  const collector = container.resolve(TEST_MAIL_MODULE) as Collector
  const cutoff = new Date(now.getTime() - TEST_MAIL_RETENTION_DAYS * 24 * 60 * 60 * 1000)
  let deleted = 0
  for (;;) {
    const old = await collector.listTestMails({ created_at: { $lt: cutoff } }, { select: ["id"], take: 500 })
    if (!old.length) return deleted
    await collector.deleteTestMails(old.map((row) => row.id))
    deleted += old.length
  }
}

export default async function testMailRetentionJob(container: MedusaContainer) {
  const deleted = await purgeCollectedMails(container)
  if (deleted) container.resolve(ContainerRegistrationKeys.LOGGER).info(`Teszt-gyűjtő: ${deleted} 30 napnál régebbi levél törölve.`)
}

export const config = {
  name: "test-mail-retention",
  schedule: "30 3 * * *",
}
