import { SHOP_CONTACT } from "../sutyerak/shop-contact.generated"

/**
 * WHERE A PICKUP ORDER IS COLLECTED, AND WHEN THE DOOR IS OPEN (370f702d): the address and the hours the storefront's footer shows,
 * from the file generated from it, so the mail cannot say another hour than the shop's own page.
 */
export const PICKUP_PLACE_LINE = `Az átvétel helye: ${SHOP_CONTACT.address}. Nyitvatartás: ${SHOP_CONTACT.openingHours.join(", ")}.`
