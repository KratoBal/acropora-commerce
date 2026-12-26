/**
 * HOL TART A VEGYES KOSAR BOLTI RESZE (kartya a4be01b3): a hatter valasza
 * (`GET /store/order-pickup-state/:id`, backend `pickup-state.ts`). Okot nem
 * hordoz; a hatar (30 perc, illetve a leallitott ujraprobalas) is ott dol el.
 */
export type BoltiResz =
  | { state: "none" }
  | {
      state: "preparing" | "contact"
      items: { title: string; quantity: number }[]
      /** Kozos kartyas fizetes: a bankban a ket resz egyutt van zarolva. */
      card_held?: boolean
    }
  | { state: "done"; order_id: string }
  /**
   * A lekerdezes hibazott (pl. a hatter ujraindul): nem tudjuk, van-e hianyzo
   * resz. A lap ezt kiirja es tovabb figyel, nem latszik teljesnek. A hatter
   * ezt sosem kuldi, a lap allitja be.
   */
  | { state: "unknown" }
