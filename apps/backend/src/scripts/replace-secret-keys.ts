import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { nextSecretKeyOf, replaceSecretKeys } from "../workflows/utils/secret-key-replacement"

/**
 * THE SECRET API KEYS, REPLACED WITHOUT THE ADMIN SCREEN. The entrypoint runs it before the server takes a request, when SECRET_KEY_NEXT is
 * set, so an old key is not accepted for a moment either. Any failure refuses the start. Prints a count only.
 */
export default async function replaceSecretKeysAtStart({ container }: ExecArgs) {
  const next = nextSecretKeyOf(process.env)
  if (!next) return
  const done = await replaceSecretKeys(container.resolve(ContainerRegistrationKeys.PG_CONNECTION), next, new Date())
  container
    .resolve(ContainerRegistrationKeys.LOGGER)
    .info(done ? `Secret API keys: ${done.revoked} revoked, the next one entered.` : "Secret API keys: replaced at an earlier start, nothing to do.")
}
