import { readFileSync } from "node:fs"

import { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"

import { loyaltyOperations } from "../workflows/utils/loyalty/loyalty"
import {
  type OpeningCustomer,
  applyOpening,
  confirmedBy,
  decodeOpeningInput,
  parseBalanceRows,
  planOpening,
} from "../workflows/utils/loyalty/unas-opening-balance"
import { applyReversal, planReversal, reversalConfirmedBy } from "../workflows/utils/loyalty/unas-opening-reversal"
import { openingShopReadout, openingWriteRefusal } from "../workflows/utils/loyalty/unas-opening-write-guard"
import { inputArgument } from "../workflows/utils/order-payment/refund-measure"

/**
 * THE UNAS POINT BALANCES INTO THE MEDUSA'S LOYALTY LEDGER (card 4093890a; acrobot 65478). Only the balance moves: one
 * `adjustment` row per customer with a non-zero balance, key `unas-nyito:<UNAS customer id>`, a fractional balance rounded UP.
 *
 *   medusa exec ./src/scripts/import-unas-points.ts <base64 of the JSON below>
 *
 *   {"mode":"plan","file":"/path/rows.json"}                                  nothing is written (the default mode)
 *   {"mode":"apply","file":"/path/rows.json","confirm_credits":N,"confirm_points":M}   writes what the plan said: N credits, M points
 *
 * The rows file is `[{"unas_id":"123","email":"a@b.hu","balance":120}, ...]`, made by `scripts/unas-points-export.py` from the UNAS
 * `getCustomer` answer (read only). This script talks to NO other system: the UNAS is not called, and nothing goes to it.
 *
 *   {"mode":"reverse-plan","file":"/path/rows.json"}                          the way back: what a reverse would take back (nothing written)
 *   {"mode":"reverse","file":"...","confirm_reversals":N,"confirm_points":M}  one opposite row per opening row, `unas-nyito-vissza:<id>`;
 *                                                                              a customer who spent since is LISTED (overdraw), not written
 *
 * AFTER A REVERSE a later `apply` credits the customer again, in a new round (`unas-nyito:<id>:2`), with that day's balance; while an opening
 * stands, nothing is written for the customer (`unas-opening-rounds.ts`). `repeat_credits` in the plan says how many of the credits are such.
 *
 * `apply` and `reverse` REFUSE unless STRIPE_API_KEY is a Stripe TEST key (the same proof of "this is the test shop" the refund measurement
 * uses) and the confirmation repeats the plan. THE LIVE SHOP: both take one more field, `"confirm_live_shop":"<the storefront's host name>"`,
 * and then write only where the running backend proves to be that shop (`unas-opening-write-guard.ts`: a live key, the production mark and the
 * storefront's address together). It is run by the owner's word only. The first line (`shop`) says what this backend is.
 *
 * The plan prints counts, sums and the unpaired customers by UNAS id and a MASKED address (first letter and domain); a full address, a
 * name or the file's content is never printed. Every section starts with `MEASURE-RESULT`.
 */
const out = (section: string, value: unknown) => {
  console.log(`MEASURE-RESULT ${section} ${JSON.stringify(value)}`)
}

const BATCH = 100

export default async function importUnasPoints({ container, args }: ExecArgs) {
  const input = decodeOpeningInput(inputArgument(args ?? []))
  out("shop", openingShopReadout())
  let json: unknown
  try {
    json = JSON.parse(readFileSync(input.file, "utf8"))
  } catch {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "the rows file cannot be read or is not JSON")
  }
  const { rows, problems } = parseBalanceRows(json)
  out("file", { rows: rows.length, problems })

  // THE WAY BACK (the switchover plan's T3): from the same file's keys, the rest from the ledger (`unas-opening-reversal.ts`)
  if (input.mode === "reverse-plan" || input.mode === "reverse") {
    const ops = loyaltyOperations(container)
    const reversal = await planReversal(rows, ops)
    out("reversal-plan", { counts: reversal.counts, reversals: reversal.reversals, reversal_points: reversal.reversal_points, rows: rows.length })
    out("overdraw", reversal.items.filter((i) => i.status === "overdraw").map((i) => ({ unas_id: i.unas_id, points: i.points, balance: i.balance })))
    if (input.mode === "reverse-plan") return
    const refusal = openingWriteRefusal(input.confirm_live_shop)
    if (refusal) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, refusal)
    if (!reversalConfirmedBy(input, reversal)) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        `refused: the confirmation does not repeat the reversal plan (${reversal.reversals} reversals, ${reversal.reversal_points} points)`
      )
    }
    out("reverse", await applyReversal(reversal, ops))
    return
  }

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const plan = await planOpening(rows, {
    async customersByEmail(spellings) {
      const found = new Map<string, OpeningCustomer[]>()
      for (let i = 0; i < spellings.length; i += BATCH) {
        const { data } = await query.graph({
          entity: "customer",
          filters: { email: spellings.slice(i, i + BATCH) },
          fields: ["id", "email", "has_account", "metadata"],
        })
        for (const customer of data as { id: string; email: string; has_account: boolean; metadata?: Record<string, unknown> | null }[]) {
          const merged = customer.metadata?.merged_into
          const key = customer.email.toLowerCase()
          const tie = customer.metadata?.unas_customer_id
          const how = customer.metadata?.unas_identity
          found.set(key, [
            ...(found.get(key) ?? []),
            {
              id: customer.id,
              has_account: customer.has_account === true,
              merged_into: typeof merged === "string" && merged.trim() ? merged : null,
              unas_customer_id: typeof tie === "string" || typeof tie === "number" ? String(tie).trim() : null,
              unas_identity: typeof how === "string" ? how : null,
            },
          ])
        }
      }
      return found
    },
    findByReference: (reference) => loyaltyOperations(container).findByReference(reference),
    // the `verified` marker needs the server's own record of the address (the auth module's `verified_at`, the same check the Google sign-in's `isVerified` makes)
    async emailVerified(customerId) {
      const { data } = await query.graph({ entity: "customer", filters: { id: customerId }, fields: ["id", "email"] })
      const email = (data[0] as { email?: string } | undefined)?.email
      if (!email) return false
      const auth = container.resolve(Modules.AUTH)
      const identities = await auth.listProviderIdentities({ provider: "emailpass", entity_id: email }, { select: ["id", "auth_identity_id"] })
      for (const identity of identities as { auth_identity_id?: string | null }[]) {
        if (!identity.auth_identity_id) continue
        const verifications = await auth.listAuthVerifications({ auth_identity_id: identity.auth_identity_id, entity_id: email }, { select: ["id", "verified_at"] })
        if (verifications.some((v) => !!v.verified_at)) return true
      }
      return false
    },
  })

  out("plan", {
    counts: plan.counts,
    credits: plan.credits,
    credit_points: plan.credit_points,
    repeat_credits: plan.repeat_credits,
    rows: rows.length,
  })
  out(
    "unpaired",
    plan.items.filter((i) => i.status === "unpaired").map((i) => ({ unas_id: i.unas_id, email: i.email_masked, balance: i.balance })),
  )
  for (const status of ["ambiguous_email", "ambiguous_customer", "changed_since", "negative", "unverified_account"] as const) {
    out(status, plan.items.filter((i) => i.status === status).map((i) => ({ unas_id: i.unas_id, balance: i.balance })))
  }
  if (Object.values(plan.counts).reduce((a, b) => a + b, 0) !== rows.length) {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "the plan's statuses do not add up to the file's rows")
  }

  if (input.mode !== "apply") return
  const refusal = openingWriteRefusal(input.confirm_live_shop)
  if (refusal) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, refusal)
  if (!confirmedBy(input, plan)) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, `refused: the confirmation does not repeat the plan (${plan.credits} credits, ${plan.credit_points} points)`)
  }
  out("apply", await applyOpening(plan, loyaltyOperations(container)))
}
