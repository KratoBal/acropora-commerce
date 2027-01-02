import {
  STAFF_LINK_MAX_WRONG,
  type StaffCart,
  staffLinkOf,
} from "../../../workflows/utils/staff-cart/link"

/** The cart as the OS reads it; the link's hash stays in the shop. */
export const presentStaffCart = (cart: StaffCart) => {
  const { metadata, ...rest } = cart
  const link = staffLinkOf(metadata)
  return {
    ...rest,
    link: link
      ? {
          sent_at: link.sent_at,
          sent_by: link.sent_by,
          expires_at: link.expires_at,
          // false after the contact was corrected: a new link has to be sent
          valid: link.hash !== "",
          locked: link.wrong >= STAFF_LINK_MAX_WRONG,
        }
      : null,
  }
}
