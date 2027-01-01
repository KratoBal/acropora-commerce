import Spinner from "@modules/common/icons/spinner"

export default function Loading() {
  return (
    /*
      A TOLTESJELZO KEPERNYONYI HELYET FOGLAL (c3776934, nautilus merese: elmozdulas 0,54 telefonon): `h-full` a fiok lapjan
      nulla magassag, a lablec a kepernyon allt, es a belepo lap megerkezesekor ugrott le. Igy a lablec a hajtas alatt var.
    */
    <div className="flex items-center justify-center w-full min-h-screen text-ui-fg-base">
      <Spinner size={36} />
    </div>
  )
}
