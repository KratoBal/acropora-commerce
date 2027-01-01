import type { MedusaResponse } from "@medusajs/framework/http"

import type { NoteChange } from "../../../workflows/utils/failed-refunds-operations"

/** 404: no such order. 409: the note is gone, or stands otherwise than the page showed it; nothing was written. */
export const answerNoteChange = (res: MedusaResponse, { status, notes }: NoteChange): void => {
  if (status === "not_found") {
    res.status(404).json({ message: "Nincs ilyen rendelés." })
    return
  }
  if (status === "changed") {
    res.status(409).json({ message: "Ez a jelzés közben megváltozott vagy megszűnt. Töltsd újra a rendelést, és nézd meg, kell-e még rendezni." })
    return
  }
  res.json({ notes, already: status === "already" })
}
