/**
 * WHETHER A VARIANT'S NAME ONLY REPEATS THE PRODUCT'S. Imported names differ in spacing and case only (measured on the
 * test shop, 2026-12-28: a double space made the order mail print the name twice), so those do not count. The same rule
 * as the storefront's `valtozatNev`.
 */
export const sameName = (a: string, b: string): boolean => {
  const plain = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase()
  return plain(a) === plain(b)
}
