import { createHash } from "node:crypto"

import { Modules } from "@medusajs/framework/utils"

import { readSetupWorld } from "../password-setup-deps"

/**
 * WHAT TURNS THIS RED: only the first page of accounts or identities being read (somebody who got in on a later page would be mailed,
 * and somebody without a login on a later page left out), or a placeholder or an identity nobody signs in with read as a real password.
 */
const sha = (value: string) => createHash("sha256").update(value).digest("hex")
const paged = <T>(rows: T[]) => jest.fn(async (_filters: unknown, config: { take: number; skip: number }) => rows.slice(config.skip, config.skip + config.take))

it("reads every page, and says which identity is a placeholder and whose it is", async () => {
  const accounts = Array.from({ length: 501 }, (_, i) => ({ id: `cus_${i}`, email: `v${i}@example.test`, metadata: {} }))
  const identities = [
    ...Array.from({ length: 500 }, (_, i) => ({ provider: "emailpass", entity_id: `v${i}@example.test`, provider_metadata: { password: `h${i}` }, auth_identity: { app_metadata: { customer_id: `cus_${i}` } } })),
    { provider: "emailpass", entity_id: "v500@example.test", provider_metadata: { password: "unusable" }, auth_identity: { app_metadata: { customer_id: "cus_500", unas_placeholder: sha("unusable") } } },
    // the mark stays after the customer set a password: the hash no longer matches, so it is a real one
    { provider: "emailpass", entity_id: "set@example.test", provider_metadata: { password: "theirs" }, auth_identity: { app_metadata: { customer_id: "cus_3", unas_placeholder: sha("unusable") } } },
    // untied, of a customer who is not listed any more, and an admin's
    { provider: "emailpass", entity_id: "a@example.test", provider_metadata: { password: "x" }, auth_identity: { app_metadata: { customer_id: null, unas_placeholder: sha("unusable") } } },
    { provider: "emailpass", entity_id: "b@example.test", provider_metadata: { password: "x" }, auth_identity: { app_metadata: { customer_id: "cus_deleted" } } },
    { provider: "emailpass", entity_id: "c@example.test", provider_metadata: { password: "x" }, auth_identity: { app_metadata: { user_id: "user_1" } } },
    { provider: "google", entity_id: "sub", auth_identity: { app_metadata: { customer_id: "cus_7" } } },
  ]
  const customers = { listCustomers: paged(accounts) }
  const auth = { listProviderIdentities: paged(identities) }
  const scope = { resolve: (key: string) => (key === Modules.CUSTOMER ? customers : auth) }

  const world = await readSetupWorld(scope as never)

  expect(world.accounts).toHaveLength(501)
  expect(customers.listCustomers.mock.calls[0]![0]).toEqual({ has_account: true })
  expect(world.identities).toHaveLength(506)
  expect(world.identities.slice(500)).toEqual([
    { provider: "emailpass", entity_id: "v500@example.test", customer_id: "cus_500", placeholder: true, ownerless: false },
    { provider: "emailpass", entity_id: "set@example.test", customer_id: "cus_3", placeholder: false, ownerless: false },
    { provider: "emailpass", entity_id: "a@example.test", customer_id: null, placeholder: false, ownerless: true },
    { provider: "emailpass", entity_id: "b@example.test", customer_id: "cus_deleted", placeholder: false, ownerless: true },
    { provider: "emailpass", entity_id: "c@example.test", customer_id: null, placeholder: false, ownerless: false },
    { provider: "google", entity_id: "sub", customer_id: "cus_7", placeholder: false, ownerless: false },
  ])
})

it("stops on an identity that came without its auth identity, rather than count who got in wrongly", async () => {
  const identities = [
    { provider: "google", entity_id: "sub", auth_identity: { app_metadata: { customer_id: "cus_1" } } },
    { provider: "google", entity_id: "other" },
  ]
  const scope = { resolve: (key: string) => (key === Modules.CUSTOMER ? { listCustomers: paged([]) } : { listProviderIdentities: paged(identities) }) }

  await expect(readSetupWorld(scope as never)).rejects.toThrow("without its auth identity")
})
