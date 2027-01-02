import type { HttpTypes } from "@medusajs/types"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import BillingAddress from "./index"

afterEach(cleanup)

const kosar = (billing_address: unknown) =>
  ({
    id: "cart_1",
    region: {
      countries: [
        { iso_2: "hu", display_name: "Magyarország" },
        { iso_2: "at", display_name: "Ausztria" },
      ],
    },
    shipping_address: { country_code: "hu", city: "Vác" },
    billing_address,
  }) as unknown as HttpTypes.StoreCart

/**
 * WHAT TURNS IT RED: the country of a separate billing address starts empty (required, so every customer who ticked off "the same" was
 * stopped by it, measured 2027-01-02), or the city may be left out (an invoice needs one).
 */
describe("the separate billing address", () => {
  it("starts with the delivery country; the city is required and not filled in from the delivery address", () => {
    render(<BillingAddress cart={kosar(null)} />)
    expect(screen.getByTestId("billing-country-select")).toHaveValue("hu")
    expect(screen.getByTestId("billing-city-input")).toBeRequired()
    expect(screen.getByTestId("billing-city-input")).toHaveValue("")
  })

  it("a saved billing country stays", () => {
    render(<BillingAddress cart={kosar({ country_code: "at" })} />)
    expect(screen.getByTestId("billing-country-select")).toHaveValue("at")
  })
})
