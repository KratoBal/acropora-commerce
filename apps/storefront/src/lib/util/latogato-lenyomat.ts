import { createHash } from "node:crypto"

/**
 * A LATOGATO KULCSA A BOLTNAK (barracuda #1128): a bolt a kirakat szerverenek cimerol latja a hivast, ezert a vendeg-korlatja a latogato cimenek LENYOMATA (nem maga a cim: szemelyes adat), amit a kirakat tovabbit.
 * A bolt maga is korlatoz a kerest elkuldo cimre, es napi felso korlata van: a tovabbitott kulcs egy kozvetlen hivonak kitalalhato, de ez a ket korlat akkor is fogja.
 *
 * NEM a `"use server"` fajlban all (`lib/data/ceg-adat.ts`): ott minden exportnak aszinkron fuggvenynek kell lennie, kulonben az eles build elbukik ("Server Actions must be async
 * functions": a #1128 elso CI-futasa, a helyi kapuk nem futtatjak a buildet). Csak szerver-muvelet hivja (node:crypto), kliens-csomagba nem kerulhet.
 */
export const latogatoLenyomat = (ip: string): string =>
  createHash("sha256").update(ip).digest("hex").slice(0, 32)
