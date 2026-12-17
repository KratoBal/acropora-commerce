/**
 * A LAP EGY KORABBI KIRAKAT-VALTOZATROL JOTT (V2, 2026-12-17, merve): a cim-lepest 12:51-kor nyitottuk meg, kozben a teszt kirakat
 * ujratelepult (#1144), es 13:42-kor a bekuldes `Server Action "..." was not found on the server` hibat adott (409,
 * `UnrecognizedActionError`). A regi lap a regi build Server Action azonositojat kuldte, az uj build nem ismeri. Ilyenkor a "Probald
 * ujra" (`reset`) nem segit, mert a kliens ugyanaz a regi build marad: csak a teljes ujratoltes vezet ki.
 *
 * Tiszta fuggveny, React nelkul: a `global-error.tsx` is hasznalhatja, ami szandekosan nem tamaszkodik megosztott komponensre.
 */
export function elavultLap(
  error: { name?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false
  if (error.name === "UnrecognizedActionError") return true
  const message = error.message ?? ""
  return (
    /Server Action "[^"]*" was not found on the server/.test(message) ||
    message.includes("failed-to-find-server-action")
  )
}
