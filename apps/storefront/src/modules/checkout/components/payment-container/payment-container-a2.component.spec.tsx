import { RadioGroup } from "@headlessui/react"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { A2Provider } from "@modules/common/a2-context"

import PaymentContainer from "./index"

afterEach(cleanup)

const rajzol = (a2: boolean, kivalasztott: string | null) =>
  render(
    <A2Provider ertek={a2}>
      <RadioGroup value={kivalasztott} onChange={() => {}}>
        <PaymentContainer
          paymentProviderId="pp_system_default"
          selectedPaymentOptionId={kivalasztott}
          paymentInfoMap={{
            pp_system_default: { title: "Utánvét", icon: <span /> },
          }}
          alcim="Fizetés átvételkor."
          felar="+450 Ft"
        />
      </RadioGroup>
    </A2Provider>,
  )

/**
 * A FIZETESI MOD SORA AZ A v2 KAPCSOLO MOGOTT (Picasso 72867, masodik kor). MI PIROSIT: ha a kapcsolo nelkuli sor valtozna (szogletes, sargarez keret, nagybetus "KIVALASZTVA"); ha az A v2 sor nem lekerekitett, a
 * kerete nem a mezo-keret (3:1); ha a kivalasztott keret nem a 2 px tinta (a narancs/sargarez csak a fo muveleteke); ha a "Kivalasztva" jelzo nagybetus/ritkitott; ha a fokusz-gyuru hianyzik; ha a cim nem a torzs szerep felkoveren.
 */
describe("a fizetési mód sora", () => {
  it("without the switch: the old square row, heritage border and the uppercase label when chosen", () => {
    rajzol(false, "pp_system_default")
    const sor = screen.getByTestId("fizetesi-mod-pp_system_default")
    expect(sor.className).toContain("border-acr-heritage")
    expect(screen.getByTestId("kivalasztva-cimke").className).toContain(
      "uppercase",
    )
  })

  it("with the switch: rounded, field border when not chosen, 2 px ink when chosen, a sentence-case pill, the focus ring", () => {
    const { unmount } = rajzol(true, null)
    let sor = screen.getByTestId("fizetesi-mod-pp_system_default")
    for (const osztaly of [
      "rounded-[var(--r-btn)]",
      "border",
      "border-tk-field",
      "hover:border-tk-field-hover",
      "focus-visible:outline-[3px]",
    ])
      expect(sor.className.split(" ")).toContain(osztaly)
    expect(sor.className).not.toContain("acr-")
    unmount()
    rajzol(true, "pp_system_default")
    sor = screen.getByTestId("fizetesi-mod-pp_system_default")
    expect(sor.className.split(" ")).toContain("border-2")
    expect(sor.className.split(" ")).toContain("border-tk-ink")
    const cimke = screen.getByTestId("kivalasztva-cimke")
    expect(cimke.className).toContain("text-label")
    expect(cimke.className).not.toMatch(/uppercase|tracking-/)
    expect(screen.getByText("Utánvét").className).toContain("font-semibold")
  })
})
