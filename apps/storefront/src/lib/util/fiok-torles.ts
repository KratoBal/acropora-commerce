/**
 * A FIOK TORLESE (Balazs 4. levelszovege, 2026-12-17; acrobot 76148-76152): a backend valaszabol a felulet kodja. A magyar es az angol mondat a
 * szotarban all (`account.delete.error.*`), a kod a komponensbe megy.
 */
export type FiokTorlesHiba =
  | "word_wrong"
  | "password_required"
  | "password_wrong"
  | "too_many_attempts"
  | "generic"

export type FiokTorlesAllapot = { state: "error"; error: FiokTorlesHiba } | null

const ISMERT: readonly [RegExp, FiokTorlesHiba][] = [
  [/confirmation word is incorrect/i, "word_wrong"],
  [/current password is required/i, "password_required"],
  [/current password is incorrect/i, "password_wrong"],
  [/too many attempts|too_many_requests/i, "too_many_attempts"],
]

export const fiokTorlesHibaKod = (error: unknown): FiokTorlesHiba => {
  const message = error instanceof Error ? error.message : String(error ?? "")
  return ISMERT.find(([minta]) => minta.test(message))?.[1] ?? "generic"
}
