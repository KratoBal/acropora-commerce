import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import privateFileCleanupJob, { removeExports } from "../private-file-cleanup"

let mockTmp = ""
jest.mock("node:os", () => {
  const os = jest.requireActual("node:os")
  return { ...os, tmpdir: () => mockTmp || os.tmpdir() }
})

/*
  WHAT TURNS THIS RED: an export left in the served folder, or older than a week in its own; a picture, a problem report's photo or a fresh export deleted; a
  missing folder stopping the job.
*/
const DAY = 24 * 60 * 60 * 1000
const home = process.cwd()
let base: string
const put = (path: string, days = 0) => {
  const full = join(base, path)
  mkdirSync(join(full, ".."), { recursive: true })
  writeFileSync(full, "x")
  const at = new Date(Date.now() - days * DAY)
  utimesSync(full, at, at)
  return full
}
const run = async () => {
  const info = jest.fn()
  await privateFileCleanupJob({ resolve: () => ({ info }) } as never)
  return info
}

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "cleanup-"))
  mockTmp = join(base, "tmp")
  process.chdir(base)
})
afterEach(() => {
  process.chdir(home)
  mockTmp = ""
  rmSync(base, { recursive: true, force: true })
})

it("removes the exports of the served folder and the old ones of their own, and nothing else", async () => {
  const gone = [put("static/private-1-orders.csv"), put("tmp/acropora-private-files/private-1-a.csv", 7.1)]
  const kept = [
    put("static/1766-kep.jpg", 400),
    put("static/private.jpg", 400),
    put("static/problem-reports/ab/private-1-cd.jpg", 400),
    put("tmp/acropora-private-files/private-2-b.csv", 6.9),
  ]
  mkdirSync(join(base, "static/private-mappa"))
  const info = await run()
  expect(gone.filter((path) => existsSync(path))).toEqual([])
  expect(kept.filter((path) => !existsSync(path))).toEqual([])
  expect(info).toHaveBeenCalledTimes(1)
  expect(info.mock.calls[0][0]).toContain("1 older than a week, 1 from the served folder")
})

it("no folder, nothing to say; another failure is not swallowed", async () => {
  expect(await run()).not.toHaveBeenCalled()
  await expect(removeExports(put("file"), 0)).rejects.toMatchObject({ code: "ENOTDIR" })
})
