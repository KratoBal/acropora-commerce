import { GET } from "../route";
import { rangsorSql } from "../kereses-sql";
import { keresesiTerv } from "../kereses-terv";

/**
 * A TALALATOK RANGSORA (K19, 2026-12-16). MI PIROSIT: a rangsor SQL-je es a parameterei nem fedik egymast (a `?` szam eltér az ertekek szamatol:
 * a lekerdezes csendben mas ertekre kotne); a tobbszavas kerdes nem kap egybeirt-kifejezes pontot (a "red sea" nem talalja a "RedSea" cimet);
 * az egyszavas kerdesre is jar kifejezes-pont (az "ati" minden szoreszletet elore hozna); a rangsor a MAI vegpontba is bekerul (a rendezes csak
 * `rendezes=relevancia` kerelemre valtozik); a felhasznalo % es _ jele joker lesz a kifejezes-pontban.
 */
const rang = (q: string) => rangsorSql(keresesiTerv(q), q);
const kerdojelek = (sql: string) => (sql.match(/\?/g) ?? []).length;

describe("rangsorSql", () => {
  it.each([
    "red sea",
    "ati",
    "szivattyú",
    "tengeri só",
    "lehabzó",
    "KH",
    "red sea coral pro",
  ])("a helyorzok szama egyezik az ertekek szamaval: %s", (q) => {
    const r = rang(q);
    expect(kerdojelek(r.kifejezes)).toBe(r.ertekek.length);
  });

  it("a tobbszavas kerdes BETUKRE EGYBEIRT kifejezest kap a cimre (RedSea es Red Sea is)", () => {
    const r = rang("red sea");
    expect(r.ertekek[0]).toBe("%redsea%");
    expect(r.kifejezes).toContain("regexp_replace(");
  });

  it("az ekezetes kerdes hajtogatva kerul a kifejezesbe", () => {
    expect(rang("tengeri só").ertekek[0]).toBe("%tengeriso%");
  });

  it("az egyszavas kerdes nem kap kifejezes-pontot (csak szo-eleje es reszlet)", () => {
    const r = rang("ati");
    expect(r.kifejezes).not.toContain("regexp_replace(");
    expect(r.kifejezes).toContain("THEN 2");
    expect(r.kifejezes).toContain("THEN 1");
  });

  it("a kifejezes-pont erteke csak betu es szam a % jelek kozott: a felhasznalo % es _ jele nem lehet joker", () => {
    const r = rangsorSql(keresesiTerv("50%_ off"), "50%_ off");
    expect(r.ertekek[0]).toBe("%50off%");
  });
});

describe("GET /store/termek-kereses, a rendezes", () => {
  const hivas = async (query: Record<string, string>) => {
    let sql = "";
    let ertekek: unknown[] = [];
    const req = {
      query,
      scope: {
        resolve: () => ({
          raw: async (s: string, e: unknown[]) => {
            sql = s;
            ertekek = e;
            return { rows: [] };
          },
        }),
      },
    };
    await GET(req as never, { json() {} } as never);
    return { sql, ertekek };
  };

  it("egy szonal marad a mai sorrend: created_at, rangsor nelkul", async () => {
    const { sql } = await hivas({ q: "sea" });
    expect(sql).toMatch(/ORDER BY p\.created_at DESC, p\.id DESC/);
    expect(sql).not.toContain("CASE WHEN");
  });

  it("tobb szonal elol a tobb feltetelt teljesitok, utanuk a mai sorrend", async () => {
    const { sql, ertekek } = await hivas({ q: "red sea" });
    expect(sql).toMatch(/ORDER BY \(k0::int \+ k1::int\) DESC, created_at DESC, id DESC/);
    expect(sql).not.toContain("CASE WHEN");
    expect(kerdojelek(sql)).toBe(ertekek.length);
  });

  it("rendezes=relevancia egy szonal: a pontszam elol, egyenlo pontnal created_at; a ? es az ertekek szama egyezik", async () => {
    const { sql, ertekek } = await hivas({ q: "sea", rendezes: "relevancia" });
    expect(sql).toMatch(/ORDER BY \(CASE WHEN .*\) DESC, p\.created_at DESC, p\.id DESC/s);
    expect(kerdojelek(sql)).toBe(ertekek.length);
    // az ertekek sorrendje: eloszor a WHERE, utana a rangsor
    expect(ertekek[ertekek.length - 1]).toMatch(/%/);
  });

  it("rendezes=relevancia tobb szonal: a teljesek kozt a pontszam dont; a rangsor ertekei a sor vegen", async () => {
    const { sql, ertekek } = await hivas({ q: "red sea", rendezes: "relevancia" });
    expect(sql).toMatch(/AS pont/);
    expect(sql).toMatch(/ORDER BY \(k0::int \+ k1::int\) DESC, pont DESC, created_at DESC, id DESC/);
    expect(kerdojelek(sql)).toBe(ertekek.length);
    expect(ertekek.slice(-rang("red sea").ertekek.length)).toEqual(rang("red sea").ertekek);
  });

  it("ismeretlen rendezes-ertek a mai sorrendet adja", async () => {
    const { sql } = await hivas({ q: "red sea", rendezes: "barmi" });
    expect(sql).not.toContain("CASE WHEN");
  });
});
