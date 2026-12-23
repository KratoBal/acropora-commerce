/** How many clicked links are waiting for their page. A tiny store, because the links and the bar have no common client parent. */
let varakozik = 0
const hallgatok = new Set<() => void>()
const szol = () => hallgatok.forEach((hallgato) => hallgato())

/** A link's page is on its way; the returned function says it arrived (or the link left the page). Calling it twice counts once. */
export function navigacioKezdodik(): () => void {
  let nyitva = true
  varakozik += 1
  szol()
  return () => {
    if (!nyitva) return
    nyitva = false
    varakozik -= 1
    szol()
  }
}

export const navigacioFolyik = (): boolean => varakozik > 0

export function navigacioraFigyel(hallgato: () => void): () => void {
  hallgatok.add(hallgato)
  return () => hallgatok.delete(hallgato)
}
