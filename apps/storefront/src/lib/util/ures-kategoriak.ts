type Jelolt = {
  id: string
  empty?: boolean
  category_children?: readonly Jelolt[] | null
}

/**
 * THE IDS MARKED EMPTY (`listNonEmptyRootCategories`: no published product in
 * or below them), from the two levels below the roots that carry the mark. An
 * empty root is not in that tree at all.
 */
export const uresKategoriak = (fa: readonly Jelolt[]): Set<string> => {
  const uresek = new Set<string>()
  const bejar = (k: Jelolt) => {
    if (k.empty) uresek.add(k.id)
    ;(k.category_children ?? []).forEach(bejar)
  }
  fa.forEach(bejar)
  return uresek
}
