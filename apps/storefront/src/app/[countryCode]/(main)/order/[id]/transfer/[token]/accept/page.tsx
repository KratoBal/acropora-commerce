import { localeOf } from "@lib/i18n/locale"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { Heading, Text } from "@modules/common/components/ui"
import TransferConfirm from "@modules/order/components/transfer-confirm"
import TransferImage from "@modules/order/components/transfer-image"
import type { Metadata } from "next"

/** B56: a rendelés-átadás linkje (a token a címben áll): ne kerüljön keresőbe */
export const metadata: Metadata = { robots: { index: false, follow: false } }

/**
 * AZ ELFOGADÁS OLDALA CSAK MEGJELENÍT (kártya b9912381): az átvétel a gomb megnyomására megy (`TransferConfirm`, szerver-akció), NEM a lap renderelésekor. Egy GET-kérés
 * (előtöltés, levélkliens-előnézet, robot) nem adhatja át a rendelést.
 */
export default async function TransferPage({
  params,
}: {
  params: Promise<{ countryCode: string; id: string; token: string }>
}) {
  const { countryCode, id, token } = await params
  // a vevo nyelven, az OS-ben atirhato (kartya 7bfca4eb)
  const t = await vevoiForditas(localeOf(countryCode))

  return (
    <div className="flex flex-col gap-y-4 items-start w-2/5 mx-auto mt-10 mb-20">
      <TransferImage />
      <div className="flex flex-col gap-y-6">
        <Heading level="h1" className="text-xl text-zinc-900">
          {t("account.orders.transfer.acceptTitle")}
        </Heading>
        <Text className="text-zinc-600">
          {t("account.orders.transfer.acceptLead", { id })}
        </Text>
        <TransferConfirm id={id} token={token} mode="accept" />
      </div>
    </div>
  )
}
