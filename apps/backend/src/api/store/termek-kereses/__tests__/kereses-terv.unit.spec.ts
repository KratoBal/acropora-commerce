import { likeEscape, sqlFeltetelek } from "../kereses-sql";
import {
  keresesiTerv,
  kulcs,
  MAX_SZO,
  OSSZES_CSOPORT,
  szoMinta,
  toalak,
  type Feltetel,
} from "../kereses-terv";

/**
 * A KERESESI TERV (V4.1, kartya f59d7d12; korall listaja es atveteli probaja:
 * exchange/otletek-2026-11-04/kereso-szinonimak.md).
 *
 * MI PIROSIT: ha egy csoport-tag (az egybeirt "fehérjelefölöző" is) nem a
 * csoport tobbi tagjat is keresi; ha egy rovidites (KH, ATO, Ca) reszszovegkent
 * menne; ha a toldalekos alak nem a tovevel illeszkedik; ha egy rovid szo tovet
 * csonkitanank; ha a nem szinonima (pumpa) csoportba kerulne; ha egy ertek a
 * lekerdezes szovegebe kerulne.
 */
const reszek = (f: Feltetel) =>
  f.filter((i) => i.fajta === "resz").map((i) => i.ertek);
const szavak = (f: Feltetel) =>
  f.filter((i) => i.fajta === "szo").map((i) => i.ertek);

describe("keresesi terv", () => {
  it("a lehabzo csoport minden tagjarol ugyanaz a feltetel, az egybeirt alakbol is", () => {
    const lehabzo = keresesiTerv("lehabzó");
    expect(lehabzo).toHaveLength(1);
    for (const kerdes of [
      "skimmer",
      "protein skimmer",
      "fehérje lefölöző",
      "fehérjelefölöző",
      "fehérje-lefölöző",
      "lefolozo",
    ]) {
      const terv = keresesiTerv(kerdes);
      expect(terv).toHaveLength(1);
      expect(new Set(reszek(terv[0]!))).toEqual(new Set(reszek(lehabzo[0]!)));
    }
    expect(reszek(lehabzo[0]!)).toEqual(
      expect.arrayContaining(["lehabzo", "skimmer", "feherje lefolozo"]),
    );
  });

  it("a wavemaker az aramoltatot is keresi, a pumpa nem csoporttag", () => {
    expect(reszek(keresesiTerv("wavemaker")[0]!)).toContain("aramoltato");
    expect(keresesiTerv("pumpa")).toEqual([
      [{ fajta: "resz", ertek: "pumpa" }],
    ]);
  });

  it("a rovidites szohatarral megy, a parja reszszovegkent", () => {
    const kh = keresesiTerv("KH")[0]!;
    expect(szavak(kh)).toEqual(["kh"]);
    expect(reszek(kh)).toContain("karbonatkemenyseg");
    expect(szavak(keresesiTerv("karbonátkeménység")[0]!)).toEqual(["kh"]);
    expect(szavak(keresesiTerv("ATO")[0]!)).toEqual(["ato"]);
    expect(szavak(keresesiTerv("Ca")[0]!)).toEqual(["ca"]);
    // a negybetus "RODI" is szohatarral megy (a rovid egyszavas tag szabalya)
    expect(szavak(keresesiTerv("RO/DI")[0]!)).toEqual(["ro/di", "rodi"]);
  });

  it("a tobb szavas tag egy feltetel, a mellette allo szo egy masik", () => {
    const terv = keresesiTerv("automata utántöltő Jebao");
    expect(terv).toHaveLength(2);
    expect(szavak(terv[0]!)).toEqual(["ato"]);
    expect(terv[1]).toEqual([{ fajta: "resz", ertek: "jebao" }]);
  });

  it("a toldalek lekerul, de csak ha legalabb ot betus to marad", () => {
    expect(toalak("lehabzok")).toBe("lehabz");
    expect(toalak("aramoltatok")).toBe("aramoltat");
    expect(toalak("pumpat")).toBe("pumpa");
    expect(toalak("korallok")).toBe("korall");
    // a vegyszernevek -at vege a szo resze (barracuda, #650): a szilikat nem "szili" (szilikon), a karbonat nem "karbon"
    expect(toalak("nitrat")).toBe("nitrat");
    expect(toalak("foszfat")).toBe("foszfat");
    expect(toalak("szilikat")).toBe("szilikat");
    expect(toalak("szilikatot")).toBe("szilikat");
    expect(toalak("karbonat")).toBe("karbonat");
    expect(toalak("szulfatok")).toBe("szulfat");
    expect(toalak("karbonatkemenyseg")).toBe("karbonatkemenyseg");
    expect(toalak("teszt")).toBe("teszt");
  });

  it("a toldalekos alak a csoportjat kapja, de csak ha a to egy csoport tagja (V4.1, 2. szelet)", () => {
    const lehabzo = new Set(reszek(keresesiTerv("lehabzó")[0]!));
    expect(new Set(reszek(keresesiTerv("lehabzók")[0]!))).toEqual(lehabzo);
    expect(new Set(reszek(keresesiTerv("lehabzót")[0]!))).toEqual(lehabzo);
    expect(reszek(keresesiTerv("áramoltatók")[0]!)).toContain("wavemaker");
    expect(szavak(keresesiTerv("nitrátot")[0]!)).toEqual(["no3"]);
    // a "korall" egy fajnev eleje lehet, de nem a tagja: a to marad
    expect(keresesiTerv("korallok")).toEqual([
      [{ fajta: "resz", ertek: "korall" }],
    ]);
    expect(keresesiTerv("pumpát")).toEqual([
      [{ fajta: "resz", ertek: "pumpa" }],
    ]);
  });

  it("a fajnev barmely nyelvu alakja a faj minden nevet keresi (korall fajnev-lista.csv)", () => {
    const palettas = new Set(reszek(keresesiTerv("palettás doktorhal")[0]!));
    expect(palettas).toEqual(
      new Set(reszek(keresesiTerv("Paracanthurus hepatus")[0]!)),
    );
    expect(palettas).toEqual(new Set(reszek(keresesiTerv("Blue Tang")[0]!)));
    expect(palettas).toContain("paracanthurus hepatus");
    // a tobb szavas fajnev egy feltetel, a mellette allo szo egy masik
    expect(keresesiTerv("blue tang tenyesztett")).toHaveLength(2);
  });

  it("a rovid fajnev szohatarral megy, nem reszszovegkent (az anemona ne legyen Nemo)", () => {
    const nemo = keresesiTerv("Nemo")[0]!;
    expect(szavak(nemo)).toEqual(["nemo"]);
    expect(reszek(nemo)).not.toContain("nemo");
    expect(reszek(nemo)).toContain("amphiprion ocellaris");
    expect(szavak(keresesiTerv("Amphiprion ocellaris")[0]!)).toEqual(["nemo"]);
  });

  it("a bizonytalan es a ket fajra illo nev nem csoport (korall: ULTRA, kagylo)", () => {
    expect(keresesiTerv("ultra")).toEqual([[{ fajta: "resz", ertek: "ultra" }]]);
    expect(keresesiTerv("kagyló")).toEqual([
      [{ fajta: "resz", ertek: "kagylo" }],
    ]);
  });

  it("hosszu kerdesbol legfeljebb a hatarnyi feltetel lesz, az ismetelt szo egy feltetel (barracuda, #650)", () => {
    expect(
      keresesiTerv(
        Array(500)
          .fill("szo")
          .map((s, i) => s + i)
          .join(" "),
      ).length,
    ).toBe(MAX_SZO);
    expect(keresesiTerv(Array(500).fill("ato").join(" "))).toHaveLength(1);
    expect(keresesiTerv("KH kh karbonátkeménység")).toHaveLength(1);
    expect(keresesiTerv("lehabzók lehabzót")).toHaveLength(1);
  });

  it("ures kerdesbol nincs feltetel", () => {
    expect(keresesiTerv("   ")).toEqual([]);
  });

  it("egy kulcs nem all ket kulonbozo csoportban (az irasmod-valtozat egy csoporton belul rendben van)", () => {
    const hol = new Map<string, Set<number>>();
    OSSZES_CSOPORT.forEach((csoport, i) =>
      csoport.forEach((tag) =>
        hol.set(kulcs(tag), (hol.get(kulcs(tag)) ?? new Set()).add(i)),
      ),
    );
    expect([...hol].filter(([, csoportok]) => csoportok.size > 1)).toEqual([]);
  });
});

describe("a terv SQL-je", () => {
  it("az ertekek helyorzobe mennek, a szoveg nem kerul a lekerdezesbe", () => {
    const { feltetelek, ertekek } = sqlFeltetelek(keresesiTerv("KH lehabzó"));
    expect(feltetelek).not.toContain("lehabz");
    expect(feltetelek).not.toMatch(/\bkh\b/);
    // KH: 1 illesztes x 4 oszlop (cim, alcim, leiras, sku)
    expect(ertekek.filter((e) => e === szoMinta("kh"))).toHaveLength(4);
    expect(ertekek).toContain("%lehabzo%");
    expect(feltetelek.split(" AND (").length).toBeGreaterThanOrEqual(2);
  });

  it("a felhasznalo % es _ jele a LIKE-ban betu, nem joker", () => {
    expect(likeEscape("50%_a\\b")).toBe("50\\%\\_a\\\\b");
    const { feltetelek, ertekek } = sqlFeltetelek(keresesiTerv("50%"));
    expect(ertekek).toContain("%50\\%%");
    expect(feltetelek).toContain("ESCAPE");
  });

  it("a rovidites mintaja szohatart kap, es a regex-jeleket kiveszi", () => {
    expect(szoMinta("kh")).toBe("\\mkh\\M");
    expect(szoMinta("ro/di")).toBe("\\mro/di\\M");
    expect(szoMinta("a.b")).toBe("\\ma\\.b\\M");
  });
});

/**
 * QUANTITIES (test shop walk, 2026-12-24). The regex runs in Postgres; `\m` and `\M` (word start and end) are read here as
 * JavaScript's `\b`, which agrees on the ASCII letters and digits these patterns meet.
 */
describe("a quantity with its unit", () => {
  const minta = (kerdes: string): RegExp => {
    const [feltetel, ...tobbi] = keresesiTerv(kerdes);
    expect(tobbi).toEqual([]);
    const [illesztes] = feltetel!;
    if (illesztes?.fajta !== "meret") throw new Error("not a quantity");
    return new RegExp(illesztes.minta.replace(/\\[mM]/g, "\\b"));
  };

  it.each(["22kg", "22 kg", "22 KG"])(
    "%s finds both ways of writing it, and nothing that only holds the two pieces",
    (kerdes) => {
      const re = minta(kerdes);
      expect(re.test("red sea salt vodros 22 kg")).toBe(true);
      expect(re.test("reef salt 22kg (vodor)")).toBe(true);
      expect(re.test("22-26 fok, 3 kg eleseg")).toBe(false);
      expect(re.test("122 kg")).toBe(false);
    },
  );

  it("knows the other spellings of the gram and the litre, and both decimal marks", () => {
    expect(minta("156g").test("lemezes haleledel 156gr")).toBe(true);
    expect(minta("200 l").test("akvarium 200 literes")).toBe(true);
    expect(minta("1,5l").test("alga 1.5 l")).toBe(true);
  });

  // tank sizes are written as ranges; the two pieces "200" and "l" used to find them
  it("finds a range by either of its ends, and by the whole range", () => {
    for (const kerdes of ["200l", "200 l", "500l", "200-500l", "200-500 l"]) {
      const re = minta(kerdes);
      expect(re.test("lehabzo 200-500l medencehez")).toBe(true);
      expect(re.test("lehabzo 200-500 literes medencehez")).toBe(true);
    }
    expect(minta("300l").test("lehabzo 200-500l")).toBe(false);
    expect(minta("2mm").test("aljzat 1-2mm")).toBe(true);
    expect(minta("200l").test("200-500w")).toBe(false);
  });

  it("counts a number glued to letters, and never the end of a longer number", () => {
    expect(minta("5000ml").test("pumpa csomag 3x5000ml")).toBe(true);
    expect(minta("7 kg").test("so 7 kg")).toBe(true);
    expect(minta("7 kg").test("so 17 kg")).toBe(false);
    expect(minta("7 kg").test("so 22,7 kg")).toBe(false);
    expect(minta("7 kg").test("so 22.7kg")).toBe(false);
  });

  // the cases measured on a real catalogue (barracuda, #1242)
  it("finds the tank-size range, the multipack and no decimal's tail", () => {
    expect(minta("200 l").test("ultra reef akula uks-160 (200-500l)")).toBe(true);
    expect(minta("200 l").test("ultra reef skimmer 160 (200-600liter)")).toBe(true);
    expect(minta("5000 ml").test("kalium 3x5000ml")).toBe(true);
    expect(minta("100 ml").test("triton nickel100 ml")).toBe(true);
    expect(minta("5 kg").test("aragonit 4,5 kg")).toBe(false);
    expect(minta("5 l").test("tartaly 2,5 l")).toBe(false);
  });

  // the way a customer says it (acrobot 81182)
  it("reads the spoken forms of a unit", () => {
    for (const kerdes of ["22 kilós", "22 kg-os", "22kg-os", "22 kilogramm", "22 kiló"])
      expect(minta(kerdes).test("reef salt 22kg")).toBe(true);
    expect(minta("5 l-es").test("kanna 5 l")).toBe(true);
    expect(minta("250 ml-es").test("kalium 250ml")).toBe(true);
    expect(keresesiTerv("22 kilós só")).toHaveLength(2);
  });

  /* every condition of the plan has a form that the name satisfies (the conditions are ANDed, their forms ORed) */
  const talal = (kerdes: string, nev: string): boolean =>
    keresesiTerv(kerdes).every((feltetel) =>
      feltetel.some((i) =>
        i.fajta === "meret"
          ? new RegExp(i.minta.replace(/\\[mM]/g, "\\b")).test(nev)
          : nev.includes(i.ertek),
      ),
    );

  it("reads a quantity with its thousands written apart or with a mark", () => {
    for (const kerdes of ["1 000 ml", "1 000ml", "1.000 ml", "1,000 ml"])
      expect(talal(kerdes, "aquaforest carbon 1000ml")).toBe(true);
    expect(talal("5.000 ml", "phosphate minus 5000ml")).toBe(true);
    expect(talal("5 000 ml", "phosphate minus 5000ml")).toBe(true);
    expect(talal("5 000 ml", "phosphate minus 500ml")).toBe(false);
    // the number before stays on its own: the product's own name keeps matching
    expect(talal("sili-out 2 100ml", "sili-out 2 100ml")).toBe(true);
  });

  // the customer's words (acrobot 81206)
  it("reads watt, centi and the ragged litre", () => {
    expect(talal("18 watt", "uv lampa 18w")).toBe(true);
    expect(talal("18 wattos", "uv lampa 18 w")).toBe(true);
    expect(talal("18w", "uv lampa 18 watt")).toBe(true);
    expect(talal("10 centis", "cso 10 cm")).toBe(true);
    expect(talal("10 centi", "cso 10cm")).toBe(true);
    const mintak = (kerdes: string) =>
      keresesiTerv(kerdes)
        .map((f) => f.map((i) => (i.fajta === "meret" ? i.minta : i.ertek)))
        .map((f) => f.join("|"))
        .sort();
    for (const kerdes of ["lehabzó 200 literhez", "lehabzó 200 literre"])
      expect(mintak(kerdes)).toEqual(mintak("200 literes lehabzó"));
  });

  // a public endpoint: a long run of digits is a plain word, never part of the pattern
  it("does not build a pattern out of a very long number", () => {
    // 150 digits: far over the pattern's own cap, and under the length the plan reads (MAX_HOSSZ)
    const hosszu = `${"9".repeat(150)}kg`;
    expect(keresesiTerv(hosszu)[0]![0]!.fajta).toBe("resz");
    expect(keresesiTerv(`${"9".repeat(150)} kg`).map((f) => f[0]!.fajta)).toEqual([
      "resz",
      "resz",
    ]);
  });

  it("leaves magnesium, the size letter and a lone number as they were", () => {
    for (const kerdes of ["5 mg", "5 m", "22", "salt kg"])
      expect(
        keresesiTerv(kerdes)
          .flat()
          .some((i) => i.fajta === "meret"),
      ).toBe(false);
  });

  it("stays one condition among the other words, and a plain substring on the SKU", () => {
    const terv = keresesiTerv("reef salt 22 kg");
    expect(terv).toHaveLength(3);
    const { ertekek } = sqlFeltetelek(terv);
    expect(ertekek.filter((e) => e.startsWith("(?<![0-9])(?<![0-9][.,])22"))).toHaveLength(3);
    expect(ertekek.filter((e) => e === "%22kg%")).toHaveLength(1);
  });
});
