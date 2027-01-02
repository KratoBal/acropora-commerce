/**
 * The image's own check, run while it is built (Dockerfile) and runnable in the finished container: every package the app can reach must stand
 * in pnpm-lock.yaml with that version. CI tests the locked packages; an image that resolves its own would run others, and the
 * `pnpm.overrides` of the root package.json would not apply to it.
 *
 * usage: node docker-verify-packages.mjs <app dir> <pnpm-lock.yaml>     exit 1 and a list if something is not from the lockfile
 */
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs"
import { dirname, join } from "node:path"

const [appDir, lockFile] = process.argv.slice(2)
const fail = (lines) => {
  console.error(["docker-verify-packages: the image does not match pnpm-lock.yaml", ...lines].join("\n  "))
  process.exit(1)
}
const json = (path) => JSON.parse(readFileSync(path, "utf8"))

// the keys of the lockfile's `packages:` block: two spaces, an optional quote, name@version
const keys = (block) => {
  const text = readFileSync(lockFile, "utf8").split(`\n${block}:\n`)[1]?.split(/^\S/m)[0] ?? ""
  return [...text.matchAll(/^ {2}'?([^\s'][^\s']*?)'?:/gm)].map((match) => match[1])
}
const locked = new Set(keys("packages"))
if (!locked.size) fail([`no packages in ${lockFile}`])

const reached = new Map()
const walked = new Set()
const broken = []
const carried = []
/** Every package in a node_modules folder, then what those can reach: the folder a link points into (pnpm) and a nested one (npm).
 *  `bundled`: what the package itself carries in its own archive; the archive's hash is in the lockfile, the names are not. */
const walk = (folder, bundled = []) => {
  if (!existsSync(folder) || walked.has(realpathSync(folder))) return
  walked.add(realpathSync(folder))
  const names = readdirSync(folder).flatMap((name) => {
    if (name.startsWith(".")) return []
    return name.startsWith("@") ? readdirSync(join(folder, name)).map((inner) => `${name}/${inner}`) : [name]
  })
  for (const name of names) {
    if (!existsSync(join(folder, name))) {
      broken.push(join(folder, name))
      continue
    }
    const real = realpathSync(join(folder, name))
    if (reached.has(real) || !existsSync(join(real, "package.json"))) continue
    const found = json(join(real, "package.json"))
    if (bundled.includes(name)) {
      carried.push(`${found.name}@${found.version} ${real}`)
      continue
    }
    reached.set(real, `${found.name}@${found.version}`)
    walk(name.startsWith("@") ? dirname(dirname(real)) : dirname(real))
    walk(join(real, "node_modules"), found.bundledDependencies ?? found.bundleDependencies ?? [])
  }
}
walk(join(appDir, "node_modules"))

const missing = Object.keys(json(join(appDir, "package.json")).dependencies ?? {}).filter(
  (name) => !existsSync(join(appDir, "node_modules", name, "package.json"))
)
const foreign = [...reached].filter(([, id]) => !locked.has(id))
if (broken.length || missing.length || foreign.length)
  fail([...broken.map((link) => `points nowhere: ${link}`), ...missing.map((name) => `missing: ${name}`), ...foreign.map(([path, id]) => `not in the lockfile: ${id} ${path}`)])
// the replaced ones by name and place: the evidence an override reached the image
const replaced = new Set(keys("overrides").map((key) => key.split(">").pop().replace(/(.)@.*/, "$1")))
for (const [path, id] of [...reached].sort()) if (replaced.has(id.replace(/(.)@.*/, "$1"))) console.log(`  ${id} ${path}`)
for (const line of carried) console.log(`  inside another package: ${line}`)
console.log(`docker-verify-packages: ${new Set(reached.values()).size} packages, each from the lockfile`)
