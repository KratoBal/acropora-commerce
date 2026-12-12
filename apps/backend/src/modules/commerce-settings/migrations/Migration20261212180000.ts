import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/**
 * THE PAYMENT METHODS OF THE THREE MPL SHIPPING METHODS (card 0588e52b; acrobot 71069). Without a row a shipping role allows no payment
 * at all, so an MPL option would leave the customer with nothing to pay with. The rows follow the decisions already made for every
 * shipping method, and nothing more:
 *
 * `ONLINE_CARD` first: card is offered with every shipping method (the order of `Migration20261118220000`).
 * `BANK_TRANSFER` (Balázs, 2026-10-06 16:31 UTC: "Elore utalas kell"; offered with every shipping method, card bb3a6bd5).
 * NO `COD`: cash on delivery with MPL is Balázs's open decision (card 0588e52b's list). The Admin adds it when he decides.
 *
 * ONLY FOR A ROLE WITH NO LIVE ROW: a row already there (an Admin edit, a hand-made row on a test shop) is a decision made after this
 * file was written, and it wins.
 */
export class Migration20261212180000 extends Migration {
  /**
   * WRITTEN OUT ON PURPOSE, as in `Migration20261118220000`: a migration that has run never runs again, so it must not read a constant
   * a later edit could change. A STATIC FIELD, NOT A SECOND EXPORT (Medusa takes the module's first export as the migration class).
   */
  static readonly ROWS_INSERTED_HERE = [
    { shipping_role: "MPL_HOME", payment_role: "ONLINE_CARD", position: 1 },
    { shipping_role: "MPL_HOME", payment_role: "BANK_TRANSFER", position: 2 },
    { shipping_role: "MPL_POSTAPONT", payment_role: "ONLINE_CARD", position: 1 },
    { shipping_role: "MPL_POSTAPONT", payment_role: "BANK_TRANSFER", position: 2 },
    { shipping_role: "MPL_LOCKER", payment_role: "ONLINE_CARD", position: 1 },
    { shipping_role: "MPL_LOCKER", payment_role: "BANK_TRANSFER", position: 2 },
  ] as const

  override async up(): Promise<void> {
    const values = Migration20261212180000.ROWS_INSERTED_HERE.map((row) => {
      if (
        !/^[A-Z_]+$/.test(row.shipping_role) ||
        !/^[A-Z_]+$/.test(row.payment_role) ||
        !Number.isInteger(row.position)
      )
        throw new Error(`Unexpected shipping payment rule: ${JSON.stringify(row)}`)
      return `('${row.shipping_role}', '${row.payment_role}', ${row.position})`
    })
    this.addSql(
      `insert into "shipping_payment_rule" ("id", "shipping_role", "payment_role", "position")
select 'spr_' || substr(md5(random()::text || clock_timestamp()::text || v.shipping_role || v.payment_role), 1, 26), v.shipping_role, v.payment_role, v.position
from (values ${values.join(", ")}) as v (shipping_role, payment_role, position)
where not exists (select 1 from "shipping_payment_rule" r where r."deleted_at" is null and r."shipping_role" = v.shipping_role);`
    )
  }

  /** Nothing to undo safely: the rows may have been edited in the Admin since. */
  override async down(): Promise<void> {}
}
