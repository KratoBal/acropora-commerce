import { boltiNyitva, CEG } from "@lib/ceg"
import { localeOf } from "@lib/i18n/locale"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"

/**
 * THE PICKUP-ONLY BOX OF A LIVE ANIMAL ON THE A v2 PRODUCT PAGE (Balázs 2026-09-29: live animals only with personal pickup; the proposal of 2026-12-14, the part both variants share): in place of
 * the "Átvétel és szállítás" block (a live animal has no carrier lines and no "ingyenes" row), one box: the title, the opening hours and the address of the shop, and the acclimatisation guide. The hours and the
 * address are the company data (`CEG`), the same the footer and the header carry; nothing is written in here.
 */
export default async function EloAllatAtvetel({
  countryCode,
}: {
  countryCode: string
}) {
  const t = await vevoiForditas(localeOf(countryCode))
  return (
    <div
      className="rounded-[4px] border border-a2-line border-l-4 border-l-a2-ocean bg-[#f4f7f9] px-4 py-3"
      data-testid="a2-elo-allat-atvetel"
    >
      <h2 className="text-[15px] font-semibold text-a2-ink">
        {t("ujKezdolap.pickupOnlyTitle")}
      </h2>
      <p className="mt-1 text-[13px] leading-5 text-a2-slate-dark">
        {t("ujKezdolap.pickupOnlyText", {
          hours: boltiNyitva(localeOf(countryCode)),
          address: CEG.cim,
        })}
      </p>
    </div>
  )
}
