import { hajtogat, oszlopHajtogatva } from "./ekezet-hajtogatas";
import { szoMinta, type Feltetel, type Illesztes } from "./kereses-terv";

/**
 * A KERESESI TERV SQL-JE (V4.1). Minden ertek `?` helyorzobe megy, a felhasznalo
 * szovege sosem kerul a lekerdezes szovegebe; az oszlopneveket ez a fajl adja.
 *
 * Egy feltetel: a termek cime, alcime, leirasa VAGY egy elo valtozatanak
 * cikkszama illeszkedik a feltetel BARMELYIK illesztesere. A feltetelek kozott
 * ES van (mint eddig a szavak kozott).
 */
const TERMEK_OSZLOPOK = [
  "p.title",
  "coalesce(p.subtitle, '')",
  "coalesce(p.description, '')",
];

/** A LIKE harom kulonleges jele (\\, %, _) szo szerint. */
export function likeEscape(ertek: string): string {
  return ertek.replace(/[\\%_]/g, "\\$&");
}

function oszlopIllesztes(
  oszlop: string,
  illesztes: Illesztes,
  ertekek: string[],
): string {
  if (illesztes.fajta === "szo") {
    ertekek.push(szoMinta(illesztes.ertek));
    return `${oszlopHajtogatva(oszlop)} ~ ?`;
  }
  if (illesztes.fajta === "meret") {
    ertekek.push(illesztes.minta);
    return `${oszlopHajtogatva(oszlop)} ~ ?`;
  }
  // a felhasznalo % es _ jele betu, nem joker (barracuda, #650): visszaper-escape, ESCAPE-pel
  ertekek.push(`%${likeEscape(illesztes.ertek)}%`);
  return `${oszlopHajtogatva(oszlop)} LIKE ? ESCAPE '\\'`;
}

function barmelyik(
  oszlop: string,
  feltetel: Feltetel,
  ertekek: string[],
): string {
  return `(${feltetel.map((i) => oszlopIllesztes(oszlop, i, ertekek)).join(" OR ")})`;
}

/** A Postgres-regex specialis jelei szo szerint (a szo-elejei mintahoz). */
const regexEscape = (ertek: string): string =>
  ertek.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A TALALATOK RANGSORA (K19, 2026-12-16: a "red sea" kereses elejen a Clarisea termekek alltak a RedSea elott, mert a "sea" szo-reszlet
 * mindkettoben van, es a sorrend letrehozas szerint volt). A pontszam KIZAROLAG A TERMEK CIMEBOL jon, harom, egymasra epulo reszbol:
 *
 *   +4  a kerdes (tobb szavas kerdesnel) BETUKRE EGYBEIRVA a cimben: a "red sea" a "RedSea" es a "Red Sea" cimet is megtalalja, a "Clarisea"-t nem
 *   +2  MINDEN feltetel egy szo ELEJEN all a cimben (a szinonimak es a toalak a terv szerint), nem szo belsejeben
 *   +1  minden feltetel a cimben van (a mai `resz` illesztes: a talalat a cimen is megvan, nem csak a leirasban)
 *
 * Egyenlo pontnal a mai sorrend marad (`created_at` csokkenoen). A leirasban vagy a cikkszamban talalt termek 0 pontot kap, de TOVABBRA IS
 * talalat: a rangsor nem szur, csak rendez. A kerdes erteke `?` helyorzoben megy, sosem a szovegbe.
 */
export function rangsorSql(
  terv: Feltetel[],
  kifejezes: string,
): { kifejezes: string; ertekek: string[] } {
  const ertekek: string[] = [];
  const cim = oszlopHajtogatva("p.title");
  const reszek: string[] = [];

  const egybe = hajtogat(kifejezes.toLowerCase()).replace(/[^a-z0-9]/g, "");
  if (terv.length >= 2 && egybe.length >= 4) {
    ertekek.push(`%${likeEscape(egybe)}%`);
    reszek.push(
      `CASE WHEN regexp_replace(${cim}, '[^a-z0-9]', '', 'g') LIKE ? ESCAPE '\\' THEN 4 ELSE 0 END`,
    );
  }

  const feltetelekSzoEleje = terv.map((feltetel) => {
    const tagok = feltetel.map((illesztes) => {
      ertekek.push(
        illesztes.fajta === "szo"
          ? szoMinta(illesztes.ertek)
          : illesztes.fajta === "meret"
            ? illesztes.minta
            : `\\m${regexEscape(illesztes.ertek)}`,
      );
      return `${cim} ~ ?`;
    });
    return `(${tagok.join(" OR ")})`;
  });
  reszek.push(
    `CASE WHEN ${feltetelekSzoEleje.join(" AND ")} THEN 2 ELSE 0 END`,
  );

  const feltetelekReszlet = terv.map((feltetel) => {
    const tagok = feltetel.map((illesztes) => {
      if (illesztes.fajta !== "resz") {
        ertekek.push(
          illesztes.fajta === "szo"
            ? szoMinta(illesztes.ertek)
            : illesztes.minta,
        );
        return `${cim} ~ ?`;
      }
      ertekek.push(`%${likeEscape(illesztes.ertek)}%`);
      return `${cim} LIKE ? ESCAPE '\\'`;
    });
    return `(${tagok.join(" OR ")})`;
  });
  reszek.push(`CASE WHEN ${feltetelekReszlet.join(" AND ")} THEN 1 ELSE 0 END`);

  return { kifejezes: reszek.join(" + "), ertekek };
}

/** The SKU of a live variant meets the condition. */
function cikkszamSql(feltetel: Feltetel, ertekek: string[]): string {
  // a SKU has no spaces and glues the quantity to letters ("AF22KG"): there it stays a plain substring
  const valtozat = barmelyik(
    "coalesce(v.sku, '')",
    feltetel.map((i) =>
      i.fajta === "meret" ? { fajta: "resz" as const, ertek: i.ertek } : i,
    ),
    ertekek,
  );
  return `EXISTS (
        SELECT 1 FROM product_variant v
        WHERE v.product_id = p.id
          AND v.deleted_at IS NULL
          AND ${valtozat}
      )`;
}

/** One condition: the title, the subtitle, the description or a SKU meets it. */
function feltetelSql(feltetel: Feltetel, ertekek: string[]): string {
  const termek = TERMEK_OSZLOPOK.map((oszlop) =>
    barmelyik(oszlop, feltetel, ertekek),
  );
  const valtozat = cikkszamSql(feltetel, ertekek);
  return `(
      ${termek.join("\n      OR ")}
      OR ${valtozat}
    )`;
}

export function sqlFeltetelek(terv: Feltetel[]): {
  feltetelek: string;
  ertekek: string[];
} {
  const ertekek: string[] = [];
  const reszek = terv.map((feltetel) => feltetelSql(feltetel, ertekek));
  return { feltetelek: reszek.join(" AND "), ertekek };
}

/**
 * THE QUERY OF MORE WORDS (d1170ac0): every published product meeting ANY condition, with a flag per condition (`k0`, ...) and one for
 * its name or article number (`e0`, ...). Ordered by how many conditions it meets, then by the rank when asked, then the newest first:
 * the products meeting all come first, in today's order. The `?` values go in the order they stand in the text.
 */
export function reszlegesSql(
  terv: Feltetel[],
  rangsor: { kifejezes: string; ertekek: string[] } | null,
  limit: number,
): { sql: string; ertekek: string[] } {
  const ertekek: string[] = [];
  const oszlopok = terv.map((feltetel, i) => {
    const mind = feltetelSql(feltetel, ertekek);
    const cim = barmelyik("p.title", feltetel, ertekek);
    return `${mind} AS k${i}, (${cim} OR ${cikkszamSql(feltetel, ertekek)}) AS e${i}`;
  });
  if (rangsor) ertekek.push(...rangsor.ertekek);
  const k = terv.map((_, i) => `k${i}`);
  const sql = `
    SELECT id, ${terv.map((_, i) => `k${i}, e${i}`).join(", ")}
    FROM (
      SELECT p.id, p.created_at, ${oszlopok.join(",\n        ")}${rangsor ? `,\n        (${rangsor.kifejezes}) AS pont` : ""}
      FROM product p
      WHERE p.deleted_at IS NULL
        AND p.status = 'published'
    ) t
    WHERE ${k.join(" OR ")}
    ORDER BY (${k.map((n) => `${n}::int`).join(" + ")}) DESC, ${rangsor ? "pont DESC, " : ""}created_at DESC, id DESC
    LIMIT ${limit}
  `;
  return { sql, ertekek };
}
