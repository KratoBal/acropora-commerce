import { deleteLineItem } from "@lib/data/cart"
import { Spinner, Trash } from "@medusajs/icons"
import { clx } from "@modules/common/components/ui"
import { useState } from "react"
import { useA2 } from "@modules/common/a2-context"
import { TAP_AREA } from "@modules/common/components/tap-area"
import { BTN_TEXT } from "@modules/common/megjelenes"
import { kosarValtozott } from "@modules/layout/components/kosar-allapot/kosar-esemeny"

/**
 * A JELOLO ATVETELE NEM DISZ: NELKULE CSENDBEN NEM LETEZIK.
 *
 * A hivo (`cart/components/item`) MAR MA is atad egy
 * `data-testid="product-delete-button"` erteket -- a komponens viszont nem
 * vette at, tehat a jelolo a kiszolgalt lapon NEM allt ott. Merve 2026-09-14 a
 * kosar lapjan: a talalhato jelolok `cart-item-count` es `product-row`, torlo
 * gomb nincs kozottuk.
 *
 * ES A FORDITO NEM SZOLT ROLA. Egy ismeretlen prop egy sajat komponensen
 * normalisan tipushiba -- a KOTOJELES JSX-attributumot viszont a TypeScript
 * atengedi (nem ervenyes azonosito, tehat kimarad a tobblet-prop
 * ellenorzesbol). Vagyis a hibanak se forditasi, se futasi jele nem volt: a
 * hivo azt hitte, van merohelye, es nem volt.
 */
const DeleteButton = ({
  id,
  children,
  className,
  "data-testid": dataTestid,
  ariaLabel,
  szoveges = false,
}: {
  id: string
  children?: React.ReactNode
  className?: string
  "data-testid"?: string
  /** the accessible name of the icon-only button; the default is Hungarian */
  ariaLabel?: string
  /** the cart line's "Törlés" as a quiet text button (Picasso: 44 px target, no icon); the icon button stays for the dropdown */
  szoveges?: boolean
}) => {
  const [isDeleting, setIsDeleting] = useState(false)
  const a2 = useA2()

  const handleDelete = async (id: string, gomb: HTMLElement) => {
    setIsDeleting(true)
    /*
      A TETEL ELTUNESE (Picasso Mozgas; CSAK az A v2-ben: a regi oldal sora valtozatlan, barracuda 73244): a sor elhalvanyul es 12 px-et balra csuszik (240 ms), mielott a kosar uj adata kiveszi. Csak `opacity` es `transform` (a tablazat-sor magassaga nem animalhato, az osszehuzodast a sor
      tenyleges kivetele adja). Csokkentett mozgasnal nincs; hibanal a sor visszaall.
    */
    const sor = gomb.closest<HTMLElement>('[data-testid="product-row"]')
    const mozog =
      a2 &&
      sor !== null &&
      !(
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      )
    if (sor && mozog) {
      sor.style.transition =
        "opacity var(--dur-base) var(--ease-out), transform var(--dur-base) var(--ease-out)"
      sor.style.opacity = "0"
      sor.style.transform = "translateX(-12px)"
    }
    await deleteLineItem(id).catch((_err) => {
      setIsDeleting(false)
      if (sor && mozog) {
        sor.style.opacity = ""
        sor.style.transform = ""
      }
    })
    kosarValtozott()
  }

  return (
    <div
      className={clx(
        "flex items-center justify-between text-small-regular",
        className,
      )}
    >
      {/*
        IKON-GOMBNAL A NEV AZ `aria-label`-BEN (FE-9, axe `button-name`): a
        kosar sora a felirat nelkuli kukat mutatja, es a felolvaso eddig
        egy nev nelkuli gombot olvasott fel. Ha van felirat, az a nev.
      */}
      <button
        className={
          szoveges
            ? BTN_TEXT
            : clx(
                "flex gap-x-1 text-ui-fg-subtle hover:text-ui-fg-base cursor-pointer",
                TAP_AREA,
              )
        }
        onClick={(e) => handleDelete(id, e.currentTarget)}
        data-testid={dataTestid}
        aria-label={children ? undefined : (ariaLabel ?? "Tétel törlése")}
      >
        {szoveges ? null : isDeleting ? (
          <Spinner className="animate-spin" />
        ) : (
          <Trash />
        )}
        <span>{children}</span>
      </button>
    </div>
  )
}

export default DeleteButton
