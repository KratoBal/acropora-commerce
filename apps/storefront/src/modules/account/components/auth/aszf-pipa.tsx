"use client"

import { useTranslate } from "@lib/i18n/use-translate"
import { ADATKEZELES_CIM, ASZF_CIM } from "@lib/util/aszf"
import { useA2 } from "@modules/common/a2-context"

/**
 * AZ ASZF-PIPA, A KET REGISZTRACIOS UTON EGYFORMAN (acrobot 73605: a Google-os regisztracio ugyanazt a jelolonegyzetet kapja, mint a jelszavas: ugyanaz a szoveg, ugyanaz a rogzites; igy a ket ut egyforma, es nincs jogi dontes a kulonbsegrol).
 * KOTELEZO (`required`), a szoveg az ASZF-re es az adatkezelesi tajekoztatora linkel; a szerver is megkoveteli, mert az elfogadas idobelyeggel es verzioval rogzul a vevon (`lib/util/aszf.ts`).
 */
export default function AszfPipa({
  defaultChecked,
  "data-testid": testId,
}: {
  defaultChecked?: boolean
  "data-testid": string
}) {
  const t = useTranslate()
  const a2 = useA2()
  return (
    <label
      className={
        a2
          ? "flex items-start gap-3 font-text text-body text-tk-ink"
          : "flex items-start gap-2 text-[12.3px] leading-[16px] text-acr-slate small:text-[12.5px]"
      }
    >
      <input
        type="checkbox"
        name="aszf"
        required
        defaultChecked={defaultChecked}
        className={
          a2
            ? "h-6 w-6 shrink-0 accent-[var(--ink)]"
            : "mt-px h-[15px] w-[15px] shrink-0 accent-[var(--acr-color-navy)]"
        }
        data-testid={testId}
      />
      <span>
        {t("account.auth.register.acceptStart")}{" "}
        <a
          href={ASZF_CIM}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2 hover:text-acr-ink"
        >
          {t("account.auth.register.termsLink")}
        </a>{" "}
        {t("account.auth.register.acceptMiddle")}{" "}
        <a
          href={ADATKEZELES_CIM}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2 hover:text-acr-ink"
        >
          {t("account.auth.register.privacyLink")}
        </a>
        .
      </span>
    </label>
  )
}
