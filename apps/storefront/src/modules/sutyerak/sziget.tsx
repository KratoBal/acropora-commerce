"use client"

import { useEffect, useRef, useState } from "react"

import { ablakNyitva } from "@lib/sutyerak/allapot"

import { Ablak } from "./ablak"
import {
  beallitas,
  beallitasBetoltes,
  betoltes,
  rejtve,
  szigetFent,
} from "./beszelgetes"
import { Figura } from "./figura"
import { useTar } from "./hasznalat"

import "./sutyerak.css"

/**
 * THE CHAT OF THE SHOP (card 99a83bee), drawn by the shop's frame on every public page, not on the checkout. Off until the
 * route says it is on (`GET /api/sutyerak`): before that, and when it is off, nothing is drawn at all.
 */
export function SutyerakSziget() {
  const b = useTar(beallitas)
  const nyitva = useTar(ablakNyitva)
  const elrejtve = useTar(rejtve)
  const voltNyitva = useRef(false)
  const [fokusz, setFokusz] = useState(false)

  useEffect(() => {
    betoltes()
    void beallitasBetoltes()
    szigetFent.legyen(szigetFent.most() + 1)
    return () => szigetFent.legyen(szigetFent.most() - 1)
  }, [])

  useEffect(() => {
    if (nyitva) {
      voltNyitva.current = true
      void beallitasBetoltes()
    } else if (voltNyitva.current) setFokusz(true)
    return () => setFokusz(false)
  }, [nyitva])

  if (!b?.be) return null
  if (nyitva) return <Ablak />
  return elrejtve ? null : <Figura fokusz={fokusz} />
}
