import { sdk } from "@lib/config"
import {
  getAuthHeaders,
  getCacheTag,
  getCartId,
  NINCS_KOSAR,
  setPenztarUzenet,
} from "@lib/data/cookies"
import { masikKosarLeadasa } from "@lib/data/masik-kosar-leadasa"
import { stripeVisszarendezesHivas } from "@lib/data/stripe-visszarendezes"
import { HttpTypes } from "@medusajs/types"
import { revalidateTag } from "next/cache"
import { NextRequest, NextResponse } from "next/server"

/**
 * The bank sends the buyer back with a page load. Anything else that names this address (a picture, a frame, a script's call) has
 * no business here. A browser that sends no such header is let through.
 */
const lapbetoltes = (req: NextRequest) => {
  const mod = req.headers.get("sec-fetch-mode")
  const cel = req.headers.get("sec-fetch-dest")
  return (!mod || mod === "navigate") && (!cel || cel === "document")
}

export async function GET(req: NextRequest) {
  if (!lapbetoltes(req)) return new NextResponse(null, { status: 403 })

  const { searchParams } = req.nextUrl

  const cartId = searchParams.get("cart_id")
  const countryCode = searchParams.get("country_code")
  const paymentIntent = searchParams.get("payment_intent")
  const paymentIntentClientSecret = searchParams.get(
    "payment_intent_client_secret",
  )
  const redirectStatus = searchParams.get("redirect_status")

  // Without a country code the middleware resolves the customer's region and
  // prefixes it. The country code comes from the query, so it is checked: two
  // lower-case letters or nothing. With a relative Location (below) a value
  // such as "//evil.example" would otherwise become a protocol-relative URL.
  const prefix =
    countryCode && /^[a-z]{2}$/.test(countryCode) ? `/${countryCode}` : ""

  // RELATIVE Location, on purpose (card a9813f18): behind the reverse proxy
  // `req.nextUrl.origin` is the container's own address (`https://localhost:8000`
  // on the test storefront), so an absolute redirect sent the customer there.
  // A relative Location stays on whatever host the customer came from, with no
  // host to guess and no host header to trust, the same as the middleware's
  // redirects. NextResponse.redirect needs an absolute URL, hence the plain
  // response; 307 is its default status.
  const redirectTo = (path: string) =>
    new NextResponse(null, { status: 307, headers: { Location: path } })
  const rejected = () => redirectTo(`${prefix}/cart?error=payment_failed`)

  if (!cartId || !paymentIntent || !paymentIntentClientSecret) {
    return rejected()
  }

  const cart = await sdk.client
    .fetch<HttpTypes.StoreCartResponse>(`/store/carts/${cartId}`, {
      method: "GET",
      query: { fields: "payment_collection.payment_sessions.data" },
      headers: { ...(await getAuthHeaders()) },
      cache: "no-store",
    })
    .then(({ cart }) => cart)
    .catch(() => null)

  const paymentSession = cart?.payment_collection?.payment_sessions?.find(
    (session) => session.data?.id === paymentIntent,
  )

  if (
    !paymentSession ||
    paymentSession.data?.client_secret !== paymentIntentClientSecret
  ) {
    return rejected()
  }

  /*
    THE BROWSER'S CART IS NEVER CHANGED HERE. The address names a cart, and whoever wrote the address chose it. The buyer's own
    cart goes on in the checkout as before; any other one (a browser the bank app opened, a new cart begun meanwhile) is settled
    here for its payment alone, and what the visitor has in this browser stays theirs.
  */
  const sajatKosar = await getCartId()
  if (sajatKosar !== cartId) {
    const uzenettel = async (
      fajta: "masholNemSikerult" | "masholElengedve" | "masholEllenorzes",
    ) => {
      await setPenztarUzenet(sajatKosar ?? NINCS_KOSAR, fajta)
      return redirectTo(`${prefix}/cart`)
    }
    // "declined" is what the address says. The same payment may have gone through since (the address opened again): then the cart is
    // an order, and the buyer gets that one, not a sentence that sends them to order again.
    if (
      redirectStatus === "failed" &&
      (await stripeVisszarendezesHivas(cartId)) !== "leadva"
    )
      return uzenettel("masholNemSikerult")
    const eredmeny = await masikKosarLeadasa(cartId, paymentIntent)
    return "rendeles" in eredmeny
      ? redirectTo(`${prefix}/order/${eredmeny.rendeles}/confirmed`)
      : uzenettel(eredmeny.uzenet)
  }

  // The customer backed out or the bank declined. Stripe puts the PaymentIntent
  // back into `requires_payment_method`, so the Payment Element can mount
  // against it again — return to the payment step and let them retry.
  if (redirectStatus === "failed") {
    /*
      A VEGYES KOSÁR KÖZÖS STRIPE-FIZETÉSE NEM JÖTT LÉTRE (Balázs 2026-10-01):
      a háttér visszarendezi a kosarat, és elengedi a zárolást. Egy nem bontott
      kosárnál a hívás nem mozdít semmit.
    */
    await stripeVisszarendezesHivas(cartId)
    // route handler: az `updateTag` itt hibat dobna (csak szerver-akcioban el); az azonnali lejarat a Next 15 egyargumentumu `revalidateTag`-jenek viselkedese
    revalidateTag(await getCacheTag("carts"), { expire: 0 })
    const params = new URLSearchParams({ step: "payment" })

    // Forward Stripe's own return parameters so the checkout step can tell how
    // the off-site authorization ended.
    for (const key of [
      "payment_intent",
      "payment_intent_client_secret",
      "redirect_status",
    ]) {
      const value = searchParams.get(key)

      if (value) {
        params.set(key, value)
      }
    }

    return redirectTo(`${prefix}/checkout?${params}`)
  }

  /*
    A BANK JOVAHAGYTA: A LEADAS A FIZETESI LEPESBEN JON, AZ "ELLENŐRZÉS…"
    ALLAPOTBAN (a keretek 477:619 / 477:1217). Eddig itt, a vevo szamara
    lathatatlanul futott le, es a vevo egy ures toltes utan kerult a
    visszaigazolo lapra vagy a kosarba. A kosar es a munkamenet ellenorzese
    fent megtortent; a leadast (`placeOrder`) a fizetesi lepes inditja, es
    sikernel ugyanugy a visszaigazolo lapra visz.
  */
  return redirectTo(
    `${prefix}/checkout?${new URLSearchParams({
      step: "payment",
      ellenorzes: "1",
      // which payment was confirmed: the step places the order only for this one
      payment_intent: paymentIntent,
    })}`,
  )
}
