import { readdir, stat, unlink } from "node:fs/promises"
import { join } from "node:path"

import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { PRIVATE_KEY, privateFolder } from "../modules/shop-files/service"

const WEEK = 7 * 24 * 60 * 60 * 1000

/** Removes the export files of a folder older than `age`; a missing folder is nothing to do. */
export const removeExports = async (folder: string, age: number, now: number = Date.now()): Promise<number> => {
  const names = await readdir(folder).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [] as string[]
    throw error
  })
  let removed = 0
  for (const name of names.filter((one) => PRIVATE_KEY.test(one))) {
    const path = join(folder, name)
    const info = await stat(path).catch(() => null)
    if (!info?.isFile() || now - info.mtimeMs < age) continue
    await unlink(path)
    removed += 1
  }
  return removed
}

/**
 * EXPORTS DO NOT STAY (every hour): one week in their own folder; and none in the served folder, where the stock provider used to put them
 * (`modules/shop-files/service.ts`). Nothing writes one there any more, so whatever is found is an old one. The pictures' names never begin this way.
 */
export default async function privateFileCleanupJob(container: MedusaContainer) {
  const old = await removeExports(join(process.cwd(), "static"), 0)
  const expired = await removeExports(privateFolder(), WEEK)
  if (old + expired > 0)
    container.resolve(ContainerRegistrationKeys.LOGGER).info(`Export files removed: ${expired} older than a week, ${old} from the served folder`)
}

export const config = {
  name: "private-file-cleanup",
  schedule: "7 * * * *",
}
