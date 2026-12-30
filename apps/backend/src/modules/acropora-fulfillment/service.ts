import {
  CalculatedShippingOptionPrice,
  CalculateShippingOptionPriceDTO,
  CreateFulfillmentResult,
  CreateShippingOptionDTO,
  FulfillmentOption,
  ValidateFulfillmentDataContext,
} from "@medusajs/framework/types"
import {
  AbstractFulfillmentProviderService,
  MedusaError,
} from "@medusajs/framework/utils"

import {
  CommerceSettingsService,
  getShippingPricingSettings,
} from "../commerce-settings/accessor"
import { calculateGoodsTotal } from "../../workflows/utils/goods-total"
import {
  ENABLED_IN_STORE_ATTRIBUTE,
  ShippingOptionRole,
} from "../../workflows/utils/shipping-eligibility"
import {
  buildShippingOptionRoleMap,
  glsPointOptionOf,
  mplPointOptionOf,
  resolveShippingOptionRoleBindings,
} from "../../workflows/utils/shipping-option-roles"
import { calculateShippingPrice } from "../../workflows/utils/shipping-pricing"
import {
  FoxpostPickupPoint,
  FoxpostPickupPointsService,
} from "../../services/foxpost-pickup-points"
import {
  GlsPickupPointsService,
  glsPointAddress,
  glsPointAllowed,
} from "../../services/gls-pickup-points"
import { MplPointKind, mplPointAddress } from "../../services/mpl-pickup-points"
import {
  createMplPointDirectory,
  MplPointDirectory,
} from "../../services/mpl-point-directory"
import { linesForCourierPrice } from "../../workflows/utils/split-pricing-context"

const optionRole = (
  optionData: Record<string, unknown>,
): ShippingOptionRole => {
  const optionId = optionData.id

  if (typeof optionId !== "string") {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Acropora shipping option data must contain a string id",
    )
  }

  const role = buildShippingOptionRoleMap().get(optionId)

  if (!role) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Unknown Acropora shipping option id: ${optionId}`,
    )
  }

  return role
}

const isKnownOption = (optionData: unknown): boolean => {
  if (!optionData || typeof optionData !== "object") {
    return false
  }

  try {
    optionRole(optionData as Record<string, unknown>)
    return true
  } catch {
    return false
  }
}

const selectedFoxpostPickupPointId = (data: Record<string, unknown>): string => {
  const pickupPoint = data.foxpost_pickup_point

  if (!pickupPoint || typeof pickupPoint !== "object") {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Foxpost fulfillment data must contain foxpost_pickup_point",
    )
  }

  const id = Reflect.get(pickupPoint, "id")

  if (typeof id !== "string" || id.trim().length === 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Foxpost fulfillment data must contain a pickup-point id",
    )
  }

  return id
}

/**
 * What the order keeps of the point, from Foxpost's directory, never from the
 * browser. The type travels with it (the confirmation and the OS name a Z-Pont
 * a Z-Pont), and what it accepts and does, for the success page.
 */
/*
  WHAT THE ORDER KEEPS (the Foxpost prompt, point 19). The first six keys are
  the ones read today (the OS, the mails, the success page) and do not change;
  the rest is the point's record for the type's icon, the opening hours, and
  which picker it came from. All of it from our own copy of Foxpost's list;
  from the browser only the id, and the picker.
*/
const persistedFoxpostPickupPoint = (
  pickupPoint: FoxpostPickupPoint,
  source: "finder" | "fallback",
) => ({
  foxpost_pickup_point: {
    id: pickupPoint.id,
    name: pickupPoint.name,
    address: pickupPoint.address,
    variant: pickupPoint.variant,
    payment_options: pickupPoint.payment_options,
    services: pickupPoint.services,
    provider: "foxpost",
    zip: pickupPoint.zip,
    city: pickupPoint.city,
    icon_url: pickupPoint.icon_url,
    opening_hours: pickupPoint.opening_hours,
    source,
  },
})

type CalculableShippingOption = CreateShippingOptionDTO & { id?: string }

const carriesNoOptionData = (data: unknown): boolean => {
  if (data === undefined || data === null) {
    return true
  }

  return typeof data === "object" && Object.keys(data as object).length === 0
}

const hasMatchingOptionDataId = (shippingOption: CalculableShippingOption) => {
  // CREATION IS ASKED BEFORE THERE IS ANYTHING TO MATCH AGAINST. Medusa runs
  // `validateShippingOptionsForPriceCalculation` inside the create workflow,
  // and the option id only exists once that workflow has finished. An option
  // being created therefore carries no `data.id`, and demanding a known one
  // here is a condition nothing can satisfy: it is what stopped the live seed
  // from creating the five calculated options at all.
  //
  // The trailing `!shippingOption.id` below already encoded this intent, but it
  // sat BEHIND the `isKnownOption` gate and so could never be reached.
  //
  // This stays a check that can still fail: data supplied at creation must name
  // a known option. Only the absence of data is waived, never a wrong value.
  if (!shippingOption.id) {
    return (
      carriesNoOptionData(shippingOption.data) ||
      isKnownOption(shippingOption.data)
    )
  }

  // AN UPDATE THAT DOES NOT NAME `data` LEAVES THE STORED DATA AS IT IS (card c9f4b2cd). On an update Medusa asks with the
  // request's own fields and the option's id, never with the stored row (2.24.2, `validate-shipping-option-prices`): changing
  // only the rules or the name arrives here without `data`, and demanding it refused every such change from the Admin with
  // "Cannot calcuate pricing for: []". Data that IS named is checked below, an empty object too, since it would replace the
  // stored one. The binding is not this check's: `calculatePrice` throws on an unknown id.
  if (shippingOption.data === undefined) {
    return true
  }

  // AZ AZONOSITOVAL RENDELKEZO OPCIONAL A KERDES AZ ONHIVATKOZAS, NEM A KOTES.
  //
  // Az eredeti alak azt kovetelte, hogy a `data.id` egy MAR ISMERT opciot
  // nevezzen, vagyis hogy a hat kornyezeti valtozo egyike mar erre az
  // azonositora alljon. A seed viszont pont azt a visszairast vegzi, amivel az
  // opcio eloszor megkapja a sajat azonositojat -- olyankor, amikor a valtozok
  // meg uresek, mert az ERTEKUK ez az azonosito. A kotest kovetelni itt
  // ugyanaz a kor, mint a letrehozasnal, csak egy lepessel kesobb: eles futason
  // ezen hasalt el az onhivatkozas, `Cannot calcuate pricing for: []` alakban.
  //
  // Amit itt ellenorizni LEHET, az az onhivatkozas: a `data.id` UGYANAZ az
  // opcio legyen. Ez tovabbra is elutasit minden idegen erteket, es a megadott,
  // de azonosito nelkuli adatot is.
  //
  // A KOTEST NEM ITT ORIZZUK, ES NEM IS ITT KELL: a `calculatePrice` ismeretlen
  // azonositora hibat dob, tehat kasszan arat szamolni tovabbra sem lehet
  // kotetlen opciora.
  const optionDataId = (shippingOption.data as Record<string, unknown> | null)
    ?.id

  return typeof optionDataId === "string" && shippingOption.id === optionDataId
}

/** Whether the request's own rules show the option in the store (`enabled_in_store` = "true"), as the Admin's toggle writes it. */
const showsInStore = (shippingOption: CalculableShippingOption): boolean => {
  const rules = (shippingOption as { rules?: unknown }).rules

  return (
    Array.isArray(rules) &&
    rules.some(
      (rule) =>
        rule?.attribute === ENABLED_IN_STORE_ATTRIBUTE &&
        [rule.value].flat().map(String).includes("true"),
    )
  )
}

/**
 * Calculated-price provider for Acropora's existing manually executed shipping
 * methods. Carrier booking and label handling deliberately remain no-ops.
 */
class AcroporaFulfillmentService extends AbstractFulfillmentProviderService {
  static identifier = "acropora"

  protected readonly commerceSettings_: CommerceSettingsService
  protected readonly foxpostPickupPoints_: FoxpostPickupPointsService
  protected readonly glsPickupPoints_: GlsPickupPointsService
  protected readonly mplPickupPoints_: MplPointDirectory

  constructor(
    dependencies: {
      commerce_settings: CommerceSettingsService
      foxpostPickupPoints?: FoxpostPickupPointsService
      glsPickupPoints?: GlsPickupPointsService
      mplPickupPoints?: MplPointDirectory
    },
  ) {
    super()
    this.commerceSettings_ = dependencies.commerce_settings
    this.foxpostPickupPoints_ = Object.prototype.hasOwnProperty.call(
      dependencies,
      "foxpostPickupPoints",
    )
      ? dependencies.foxpostPickupPoints ?? new FoxpostPickupPointsService()
      : new FoxpostPickupPointsService()
    // The same guard as above: the module loader passes an awilix cradle, and
    // reading an unregistered key from it THROWS (measured by the "pickup at
    // zero" test, which builds the provider from an isolated cradle).
    this.glsPickupPoints_ = Object.prototype.hasOwnProperty.call(
      dependencies,
      "glsPickupPoints",
    )
      ? dependencies.glsPickupPoints ?? new GlsPickupPointsService()
      : new GlsPickupPointsService()
    // the same guard: an unregistered key in the awilix cradle throws when read
    this.mplPickupPoints_ = Object.prototype.hasOwnProperty.call(
      dependencies,
      "mplPickupPoints",
    )
      ? dependencies.mplPickupPoints ?? createMplPointDirectory()
      : createMplPointDirectory()
  }

  async getFulfillmentOptions(): Promise<FulfillmentOption[]> {
    const availability = await this.foxpostPickupPoints_.getAvailability()

    return resolveShippingOptionRoleBindings()
      .filter(({ role }) => role !== "FOXPOST" || availability.available)
      .map(({ id, name }) => ({
        id,
        name,
      }))
  }

  async validateFulfillmentData(
    optionData: Record<string, unknown>,
    data: Record<string, unknown>,
    _context: ValidateFulfillmentDataContext,
  ): Promise<Record<string, unknown>> {
    const role = optionRole(optionData)

    const glsPoint = glsPointOptionOf(String(optionData.id))
    if (glsPoint) {
      return this.validateGlsPickupPoint(data, glsPoint.heavy)
    }
    const mplPoint = mplPointOptionOf(String(optionData.id))
    if (mplPoint) {
      return this.validateMplPickupPoint(data, mplPoint.kind)
    }

    if (role !== "FOXPOST") {
      return data
    }

    const availability = await this.foxpostPickupPoints_.getAvailability()

    if (!availability.available) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Foxpost shipping is currently unavailable",
      )
    }

    const pickupPointId = selectedFoxpostPickupPointId(data)
    const findIn = (points: FoxpostPickupPoint[]) =>
      points.find((candidate) => candidate.id === pickupPointId)
    let pickupPoint = findIn(availability.pickup_points)

    // a point newer than our copy (chosen in the official finder): the list
    // is read again once before the point is refused (the prompt, point 6)
    if (!pickupPoint) {
      const fresh = await this.foxpostPickupPoints_.getAvailability({ refresh: true })
      if (fresh.available) pickupPoint = findIn(fresh.pickup_points)
    }

    if (!pickupPoint) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "The selected Foxpost pickup point is unavailable",
      )
    }

    const chosen = data.foxpost_pickup_point as { source?: unknown }
    return persistedFoxpostPickupPoint(
      pickupPoint,
      chosen.source === "finder" ? "finder" : "fallback",
    )
  }

  /**
   * A GLS PICKUP-POINT OPTION NEEDS A POINT (P4), like Foxpost: the id comes
   * from the browser, everything stored comes from our own copy of GLS's list.
   * A heavy parcel goes only to a parcel shop (`glsPointAllowed`). Both GLS ids
   * are kept: label printing (MyGLS) needs one of them, and it is not yet known
   * which (acrobot, 2026-09-29).
   */
  private async validateGlsPickupPoint(
    data: Record<string, unknown>,
    heavy: boolean,
  ): Promise<Record<string, unknown>> {
    const chosen = data.gls_pickup_point
    const id =
      chosen && typeof chosen === "object" ? Reflect.get(chosen, "id") : undefined

    if (typeof id !== "string" || !id.trim()) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "GLS pickup-point shipping needs a gls_pickup_point id",
      )
    }

    const availability = await this.glsPickupPoints_.getAvailability()

    if (!availability.available) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "GLS pickup points are currently unavailable",
      )
    }

    const point = availability.pickup_points.find((candidate) => candidate.id === id)

    if (!point || !glsPointAllowed(point, heavy)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "The selected GLS pickup point is unavailable for this shipping method",
      )
    }

    /*
      WHAT THE ORDER KEEPS (the GLS prompt, point 4). The first five keys are
      the ones the OS reads today (nautilus: `type` gives ParcelShop or
      locker) and do not change; the rest is the point's full record, for the
      selected-point block, the success page and the label. All of it from our
      own copy of GLS's list; from the browser only the id, and which picker
      it came from.
    */
    const source = Reflect.get(chosen as object, "source")
    return {
      gls_pickup_point: {
        id: point.id,
        gold_id: point.gold_id,
        name: point.name,
        address: glsPointAddress(point),
        type: point.type,
        zip: point.zip,
        city: point.city,
        street: point.address,
        hours: point.hours,
        features: point.features,
        has_wheelchair_access: point.has_wheelchair_access,
        locker_saturation: point.locker_saturation,
        external_id: point.external_id,
        source: source === "finder" ? "finder" : "fallback",
      },
    }
  }

  /**
   * AN MPL POINT OPTION NEEDS A POINT (card 0588e52b), as GLS's: the browser gives the id (and, for the Posta, the postcode the point
   * stands at), everything stored comes from the source (`mpl-point-directory.ts`): our copy of Packli's list, or the Posta asked
   * again for that postcode. The point must be of the option's kind. Without keys the source is not configured, and the option is
   * refused here, loudly.
   */
  private async validateMplPickupPoint(
    data: Record<string, unknown>,
    kind: MplPointKind,
  ): Promise<Record<string, unknown>> {
    const chosen = data.mpl_pickup_point
    const id =
      chosen && typeof chosen === "object" ? Reflect.get(chosen, "id") : undefined

    if (typeof id !== "string" || !id.trim()) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "MPL point shipping needs an mpl_pickup_point id",
      )
    }

    const zip = chosen && typeof chosen === "object" ? Reflect.get(chosen, "zip") : undefined
    const point = await this.mplPickupPoints_.resolvePickupPoint({
      id,
      kind,
      zip: typeof zip === "string" ? zip : null,
    })

    if (point === "unavailable") {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "MPL points are currently unavailable",
      )
    }

    if (!point || point.kind !== kind) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "The selected MPL point is unavailable for this shipping method",
      )
    }

    // for the parcel: the point's id, and its Packli service or its Posta type (the delivery mode); the rest is for the order's pages
    return {
      mpl_pickup_point: {
        id: point.id,
        kind: point.kind,
        ...(point.service_id !== undefined ? { service_id: point.service_id } : {}),
        ...(point.service_point_type !== undefined ? { service_point_type: point.service_point_type } : {}),
        name: point.name,
        address: mplPointAddress(point),
        zip: point.zip,
        city: point.city,
        street: point.address,
        lat: point.lat,
        lng: point.lng,
      },
    }
  }

  async validateOption(data: Record<string, unknown>): Promise<boolean> {
    return isKnownOption(data)
  }

  async canCalculate(data: CreateShippingOptionDTO): Promise<boolean> {
    if (data.price_type !== "calculated" || !hasMatchingOptionDataId(data)) {
      return false
    }

    await this.assertShowable(data)
    return true
  }

  /**
   * SHOWING AN OPTION IN THE STORE NEEDS A PRICE (card 521074c5): an update that sets `enabled_in_store` to "true" is refused
   * when the shop could not price the option, its id bound to no role or the role's price unset. Shown anyway, it would be
   * listed at checkout with no price and refuse to be chosen. A new option (no id yet) cannot be checked here.
   */
  private async assertShowable(shippingOption: CalculableShippingOption): Promise<void> {
    if (!shippingOption.id || !showsInStore(shippingOption)) {
      return
    }

    const role = buildShippingOptionRoleMap().get(shippingOption.id)

    if (!role) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Shipping option ${shippingOption.id} is bound to no Acropora role (ACROPORA_SO_*): it cannot be shown in the store`,
      )
    }

    // pickup costs nothing and asks no setting; every other role must be able to name its price, or this throws
    if (role !== "PICKUP") {
      const settings = await getShippingPricingSettings(this.commerceSettings_)
      calculateShippingPrice({ role, goodsTotalHuf: 0, settings })
    }
  }

  async calculatePrice(
    optionData: CalculateShippingOptionPriceDTO["optionData"],
    _data: CalculateShippingOptionPriceDTO["data"],
    context: CalculateShippingOptionPriceDTO["context"],
  ): Promise<CalculatedShippingOptionPrice> {
    const role = optionRole(optionData)

    // Pickup must remain available even if a carrier setting is unavailable.
    if (role === "PICKUP") {
      return {
        calculated_amount: 0,
        is_calculated_price_tax_inclusive: true,
      }
    }

    // A mixed cart's pickup lines become their own order (P4-2): the courier
    // price and its threshold count only the lines that ship.
    const goodsTotalHuf = calculateGoodsTotal(
      linesForCourierPrice(
        context.items,
        context as unknown as Record<string, unknown>,
      ),
    )
    const settings = await getShippingPricingSettings(this.commerceSettings_)
    const calculatedAmount = calculateShippingPrice({
      role,
      goodsTotalHuf,
      settings,
    })

    return {
      calculated_amount: calculatedAmount,
      is_calculated_price_tax_inclusive: true,
    }
  }

  async createFulfillment(): Promise<CreateFulfillmentResult> {
    return { data: {}, labels: [] }
  }

  async cancelFulfillment(): Promise<Record<string, never>> {
    return {}
  }

  async createReturnFulfillment(): Promise<CreateFulfillmentResult> {
    return { data: {}, labels: [] }
  }
}

export default AcroporaFulfillmentService
