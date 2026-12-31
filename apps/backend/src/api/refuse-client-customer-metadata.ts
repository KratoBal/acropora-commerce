import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { STOREFRONT_LOCALE_KEY } from "../workflows/utils/order-locale"

/**
 * THE CUSTOMER METADATA A CLIENT MAY SEND (audit A4, the customer twin of
 * refuse-client-cart-metadata.ts).
 *
 * The registration's ÁSZF record is the server's
 * (`POST /store/customers/me/aszf-elfogadas`, customer-aszf-record.ts). Two
 * stock doors would let a client forge or wipe it:
 *
 * - `POST /store/customers` (creating the record): only the keys of
 *   `CLIENT_CUSTOMER_METADATA` pass, whatever else is there is refused. A list
 *   of what MAY come, not of what may not (task megerositett-cim): the server
 *   keeps more and more on the customer (the ÁSZF record, the cookie decision,
 *   the import's `unas_` keys, whether the address is confirmed), and a key
 *   added later must not be open until somebody remembers it here.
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

/**
 * WHAT THE STOREFRONT SENDS WHEN IT CREATES THE RECORD: the language of the registration page (the account's mails are written in it). A new
 * client field gets its line here, with the values it may take.
 *
 * Among the keys this keeps out are the ones that say WHOSE an account is: `unas_customer_id` and `unas_identity`, and
 * `acropora_verified_email`: only the server writes those.
 */
export const CLIENT_CUSTOMER_METADATA: Readonly<Record<string, (value: unknown) => boolean>> = {
  [STOREFRONT_LOCALE_KEY]: (value) => value === "hu" || value === "en",
}

export const allowClientCustomerMetadata = (
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) => {
  const metadata = (req.body as { metadata?: unknown } | undefined)?.metadata
  if (metadata === undefined || metadata === null) return next()
  const allowed =
    typeof metadata === "object" &&
    !Array.isArray(metadata) &&
    Object.entries(metadata).every(([key, value]) => Object.keys(CLIENT_CUSTOMER_METADATA).includes(key) && CLIENT_CUSTOMER_METADATA[key]!(value))
  if (!allowed) {
    res.status(400).json({
      type: "invalid_data",
      message: "A vevő metaadatát a szerver kezeli, a kliens csak a regisztráció nyelvét küldheti.",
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
