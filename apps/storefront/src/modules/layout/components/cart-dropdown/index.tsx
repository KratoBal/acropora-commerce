"use client"

import { useLocale, useTranslateFor } from "@lib/i18n/use-translate"
import { kosarSorCime } from "@lib/util/kosar-sor"
import {
  Popover,
  PopoverButton,
  PopoverPanel,
  Transition,
} from "@headlessui/react"
import { convertToLocale } from "@lib/util/money"
import { dijSor } from "@lib/util/rendeles-reszletek"
import { tetelekBrutto } from "@lib/util/kosar-osszegek"
import { HttpTypes } from "@medusajs/types"
import { A2Button as Button } from "@modules/common/components/a2-button"
import { useA2 } from "@modules/common/a2-context"
import DeleteButton from "@modules/common/components/delete-button"
import LineItemOptions from "@modules/common/components/line-item-options"
import LineItemPrice from "@modules/common/components/line-item-price"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import Thumbnail from "@modules/products/components/thumbnail"

import { KosarLink } from "./kosar-link"
import { usePathname } from "next/navigation"
import { Fragment, useEffect, useRef, useState } from "react"

const CartDropdown = ({
  cart: cartState,
  betoltve = true,
  osszegMutat = false,
}: {
  /** The A v2 header: the cart's total beside the count (the dropdown's own subtotal). Default: the old button. */
  osszegMutat?: boolean
  cart?: HttpTypes.StoreCart | null
  /**
   * Megjott-e mar a kosar (FE-7: kliensoldalon jon, a lap utan). Amig nem,
   * a 0 darab nem "ures kosar", es az elso megerkezes nem kosar-valtozas.
   */
  betoltve?: boolean
}) => {
  const locale = useLocale()
  const t = useTranslateFor(locale)
  const a2 = useA2()
  // what setTimeout returns where it runs: @types/node 22's Timer is no longer a clearTimeout argument
  const [activeTimer, setActiveTimer] = useState<
    ReturnType<typeof setTimeout> | undefined
  >(undefined)
  const [cartDropdownOpen, setCartDropdownOpen] = useState(false)

  const open = () => setCartDropdownOpen(true)
  const close = () => setCartDropdownOpen(false)

  // the cash-on-delivery fee is a line in the data, not an item for the customer (Balázs, 2026-12-14, 0a1b0ee6): it is not listed,
  // not counted in the badge (one product showed "2"), and not part of the subtotals; the checkout names it on its own row
  const termekek = cartState?.items?.filter((item) => !dijSor(item)) ?? []
  const dijak = cartState?.items?.filter((item) => dijSor(item)) ?? []
  const dijBrutto = dijak.reduce((acc, item) => acc + (item.total ?? 0), 0)
  const dijNetto = dijak.reduce((acc, item) => acc + (item.subtotal ?? 0), 0)

  const totalItems =
    termekek.reduce((acc, item) => {
      return acc + item.quantity
    }, 0) || 0

  const subtotal = (cartState?.subtotal ?? 0) - dijNetto
  // the A v2 header's total is the GROSS item total, the number the cart page's "Részösszeg" shows (the shop's prices are gross): `subtotal` is the net one
  // (99 213 Ft next to a 126 000 Ft cart, 2026-12-14)
  const bruttoOsszeg = tetelekBrutto(cartState ?? {}) - dijBrutto
  // the panel's own subtotal is the same number as the header's: gross in the A v2 header (no "(adók nélkül)" note then), the net one with its note in the old header
  const panelOsszeg = osszegMutat ? bruttoOsszeg : subtotal
  const itemRef = useRef<number>(totalItems || 0)
  const elsoBetoltesreVar = useRef(!betoltve)

  const timedOpen = () => {
    open()

    const timer = setTimeout(close, 5000)

    setActiveTimer(timer)
  }

  const openAndCancel = () => {
    if (activeTimer) {
      clearTimeout(activeTimer)
    }

    open()
  }

  // Clean up the timer when the component unmounts
  useEffect(() => {
    return () => {
      if (activeTimer) {
        clearTimeout(activeTimer)
      }
    }
  }, [activeTimer])

  const pathname = usePathname()

  // open cart dropdown when modifying the cart items, but only if we're not on the cart page
  useEffect(() => {
    if (!betoltve) return
    // Az elso megerkezes (0 -> N) nem valtozas: csak rogzitjuk, nem nyitunk.
    if (elsoBetoltesreVar.current) {
      elsoBetoltesreVar.current = false
      itemRef.current = totalItems
      return
    }
    if (itemRef.current !== totalItems && !pathname.includes("/cart")) {
      timedOpen()
    }
    itemRef.current = totalItems
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalItems, betoltve])

  return (
    <div
      className="h-full z-50"
      onMouseEnter={openAndCancel}
      onMouseLeave={close}
    >
      <Popover className="relative h-full">
        {/*
          A FELIRAT MAGYAR, ES A TERV ALAKJAT VISELI (2026-09-08).

          Eddig `Cart (0)` allt itt, angolul, egy magyar boltban -- es ez nem
          hianyzo forditas volt, hanem egy at nem nezett starter-szoveg a
          fejlecben, vagyis a lap legjobban lathato pontjan.

          A terv alakja `Kosár · 2`: kozepponttal, nem zarojellel. A gomb
          geometriaja is a terve (46 pixel magas, 20-as belso margo, a SZOVEG
          szine a hatter es a HATTER szine a szoveg -- forditott gomb).
        */}
        <PopoverButton className="h-full">
          <KosarLink
            darab={totalItems}
            locale={locale}
            betoltve={betoltve}
            osszeg={
              osszegMutat
                ? convertToLocale({
                    amount: panelOsszeg,
                    currency_code: cartState?.currency_code ?? "huf",
                    maximumFractionDigits: 0,
                  })
                : undefined
            }
          />
        </PopoverButton>
        <Transition
          show={cartDropdownOpen}
          as={Fragment}
          enter="transition ease-out duration-200"
          enterFrom="opacity-0 translate-y-1"
          enterTo="opacity-100 translate-y-0"
          leave="transition ease-in duration-150"
          leaveFrom="opacity-100 translate-y-0"
          leaveTo="opacity-0 translate-y-1"
        >
          <PopoverPanel
            static
            className="hidden small:block absolute top-[calc(100%+1px)] right-0 bg-white border-x border-b border-gray-200 w-[420px] text-ui-fg-base"
            data-testid="nav-cart-dropdown"
          >
            <div className="p-4 flex items-center justify-center">
              <h3 className="text-large-semi">{t("cartMenu.title")}</h3>
            </div>
            {cartState && termekek.length ? (
              <>
                <div className="overflow-y-scroll max-h-[402px] px-4 grid grid-cols-1 gap-y-8 no-scrollbar p-px">
                  {[...termekek]
                    .sort((a, b) => {
                      return (a.created_at ?? "") > (b.created_at ?? "")
                        ? -1
                        : 1
                    })
                    .map((item) => (
                      <div
                        className="grid grid-cols-[122px_1fr] gap-x-4"
                        key={item.id}
                        data-testid="cart-item"
                      >
                        <LocalizedClientLink
                          href={kosarSorCime(item)}
                          className="w-24"
                        >
                          <Thumbnail
                            thumbnail={item.thumbnail}
                            images={item.variant?.product?.images}
                            size="square"
                          />
                        </LocalizedClientLink>
                        <div className="flex flex-col justify-between flex-1">
                          <div className="flex flex-col flex-1">
                            <div className="flex items-start justify-between">
                              <div className="flex flex-col overflow-ellipsis whitespace-nowrap mr-4 w-[180px]">
                                <h3 className="text-base-regular overflow-hidden text-ellipsis">
                                  <LocalizedClientLink
                                    href={kosarSorCime(item)}
                                    data-testid="product-link"
                                  >
                                    {item.title}
                                  </LocalizedClientLink>
                                </h3>
                                <LineItemOptions
                                  variant={item.variant}
                                  termekNev={item.product_title}
                                  data-testid="cart-item-variant"
                                  data-value={item.variant}
                                />
                                <span
                                  data-testid="cart-item-quantity"
                                  data-value={item.quantity}
                                >
                                  {t("cartMenu.quantity", {
                                    count: item.quantity,
                                  })}
                                </span>
                              </div>
                              <div className="flex justify-end">
                                <LineItemPrice
                                  item={item}
                                  style="tight"
                                  currencyCode={cartState.currency_code}
                                />
                              </div>
                            </div>
                          </div>
                          <DeleteButton
                            id={item.id}
                            className="mt-1"
                            data-testid="cart-item-remove-button"
                          >
                            {t("cartMenu.remove")}
                          </DeleteButton>
                        </div>
                      </div>
                    ))}
                </div>
                <div className="p-4 flex flex-col gap-y-4 text-small-regular">
                  <div className="flex items-center justify-between">
                    <span className="text-ui-fg-base font-semibold">
                      {t("cartMenu.subtotal")}{" "}
                      {osszegMutat ? null : (
                        <span className="font-normal">
                          {t("cartMenu.subtotalNote")}
                        </span>
                      )}
                    </span>
                    <span
                      className="text-large-semi"
                      data-testid="cart-subtotal"
                      data-value={panelOsszeg}
                    >
                      {convertToLocale({
                        amount: panelOsszeg,
                        currency_code: cartState.currency_code,
                      })}
                    </span>
                  </div>
                  <LocalizedClientLink href="/cart" passHref>
                    {/* A v2: a legordulo egyetlen fo muvelete: kompakt elsodleges (Picasso Gomb-szintek) */}
                    <Button
                      className="w-full"
                      size="large"
                      variant="compact"
                      data-testid="go-to-cart-button"
                    >
                      {t("cartMenu.goToCart")}
                    </Button>
                  </LocalizedClientLink>
                </div>
              </>
            ) : (
              <div>
                <div className="flex py-16 flex-col gap-y-4 items-center justify-center">
                  <div className="bg-gray-900 text-small-regular flex items-center justify-center w-6 h-6 rounded-full text-white">
                    <span>0</span>
                  </div>
                  <span>{t("cartMenu.empty")}</span>
                  <div>
                    <LocalizedClientLink href="/store">
                      <>
                        <span className="sr-only">
                          {t("cartMenu.allProducts")}
                        </span>
                        <Button
                          variant={a2 ? "secondary" : undefined}
                          onClick={close}
                        >
                          {t("cartMenu.discover")}
                        </Button>
                      </>
                    </LocalizedClientLink>
                  </div>
                </div>
              </div>
            )}
          </PopoverPanel>
        </Transition>
      </Popover>
    </div>
  )
}

export default CartDropdown
