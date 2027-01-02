/**
 * INPUT LIMITS OF THE QUERY PARSER (card c61d005f). Medusa's API loader parses every request's query with `qs`, ahead of the
 * routes and our middlewares, so the limit is set on the parse itself: an array index above it becomes an object key. A list's
 * length does not change, `qs` reads at most 1000 parameters anyway.
 *
 * WRAPPED HERE AND NOT PATCHED IN node_modules: the running image used to install again with npm, where a pnpm patch was not
 * applied. It now installs from the lockfile (Dockerfile, `packages` stage); the wrapper stays, it needs no patch file there.
 * It wraps the `parse` of the very `qs` module the loader requires.
 *
 * Remove once Medusa's own loader applies this limit: the spec's first case goes red then.
 */
import path from "node:path"

const ARRAY_INDEX_LIMIT = 1000

type Parse = ((str: string, options?: { arrayLimit?: number }) => unknown) & { limited?: true }

export const applyInputLimits = () => {
  const medusaDir = path.dirname(require.resolve("@medusajs/medusa/package.json"))
  const qs = require(require.resolve("qs", { paths: [medusaDir] })) as { parse: Parse }
  if (qs.parse.limited) return
  const parse = qs.parse
  const limited: Parse = (str, options) =>
    parse(str, options?.arrayLimit === Infinity ? { ...options, arrayLimit: ARRAY_INDEX_LIMIT } : options)
  limited.limited = true
  qs.parse = limited
}
