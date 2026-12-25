"use client"

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react"

import { useTranslate } from "@lib/i18n/use-translate"
import type { Key } from "@lib/i18n/dictionary"
import {
  ablakNyitva,
  nezettTermek,
  termekcsikHelye,
} from "@lib/sutyerak/allapot"
import {
  KERDES_MAX,
  vevoKorlatja,
  type KorlatKi,
} from "@lib/sutyerak/szerzodes"
import { jogiOldal } from "@lib/util/fogyasztobarat"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

import { useAlsoHely } from "./also-hely"
import {
  beallitas,
  beszelgetes,
  korlatElengedese,
  kuldes,
  leallitas,
  piszkozat,
  ujra,
  valaszraVar,
  type Fuggo,
} from "./beszelgetes"
import { telefonE, useTar, useTelefon } from "./hasznalat"
import { IkonAllj, IkonKuldes, IkonNyil, IkonX } from "./ikonok"
import { Kartya } from "./kartya"
import { KollegaDoboz } from "./kollega-doboz"
import { Rajz, type Poz } from "./rajz"
import { ValaszSzoveg } from "./valasz-szoveg"

/** The quick questions of the two openings. A trailing „…" means: the visitor finishes the sentence, it is not sent as it is. */
const TERMEK_KERDESEK: readonly Key[] = [
  "sutyerak.quickUse",
  "sutyerak.quickAvailable",
  "sutyerak.quickDose",
]
const ALTALANOS_KERDESEK: readonly Key[] = [
  "sutyerak.quickPrice",
  "sutyerak.quickShipping",
  "sutyerak.quickOpening",
]

/** A proper name, the same in every language, so it is not in the dictionary. */
const NEV = "Sutyerák"
const ASZTAL_MIN = 548
const FOKUSZALHATO =
  'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'

const zarj = () => ablakNyitva.legyen(false)

const csikHely = (elem: HTMLElement | null) => termekcsikHelye.legyen(elem)

/** On a phone the window covers the page, so a followed link must close it. */
const zarjTelefonon = () => {
  if (telefonE()) zarj()
}

const KORLAT_CIM: Record<KorlatKi, Key> = {
  vendeg: "sutyerak.limitGuestTitle",
  mindenki: "sutyerak.limitEveryoneTitle",
  vevo: "sutyerak.limitCustomerTitle",
  vevok: "sutyerak.limitCustomersTitle",
}

function KorlatDoboz({ ki }: { ki: KorlatKi }) {
  const t = useTranslate()
  const vevo = vevoKorlatja(ki)
  return (
    <div className="sk-lab" data-testid="sutyerak-korlat">
      <h3>{t(KORLAT_CIM[ki])}</h3>
      <p>
        {t(vevo ? "sutyerak.limitCustomerText" : "sutyerak.limitGuestText")}
      </p>
      {vevo ? null : (
        <div className="sk-ketto">
          <LocalizedClientLink
            href="/account?nezet=regisztracio"
            className="sk-gombsor sk-fo"
            onClick={korlatElengedese}
          >
            {t("sutyerak.register")}
          </LocalizedClientLink>
          <LocalizedClientLink
            href="/account"
            className="sk-gombsor"
            onClick={korlatElengedese}
          >
            {t("sutyerak.signIn")}
          </LocalizedClientLink>
        </div>
      )}
      <KollegaDoboz />
    </div>
  )
}

/** The window's size and place: what CSS alone cannot say (the bar under it, the phone's keyboard, "it does not shrink"). */
function useAblakHely() {
  const ablak = useRef<HTMLElement>(null)
  const telefon = useTelefon()
  const [latoter, setLatoter] = useState<{ top: number; height: number }>()
  const { hely } = useAlsoHely(0)
  const padlo = useRef(ASZTAL_MIN)

  // a full-screen window: the page behind does not scroll, and the keyboard does not cover the field
  useEffect(() => {
    if (!telefon) return
    const html = document.documentElement
    const elozo = html.style.overflow
    html.style.overflow = "hidden"
    const v = window.visualViewport
    const kovet = () => {
      if (v) setLatoter({ top: v.offsetTop, height: v.height })
    }
    kovet()
    v?.addEventListener("resize", kovet)
    v?.addEventListener("scroll", kovet)
    return () => {
      html.style.overflow = elozo
      v?.removeEventListener("resize", kovet)
      v?.removeEventListener("scroll", kovet)
      setLatoter(undefined)
    }
  }, [telefon])

  // once it has grown, it does not get smaller again while it is open (design notes)
  useLayoutEffect(() => {
    const el = ablak.current
    if (!el) return
    if (telefon || hely) {
      el.style.minHeight = ""
      return
    }
    padlo.current = Math.max(padlo.current, el.offsetHeight)
    el.style.minHeight = `min(${padlo.current}px, calc(100vh - 48px))`
  })

  const stilus: CSSProperties | undefined = telefon
    ? latoter
      ? { top: latoter.top, height: latoter.height }
      : undefined
    : hely
      ? {
          bottom: hely + 24,
          minHeight: 0,
          maxHeight: `calc(100vh - ${hely + 80}px)`,
        }
      : undefined

  return { ablak, telefon, stilus }
}

export function Ablak() {
  const t = useTranslate()
  const a = useTar(beszelgetes)
  const b = useTar(beallitas)
  const termek = useTar(nezettTermek)
  const torzs = useRef<HTMLDivElement>(null)
  const mezo = useRef<HTMLInputElement>(null)
  const utolsoKerdes = useRef<HTMLParagraphElement>(null)
  const { ablak, telefon, stilus } = useAblakHely()

  const var_ = valaszraVar(a.fuggo)
  const korlat = a.fuggo?.fazis === "korlat" ? a.fuggo : null
  const utolso = a.uzenetek[a.uzenetek.length - 1]
  const poz: Poz = var_
    ? "keres"
    : a.fuggo?.fazis === "hiba" || (!a.fuggo && utolso?.kollega)
      ? "elakadt"
      : "valaszol"
  const ures = !a.uzenetek.length && !a.fuggo
  const utolsoVevo = a.fuggo
    ? -1
    : a.uzenetek.map((u) => u.ki).lastIndexOf("vevo")

  // the keyboard of a phone must not jump up by itself
  useEffect(() => {
    if (telefonE() || !mezo.current) ablak.current?.focus()
    else mezo.current.focus()
  }, [ablak])

  // the last question at the top, the start of its answer under it
  useEffect(() => {
    const t = torzs.current
    const k = utolsoKerdes.current
    if (t && k) t.scrollTop = k.offsetTop - 16
  }, [a.uzenetek.length, a.fuggo?.fazis])

  const billentyu = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === "Escape") return zarj()
    if (e.key !== "Tab" || !telefon) return
    const elemek = Array.from(
      ablak.current?.querySelectorAll<HTMLElement>(FOKUSZALHATO) ?? [],
    )
    if (!elemek.length) return
    const elso = elemek[0]
    const vegso = elemek[elemek.length - 1]
    if (e.shiftKey && document.activeElement === elso) {
      e.preventDefault()
      vegso.focus()
    } else if (!e.shiftKey && document.activeElement === vegso) {
      e.preventDefault()
      elso.focus()
    }
  }

  const gyors = (kulcs: Key) => {
    const szoveg = t(kulcs)
    if (szoveg.endsWith("…")) {
      piszkozat(`${szoveg.slice(0, -1)} `)
      mezo.current?.focus()
    } else kuldes(szoveg, termek?.handle)
  }

  const kicsi = (
    <span className="sk-kis">
      <Rajz poz={poz} />
    </span>
  )

  const fuggoAlja = (f: Fuggo) =>
    f.fazis === "var" || f.fazis === "lassu" ? (
      <div className="sk-valasz">
        {kicsi}
        <div className="sk-keres" data-testid="sutyerak-varakozas">
          <span className="sk-pontok" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          {t(f.fazis === "lassu" ? "sutyerak.slow" : "sutyerak.thinking")}
        </div>
      </div>
    ) : f.fazis === "hiba" ? (
      <div className="sk-valasz" data-testid="sutyerak-hiba">
        {kicsi}
        <p>{t("sutyerak.unavailable")}</p>
        <button type="button" className="sk-gombsor" onClick={ujra}>
          {t("sutyerak.retry")}
        </button>
        <KollegaDoboz />
      </div>
    ) : null

  return (
    <section
      ref={ablak}
      className="sk-ablak"
      role="dialog"
      aria-label={NEV}
      aria-modal={telefon || undefined}
      tabIndex={-1}
      onKeyDown={billentyu}
      style={stilus}
      data-testid="sutyerak-ablak"
    >
      <header className="sk-fej">
        <span className="sk-fej-rajz">
          <Rajz poz={poz} />
        </span>
        <div>
          <h2>{NEV}</h2>
          <span>{t("sutyerak.subtitle")}</span>
        </div>
        <button
          type="button"
          className="sk-zar"
          aria-label={t("sutyerak.close")}
          onClick={zarj}
        >
          <IkonX />
        </button>
      </header>
      <p className="sk-jelzes">
        {t(b?.belepve ? "sutyerak.notice" : "sutyerak.noticeGuest")}{" "}
        {/* that an outside AI provider gets the question is said here; the privacy page says the rest (who, how long) */}
        <LocalizedClientLink
          href={jogiOldal("adatkezeles")}
          onClick={zarjTelefonon}
        >
          {t("sutyerak.privacy")}
        </LocalizedClientLink>
      </p>
      {/* the product strip is drawn here by the product page (`termekcsik.tsx`); empty elsewhere */}
      <div ref={csikHely} className="sk-csik-hely" />
      <div
        ref={torzs}
        className="sk-torzs"
        role="log"
        aria-label={t("sutyerak.conversation")}
        tabIndex={0}
      >
        {ures ? (
          <>
            <div className="sk-hos">
              <Rajz poz="valaszol" />
            </div>
            <p>{t("sutyerak.greeting")}</p>
            <div className="sk-kerdesek">
              <p>{t(termek ? "sutyerak.askProduct" : "sutyerak.askGeneral")}</p>
              {(termek ? TERMEK_KERDESEK : ALTALANOS_KERDESEK).map((k) => (
                <button type="button" key={k} onClick={() => gyors(k)}>
                  {t(k)}
                  <IkonNyil />
                </button>
              ))}
            </div>
          </>
        ) : null}
        {a.uzenetek.map((u, i) =>
          u.ki === "vevo" ? (
            <p
              key={i}
              className="sk-vevo"
              ref={i === utolsoVevo ? utolsoKerdes : undefined}
            >
              {u.szoveg}
            </p>
          ) : (
            <div className="sk-valasz" key={i}>
              {/* a phone's small figure stands above the latest answer, also when the limit box follows it */}
              {(!a.fuggo || korlat) && i === a.uzenetek.length - 1
                ? kicsi
                : null}
              <ValaszSzoveg szoveg={u.szoveg} />
              {u.kartyak
                // the product whose page is open has its strip above, not a card
                ?.filter((k) => k.handle !== termek?.handle)
                .map((k) => (
                  <Kartya key={k.handle} kartya={k} onMegnyit={zarjTelefonon} />
                ))}
              {u.kollega ? <KollegaDoboz /> : null}
            </div>
          ),
        )}
        {a.fuggo ? (
          <>
            <p className="sk-vevo" ref={utolsoKerdes}>
              {a.fuggo.kerdes}
            </p>
            {fuggoAlja(a.fuggo)}
          </>
        ) : null}
      </div>
      {korlat ? (
        <KorlatDoboz ki={korlat.ki} />
      ) : (
        <form
          className="sk-iro"
          onSubmit={(e) => {
            e.preventDefault()
            kuldes(a.piszkozat, termek?.handle)
          }}
        >
          <input
            ref={mezo}
            aria-label={t("sutyerak.inputLabel")}
            placeholder={t("sutyerak.placeholder")}
            maxLength={KERDES_MAX}
            enterKeyHint="send"
            autoComplete="off"
            value={a.piszkozat}
            onChange={(e) => piszkozat(e.target.value)}
          />
          {var_ ? (
            <button
              key="allj"
              type="button"
              aria-label={t("sutyerak.stop")}
              onClick={() => {
                leallitas()
                mezo.current?.focus()
              }}
            >
              <IkonAllj />
            </button>
          ) : (
            <button
              key="kuld"
              type="submit"
              aria-label={t("sutyerak.send")}
              disabled={!a.piszkozat.trim()}
            >
              <IkonKuldes />
            </button>
          )}
        </form>
      )}
    </section>
  )
}
