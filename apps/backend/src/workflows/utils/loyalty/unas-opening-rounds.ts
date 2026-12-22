import type { LoyaltyEntryRow } from "../../../modules/loyalty/service"

/**
 * THE OPENING'S ROUNDS (acrobot 78016, on barracuda 78012). The ledger never deletes a row, so after a reversal BOTH the opening and its opposite
 * stay. A plan that asked only "is there an opening row?" found the taken-back one and credited nobody at a second switchover, without an error.
 *
 * So an opening is a ROUND: a pair of keys, the opening and the reversal that takes THAT opening back. The first round keeps the keys the
 * imports so far wrote (`unas-nyito:<id>`, `unas-nyito-vissza:<id>`); the n-th has `:<n>` at the end (an id is digits only, so they never meet).
 * A new round opens only when the previous one was taken back: while an opening is standing, no other is written for the customer.
 */
export const OPENING_REFERENCE_PREFIX = "unas-nyito:"
export const REVERSAL_REFERENCE_PREFIX = "unas-nyito-vissza:"

/** Far above any real number of switchovers: reaching it means the ledger is not what this code thinks, and nothing is guessed. */
export const MAX_ROUNDS = 20

const roundSuffix = (round: number): string => (round > 1 ? `:${round}` : "")

export const openingReference = (unasId: string, round = 1): string => `${OPENING_REFERENCE_PREFIX}${unasId}${roundSuffix(round)}`

export const reversalReference = (unasId: string, round = 1): string => `${REVERSAL_REFERENCE_PREFIX}${unasId}${roundSuffix(round)}`

export type OpeningRound = {
  /** the opening that stands (written, not taken back), or null */
  standing: { round: number; entry: LoyaltyEntryRow } | null
  /** the last opening that was taken back, or null */
  reversed: { round: number; entry: LoyaltyEntryRow } | null
}

/** Where the customer's opening is: read only, the rounds in order until one stands or none is left. */
export const openingRoundOf = async (
  findByReference: (reference: string) => Promise<LoyaltyEntryRow | null>,
  unasId: string
): Promise<OpeningRound> => {
  let reversed: OpeningRound["reversed"] = null
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const entry = await findByReference(openingReference(unasId, round))
    if (!entry) return { standing: null, reversed }
    if (!(await findByReference(reversalReference(unasId, round)))) return { standing: { round, entry }, reversed }
    reversed = { round, entry }
  }
  throw new Error(`the opening of UNAS customer ${unasId} was taken back ${MAX_ROUNDS} times: not a state this import writes`)
}
