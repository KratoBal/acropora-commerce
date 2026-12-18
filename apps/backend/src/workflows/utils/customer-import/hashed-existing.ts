import { constants, createCipheriv, createDecipheriv, createHash, privateDecrypt, publicEncrypt, randomBytes } from "node:crypto"

import type { ExistingCustomer, UnasCustomerRow } from "./unas-customers"

/**
 * THE K6 DRY RUN WITHOUT CARRYING THE UNAS EXPORT INTO THE CONTAINER (cutover plan V3; acrobot 76577, 76579).
 *
 * The plan (`planCustomerImport`) asks the shop only one thing: which addresses already belong to a customer, and in which state
 * (`existing-customers.ts`). The rows, their checks and the plan itself are pure functions that run anywhere. So the data flows the
 * other way: the container lists ITS customers as `sha256(lowercase address)` with the four fields the plan reads (id, has_account,
 * verified, metadata.unas_customer_id), and the holder of the export plans at home by matching the rows' address hashes. The export
 * never leaves the holder's machine; no name, phone, address or plain e-mail leaves the container.
 *
 * THE OUTPUT IS ENCRYPTED (acrobot 76579): a container run's output stays in the Coolify task history, and an address hash can be
 * looked up for a known address (it is a pseudonym, not anonymous). The list is sealed with the holder's PUBLIC key (RSA-OAEP-SHA256
 * wrapping a random AES-256-GCM key); only the holder's private key opens it.
 */

export type HashedCustomer = { id: string; has_account: boolean; verified: boolean; unas_customer_id: string | null }
export type HashedExisting = Record<string, HashedCustomer[]>

/** The key of an address: sha256 of its lowercase form (the plan looks rows up by the lowercase address). */
export const addressKey = (email: string): string => createHash("sha256").update(email.trim().toLowerCase()).digest("hex")

/** The shop's customers by lowercase address -> by address hash, with only the fields the plan reads. */
export const toHashed = (existingByEmail: Map<string, ExistingCustomer[]>): HashedExisting => {
  const out: HashedExisting = {}
  for (const [email, customers] of existingByEmail) {
    const key = addressKey(email)
    out[key] = [
      ...(out[key] ?? []),
      ...customers.map((c) => {
        const linked = c.metadata?.unas_customer_id
        return {
          id: c.id,
          has_account: c.has_account,
          verified: c.verified,
          unas_customer_id: linked === undefined || linked === null || linked === "" ? null : String(linked),
        }
      }),
    ]
  }
  return out
}

/** The holder's side: the rows' addresses matched to the hashed list, as the map `planCustomerImport` takes. */
export const fromHashed = (hashed: HashedExisting, rows: UnasCustomerRow[]): Map<string, ExistingCustomer[]> => {
  const out = new Map<string, ExistingCustomer[]>()
  for (const row of rows) {
    const found = hashed[addressKey(row.email)]
    if (!found?.length) continue
    out.set(
      row.email,
      found.map((c) => ({
        id: c.id,
        has_account: c.has_account,
        verified: c.verified,
        metadata: c.unas_customer_id === null ? null : { unas_customer_id: c.unas_customer_id },
        first_name: null,
        last_name: null,
        phone: null,
      }))
    )
  }
  return out
}

/** Seal a value with a PEM public key: one base64 line (`v1.<wrapped key>.<iv>.<tag>.<data>`). */
export const seal = (value: unknown, publicKeyPem: string): string => {
  const key = randomBytes(32)
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", key, iv)
  const data = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()])
  const wrapped = publicEncrypt({ key: publicKeyPem, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, key)
  return ["v1", wrapped, iv, cipher.getAuthTag(), data].map((p) => (typeof p === "string" ? p : p.toString("base64"))).join(".")
}

/** Open a sealed line with the PEM private key; a tampered line fails (GCM tag). */
export const unseal = (sealed: string, privateKeyPem: string): unknown => {
  const [version, wrapped, iv, tag, data] = sealed.trim().split(".")
  if (version !== "v1" || !wrapped || !iv || !tag || !data) throw new Error("not a sealed v1 line")
  const key = privateDecrypt({ key: privateKeyPem, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, Buffer.from(wrapped, "base64"))
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"))
  decipher.setAuthTag(Buffer.from(tag, "base64"))
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8"))
}
