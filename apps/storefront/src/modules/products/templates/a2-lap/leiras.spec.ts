import { describe, expect, it } from "vitest"

import { kompaktLeiras } from "./leiras"

/**
 * A LEIRAS ENTER-SOROZATAI (A v2, 4. kor). MI PIROSIT: ha harom vagy tobb sortores egy bekezdes-toresnel tobbet hagyna; ha a ketto (mar bekezdes-tores) vagy az egy sortores valtozna; ha az elejen vagy a vegen allo
 * sortores maradna; ha a szoveg szava, vagy mas cimke valtozna; ha a nem szoveg bemenet (null, undefined) kivetelt dobna.
 */
describe("kompaktLeiras", () => {
  it("a run of three or more breaks becomes one paragraph break, whatever its spelling", () => {
    expect(kompaktLeiras("a<br /><br /><br /><br />b")).toBe("a<br /><br />b")
    expect(kompaktLeiras("a<br><BR/> <br />\n<br>b")).toBe("a<br /><br />b")
    expect(kompaktLeiras("a<br /><br /><br />b")).toBe("a<br /><br />b")
  })

  it("one or two breaks stay as they are", () => {
    expect(kompaktLeiras("a<br />b")).toBe("a<br />b")
    expect(kompaktLeiras("a<br /><br />b")).toBe("a<br /><br />b")
  })

  it("breaks at the start and the end are dropped, words and other tags are not touched", () => {
    expect(
      kompaktLeiras("<br /><br />a <b>b</b><br />c<br /><br /><br />"),
    ).toBe("a <b>b</b><br />c")
  })

  it("a non-string passes through", () => {
    expect(kompaktLeiras(null)).toBeNull()
    expect(kompaktLeiras(undefined)).toBeUndefined()
    expect(kompaktLeiras("")).toBe("")
  })
})
