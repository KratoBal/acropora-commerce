import { HttpTypes } from "@medusajs/types"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"

import { localeOf } from "@lib/i18n/locale"
import { szallitasiCsoportok } from "@lib/util/fizetesi-oldal"
import { arSzoveg } from "@lib/util/ar-szoveg"
import { a2Aktiv } from "@lib/util/a2-kapcsolo"
import PenztarKartya from "@modules/checkout/components/penztar-kartya"

/**
 * "Szállítási csoportok" (Figma 209:3): ezen a lepesen mar csak megjelenik,
 * nem modosithato. Vegyes kosarnal az elo allatos resz kulon csoport.
 */
export default async function SzallitasiCsoportok({
  cart,
  boltiTetelek,
  szemelyesAtvetel = false,
  countryCode,
}: {
  cart: HttpTypes.StoreCart
  boltiTetelek: readonly string[]
  /** a kosar szallitasi modja személyes átvétel (`pickup` tipusu szallitasi opcio): a csoport "Atvetel" */
  szemelyesAtvetel?: boolean
  /** the first path segment: `hu` (Hungarian) or `en-hu` (English) */
  countryCode: string
}) {
  const t = await vevoiForditas(localeOf(countryCode))
  const a2 = a2Aktiv(process.env)
  const csoportok = szallitasiCsoportok(
    cart,
    new Set(boltiTetelek),
    t,
    szemelyesAtvetel,
    !a2,
  )
  if (!csoportok.length) return null
  return (
    <PenztarKartya
      // A v2: egy csoportnal a vevonek "Szallitas" kell, nem "Szallitasi csoportok" (Picasso 73067)
      cim={
        a2 && csoportok.length === 1
          ? t("checkoutPayment.shipping")
          : t("checkoutPayment.cardGroups")
      }
      data-testid="szallitasi-csoportok"
    >
      <p className="mb-3 text-[13px] text-acr-slate">
        {t("checkoutPayment.groupsLead")}
      </p>
      <ul className="flex flex-col gap-3">
        {csoportok.map((cs) => (
          <li
            key={cs.cimke}
            className={
              a2
                ? "rounded-[var(--r-btn)] border border-tk-line px-4 py-3"
                : "border border-acr-line px-4 py-3"
            }
            data-testid="szallitasi-csoport"
          >
            <p
              className={
                a2
                  ? "font-text text-label text-tk-muted"
                  : "text-[11px] font-semibold uppercase tracking-[0.08em] text-acr-heritage"
              }
            >
              {cs.cimke}
            </p>
            <p className="text-[15px] font-medium text-acr-ink">
              {cs.mod} · {arSzoveg(cs.osszeg, cart.currency_code, t)}
            </p>
            <p className="text-[13px] text-acr-slate">
              {[cs.tetelek.join(" + "), cs.hova].filter(Boolean).join(" · ")}
            </p>
          </li>
        ))}
      </ul>
    </PenztarKartya>
  )
}
