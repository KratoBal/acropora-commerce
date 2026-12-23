import { z } from "@medusajs/framework/zod"

/** The OS's invoice and the order lines it invoiced, each once, with the invoiced pieces. */
export const AdminPostOrderStockSettlement = z
  .object({
    invoice_id: z.string().trim().min(1).max(100),
    lines: z
      .array(
        z
          .object({
            item_id: z.string().trim().min(1).max(100),
            quantity: z.number().int().min(1),
          })
          .strict()
      )
      .min(1)
      .max(200)
      .refine((lines) => new Set(lines.map((line) => line.item_id)).size === lines.length, "Each order line once."),
  })
  .strict()

export type AdminPostOrderStockSettlementType = z.infer<typeof AdminPostOrderStockSettlement>
