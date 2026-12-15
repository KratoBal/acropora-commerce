"use client"

import { acceptTransferRequest, declineTransferRequest } from "@lib/data/orders"
import { Heading, Text } from "@modules/common/components/ui"
import { A2Button as Button } from "@modules/common/components/a2-button"
import type { Key } from "@lib/i18n/dictionary"
import { useTranslate } from "@lib/i18n/use-translate"
import { useState } from "react"

export type TransferMode = "accept" | "decline"

/**
 * A MEGERŐSÍTÉS EGY GOMBNYOMÁSRA MEGY (kártya b9912381, barracuda 59870). Az elfogadás és az elutasítás ADATOT VÁLTOZTAT: a rendelés új tulajdonoshoz kerül, vagy az
 * átadás megszűnik. Ez a komponens egy GOMB mögött hívja a szerver-akciót (`lib/data/orders`, "use server": POST), az oldal pedig csak megjelenít. Egy GET-kérés
 * (a Next előtöltése, egy levélkliens előnézete, egy keresőrobot) így nem adhatja át a rendelést a vevő kattintása nélkül.
 */
const SZOVEG = {
  accept: {
    gomb: "account.orders.transfer.acceptButton",
    kesz: "account.orders.transfer.acceptDone",
    keszRendeles: "account.orders.transfer.acceptDoneLine",
    hiba: "account.orders.transfer.acceptError",
  },
  decline: {
    gomb: "account.orders.transfer.declineButton",
    kesz: "account.orders.transfer.declineDone",
    keszRendeles: "account.orders.transfer.declineDoneLine",
    hiba: "account.orders.transfer.declineError",
  },
} as const satisfies Record<TransferMode, Record<string, Key>>

/** A szerver-akció hívása elbukott: nem tudjuk, megtörtént-e az átadás, ezt mondjuk ki. */
const HALOZATI_HIBA: Key = "account.orders.transfer.networkError"

type Allapot = "var" | "folyamatban" | "kesz" | "hiba"

export default function TransferConfirm({
  id,
  token,
  mode,
}: {
  id: string
  token: string
  mode: TransferMode
}) {
  const t = useTranslate()
  const szoveg = SZOVEG[mode]
  const [allapot, setAllapot] = useState<Allapot>("var")
  const [hiba, setHiba] = useState<string | null>(null)

  const megerosit = async () => {
    if (allapot === "folyamatban") return
    setAllapot("folyamatban")
    setHiba(null)
    const kerelem =
      mode === "accept" ? acceptTransferRequest : declineTransferRequest
    // a szerver-akció HÍVÁSA is dobhat (hálózati hiba, telepítés utáni régi akció-azonosító): enélkül az állapot „folyamatban” maradna, a gomb örökre letiltva, hiba nélkül
    let success = false
    let error: string | null = null
    try {
      ;({ success, error } = await kerelem(id, token))
    } catch {
      error = t(HALOZATI_HIBA)
    }
    if (success) {
      setAllapot("kesz")
      return
    }
    setHiba(error)
    setAllapot("hiba")
  }

  if (allapot === "kesz") {
    return (
      <div className="flex flex-col gap-y-6" data-testid="transfer-kesz">
        <Heading level="h1" className="text-xl text-zinc-900">
          {t(szoveg.kesz)}
        </Heading>
        <Text className="text-zinc-600">{t(szoveg.keszRendeles, { id })}</Text>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-y-4" data-testid="transfer-megerosites">
      {allapot === "hiba" && (
        <>
          <Text className="text-zinc-600">{t(szoveg.hiba)}</Text>
          {hiba && (
            <Text className="text-red-500">
              {t("account.orders.transfer.errorDetail", { error: hiba })}
            </Text>
          )}
        </>
      )}
      <div>
        <Button
          size="large"
          variant={mode === "accept" ? "primary" : "secondary"}
          onClick={megerosit}
          isLoading={allapot === "folyamatban"}
          disabled={allapot === "folyamatban"}
          data-testid="transfer-gomb"
        >
          {t(szoveg.gomb)}
        </Button>
      </div>
    </div>
  )
}
