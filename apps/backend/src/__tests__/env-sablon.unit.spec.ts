import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * THE .env.template NAMES EVERY VARIABLE THE BACKEND READS (E2, acrobot 76593, 2026-12-18).
 *
 * WHY: a variable the code reads but the template does not name is one nobody sets when an environment is built from the template,
 * and most of them fail SILENTLY (a mail switch that stays off, a secret that closes a route). Measured 2026-12-18: 18 names were
 * missing, among them the loyalty switch, the password-reset mail switch and the order-view secret.
 *
 * WHAT IT READS: every `process.env.NAME`, `env.NAME` and `env["NAME"]` in the backend's source (the tests excluded), and every
 * `NAME=` or `#NAME=` line of the template. A name read through a constant (`env[SOME_CONST]`) is not found by this reading: those
 * are the `ACROPORA_PP_*` / `ACROPORA_SO_*` role maps and the `*_ENV` constants, which the template names by hand.
 *
 * WHAT IT DOES NOT SAY: that a name is documented well, or that its default is right.
 */
const BACKEND = join(__dirname, "..", "..");
const TEMPLATE = join(BACKEND, ".env.template");

/** Names the code reads that are NOT the deployer's to set, each with the reason. */
export const NOT_FOR_THE_TEMPLATE: Record<string, string> = {
  NODE_ENV: "the runtime's own, set by the image",
  STRIPE_PROOF_KEY:
    "a one-off proof script's argument (a TEST key typed on the command line), never an environment's setting",
  TEST_TYPE: "the unit and integration test runner's switch (jest.config.js)",
};

const SKIP_DIRS = new Set([
  "node_modules",
  "dist",
  ".medusa",
  "__tests__",
  "integration-tests",
  ".git",
]);
const SOURCE = /\.(ts|tsx|js|mjs)$/;
const TEST_FILE = /\.(spec|test)\.[tj]sx?$/;

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name))
        out.push(...sourceFiles(join(dir, entry.name)));
    } else if (SOURCE.test(entry.name) && !TEST_FILE.test(entry.name)) {
      out.push(join(dir, entry.name));
    }
  }
  return out;
}

const READ =
  /(?:process\.env|\benv)\.([A-Z][A-Z0-9_]{2,})|(?:process\.env|\benv)\[\s*["']([A-Z][A-Z0-9_]{2,})["']\s*\]/g;

/** The names the backend's source reads, with the first file that reads each. */
export function namesRead(): Map<string, string> {
  const names = new Map<string, string>();
  const files = [
    ...readdirSync(BACKEND)
      .filter((file) => SOURCE.test(file) && !TEST_FILE.test(file))
      .map((file) => join(BACKEND, file)),
    ...sourceFiles(join(BACKEND, "src")),
  ];
  for (const file of files) {
    for (const match of readFileSync(file, "utf8").matchAll(READ)) {
      const name = match[1] ?? match[2];
      if (name && !names.has(name))
        names.set(name, file.slice(BACKEND.length + 1));
    }
  }
  return names;
}

/** The names the template carries, set or commented out. */
export function namesInTemplate(): Set<string> {
  return new Set(
    [
      ...readFileSync(TEMPLATE, "utf8").matchAll(/^#?\s*([A-Z][A-Z0-9_]+)=/gm),
    ].map((match) => match[1]!),
  );
}

describe(".env.template names every variable the backend reads", () => {
  it("has no name the code reads that is missing from the template, except the explained ones", () => {
    const inTemplate = namesInTemplate();
    const missing = [...namesRead()]
      .filter(
        ([name]) => !inTemplate.has(name) && !(name in NOT_FOR_THE_TEMPLATE),
      )
      .map(([name, file]) => `${name} (read in ${file})`);
    expect(missing).toEqual([]);
  });

  it("keeps no explanation for a name the code no longer reads, or the template names after all", () => {
    const read = namesRead();
    const inTemplate = namesInTemplate();
    const stale = Object.keys(NOT_FOR_THE_TEMPLATE).filter(
      (name) => !read.has(name) || inTemplate.has(name),
    );
    expect(stale).toEqual([]);
  });

  it("finds the names it is meant to find (the reading itself is not blind)", () => {
    const read = namesRead();
    for (const name of [
      "DATABASE_URL",
      "STRIPE_API_KEY",
      "ACROPORA_WEBSHOP_MAIL",
      "ORDER_VIEW_SECRET",
      "LOYALTY_REDEMPTION_ENABLED",
    ])
      expect(read.has(name)).toBe(true);
    expect(read.size).toBeGreaterThan(60);
  });
});
