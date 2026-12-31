import { randomBytes, scryptSync } from "node:crypto"
import { dirname, join } from "node:path"
import type { IApiKeyModuleService } from "@medusajs/framework/types"
import { moduleIntegrationTestRunner } from "@medusajs/test-utils"

import { replaceSecretKeys } from "../../../workflows/utils/secret-key-replacement"

jest.setTimeout(120_000)

const MEDUSA = dirname(require.resolve("@medusajs/medusa/package.json"))
const API_KEY = dirname(require.resolve("@medusajs/api-key/package.json", { paths: [MEDUSA] }))

/** A key as it is made outside the shop: the key itself, and what the shop is given of it. */
function made() {
  const key = `sk_${randomBytes(32).toString("hex")}`
  const salt = randomBytes(16).toString("hex")
  return { key, stored: { redacted: `${key.slice(0, 6)}***${key.slice(-3)}`, salt, token: scryptSync(key, salt, 64).toString("hex") } }
}

/*
  THE SECRET KEYS REPLACED, on a real Postgres and with MEDUSA'S OWN key module, which says what it accepts. TEST_TYPE=integration:modules with
  DB_HOST/DB_PORT/DB_USERNAME/DB_PASSWORD; the CI does not run it.

  WHAT TURNS IT RED: an old key still accepted; the next one not accepted; the storefront's publishable key ended; a key made since ended at a
  later start; the next key entered again after somebody revoked it.
*/
moduleIntegrationTestRunner<IApiKeyModuleService>({
  moduleName: "api_key",
  resolve: "@medusajs/medusa/api-key",
  pathToMigrations: join(API_KEY, "dist", "migrations"),
  moduleModels: [require(join(API_KEY, "dist", "models", "api-key.js")).default],
  testSuite: ({ service, MikroOrmWrapper }) => {
    const knex = () => (MikroOrmWrapper.getManager() as any).getKnex()
    const secret = async (title: string) => (await service.createApiKeys({ title, type: "secret", created_by: "test" })).token
    const accepts = async (key: string) => !!(await service.authenticate(key))
    /** Medusa takes a key as revoked from its own clock on. */
    const passed = () => new Promise((done) => setTimeout(done, 20))

    it("every other one ends, the next one is accepted, the publishable one stays, and a later start changes nothing", async () => {
      const old = [await secret("OS"), await secret("somebody's")]
      const shop = await service.createApiKeys({ title: "storefront", type: "publishable", created_by: "test" })
      const next = made()
      expect([await accepts(old[0]), await accepts(old[1]), await accepts(next.key)]).toEqual([true, true, false])

      expect(await replaceSecretKeys(knex(), next.stored, new Date())).toEqual({ revoked: 2 })
      await passed()
      expect([await accepts(old[0]), await accepts(old[1]), await accepts(next.key)]).toEqual([false, false, true])
      expect((await service.retrieveApiKey(shop.id)).revoked_at).toBeNull()

      const since = await secret("made since")
      expect(await replaceSecretKeys(knex(), next.stored, new Date())).toBeNull()
      await passed()
      expect([await accepts(next.key), await accepts(since)]).toEqual([true, true])

      // revoked since by a person: a start does not bring it back, nor does it touch the others
      const [entered] = await service.listApiKeys({ redacted: next.stored.redacted } as never)
      await service.revoke({ id: entered.id }, { revoked_by: "test" })
      expect(await replaceSecretKeys(knex(), next.stored, new Date())).toBeNull()
      await passed()
      expect([await accepts(next.key), await accepts(since)]).toEqual([false, true])

      // the next replacement ends that one as well
      expect(await replaceSecretKeys(knex(), made().stored, new Date())).toEqual({ revoked: 1 })
      await passed()
      expect(await accepts(since)).toBe(false)
    })
  },
})
