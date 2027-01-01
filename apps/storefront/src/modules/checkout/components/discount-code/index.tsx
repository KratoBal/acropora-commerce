"use client"

import { LINK } from "@modules/common/megjelenes"
import { useTranslateFor } from "@lib/i18n/use-translate"
import {
  Badge,
  Heading,
  Input,
  Label,
  Text,
} from "@modules/common/components/ui"
import { localeOf } from "@lib/i18n/locale"
import { useParams } from "next/navigation"
import React from "react"

import { applyPromotions } from "@lib/data/cart"
import {
  elesettKodok,
  emlekezettKodok,
  kodElfelejt,
  kodMegjegyez,
} from "@lib/util/kupon-emlek"
import { convertToLocale } from "@lib/util/money"
import { HttpTypes } from "@medusajs/types"
import Trash from "@modules/common/icons/trash"
import ErrorMessage from "../error-message"
import { SubmitButton } from "../submit-button"
import { digitalisKosar } from "@lib/util/ajandekkartya-vasarlas"

type DiscountCodeProps = {
  cart: HttpTypes.StoreCart
}

/** A böngésző munkamenet-tárolója; a szerveroldali renderelésben és tiltott tárolónál nincs (a megjegyzés nélküli működés a mérték). */
const sessionTarolo = () => {
  try {
    return typeof window === "undefined" ? undefined : window.sessionStorage
  } catch {
    return undefined
  }
}

const DiscountCode: React.FC<DiscountCodeProps> = ({ cart }) => {
  const { countryCode } = useParams() as { countryCode: string }
  const t = useTranslateFor(localeOf(countryCode))
  const [isOpen, setIsOpen] = React.useState(false)
  const [errorMessage, setErrorMessage] = React.useState("")

  const { promotions = [] } = cart
  const kosaronKodok = promotions
    .map((p) => p.code)
    .filter((c): c is string => typeof c === "string")
  /**
   * A MEGJEGYZETT, DE A KOSARON NEM ALLO KOD (6eae0893): a "kodot megjegyeztuk" mondat NEM tarolt szoveg, hanem abbol
   * kovetkezik, hogy van-e ilyen kod. Igy eltunik, amint a kod a kosarra kerul (a szallitasi mod valasztasa utan a penztar
   * ujra megprobalja), es visszajon, ha a kovetkezo mod megint leveszi; ujratoltes utan is all.
   */
  const [megjegyzett, setMegjegyzett] = React.useState<string[]>([])
  const kosaronKulcs = kosaronKodok.join("|")
  React.useEffect(() => {
    setMegjegyzett(emlekezettKodok(sessionTarolo(), cart.id))
  }, [cart.id, kosaronKulcs])
  const fuggoben = elesettKodok(megjegyzett, kosaronKodok)
  /** A fuggoben allo kod elvetese: a kosaron nincs mit levenni, csak a megjegyzesbol kerul ki. */
  const elvet = (code: string) => {
    kodElfelejt(sessionTarolo(), cart.id, code)
    setMegjegyzett(emlekezettKodok(sessionTarolo(), cart.id))
  }
  /**
   * A LEVETEL IS ADHAT HIBAT, ES AZT IS KI KELL IRNI.
   *
   * Az elso alak eldobta a valaszt: ha a levetel nem sikerult, a kod a lapon
   * maradt, es SEMMI nem szolt rola. A vevo ujra rakattintana, es megint nem
   * tortenne semmi -- ez a nema fajta, amit nem lehet bejelenteni.
   */
  const removePromotionCode = async (code: string) => {
    setErrorMessage("")
    // a levett kódot a megjegyzés sem hozza vissza a szállítási mód váltásakor
    kodElfelejt(sessionTarolo(), cart.id, code)
    setMegjegyzett(emlekezettKodok(sessionTarolo(), cart.id))

    const validPromotions = promotions.filter(
      (promotion) => promotion.code !== code,
    )

    const eredmeny = await applyPromotions(
      validPromotions.filter((p) => p.code !== undefined).map((p) => p.code!),
    )
    if (!eredmeny.ok) setErrorMessage(t(eredmeny.kod))
  }

  /**
   * A MUVELET VALASZAT OLVASSUK, NEM A KIVETELET.
   *
   * Az elso alak `try/catch`-elt, es az elkapott hiba `message`-et rajzolta ki.
   * Szerver-muveletnel ez a produkcios buildben a Next altalanos, ANGOL
   * mentoszovege -- pontosan az, ami a kartyan all. A `catch` ag ezert
   * megszunt: nincs mit elkapni, mert a muvelet mar nem dob.
   */
  const addPromotionCode = async (formData: FormData) => {
    setErrorMessage("")

    const code = formData.get("code")
    if (!code) {
      return
    }
    const input = document.getElementById("promotion-input") as HTMLInputElement
    const meglevok = promotions
      .filter((p) => p.code !== undefined)
      .map((p) => p.code!)
    let beirt = code.toString().trim()
    if (!beirt) return

    let eredmeny = await applyPromotions([...meglevok, beirt])
    // A webshop a kódot betűre pontosan keresi, az OS pedig nagybetűvel veszi fel: a kisbetűvel beírt jó kód "nem érvényes"
    // volt. Előbb a beírt alak megy (egy máshol, kisbetűvel felvett kód is működjön), csak az elutasítás után a nagybetűs.
    if (
      !eredmeny.ok &&
      eredmeny.kod === "cartPage.discountInvalid" &&
      beirt !== beirt.toUpperCase()
    ) {
      beirt = beirt.toUpperCase()
      eredmeny = await applyPromotions([...meglevok, beirt])
    }
    if (!eredmeny.ok) setErrorMessage(t(eredmeny.kod))
    else {
      // A KÓD MEGJEGYZÉSE (card 2cc0fb18, 4/4): a szerver elfogadta a kérést, de a Medusa a nem alkalmazható kódot (a
      // szállítási módra nem szóló, vagy a mód előtt beírt szállítási kupont) hiba nélkül eldobja. A kódot ilyenkor is
      // megjegyezzük, és a vevő ezt meg is tudja: a szállítási mód választása után a pénztár újra megpróbálja.
      kodMegjegyez(sessionTarolo(), cart.id, beirt)
      // ha a kosar nem valtozott (a kod azonnal leesett), a fenti hatas nem fut le ujra: itt olvassuk
      if (
        eredmeny.elfogadva &&
        elesettKodok([beirt], eredmeny.elfogadva).length > 0
      )
        setMegjegyzett(emlekezettKodok(sessionTarolo(), cart.id))
    }

    if (input) {
      input.value = ""
    }
  }

  return (
    <div className="w-full bg-white flex flex-col">
      <div className="txt-medium">
        <form action={(a) => addPromotionCode(a)} className="w-full mb-0">
          <Label className="flex gap-x-1 my-0 items-center">
            <button
              onClick={() => setIsOpen(!isOpen)}
              type="button"
              className={`inline-flex min-h-[var(--touch)] items-center text-body ${LINK}`}
              data-testid="add-discount-button"
            >
              {t("cartPage.discountAdd")}
            </button>

            {/* <Tooltip content="You can add multiple promotion codes">
              <InformationCircleSolid color="var(--fg-muted)" />
            </Tooltip> */}
          </Label>

          {isOpen && (
            <>
              <div className="flex w-full gap-x-2">
                <Input
                  className="size-full"
                  id="promotion-input"
                  name="code"
                  type="text"
                  autoFocus={false}
                  data-testid="discount-input"
                />
                <SubmitButton
                  variant="secondary"
                  data-testid="discount-apply-button"
                >
                  {t("cartPage.discountApply")}
                </SubmitButton>
              </div>

              <ErrorMessage
                error={errorMessage}
                data-testid="discount-error-message"
              />
            </>
          )}
          {/* a nyitott mezon kivul: ujratoltes utan a mezo csukva all, a megjegyzett kodrol akkor is tudni kell */}
          {fuggoben.map((code) => (
            <p
              key={code}
              className="pt-2 text-small text-tk-muted"
              data-testid="discount-pending-message"
            >
              {t("cartPage.discountPending", { code })}{" "}
              <button
                type="button"
                className={`inline-flex min-h-[var(--touch)] items-center ${LINK}`}
                onClick={() => elvet(code)}
                data-testid="discount-pending-drop"
              >
                {t("cartPage.discountPendingDrop")}
              </button>
            </p>
          ))}
        </form>

        {promotions.length > 0 && (
          <div className="w-full flex items-center">
            <div className="flex flex-col w-full">
              {/*
                MAGYARUL, mert a vevo latja. Az eredeti starter angol felirata
                (`Promotion(s) applied:`) ugyanabban a dobozban allt, mint a
                most javitott hibauzenet -- ket sorral feljebb.
              */}
              <Heading className="txt-medium mb-2">
                {t("cartPage.discountApplied")}
              </Heading>

              {promotions.map((promotion) => {
                return (
                  <div
                    key={promotion.id}
                    className="flex items-center justify-between w-full max-w-full mb-2"
                    data-testid="discount-row"
                  >
                    <Text className="flex gap-x-1 items-baseline txt-small-plus w-4/5 pr-1">
                      <span className="truncate" data-testid="discount-code">
                        <Badge
                          color={promotion.is_automatic ? "green" : "grey"}
                        >
                          {promotion.code}
                        </Badge>{" "}
                        (
                        {promotion.application_method?.value !== undefined &&
                          promotion.application_method.currency_code !==
                            undefined && (
                            <>
                              {promotion.application_method.type ===
                              "percentage"
                                ? `${promotion.application_method.value}%`
                                : convertToLocale({
                                    amount: +promotion.application_method.value,
                                    currency_code:
                                      promotion.application_method
                                        .currency_code,
                                  })}
                            </>
                          )}
                        )
                        {/* {promotion.is_automatic && (
                          <Tooltip content="This promotion is automatically applied">
                            <InformationCircleSolid className="inline text-zinc-400" />
                          </Tooltip>
                        )} */}
                      </span>
                    </Text>
                    {!promotion.is_automatic && (
                      <button
                        className="flex items-center"
                        onClick={() => {
                          if (!promotion.code) {
                            return
                          }

                          removePromotionCode(promotion.code)
                        }}
                        data-testid="remove-discount-button"
                      >
                        <Trash size={14} />
                        <span className="sr-only">
                          {t("cartPage.discountRemove")}
                        </span>
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/** Csak ajandekkartya a kosarban (fc2b3d19, S4): kartya nem fizethet kartyat, es a kartya-sor nem kedvezmenyezheto, tehat a mezo nem all. */
const DiscountCodeHaVanMit: React.FC<DiscountCodeProps> = (props) =>
  digitalisKosar(props.cart) ? null : <DiscountCode {...props} />

export default DiscountCodeHaVanMit
