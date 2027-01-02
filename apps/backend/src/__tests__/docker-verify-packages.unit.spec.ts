import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

/**
 * The check that runs inside the image build (Dockerfile). WHAT TURNS IT RED: a package the app can reach with a version the lockfile does not
 * name passes, in pnpm's shape or in npm's nested one; an app without its packages passes; an empty or unreadable lockfile passes.
 */
const CHECK = join(__dirname, "..", "..", "docker-verify-packages.mjs")
const DOCKERFILE = join(__dirname, "..", "..", "..", "..", "Dockerfile")
const LOCK = `lockfileVersion: '9.0'

overrides:
  '@scope/b@1.0.0': 1.0.1
  parent>c: 3.0.0

packages:

  '@scope/b@1.0.1':
    resolution: {integrity: sha512-x}

  a@1.0.0:
    resolution: {integrity: sha512-x}

  c@3.0.0:
    resolution: {integrity: sha512-x}

snapshots:

  only-a-snapshot@9.9.9: {}
`

let root: string
const put = (path: string, name: string, version: string, rest: object = {}) => {
  mkdirSync(join(root, path), { recursive: true })
  writeFileSync(join(root, path, "package.json"), JSON.stringify({ name, version, ...rest }))
}
const link = (target: string, path: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  symlinkSync(join(root, target), join(root, path))
}
const run = () => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [CHECK, join(root, "app"), join(root, "lock.yaml")], { encoding: "utf8" })
  return { status, text: (stdout + stderr).split(root).join("") }
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "verify-packages-"))
  writeFileSync(join(root, "lock.yaml"), LOCK)
  put("app", "app", "0.0.1", { dependencies: { a: "^1.0.0" } })
  // pnpm: the app's folder is a link, `a` stands beside its own dependency in the store
  put("store/a@1.0.0/node_modules/a", "a", "1.0.0")
  put("store/b@1.0.1/node_modules/@scope/b", "@scope/b", "1.0.1")
  link("store/b@1.0.1/node_modules/@scope/b", "store/a@1.0.0/node_modules/@scope/b")
  link("store/a@1.0.0/node_modules/a", "modules/a")
  link("modules", "app/node_modules")
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe("docker-verify-packages", () => {
  it("passes a tree from the lockfile, and shows the replaced packages with their place", () => {
    expect(run()).toEqual({
      status: 0,
      text: "  @scope/b@1.0.1 /store/b@1.0.1/node_modules/@scope/b\ndocker-verify-packages: 2 packages, each from the lockfile\n",
    })
  })

  it("stops at an indirect package with another version, beside its user (pnpm) or inside it (npm)", () => {
    put("store/b@1.0.1/node_modules/@scope/b", "@scope/b", "1.0.0")
    put("store/a@1.0.0/node_modules/a/node_modules/c", "c", "2.9.9")
    const { status, text } = run()
    expect(status).toBe(1)
    expect(text).toContain("not in the lockfile: @scope/b@1.0.0 /store/b@1.0.1/node_modules/@scope/b")
    expect(text).toContain("not in the lockfile: c@2.9.9 /store/a@1.0.0/node_modules/a/node_modules/c")
  })

  it("names what a package carries in its own archive, and does not ask the lockfile about it", () => {
    put("store/a@1.0.0/node_modules/a", "a", "1.0.0", { bundledDependencies: ["c"] })
    put("store/a@1.0.0/node_modules/a/node_modules/c", "c", "2.9.9")
    const { status, text } = run()
    expect([status, text.includes("  inside another package: c@2.9.9 /store/a@1.0.0/node_modules/a/node_modules/c\n")]).toEqual([0, true])
  })

  it.each([
    ["a listed package is missing", "missing: d\n", () => put("app", "app", "0.0.1", { dependencies: { a: "^1.0.0", d: "1.0.0" } })],
    ["a link points nowhere", "points nowhere: /store/a@1.0.0/node_modules/@scope/b\n", () => rmSync(join(root, "store/b@1.0.1"), { recursive: true })],
    ["the lockfile names nothing", "no packages in /lock.yaml\n", () => writeFileSync(join(root, "lock.yaml"), "lockfileVersion: '9.0'\n")],
  ])("stops when %s, and says only that", (_case, reason, spoil) => {
    spoil()
    expect(run()).toEqual({ status: 1, text: `docker-verify-packages: the image does not match pnpm-lock.yaml\n  ${reason}` })
  })

  it("runs in the image build, and nothing else installs packages into the image", () => {
    const steps = readFileSync(DOCKERFILE, "utf8").replace(/^#.*\n/gm, "").replace(/\\\n\s*/g, "")
    const runner = steps.slice(steps.indexOf(" AS runner"))
    expect(runner).toMatch(/^RUN ln -s \S+ \/app\/node_modules && node \S*docker-verify-packages\.mjs \/app \S*pnpm-lock\.yaml$/m)
    expect(runner).not.toMatch(/\b(npm|pnpm|yarn) (install|i|ci|add)\b/)
    expect(steps.match(/pnpm install.*/g)).toEqual([
      "pnpm install --frozen-lockfile --filter @dtc/backend...",
      "pnpm install --frozen-lockfile --prod --filter @dtc/backend",
    ])
  })
})
