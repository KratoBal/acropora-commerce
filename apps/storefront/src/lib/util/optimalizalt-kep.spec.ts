import { describe, expect, it } from "vitest"

import { kepAttributumok, optimalizalhatoKepCim } from "./optimalizalt-kep"

/**
 * A KEPOPTIMALIZALO KAPUJA (T11-T12, commerce-audit-2026-12-16). MI PIROSIT: ha a Medusa hatter `/static/` kepe nyersen menne (`srcset` es `sizes`
 * nelkul); ha mas hosztu, mas utvonalu vagy relativ kep az optimalizalora kerulne (ott 400 jonne, ures kep); ha hatter-cim nelkul barmi optimalizalodna;
 * ha az elso (LCP) kep nem kap `fetchpriority="high"`-t es `eager` betoltest, vagy a tobbi megkapja.
 */
const HATTER = "https://commerce-stage.acropora.hu"
const SAJAT = `${HATTER}/static/1765000000000-csempe.jpg`
const keres = { alt: "", width: 640, height: 480, sizes: "50vw" }

describe("optimalizalhatoKepCim", () => {
  it.each([
    [SAJAT, true],
    ["https://os.example/public/article-images/img_1", false],
    [`${HATTER}/uploads/x.jpg`, false],
    ["http://commerce-stage.acropora.hu/static/x.jpg", false],
    ["https://commerce-stage.acropora.hu:8443/static/x.jpg", false],
    ["/static/x.jpg", false],
    ["", false],
  ])("%s -> %s", (src, vart) => {
    expect(optimalizalhatoKepCim(src, HATTER)).toBe(vart)
  })

  it("hatter-cim nelkul semmi nem optimalizalhato", () => {
    // ures szoveg, nem `undefined`: az `undefined` az alapertekre, a kornyezeti valtozora esik vissza (a CI-ben be van allitva)
    expect(optimalizalhatoKepCim(SAJAT, "")).toBe(false)
    expect(optimalizalhatoKepCim(SAJAT, "nem cim")).toBe(false)
  })
})

describe("kepAttributumok", () => {
  it("a sajat kep az optimalizalon at megy, srcset-tel es a megadott sizes-zal, lustan", () => {
    const a = kepAttributumok({ src: SAJAT, ...keres }, HATTER)
    expect(String(a.src)).toMatch(/^\/_next\/image\?url=/)
    expect(String(a.src)).toContain(encodeURIComponent(SAJAT))
    expect(a.srcSet).toMatch(/\/_next\/image\?url=.* \d+w/)
    expect(a.sizes).toBe("50vw")
    expect(a.loading).toBe("lazy")
    expect(a.fetchPriority).toBeUndefined()
  })

  it("az elso kep: eager es fetchpriority=high, optimalizalva es nyersen is", () => {
    for (const src of [SAJAT, "https://os.example/a.jpg"]) {
      const a = kepAttributumok({ src, ...keres, elso: true }, HATTER)
      expect(a.loading, src).toBe("eager")
      expect(a.fetchPriority, src).toBe("high")
    }
  })

  it("mas hosztu kep nyersen marad, srcset nelkul", () => {
    const src = "https://os.example/public/article-images/img_1"
    expect(kepAttributumok({ src, ...keres }, HATTER)).toEqual({
      src,
      alt: "",
      loading: "lazy",
    })
  })
})
