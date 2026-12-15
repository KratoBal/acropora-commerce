import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { COOKIE_CONSENT_METADATA_KEY } from "../workflows/utils/customer-cookie-consent"
import { ASZF_METADATA_KEY } from "../workflows/utils/split-completion"

/**
 * THE CUSTOMER METADATA A CLIENT MAY SEND (audit A4, the customer twin of
 * refuse-client-cart-metadata.ts).
 *
 * The registration's ÁSZF record is the server's
 * (`POST /store/customers/me/aszf-elfogadas`, customer-aszf-record.ts). Two
 * stock doors would let a client forge or wipe it:
 *
 * - `POST /store/customers` (creating the record): the server-owned keys,
 *   `aszf_elfogadas` and `suti_hozzajarulas` (customer-cookie-consent.ts), are
 *   refused; other keys pass (a new customer has no record
 *   to lose, and a later client such as the ReefClub may bring its own fields).
 * - `POST /store/customers/me` (updating): `metadata` is refused altogether,
 *   `{}` and `null` included. Whether Medusa merges or replaces the metadata
 *   on update is not measured here, and a replace would let an empty object
 *   wipe the record; the storefront sends no customer metadata on updates
 *   (its updates are first name, last name and phone; the billing data lives
 *   on the ADDRESS metadata, a different route).
 *
 * A REFUSAL AND NOT A QUIET FILTER, on the raw body, as for the cart.
 */
const hasMetadata = (body: unknown): boolean =>
  !!body && typeof body === "object" && (body as { metadata?: unknown }).metadata !== undefined

const metadataOf = (body: unknown): Record<string, unknown> | null => {
  const metadata = (body as { metadata?: unknown } | undefined)?.metadata
  return metadata && typeof metadata === "object" ? (metadata as Record<string, unknown>) : null
}

/**
 * THE `unas_` KEYS ARE THE SERVER'S (barracuda 74720, K7/K6). The customer migration writes `unas_customer_id`, `unas_identity`, `unas_username`, `unas_registered_at` and more, and the
 * points import READS the first two back as proof of whose account a record is. If a client could send them at registration, anybody could register with any address and
 * `{ unas_customer_id: "<an old customer's id>", unas_identity: "verified" }`, and the old customer's points would go to him (the id is a number: guessable). The whole PREFIX is
 * refused, not a list: a key the migration adds later is covered without a change here. Compared lower-cased, so no spelling gets around it.
 */
export const SERVER_CUSTOMER_METADATA_PREFIX = "unas_"

export const refuseCustomerAszfRecord = (
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) => {
  const metadata = metadataOf(req.body)
  if (metadata && ASZF_METADATA_KEY in metadata) {
    res.status(400).json({
      type: "invalid_data",
      message: "Az ÁSZF-elfogadás rekordját a szerver írja, nem a kliens.",
    })
    return
  }
  // the cookie decision is the server's record too (customer-cookie-consent.ts)
  if (metadata && COOKIE_CONSENT_METADATA_KEY in metadata) {
    res.status(400).json({
      type: "invalid_data",
      message: "A sütihozzájárulás rekordját a szerver írja, nem a kliens.",
    })
    return
  }
  if (metadata && Object.keys(metadata).some((key) => key.toLowerCase().startsWith(SERVER_CUSTOMER_METADATA_PREFIX))) {
    res.status(400).json({
      type: "invalid_data",
      message: "Az unas_ kezdetű metaadat-kulcsokat a szerver írja, nem a kliens.",
    })
    return
  }
  next()
}

export const refuseCustomerMetadataUpdate = (
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) => {
  if (hasMetadata(req.body)) {
    res.status(400).json({
      type: "invalid_data",
      message: "A vevő metaadatát a szerver kezeli, a kliens nem írhatja.",
    })
    return
  }
  next()
}
