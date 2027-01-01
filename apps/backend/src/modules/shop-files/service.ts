import { mkdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { MedusaError } from "@medusajs/framework/utils"
import { LocalFileService } from "@medusajs/medusa/file-local"

import { adminHasOwnAddress } from "../../api/admin-door"

/** What the stock provider puts at the front of a private file's key when the name has no folder: Medusa's exports. */
export const PRIVATE_KEY = /^private-[^/\\]+$/

/** Outside `/app/static`, which holds the public pictures. Lost with the container on purpose: an export is made again in a minute. */
export const privateFolder = (): string => join(tmpdir(), "acropora-private-files")

/**
 * THE SHOP'S FILES: Medusa's local provider, with one folder for the public files and another for the private ones (the exports). A private file's
 * address is `/admin/private-files/<key>`, which answers to a signed-in member of staff. When the admin has an address of its own
 * (`api/admin-door.ts`) this is a path, not a full address: the sign-in is good only under the name it was made at.
 *
 * ONE BACKEND CONTAINER: the private folder is the container's own. With a separate worker (`MEDUSA_WORKER_MODE`) one container writes the export and
 * the other looks for it, so such a setup needs a folder both can see.
 *
 * A PHOTO STORED BEFORE THIS PROVIDER has the private mark behind its folder (`problem-reports/<x>/private-...`). Everybody opens it by the address its row
 * holds, which has not changed; BY ITS KEY it is looked for in the private folder and is not found (a deletion then says nothing).
 *
 * A PUBLIC FILE (product and content pictures, the photos of a problem report under a random name) works as before.
 */
export default class ShopFileService extends LocalFileService {
  static identifier = "localfs"

  constructor(cradle: Record<string, unknown>, options: { backend_url?: string }) {
    super(cradle, { ...options, private_upload_dir: privateFolder() })
  }

  private privateAddress(key: string): string {
    const path = `/admin/private-files/${encodeURIComponent(key)}`
    // the configured address carries the path of the public pictures (`.../static`); this one stands on the same host
    return adminHasOwnAddress() ? path : new URL(path, this.backendUrl_).href
  }

  private async ready(file: { filename?: string; access?: string }): Promise<void> {
    if (file.access === "public") return
    // the stock provider writes such a file into one folder and looks for it in the other
    if (/[/\\]/.test(file.filename ?? "")) throw new MedusaError(MedusaError.Types.INVALID_DATA, "A private file has no folder")
    await mkdir(privateFolder(), { recursive: true, mode: 0o700 })
  }

  async upload(file: Parameters<LocalFileService["upload"]>[0]) {
    await this.ready(file)
    const saved = await super.upload(file)
    return PRIVATE_KEY.test(saved.key) ? { ...saved, url: this.privateAddress(saved.key) } : saved
  }

  async getUploadStream(file: Parameters<LocalFileService["getUploadStream"]>[0]) {
    await this.ready(file)
    const saved = await super.getUploadStream(file)
    if (!PRIVATE_KEY.test(saved.fileKey)) return saved
    const url = this.privateAddress(saved.fileKey)
    return { ...saved, url, promise: saved.promise.then((done) => ({ ...done, url })) }
  }

  async getPresignedDownloadUrl(file: Parameters<LocalFileService["getPresignedDownloadUrl"]>[0]) {
    // the stock one also answers "not found" for a missing file
    const url = await super.getPresignedDownloadUrl(file)
    return PRIVATE_KEY.test(file.fileKey) ? this.privateAddress(file.fileKey) : url
  }
}
