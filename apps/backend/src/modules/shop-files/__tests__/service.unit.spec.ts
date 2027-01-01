import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import ShopFileService, { PRIVATE_KEY, privateFolder } from "../service"

let mockTmp = ""
jest.mock("node:os", () => {
  const os = jest.requireActual("node:os")
  return { ...os, tmpdir: () => mockTmp || os.tmpdir() }
})

/*
  WHAT TURNS THIS RED: an export written into the served folder, or handed out under the served address; an export nobody can read, open or delete any more;
  a picture whose place or address changed; a private file with a folder in its name, which the stock provider would never find again; the shop's
  configuration going back to the stock provider.
*/
const home = process.cwd()
let base: string
let files: ShopFileService

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "shop-files-"))
  mockTmp = join(base, "tmp")
  process.chdir(base)
  files = new ShopFileService({}, { backend_url: "https://bolt.example/static" })
})
afterEach(() => {
  process.chdir(home)
  mockTmp = ""
  rmSync(base, { recursive: true, force: true })
})

const written = async (name: string) => {
  const { writeStream, promise, fileKey, url } = await files.getUploadStream({ filename: name, mimeType: "text/csv" })
  writeStream.end("a;b\n1;2\n")
  return { fileKey, url, done: await promise }
}

describe("an export", () => {
  it("streamed: lies in the private folder, closed to other users of the machine, and its address asks for a sign-in", async () => {
    const { fileKey, url, done } = await written("1766000000000-customer-exports.csv")
    expect(fileKey).toMatch(/^private-\d+-1766000000000-customer-exports\.csv$/)
    expect(url).toBe(`https://bolt.example/admin/private-files/${fileKey}`)
    expect(done).toEqual({ key: fileKey, url })
    expect(readFileSync(join(privateFolder(), fileKey), "utf8")).toBe("a;b\n1;2\n")
    expect(statSync(privateFolder()).mode & 0o777).toBe(0o700)
    expect(existsSync(join(base, "static", fileKey))).toBe(false)
  })

  it("the admin has an address of its own: a path, so the download asks for the sign-in the member of staff has", async () => {
    process.env.ACROPORA_ADMIN_DOOR_KEY = "a1".repeat(32)
    try {
      const { fileKey, url, done } = await written("1766000000000-order-exports.csv")
      expect(url).toBe(`/admin/private-files/${fileKey}`)
      expect(done).toEqual({ key: fileKey, url })
    } finally {
      delete process.env.ACROPORA_ADMIN_DOOR_KEY
    }
  })

  it("written at once, with a name nobody planned for: the same", async () => {
    const saved = await files.upload({ filename: "Vevő lista #2?.csv", mimeType: "text/csv", content: "x", access: "private" })
    expect(PRIVATE_KEY.test(saved.key)).toBe(true)
    expect(saved.url).toBe(`https://bolt.example/admin/private-files/${encodeURIComponent(saved.key)}`)
    expect(existsSync(join(privateFolder(), saved.key))).toBe(true)
  })

  it("the address asked for later is the same one; the file can be read and deleted; a missing one is not found", async () => {
    const { fileKey, url } = await written("orders.csv")
    expect(await files.getPresignedDownloadUrl({ fileKey })).toBe(url)
    expect((await files.getAsBuffer({ fileKey })).toString()).toBe("a;b\n1;2\n")
    await files.delete({ fileKey })
    await expect(files.getPresignedDownloadUrl({ fileKey })).rejects.toMatchObject({ type: "not_found" })
  })

  it("a private file with a folder in its name is refused", async () => {
    await expect(files.upload({ filename: "a/b.csv", mimeType: "text/csv", content: "x", access: "private" })).rejects.toThrow("no folder")
    await expect(files.getUploadStream({ filename: "a/b.csv", mimeType: "text/csv" })).rejects.toThrow("no folder")
  })
})

describe("a picture", () => {
  it.each(["kep.jpg", "problem-reports/ab12/cd34.jpg"])("%s: in the served folder, under the served address", async (filename) => {
    const saved = await files.upload({ filename, mimeType: "image/jpeg", content: Buffer.from([0xff, 0xd8]).toString("base64"), access: "public" })
    expect(saved.url).toBe(`https://bolt.example/static/${saved.key}`)
    expect(existsSync(join(base, "static", saved.key))).toBe(true)
    expect(await files.getPresignedDownloadUrl({ fileKey: saved.key })).toBe(saved.url)
  })

  it("a photo with the old mark behind its folder is not found by its key (its row's own address opens it)", async () => {
    mkdirSync(join(base, "static/problem-reports/ab12"), { recursive: true })
    writeFileSync(join(base, "static/problem-reports/ab12/private-1-cd.jpg"), "x")
    await expect(files.getPresignedDownloadUrl({ fileKey: "problem-reports/ab12/private-1-cd.jpg" })).rejects.toMatchObject({ type: "not_found" })
  })
})

it("the shop's configuration uses this provider", () => {
  expect(readFileSync(join(home, "medusa-config.ts"), "utf8")).toMatch(/resolve: "@medusajs\/medusa\/file",[\s\S]{0,300}resolve: "\.\/src\/modules\/shop-files"/)
})
