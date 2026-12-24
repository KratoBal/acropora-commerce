/**
 * A GAZDANÉV ÖSSZEHASONLÍTÁSRA: kisbetűs, és az alapértelmezett port nélkül (a böngésző `Origin` fejléce az alapértelmezett
 * portot elhagyja, a proxy fejlécében viszont ott lehet).
 */
const gazdaAlakja = (gazda: string): string =>
  gazda
    .trim()
    .toLowerCase()
    .replace(/:(80|443)$/, "")

const hivoGazdaja = (request: Request): string | null => {
  const eredet = request.headers.get("origin")
  if (!eredet) return null
  try {
    return gazdaAlakja(new URL(eredet).host)
  } catch {
    return null
  }
}

/**
 * A kiszolgáló gazdája: a proxy mögött az `x-forwarded-host`, amit több proxy vesszős LISTÁVAL is küldhet ("a, b"); az
 * első elem az, amit a böngésző kért (stage-próba, barracuda #668 review).
 */
const sajatGazda = (request: Request): string | null => {
  const kapott =
    request.headers.get("x-forwarded-host")?.split(",")[0] ??
    request.headers.get("host")
  return kapott?.trim() ? gazdaAlakja(kapott) : null
}

/**
 * A SAJAT LAPUNK HIVJA-E: a bongeszo `Origin` fejlece a kiszolgalo gazdajara mutat. A szerver-muveletek ugyanezt ellenorzik, egy `/api` ut nem lehet gyengebb naluk
 * (hibafoto, Sutyerak). Fejlec nelkul: nem.
 */
export const azonosEredet = (request: Request): boolean => {
  const hivo = hivoGazdaja(request)
  return hivo !== null && hivo === sajatGazda(request)
}
