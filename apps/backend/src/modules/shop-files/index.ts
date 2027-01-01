import { ModuleProvider, Modules } from "@medusajs/framework/utils"

import ShopFileService from "./service"

/** Medusa's local file provider with one change: a private file is kept outside the served folder (see ./service.ts). */
export default ModuleProvider(Modules.FILE, {
  services: [ShopFileService],
})
