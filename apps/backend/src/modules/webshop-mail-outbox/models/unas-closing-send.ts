import { model } from "@medusajs/framework/utils"

/**
 * THE OLD SHOP'S CLOSING MAIL, ONE ROW PER UNAS CUSTOMER (V1 K6; barracuda 74868): the reservation is written BEFORE Brevo is asked, under
 * a unique key, so two runs can never both send to one customer. No address and no name: the key is the UNAS id.
 *
 *   sending    reserved, the send is under way (or a run died during it: its outcome is unknown)
 *   sent       Brevo took the mail (201)
 *   uncertain  the send's outcome is unknown (no answer, a timeout, a 5xx): never sent again by a run, a person decides
 *
 * A sure refusal (a 4xx, a failed render) deletes the reservation, so a later run may try again.
 */
export const UnasClosingSend = model
  .define("unas_closing_send", {
    id: model.id({ prefix: "ucsend" }).primaryKey(),
    key: model.text(),
    state: model.enum(["sending", "sent", "uncertain"]),
    sent_at: model.dateTime().nullable(),
  })
  .indexes([{ on: ["key"], unique: true, where: "deleted_at IS NULL" }])

export default UnasClosingSend
