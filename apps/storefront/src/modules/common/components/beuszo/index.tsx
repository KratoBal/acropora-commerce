"use client"

import { useEffect, useRef, useState } from "react"

/**
 * A GORGETESRE BEUSZO BLOKK (Picasso Mozgas, SPEC B): a blokk 16 px-rol csuszik a helyere es megjelenik (`opacity`, `transform`), EGYSZER, a kepernyo also 12%-aban indul, a sorban egymas utan allo elemek 60 ms-os
 * lepcsovel (legfeljebb ot). Ami betolteskor MAR LATSZIK, nem mozog. NINCS MOZGAS: csokkentett mozgasnal, bongeszo-automatizalasnal (`navigator.webdriver`, hogy a kep ne maradjon ures), IntersectionObserver nelkul.
 *
 * A TARTALOM NEM REJTETT JS NELKUL: a kiszolgalt HTML-ben a blokk LATSZIK; a rejtes csak a betoltes utan, a kepernyon KIVUL allo blokkon indul, tehat a felhasznalo nem lat villanast, a kereso es a JS nelkuli
 * olvaso a teljes tartalmat kapja. Egy valahogy meg nem erkezett megfigyelo sem hagy rejtett blokkot: a megfigyelo-hiba a blokkot megmutatja.
 */
export default function Beuszo({
  children,
  lepcso = 0,
  className,
  "data-testid": dataTestid = "beuszo",
}: {
  children: React.ReactNode
  /** hanyadik a sorban egymas utan megjeleno elemek kozt (0-tol); a keses 60 ms * min(lepcso, 4) */
  lepcso?: number
  className?: string
  "data-testid"?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  // "latszik": a kiszolgalt allapot es minden, ami nem mozog; "var": rejtett, a gorgetesre var; "be": megjelent
  const [allapot, setAllapot] = useState<"latszik" | "var" | "be">("latszik")

  useEffect(() => {
    const elem = ref.current
    if (!elem) return
    const csokkentett =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (
      csokkentett ||
      navigator.webdriver ||
      typeof IntersectionObserver === "undefined"
    )
      return
    // ami betolteskor mar latszik, nem mozog
    if (elem.getBoundingClientRect().top < window.innerHeight * 0.9) return
    setAllapot("var")
    /*
      HIBABIZTOS: ha a lap nem gorgetheto annyira, hogy a blokk a -12%-os savba erjen (alacsony dokumentum, magas ablak), a blokk orokre rejtve maradna. Nem idozito (az MINDEN blokkot felfedne, es a gorgetesre beuszas ertelmet venne): a
      mereskor VALOBAN elerhetetlen blokkot mutatjuk meg. Az elerhetoseg a maximalis gorgetesbol szamolhato; a lap hosszat kesobb valtoztato tartalom miatt egyszer kesobb is ujramerjuk.
    */
    const elerheto = () => {
      const doc = document.documentElement
      const maxGorgetes = Math.max(0, doc.scrollHeight - window.innerHeight)
      const lap = elem.getBoundingClientRect().top + window.scrollY
      return lap <= maxGorgetes + window.innerHeight * 0.88
    }
    const biztos = () => {
      if (!elerheto()) setAllapot((a) => (a === "var" ? "be" : a))
    }
    biztos()
    const kesobb = window.setTimeout(biztos, 1500)
    window.addEventListener("resize", biztos)
    const figyelo = new IntersectionObserver(
      (bejegyzesek) => {
        if (bejegyzesek.some((b) => b.isIntersecting)) {
          setAllapot("be")
          figyelo.disconnect()
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    )
    figyelo.observe(elem)
    return () => {
      figyelo.disconnect()
      window.clearTimeout(kesobb)
      window.removeEventListener("resize", biztos)
    }
  }, [])

  return (
    <div
      ref={ref}
      className={`${allapot === "var" ? "translate-y-4 opacity-0 print:translate-y-0 print:opacity-100" : "translate-y-0 opacity-100"}${allapot === "latszik" ? "" : " transition-[opacity,transform] duration-[var(--dur-reveal)] ease-[var(--ease-out)]"}${className ? ` ${className}` : ""}`}
      style={
        allapot === "latszik"
          ? undefined
          : { transitionDelay: `${Math.min(lepcso, 4) * 60}ms` }
      }
      data-testid={dataTestid}
      data-allapot={allapot}
    >
      {children}
    </div>
  )
}
