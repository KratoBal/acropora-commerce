import type { ProductShippingLine } from "@lib/data/product-shipping"
import { convertToLocale } from "@lib/util/money"
import MintaJelzo from "@modules/kezdolap/components/minta-jelzo"

import { lablecMinta } from "./minta-allapot"
import {
  ELO_ALLAT_MONDAT,
  ERTEKHATARTOL_FUGGETLEN,
  MEGRENDELES_VEGOSSZEG_FELIRAT,
  SZALLITASI_KOLTSEG_FELIRAT,
  SZALLITASI_MODOK,
  SZALLITASI_MODOK_CIM,
  type Reszlet,
  type SzallitasiMod,
} from "./regi-bolt-szovegek"

/**
 * A SZALLITAS OLDALA (`/hu/szallitas`, commerce-audit-p1, lablec): a lablec
 * "Szállítás" linkje eddig a regi UNAS bolt `shop_contact.php?tab=shipping`
 * oldalara mutatott. A szoveg a regi oldalé, szo szerint (`regi-bolt-szovegek.ts`,
 * forras es datum ott). Nem talalunk ki uj szoveget.
 *
 * WHAT IS OFFERED AND WHAT IT COSTS COME FROM THE SHOP (task commerce-vevoi-szovegek-nyitas): a mode the Admin switched off is not on the page, and the fees and the
 * free threshold are the checkout's (`/store/shipping-lines`), as on the Fizetes page. No answer: the names stay, no amount is stated.
 */
export type SzallitasAdatok = {
  sorok: readonly ProductShippingLine[]
  /** The options the checkout lists; `null` from a backend that does not say: then a mode stands while its role has a fee line. */
  modok: readonly string[] | null
}

const penz = (osszeg: number) =>
  convertToLocale({
    amount: osszeg,
    currency_code: "huf",
    maximumFractionDigits: 0,
  })

function kinalva(mod: SzallitasiMod, adatok: SzallitasAdatok | null): boolean {
  if (!adatok) return true
  if (adatok.modok && !adatok.modok.includes(mod.mod)) return false
  // offered, but its fee is not set: the checkout cannot price it either
  return !mod.szerep || adatok.sorok.some((s) => s.role === mod.szerep)
}

/** The fee: one amount, or the two bands the free threshold makes; nothing without the shop's answer. */
function Koltseg({
  mod,
  adatok,
}: {
  mod: SzallitasiMod
  adatok: SzallitasAdatok | null
}) {
  const sor = adatok?.sorok.find((s) => s.role === mod.szerep)
  const osszeg = mod.szerep ? sor?.amount_huf : 0
  if (osszeg === undefined) return null
  if (!sor?.free_from_huf)
    return (
      <p className="text-[15px] text-acr-ink">
        <span className="text-[13px] text-acr-slate">
          {SZALLITASI_KOLTSEG_FELIRAT}
        </span>{" "}
        <span className="font-semibold">{penz(osszeg)}</span>
        {mod.szerep === "GLS_HEAVY" ? `, ${ERTEKHATARTOL_FUGGETLEN}.` : null}
      </p>
    )
  const savok = [
    {
      tol: penz(0),
      ig: penz(sor.free_from_huf - 1),
      koltseg: penz(osszeg),
    },
    { tol: penz(sor.free_from_huf), ig: "", koltseg: "ingyenes" },
  ]
  return (
    <table className="w-full text-left text-[15px] text-acr-ink">
      <thead>
        <tr className="text-[13px] text-acr-slate">
          <th colSpan={2} className="py-1 pr-4 font-normal">
            {MEGRENDELES_VEGOSSZEG_FELIRAT}
          </th>
          <th className="py-1 font-normal">{SZALLITASI_KOLTSEG_FELIRAT}</th>
        </tr>
      </thead>
      <tbody>
        {savok.map((sav) => (
          <tr key={sav.tol}>
            <td className="py-1 pr-4">{sav.tol}</td>
            <td className="py-1 pr-4">{sav.ig}</td>
            <td className="py-1 font-semibold">{sav.koltseg}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Szoveg({ reszek }: { reszek: readonly Reszlet[] }) {
  return (
    <>
      {reszek.map((resz, i) =>
        typeof resz === "string" ? (
          <span key={i}>{resz}</span>
        ) : (
          <a
            key={i}
            href={resz.href}
            className="underline"
            target="_blank"
            rel="noopener noreferrer"
          >
            {resz.link}
          </a>
        ),
      )}
    </>
  )
}

export function SzallitasLap({
  cim,
  adatok = null,
}: {
  cim: string
  adatok?: SzallitasAdatok | null
}) {
  return (
    <div className="min-h-[calc(100vh-64px)] bg-acr-mist py-10 small:py-14">
      <div
        className="content-container flex max-w-[760px] flex-col gap-8"
        data-testid="szallitas"
      >
        <h1 className="text-[30px] font-normal leading-[36px] text-acr-ink small:text-[38px] small:leading-[46px]">
          {cim}
        </h1>
        {lablecMinta("szallitas") ? (
          <div>
            <MintaJelzo mit={lablecMinta("szallitas")!.mit} />
          </div>
        ) : null}
        <h2 className="text-[22px] font-normal text-acr-ink">
          {SZALLITASI_MODOK_CIM}
        </h2>
        <p className="text-[15px] text-acr-ink" data-testid="elo-allat">
          {ELO_ALLAT_MONDAT}
        </p>
        <ul className="flex flex-col gap-4">
          {SZALLITASI_MODOK.filter((mod) => kinalva(mod, adatok)).map((mod) => (
            <li
              key={mod.nev}
              className="border border-acr-line bg-acr-white px-5 py-5 small:px-8 small:py-6"
              data-testid="szallitasi-mod"
            >
              <h3 className="mb-2 text-[17px] font-semibold text-acr-ink">
                {mod.nev}
              </h3>
              {mod.leiras ? (
                <p className="mb-3 text-[15px] text-acr-ink">
                  <Szoveg reszek={mod.leiras} />
                </p>
              ) : null}
              <Koltseg mod={mod} adatok={adatok} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
