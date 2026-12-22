import { ASZF_HIANYZIK, guardAszf } from "../aszf-guard"
import { LEGAL_NOT_READY, LEGAL_NOT_READY_CODE, LEGAL_NOT_READY_EN } from "../legal-documents"

/**
 * THE ÁSZF NET WHERE THERE IS NO MONEY YET (acrobot 26330). MI PIROSÍT: ha egy
 * rekord nélküli kosár közös PaymentIntentet kapna (stripe-start); ha egy
 * rekord nélküli utánvétes vagy bolti kosár rendelést adna le; ha a kártyás
 * út (ahol a kártya már zárolva lehet) a leadásnál elakadna.
 */
/** The record logic is tested with the legal documents ready; the gate has its own describe below. */
const READY = () => ({ complete: true as const })
const rekord = { idopont: "2026-10-05T13:30:00.000Z", verzio: "v", dokumentum: "d" }
const kosar = (metadata: Record<string, unknown> | null, sessions: { provider_id: string; status: string }[] = []) => ({
  metadata,
  sessions,
})

describe("the ÁSZF guard", () => {
  it("no record: no card payment starts", () => {
    expect(guardAszf(kosar(null), "start_card_payment", READY)).toEqual({ action: "refuse", message: ASZF_HIANYZIK })
    expect(guardAszf(kosar({ egyeb: 1 }), "start_card_payment", READY).action).toBe("refuse")
  })

  it("no record: a cash on delivery or pay-at-store order is not placed", () => {
    expect(
      guardAszf(kosar(null, [{ provider_id: "pp_acropora_cod", status: "authorized" }]), "place_order", READY)
    ).toEqual({ action: "refuse", message: ASZF_HIANYZIK })
    expect(guardAszf(kosar(null), "place_order", READY).action).toBe("refuse")
  })

  it("the card path is not stopped at placing: the card may already be held, the session still pending", () => {
    expect(
      guardAszf(kosar(null, [{ provider_id: "pp_stripe_stripe", status: "pending" }]), "place_order", READY)
    ).toEqual({ action: "pass" })
  })

  it("with the record everything passes; a malformed record does not count", () => {
    expect(guardAszf(kosar({ aszf_elfogadas: rekord }), "start_card_payment", READY)).toEqual({ action: "pass" })
    expect(guardAszf(kosar({ aszf_elfogadas: rekord }), "place_order", READY)).toEqual({ action: "pass" })
    expect(guardAszf(kosar({ aszf_elfogadas: "igen" }), "start_card_payment", READY).action).toBe("refuse")
  })

  it("an unknown cart is the route's to answer", () => {
    expect(guardAszf(null, "place_order", READY)).toEqual({ action: "pass" })
  })

  describe("the legal documents come first (card f6cb0a51)", () => {
    const notReady = () => ({ complete: false as const, missing: ["FOGYASZTOBARAT_ID_HU"] })
    const refused = { action: "refuse", message: LEGAL_NOT_READY }

    it("not ready: a cart WITH the record is still refused, at both points", () => {
      expect(guardAszf(kosar({ aszf_elfogadas: rekord }), "start_card_payment", notReady)).toEqual(refused)
      expect(guardAszf(kosar({ aszf_elfogadas: rekord }), "place_order", notReady)).toEqual(refused)
    })

    it("not ready: the card path is refused at placing too, unlike the missing record", () => {
      const card = [{ provider_id: "pp_stripe_stripe", status: "pending" }]
      expect(guardAszf(kosar(null, card), "place_order", notReady)).toEqual(refused)
    })

    it("ready: the record rules as before", () => {
      expect(guardAszf(kosar({ aszf_elfogadas: rekord }), "place_order", READY)).toEqual({ action: "pass" })
      expect(guardAszf(kosar(null), "place_order", READY)).toEqual({ action: "refuse", message: ASZF_HIANYZIK })
    })

    it("an unknown cart is still the route's to answer", () => {
      expect(guardAszf(null, "place_order", notReady)).toEqual({ action: "pass" })
    })

    it("test mode on a test shop: the guard reads the record again; on the live shop it stays shut", () => {
      const before = { ...process.env }
      try {
        delete process.env.FOGYASZTOBARAT_ENABLED
        delete process.env.FOGYASZTOBARAT_ID_EN
        process.env.LEGAL_GATE_MODE = "test"
        process.env.ACROPORA_STOREFRONT_URL = "https://shop-staging.acropora.hu"
        expect(guardAszf(kosar({ aszf_elfogadas: rekord }), "place_order")).toEqual({ action: "pass" })
        expect(guardAszf(kosar(null), "place_order").action).toBe("refuse")
        process.env.ACROPORA_STOREFRONT_URL = "https://shop.acropora.hu"
        expect(guardAszf(kosar({ aszf_elfogadas: rekord }), "place_order")).toEqual(refused)
      } finally {
        process.env = before
      }
    })

    /**
     * THE GATE IS PER LANGUAGE (2026-12-22), read from the environment. MI PIROSÍT:
     * ha a hiányzó angol azonosító megállítana egy magyar rendelést; ha egy angol
     * elfogadás átmenne nélküle; ha a hiányzó magyar azonosító bármelyiket átengedné.
     */
    describe("by the language of the acceptance", () => {
      const before = { ...process.env }
      const points = ["start_card_payment", "place_order"] as const
      const hu = kosar({ aszf_elfogadas: { ...rekord, nyelv: "hu" } })
      const en = kosar({ aszf_elfogadas: { ...rekord, nyelv: "en" } })
      beforeEach(() => {
        delete process.env.LEGAL_GATE_MODE
        process.env.FOGYASZTOBARAT_ENABLED = "true"
        process.env.FOGYASZTOBARAT_ID_HU = "JPNFMVH0"
        delete process.env.FOGYASZTOBARAT_ID_EN
      })
      afterEach(() => {
        process.env = { ...before }
      })

      it("no English id: a Hungarian acceptance passes, and so does a record from before the field", () => {
        for (const when of points) {
          expect(guardAszf(hu, when)).toEqual({ action: "pass" })
          expect(guardAszf(kosar({ aszf_elfogadas: rekord }), when)).toEqual({ action: "pass" })
        }
      })

      it("no English id, no record: the missing acceptance is what is refused, not the documents", () => {
        for (const when of points)
          expect(guardAszf(kosar(null), when)).toEqual({ action: "refuse", message: ASZF_HIANYZIK })
      })

      it("no English id: an English acceptance is refused, on the card path too, with its own sentence", () => {
        const card = kosar(en.metadata, [{ provider_id: "pp_stripe_stripe", status: "pending" }])
        for (const when of points)
          for (const cart of [en, card])
            expect(guardAszf(cart, when)).toEqual({ action: "refuse", message: LEGAL_NOT_READY_EN })
      })

      it("a language nobody records does not slip through as Hungarian", () => {
        for (const nyelv of ["de", "", null, 1])
          expect(guardAszf(kosar({ aszf_elfogadas: { ...rekord, nyelv } }), "place_order").action).toBe("refuse")
      })

      it("the English sentence: the storefront's code, both languages, and the way out", () => {
        expect(LEGAL_NOT_READY_EN.startsWith(`${LEGAL_NOT_READY_CODE}: `)).toBe(true)
        expect(LEGAL_NOT_READY_EN).toContain("A magyar nyelvű dokumentumok elfogadásával a rendelés leadható.")
        expect(LEGAL_NOT_READY_EN).toContain("You can place the order by accepting the Hungarian ones.")
      })

      it("the Hungarian id missing, or the switch off: both languages are refused, even with the English id", () => {
        process.env.FOGYASZTOBARAT_ID_EN = "ENSHOP01"
        const broken: [string, string][] = [
          ["FOGYASZTOBARAT_ID_HU", ""],
          ["FOGYASZTOBARAT_ENABLED", "false"],
        ]
        for (const [name, value] of broken) {
          const good = process.env[name]
          process.env[name] = value
          for (const when of points) for (const cart of [hu, en]) expect(guardAszf(cart, when)).toEqual(refused)
          process.env[name] = good
        }
      })
    })
  })
})
