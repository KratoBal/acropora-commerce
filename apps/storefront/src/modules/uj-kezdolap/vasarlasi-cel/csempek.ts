import type { Key } from "@lib/i18n/dictionary"

/**
 * THE "VASARLASI CEL SZERINT" TILES OF THE A v2 HOMEPAGE (card e9517f61; the v2 mockup `irany-A-v2/index.html`, Balázs via acrobot 71662): six tiles, each leading to
 * a category the shop ALREADY has. Each tile names the HANDLE of its category (card acbcb7cc; measured on the live tree, acrobot 71823, 2026-12-14), not a name pattern.
 * The names of the real tree carry their parent when the short name would collide ("Akvárium szettek - Termékek", "Akvárium szettek - Akváriumok"), and a name
 * pattern took the FRESHWATER "Akvárium szettek - Akváriumok" for the beginner tile (measured on the stage: it has no product, so the tile never showed); a handle is exact.
 * A tile with no handle in the tree, or whose category has no product with a photo, is simply not drawn.
 *
 * The live tree has NO soft-coral and NO LPS category yet: those two tiles have an empty list and are not drawn until the categories exist (add their handles here then).
 * `nano-akvariumok` sits under "Édesvízi akvarisztika > Akváriumok" in the live tree: the tile leads there; it shows only if that category has a product with a photo.
 */
export type CsempeMeghatarozas = {
  kulcs: "kezdo" | "lagy" | "sps" | "lps" | "nano" | "halak"
  felirat: Key
  /** The handles that serve the tile, in order of preference: the first one the tree has wins. Empty: no category yet. */
  handlek: readonly string[]
}

export const CSEMPEK: CsempeMeghatarozas[] = [
  {
    kulcs: "kezdo",
    felirat: "ujKezdolap.goalBeginner",
    handlek: ["akvarium-szettek-termekek"],
  },
  { kulcs: "lagy", felirat: "ujKezdolap.goalSoft", handlek: [] },
  { kulcs: "sps", felirat: "ujKezdolap.goalSps", handlek: ["sps"] },
  { kulcs: "lps", felirat: "ujKezdolap.goalLps", handlek: [] },
  {
    kulcs: "nano",
    felirat: "ujKezdolap.goalNano",
    handlek: ["nano-akvariumok"],
  },
  { kulcs: "halak", felirat: "ujKezdolap.goalFish", handlek: ["halak"] },
]

type Kategoria = { id: string; name?: string | null; handle?: string | null }

/** For each tile its category (the first listed handle the tree has), or nothing; in the tile order of the mockup. */
export function csempeKategoriak(kategoriak: readonly Kategoria[]): Array<{
  csempe: CsempeMeghatarozas
  kategoria: Kategoria & { handle: string }
}> {
  const handlekszerint = new Map(
    kategoriak.flatMap((k) => (k.handle ? [[k.handle, k] as const] : [])),
  )
  return CSEMPEK.flatMap((csempe) => {
    for (const handle of csempe.handlek) {
      const talalt = handlekszerint.get(handle)
      if (talalt) return [{ csempe, kategoria: { ...talalt, handle } }]
    }
    return []
  })
}
