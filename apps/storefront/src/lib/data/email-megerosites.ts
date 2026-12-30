"use server"

import { sdk } from "@lib/config"
import { fiokCim } from "@lib/util/belepes-vissza"
import {
  MEGEROSITO_SUTI,
  MEGEROSITO_SUTI_MP,
  megerositoToken,
  type MegerositesAllapot,
  type UjraKuldesAllapot,
} from "@lib/util/email-megerosites"
import { googleKozegE } from "@lib/util/google-login"
import { updateTag } from "next/cache"
import { cookies as nextCookies } from "next/headers"
import { redirect } from "next/navigation"

import { getAuthHeaders, getCacheTag } from "./cookies"

const UT = "/store/customers/me/address-confirmation"
const statusz = (hiba: unknown) => (hiba as { status?: number })?.status

/**
 * Whether the signed-in customer's address still waits for its confirmation (the account's band). The backend finishes an interrupted
 * confirmation on the same call. No answer is no band: nothing in the account depends on it.
 */
export async function emailMegerositesreVar(): Promise<boolean> {
  const headers = await getAuthHeaders()
  if (!("authorization" in headers)) return false
  return sdk.client
    .fetch<{ status?: string }>(UT, {
      method: "GET",
      headers,
      cache: "no-store",
    })
    .then(({ status }) => status === "waiting")
    .catch(() => false)
}

/** „Levél újraküldése": three mails a day to one address, the sign-up's included (the backend counts). */
export async function emailMegerositesUjra(): Promise<UjraKuldesAllapot> {
  try {
    const { status } = await sdk.client.fetch<{ status?: string }>(
      `${UT}/resend`,
      { method: "POST", headers: { ...(await getAuthHeaders()) } },
    )
    return status === "confirmed" ? "confirmed" : "sent"
  } catch (hiba) {
    return statusz(hiba) === 429 ? "too_many" : "failed"
  }
}

/**
 * The link was opened signed out: the token waits in a cookie of its own (never in an address), the reader signs in, and the account's
 * start brings them back here (`?vissza=email`). By a password reset too: that confirms the address by itself.
 */
export async function emailMegerositesBelepes(formData: FormData) {
  const kozeg = formData.get("kozeg")
  if (!googleKozegE(kozeg)) redirect("/")
  const token = megerositoToken(formData.get("token"))
  if (token)
    (await nextCookies()).set(MEGEROSITO_SUTI, token, {
      maxAge: MEGEROSITO_SUTI_MP,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    })
  redirect(fiokCim(kozeg, "email"))
}

/** The confirmation itself: only this POST writes. The backend asks for both halves, the link's token and the signed-in customer. */
export async function emailMegerosites(
  _elozo: MegerositesAllapot,
  formData: FormData,
): Promise<MegerositesAllapot> {
  const token = megerositoToken(formData.get("token"))
  if (!token) return { state: "error", error: "invalid" }
  try {
    await sdk.client.fetch(`${UT}/confirm`, {
      method: "POST",
      headers: { ...(await getAuthHeaders()) },
      body: { token },
    })
  } catch (hiba) {
    const s = statusz(hiba)
    return {
      state: "error",
      error: s === 400 ? "invalid" : s === 401 ? "sign_in" : "failed",
    }
  }
  ;(await nextCookies()).set(MEGEROSITO_SUTI, "", { maxAge: 0, path: "/" })
  updateTag(await getCacheTag("customers"))
  return { state: "success" }
}
