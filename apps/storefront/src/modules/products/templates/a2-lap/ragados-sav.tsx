"use client"

import { useEffect, useState, type ReactNode } from "react"

/**
 * A TELEFONOS RAGASZTOTT SAV MEGJELENESI SZABALYA (Picasso 72075, acrobot 72077): a sav CSAK AKKOR latszik, amikor a fo "Kosarba" gomb NINCS a nezetben (kigorgetodott, vagy meg a nezet
 * alatt van), es eltunik, ha a vevo a gombhoz er. Eddig mindig latszott: a nezet alja alatt ket "Kosarba" allt par pixelre, es a fo gomb teteje takarasban volt (nem lehetett ra
 * rakoppintani). A figyelo a fo gombon (`IntersectionObserver`) all; ha a gomb nincs a lapon (eladva, nem kaphato) vagy nincs figyelo, a sav marad lathato (a regi viselkedes: a vevo ne
 * maradjon muvelet nelkul). A bekuszas 240 ms transform alulrol (`--dur-base`), csokkentett mozgasnal a token 0 ms, vagyis azonnal. Asztalon a sav nincs (`lg:hidden`: ott a fo gomb az elso
 * kepernyon van, es a lap rovid). Az elrejtett sav nem fokuszalhato es nem felolvashato (`visibility: hidden`, a kicsuszas utan), az iPhone aljan a `safe-area-inset-bottom` helyet hagy.
 */
export default function A2RagadosSav({ children }: { children: ReactNode }) {
  const [latszik, setLatszik] = useState(false)

  useEffect(() => {
    const gomb = document.querySelector(
      '[data-testid="a2-info"] [data-testid="add-product-button"]',
    )
    if (!gomb || typeof IntersectionObserver === "undefined") {
      setLatszik(true)
      return
    }
    const figyelo = new IntersectionObserver(
      ([bejegyzes]) => setLatszik(!bejegyzes.isIntersecting),
      { threshold: 0 },
    )
    figyelo.observe(gomb)
    return () => figyelo.disconnect()
  }, [])

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 lg:hidden"
      data-testid="a2-ragados-sav"
      data-also-sav=""
      data-latszik={latszik ? "igen" : "nem"}
      aria-hidden={latszik ? undefined : true}
      style={{
        paddingBottom: "env(safe-area-inset-bottom)",
        background: "var(--surface)",
        transform: latszik ? "translateY(0)" : "translateY(100%)",
        visibility: latszik ? "visible" : "hidden",
        transition: latszik
          ? "transform var(--dur-base) var(--ease-out)"
          : "transform var(--dur-base) var(--ease-out), visibility 0s linear var(--dur-base)",
      }}
    >
      {children}
    </div>
  )
}
