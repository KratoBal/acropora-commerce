/**
 * A SZOKOZOK EGYRE VONASA: a katalogus termeknevei dupla szokozt hordozhatnak ("Tubastrea  faulkneri", "Coral Wow!  250ml"), amit a HTML-megjelenites egyre von
 * (a h1, a cimsor), a nyers HTML viszont megtartja: a `<title>`, az `og:title` es a Product strukturalt adat neve (a teszt kirakat QA-ja, 2026-12-10: 2 a 40 mintatermekbol).
 * A kereso es a megosztas a nyers szoveget olvassa, tehat a nevnek ott is ugyanazt kell mondania, amit a lap. Csak a szokoz-futamokat vonja ossze (a sortoreset es a tabulatort is)
 * es a ket veget vagja: a betuket, az ekezeteket es a jeleket nem erinti.
 */
export const egySzokoz = (szoveg: string): string =>
  szoveg.replace(/\s+/g, " ").trim()
