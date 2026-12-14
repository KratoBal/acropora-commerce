"use client"

import { useA2 } from "@modules/common/a2-context"
import { KARTYA } from "@modules/common/megjelenes"

/** A fizetesi oldal kartyaja (Figma 209:3): feher lap, vekony keret, cim. */
export default function PenztarKartya({
  cim,
  children,
  "data-testid": testId,
}: {
  cim: string
  children: React.ReactNode
  "data-testid"?: string
}) {
  const a2 = useA2()
  if (a2)
    return (
      <section className={`${KARTYA} p-4 small:p-6`} data-testid={testId}>
        <h2 className="mb-4 font-text text-h2 text-tk-ink">{cim}</h2>
        {children}
      </section>
    )
  return (
    <section
      className="border border-acr-line bg-acr-white px-4 py-5 small:px-6 small:py-6"
      data-testid={testId}
    >
      <h2 className="mb-4 text-[22px] font-normal leading-[28px] text-acr-ink small:text-[26px] small:leading-[32px]">
        {cim}
      </h2>
      {children}
    </section>
  )
}
