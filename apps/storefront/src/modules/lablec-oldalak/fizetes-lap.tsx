import type { ProductShippingLine } from "@lib/data/product-shipping"
import { convertToLocale } from "@lib/util/money"
import MintaJelzo from "@modules/kezdolap/components/minta-jelzo"

import {
  ATVETELI_MODOK,
  FIZETES_BEVEZETO,
  FIZETES_CIM_ATVETELI_MODOK,
  FIZETESI_MODOK_LEIRAS,
  VEGYES_KOSAR_CIM,
  VEGYES_KOSAR_SZOVEG,
  type AtvetelFizetes,
} from "./fizetesi-tajekoztato"
import { lablecMinta } from "./minta-allapot"

/** The shop's own numbers the page names: the delivery lines of the two shipping classes and the cash-on-delivery fee (`/store/shipping-lines`); missing: the page names no amount. */
export type FizetesAdatok = {
  normal: readonly ProductShippingLine[] | null
  nehez: readonly ProductShippingLine[] | null
  utanvetDijHuf: number | null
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
    : `${penz(sor.amount_huf)}, ingyenes ${penz(sor.free_from_huf)} felett`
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
          {ATVETELI_MODOK.map((mod) => {
            const dij = szallitasiDij(mod, adatok)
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
                <p className="mt-2" data-testid="fizetesi-modok-sor">
                  Fizetés:{" "}
                  {mod.fizetes
                    .map((k) => FIZETESI_MODOK_LEIRAS[k].nev)
                    .join(", ")}
                </p>
              </li>
            )
          })}
        </ul>

        <h2 className="text-[22px] font-normal text-acr-ink">
          A fizetési módokról
        </h2>
        <ul className="flex flex-col gap-4">
          {(["kartya", "uzlet", "utalas", "utanvet"] as const).map((k) => (
            <li
              key={k}
              className="border border-acr-line bg-acr-white px-5 py-5 text-[15px] text-acr-ink small:px-8 small:py-6"
              data-testid="fizetesi-mod"
            >
              <p className="font-semibold">{FIZETESI_MODOK_LEIRAS[k].nev}</p>
              <p className="mt-1">{FIZETESI_MODOK_LEIRAS[k].leiras}</p>
              {k === "utanvet" && utanvetFelar ? (
                <p className="mt-1" data-testid="utanvet-felar">
                  Az utánvét felára rendelésenként {utanvetFelar}.
                </p>
              ) : null}
            </li>
          ))}
        </ul>

        <h2 className="text-[22px] font-normal text-acr-ink">
          {VEGYES_KOSAR_CIM}
        </h2>
        <p className="text-[15px] text-acr-ink" data-testid="vegyes-kosar">
          {VEGYES_KOSAR_SZOVEG}
        </p>
      </div>
    </div>
  )
}
