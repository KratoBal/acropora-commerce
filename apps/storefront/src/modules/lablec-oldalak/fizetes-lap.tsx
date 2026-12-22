import type { ProductShippingLine } from "@lib/data/product-shipping"
import { convertToLocale } from "@lib/util/money"
import MintaJelzo from "@modules/kezdolap/components/minta-jelzo"

import {
  ATVETELI_MODOK,
  FIZETESI_SZEREP_KULCS,
  FIZETES_BEVEZETO,
  FIZETES_CIM_ATVETELI_MODOK,
  FIZETESI_MODOK_LEIRAS,
  VEGYES_KOSAR_CIM,
  vegyesKosarSzoveg,
  type AtvetelFizetes,
  type FizetesKulcs,
} from "./fizetesi-tajekoztato"
import { lablecMinta } from "./minta-allapot"

/** The shop's own numbers the page names: the delivery lines of the two shipping classes and the cash-on-delivery fee (`/store/shipping-lines`); missing: the page names no amount. */
export type FizetesAdatok = {
  normal: readonly ProductShippingLine[] | null
  nehez: readonly ProductShippingLine[] | null
  utanvetDijHuf: number | null
  /** The payment roles per shipping role from the shop's rule table, narrowed by the backend to the roles a payment provider stands for (the checkout's own answer); missing: the page names no payment method (it never repeats a remembered list). */
  fizetes?: Readonly<Record<string, readonly string[]>> | null
  /** Whether the checkout offers card to a mixed cart (the backend's `mixed_cart_card`); only `true` lets the mixed-cart paragraph promise one card payment. */
  vegyesKosarKartya?: boolean | null
}

const KULCS_SORREND: readonly FizetesKulcs[] = [
  "kartya",
  "uzlet",
  "utalas",
  "utanvet",
]

/** The page's payment keys of one delivery mode, in the table's own order; none when the table's answer is missing. */
const modFizetesei = (
  mod: AtvetelFizetes,
  adatok: FizetesAdatok | null,
): FizetesKulcs[] =>
  (adatok?.fizetes?.[mod.szerep] ?? []).flatMap((szerep) => {
    const kulcs = FIZETESI_SZEREP_KULCS[szerep]
    return kulcs ? [kulcs] : []
  })

/**
 * A MOD CSAK AKKOR LATSZIK, HA A BOLT TENYLEG KINALJA (V1 K1 technikai fele, 2026-12-21, acrobot 77235). A szallitasi modok NEVEI es a leirasok jovahagyott szoveg, ezek begepelve
 * allnak (a kapu: csak jovahagyott nevu mod kerulhet a vevo ele; az MPL addig nem, amig nincs neve es valos ara). De a mod LETEZESET a bolt dönti el: egy mod akkor latszik, ha a
 * szerepe szerepel az osztaly `/store/shipping-lines` soraiban (a nehez aru a nehez, a tobbi a normal osztalyeban). Igy ha az Admin kikapcsol egy szallitast (pl. a Foxpostot), a
 * Fizetes oldal sem igeri a regit. A bolti atvetel mindig latszik (nincs ara, nincs sora); ha egy osztaly valasza hianyzik (`null`), az o modjai a mai szerint, nev szerint maradnak.
 */
function modKinalva(
  mod: AtvetelFizetes,
  adatok: FizetesAdatok | null,
): boolean {
  if (mod.szerep === "PICKUP" || !adatok) return true
  const sorok = mod.szerep === "GLS_HEAVY" ? adatok.nehez : adatok.normal
  return sorok == null || sorok.some((s) => s.role === mod.szerep)
}

const penz = (osszeg: number) =>
  convertToLocale({
    amount: osszeg,
    currency_code: "huf",
    maximumFractionDigits: 0,
  })

/** The delivery fee line of one shipping role, in words, from the shop's own lines; `null` when the shop gave none (pickup is free by its nature). */
function szallitasiDij(
  mod: AtvetelFizetes,
  adatok: FizetesAdatok | null,
): string | null {
  if (mod.szerep === "PICKUP") return "ingyenes"
  const sorok = mod.szerep === "GLS_HEAVY" ? adatok?.nehez : adatok?.normal
  const sor = sorok?.find((s) => s.role === mod.szerep)
  if (!sor) return null
  return sor.free_from_huf === null
    ? penz(sor.amount_huf)
    : `${penz(sor.amount_huf)}, ingyenes ${penz(sor.free_from_huf)}-tól`
}

/**
 * A FIZETES OLDALA (`/hu/fizetes`, commerce-audit-p1, lablec; a szoveg-javaslat 2026-12-14, acrobot 71864): atveteli modonkent a fizetesi modok es a szallitasi dij, utana a fizetesi modok leirasa es a vegyes kosar. A szallitasi dijak
 * es az utanvet felara a bolt beallitasaibol jonnek (`adatok`); a szoveg forrasai a `fizetesi-tajekoztato.ts` fejleceben allnak. A JAVASLAT jovahagyasig a `MintaJelzo` cimket viseli.
 */
export function FizetesLap({
  cim,
  adatok = null,
}: {
  cim: string
  adatok?: FizetesAdatok | null
}) {
  const utanvetFelar =
    adatok?.utanvetDijHuf != null && adatok.utanvetDijHuf > 0
      ? penz(adatok.utanvetDijHuf)
      : null
  // only the modes the shop really offers (see `modKinalva`)
  const modok = ATVETELI_MODOK.filter((mod) => modKinalva(mod, adatok))
  // the methods the table offers on ANY of the shown delivery modes, in the page's order (the descriptions below)
  const szereplok = KULCS_SORREND.filter((k) =>
    modok.some((mod) => modFizetesei(mod, adatok).includes(k)),
  )
  return (
    <div className="min-h-[calc(100vh-64px)] bg-acr-mist py-10 small:py-14">
      <div
        className="content-container flex max-w-[760px] flex-col gap-8"
        data-testid="fizetes"
      >
        <h1 className="text-[30px] font-normal leading-[36px] text-acr-ink small:text-[38px] small:leading-[46px]">
          {cim}
        </h1>
        {lablecMinta("fizetes") ? (
          <div>
            <MintaJelzo mit={lablecMinta("fizetes")!.mit} />
          </div>
        ) : null}
        <p className="text-[15px] text-acr-ink">{FIZETES_BEVEZETO}</p>

        <h2 className="text-[22px] font-normal text-acr-ink">
          {FIZETES_CIM_ATVETELI_MODOK}
        </h2>
        <ul className="flex flex-col gap-4">
          {modok.map((mod) => {
            const dij = szallitasiDij(mod, adatok)
            const fizetesei = modFizetesei(mod, adatok)
            return (
              <li
                key={mod.szerep}
                className="border border-acr-line bg-acr-white px-5 py-5 text-[15px] text-acr-ink small:px-8 small:py-6"
                data-testid="atveteli-mod"
                data-szerep={mod.szerep}
              >
                <p className="font-semibold">{mod.nev}</p>
                {mod.megjegyzes ? (
                  <p className="mt-1 text-acr-slate">{mod.megjegyzes}</p>
                ) : null}
                {dij ? (
                  <p className="mt-1" data-testid="szallitasi-dij">
                    Szállítási díj: {dij}
                  </p>
                ) : null}
                {fizetesei.length > 0 ? (
                  <p className="mt-2" data-testid="fizetesi-modok-sor">
                    Fizetés:{" "}
                    {fizetesei
                      .map((k) => FIZETESI_MODOK_LEIRAS[k].nev)
                      .join(", ")}
                  </p>
                ) : null}
              </li>
            )
          })}
        </ul>

        {szereplok.length > 0 ? (
          <>
            <h2 className="text-[22px] font-normal text-acr-ink">
              A fizetési módokról
            </h2>
            <ul className="flex flex-col gap-4">
              {szereplok.map((k) => (
                <li
                  key={k}
                  className="border border-acr-line bg-acr-white px-5 py-5 text-[15px] text-acr-ink small:px-8 small:py-6"
                  data-testid="fizetesi-mod"
                >
                  <p className="font-semibold">
                    {FIZETESI_MODOK_LEIRAS[k].nev}
                  </p>
                  <p className="mt-1">{FIZETESI_MODOK_LEIRAS[k].leiras}</p>
                  {k === "utanvet" && utanvetFelar ? (
                    <p className="mt-1" data-testid="utanvet-felar">
                      Az utánvét felára rendelésenként {utanvetFelar}.
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        ) : null}

        <h2 className="text-[22px] font-normal text-acr-ink">
          {VEGYES_KOSAR_CIM}
        </h2>
        <p className="text-[15px] text-acr-ink" data-testid="vegyes-kosar">
          {vegyesKosarSzoveg(adatok?.vegyesKosarKartya === true)}
        </p>
      </div>
    </div>
  )
}
