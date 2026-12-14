import { clx } from "@modules/common/components/ui"

/** A választó kártyák: közös alak, kijelöléskor a narancs keret. */
const MOD_KARTYA =
  "mb-2 flex cursor-pointer items-center justify-between gap-3 border px-4 py-4 small:px-6"
const KARTYA_KERET = "border-acr-line hover:border-acr-ink"
const KIJELOLT_KARTYA =
  "border-acr-heritage shadow-[inset_0_0_0_1px_var(--acr-color-heritage)]"

/**
 * A v2: a szallitasi mod sora lekerekitett, mezo-keretes (3:1); a kijelolt sor tinta keretet kap (a narancs csak a fo muvelet), a keret vastagitasa BELSO arnyekkal megy, hogy a sor merete ne ugorjon.
 * A kapcsolo nelkul a regi sor (sargarez kijeloles).
 */
const A2_MOD_KARTYA =
  "mb-2 flex cursor-pointer items-center justify-between gap-3 rounded-[var(--r-btn)] border px-4 py-4 outline-none focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:[outline-color:var(--focus)] small:px-6"
export const modKartya = (a2: boolean, kijelolt: boolean) =>
  a2
    ? clx(
        A2_MOD_KARTYA,
        kijelolt
          ? "border-tk-ink shadow-[inset_0_0_0_1px_var(--ink)]"
          : "border-tk-field hover:border-tk-field-hover",
      )
    : clx(MOD_KARTYA, kijelolt ? KIJELOLT_KARTYA : KARTYA_KERET)
