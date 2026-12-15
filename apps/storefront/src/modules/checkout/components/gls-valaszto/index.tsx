"use client"

import { useCallback, useState } from "react"

import { useLocale, useTranslate } from "@lib/i18n/use-translate"

import { searchGlsPickupPoints } from "@lib/data/csomagpont"
import type { FoxpostCsomagpont } from "@lib/util/csomagpont"
import {
  GLS_LOGO,
  type GlsPont,
  glsInfoSor,
  glsNyitvatartas,
  glsTipusLogo,
} from "@lib/util/gls"
import CsomagpontValaszto, {
  listaSzovegek,
} from "@modules/checkout/components/csomagpont-valaszto"
import GlsKereso from "@modules/checkout/components/gls-kereso"
import KivalasztottPontKartya from "@modules/checkout/components/csomagpont-valaszto/kivalasztott-pont-kartya"
import { useA2 } from "@modules/common/a2-context"

/** A kosarban allo, a hatter altal irt pont (`gls_pickup_point`). */
export type GlsKivalasztott = Partial<GlsPont> & {
  name?: string
  address?: string
  street?: string
}

/**
 * A GLS ATVETELI PONT KIVALASZTASA (Figma 508:3, mobil 508:143, tartalek
 * 508:231 / 508:345, allapotok 508:426), a FOXPOST-valaszto mintajara.
 *
 * PRIMARY a GLS hivatalos keresoje (`GlsKereso`); a hatter listaja csak
 * tartalek, automatikusan, ha a kereso nem tolt be (hibauzenet nelkul), vagy
 * ha a vevo keri. Mindket ut csak az azonositot kuldi; a hatter a sajat
 * listajabol ellenoriz es ir.
 */
export default function GlsValaszto({
  optionId,
  nehez,
  automataNem = false,
  cartId = null,
  kivalasztott,
  onValaszt,
}: {
  optionId: string
  nehez: boolean
  /**
   * A kosarban van egy tetel, ami nem fer csomagautomataba (a82ed229): a
   * kereso csak csomagboltot mutat, mint nehezarunal, de mas indokkal.
   */
  automataNem?: boolean
  /** A kosar: a tartalek-lista a hatterevel ugyanazt a szabalyt kerdezi. */
  cartId?: string | null
  kivalasztott?: GlsKivalasztott | null
  onValaszt: (
    pontId: string,
    forras: "finder" | "fallback",
  ) => void | Promise<void>
}) {
  const t = useTranslate()
  const a2 = useA2()
  const locale = useLocale()
  const [mod, setMod] = useState<"kereso" | "lista" | null>(
    kivalasztott?.name ? null : "kereso",
  )
  // A v2: a vevo MOST valasztott: a kivalasztott-kartya fokuszt kap (a kereso/lista eltunik); oldalbetoltesnel nem
  const [fokuszra, setFokuszra] = useState(false)

  const valasztKeresobol = useCallback(
    async (pont: { id: string }) => {
      await onValaszt(pont.id, "finder")
      setMod(null)
      setFokuszra(true)
    },
    [onValaszt],
  )
  const valasztListabol = useCallback(
    async (pont: FoxpostCsomagpont) => {
      await onValaszt(pont.id, "fallback")
      setMod(null)
      setFokuszra(true)
    },
    [onValaszt],
  )
  const tartalek = useCallback(() => setMod("lista"), [])
  const mutatPontot = kivalasztott?.name && mod === null

  const nyitva = glsNyitvatartas(kivalasztott?.hours, t)
  const cim = kivalasztott?.address
    ? [kivalasztott.address, nyitva].filter(Boolean).join(" · ")
    : null

  return (
    <div className="flex flex-col gap-4 pb-8" data-testid="gls-valaszto">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-3">
          <h3 className="text-[18px] font-medium text-acr-ink">
            {t("checkoutShipping.pointHeading")}
          </h3>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={GLS_LOGO.csomagpont}
            alt="GLS Csomagpont"
            className="h-[22px] w-auto"
          />
        </div>
        <p className="text-[13px] leading-[18px] text-acr-slate">
          {nehez
            ? t("checkoutShipping.glsIntroHeavy")
            : automataNem
              ? t("checkoutShipping.glsIntroLocker")
              : t("checkoutShipping.glsIntro")}
        </p>
      </div>
      {mutatPontot && a2 ? (
        <KivalasztottPontKartya
          kivalasztvaFelirat={t("checkoutPayment.selected")}
          tipusKep={
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={glsTipusLogo(kivalasztott?.type)}
              alt=""
              className="h-[14px] w-auto"
              data-testid="gls-kivalasztott-logo"
            />
          }
          nev={kivalasztott?.name}
          cim={cim}
          reszletek={glsInfoSor(kivalasztott ?? {}, t, false) || null}
          masikFelirat={t("checkoutShipping.pointOther")}
          onMasik={() => setMod("kereso")}
          fokuszra={fokuszra}
          testId="gls-kivalasztott"
          masikTestId="gls-masik-pont"
        />
      ) : mutatPontot ? (
        <div
          className="flex flex-col gap-1 border border-acr-line bg-acr-white px-4 py-3"
          data-testid="gls-kivalasztott"
        >
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-acr-heritage">
              {t("checkoutShipping.pointSelected")}
            </p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={glsTipusLogo(kivalasztott?.type)}
              alt=""
              className="h-[14px] w-auto"
              data-testid="gls-kivalasztott-logo"
            />
          </div>
          <p className="text-[15px] font-medium text-acr-ink">
            {kivalasztott?.name}
          </p>
          {cim ? <p className="text-[13px] text-acr-slate">{cim}</p> : null}
          <p
            className="text-[12px] text-acr-slate"
            data-testid="gls-kivalasztott-info"
          >
            {glsInfoSor(kivalasztott ?? {}, t)}
          </p>
          <button
            type="button"
            onClick={() => setMod("kereso")}
            className="mt-1 self-start text-[13px] text-acr-heritage underline underline-offset-2"
            data-testid="gls-masik-pont"
          >
            {t("checkoutShipping.pointOther")}
          </button>
        </div>
      ) : null}
      {mod === "kereso" ? (
        <GlsKereso
          nehez={nehez || automataNem}
          onValaszt={valasztKeresobol}
          onTartalek={tartalek}
        />
      ) : null}
      {mod === "lista" ? (
        <div className="flex flex-col gap-2" data-testid="gls-lista">
          <p className="text-[15px] font-medium text-acr-ink">
            {t("checkoutShipping.glsListHeading")}
          </p>
          <CsomagpontValaszto
            szolgaltato="GLS"
            kereso={(kereses: string) =>
              searchGlsPickupPoints(kereses, optionId, 20, locale, cartId)
            }
            kivalasztott={null}
            onValaszt={valasztListabol}
            szovegek={listaSzovegek(t, "GLS")}
            keresoCimke={t("checkoutShipping.glsSearchLabel")}
          />
        </div>
      ) : null}
    </div>
  )
}
