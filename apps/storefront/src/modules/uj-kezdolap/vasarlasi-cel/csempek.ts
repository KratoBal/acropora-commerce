import type { Key } from "@lib/i18n/dictionary"

/**
 * THE "VASARLASI CEL SZERINT" TILES OF THE A v2 HOMEPAGE (card e9517f61; the v2 mockup `irany-A-v2/index.html`, Balázs via acrobot 71662): six tiles, each leading to
 * a category the shop ALREADY has. The tiles are matched to the shop's real category tree BY NAME (accent- and case-insensitive), not by a guessed handle: the
 * test shop's tree is a trimmed copy of the real one (it has no LPS or soft-coral category, for instance), and a handle written from memory would be a dead link.
 * A tile whose category is not in the tree, or has no product with a photo, is simply not drawn.
 */
export type CsempeMeghatarozas = {
  kulcs: "kezdo" | "lagy" | "sps" | "lps" | "nano" | "halak"
  felirat: Key
  /** The first pattern that matches a category name wins; the patterns work on the normalised name (lowercase, no accents). */
  minta: RegExp[]
}

export const CSEMPEK: CsempeMeghatarozas[] = [
  {
    kulcs: "kezdo",
    felirat: "ujKezdolap.goalBeginner",
    minta: [
      /kezdo.*akvarium/,
      /^akvarium szettek - akvariumok$/,
      /akvarium szettek/,
    ],
  },
  { kulcs: "lagy", felirat: "ujKezdolap.goalSoft", minta: [/^lagy korall/] },
  { kulcs: "sps", felirat: "ujKezdolap.goalSps", minta: [/^sps$/] },
  { kulcs: "lps", felirat: "ujKezdolap.goalLps", minta: [/^lps$/] },
  { kulcs: "nano", felirat: "ujKezdolap.goalNano", minta: [/^nano akvarium/] },
  { kulcs: "halak", felirat: "ujKezdolap.goalFish", minta: [/^halak$/] },
]

export const egyszerusit = (szoveg: string): string =>
  szoveg.toLocaleLowerCase("hu").normalize("NFD").replace(/[̀-ͯ]/g, "").trim()

type Kategoria = { id: string; name?: string | null; handle?: string | null }

/** For each tile its category (the first pattern, then the first category in the tree's order), or nothing. */
export function csempeKategoriak(kategoriak: readonly Kategoria[]): Array<{
  csempe: CsempeMeghatarozas
  kategoria: Kategoria & { handle: string }
}> {
  const nevek = kategoriak.map((k) => ({
    k,
    egyszeru: egyszerusit(k.name ?? ""),
  }))
  const ki: Array<{
    csempe: CsempeMeghatarozas
    kategoria: Kategoria & { handle: string }
  }> = []
  for (const csempe of CSEMPEK) {
    for (const minta of csempe.minta) {
      const talalt = nevek.find(
        ({ k, egyszeru }) => !!k.handle && minta.test(egyszeru),
      )
      if (talalt) {
        ki.push({
          csempe,
          kategoria: { ...talalt.k, handle: talalt.k.handle as string },
        })
        break
      }
    }
  }
  return ki
}
