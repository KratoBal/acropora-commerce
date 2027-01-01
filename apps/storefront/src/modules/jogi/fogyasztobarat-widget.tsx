import {
  FOGYASZTOBARAT_ID,
  FOGYASZTOBARAT_WIDGET_SRC,
  fogyasztobaratBekapcsolva,
} from "@lib/util/fogyasztobarat"

import WidgetSzkript from "./widget-szkript"

/**
 * A FOGYASZTOBARAT WIDGETJE, a gyoker layoutban, a bolt nyitott lapjain (`lib/util/kulso-szkript.ts`: a penztaron, a fiokban, a belepon es a
 * levelbol nyilo lapokon nem). A szkriptet a kliens-oldali `widget-szkript.tsx` teszi be; a beallitas itt marad, a szerveren, hogy a jogi
 * szoveg tisztitoja ne keruljon minden lap csomagjaba.
 */
export default function FogyasztobaratWidget({
  bekapcsolva = fogyasztobaratBekapcsolva(),
}: {
  bekapcsolva?: boolean
}) {
  // KIKAPCSOLVA SEMMI: se szkript, se hivas (acrobot 26244)
  if (!bekapcsolva) return null
  return (
    <WidgetSzkript
      src={FOGYASZTOBARAT_WIDGET_SRC}
      azonosito={FOGYASZTOBARAT_ID}
    />
  )
}
