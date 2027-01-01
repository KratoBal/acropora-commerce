import { erosFeltetel, keresesiTerv, valogat, type Sor } from "../kereses-terv";
import { GET } from "../route";

/*
  PARTIAL RESULTS (d1170ac0, Luca: "Garlic XL, 68 gramm" found nothing). RED IF: a comma at a word's end or a hyphen loses the
  product; a short or long unit does not match the other writing; a short word, a quantity or a number alone brings partial results;
  a product met only in a description becomes a partial one; the page stays empty although a word is found; a partial result is
  counted among the full ones.
*/
const ertekek = (q: string) => keresesiTerv(q).map((f) => f.map((i) => i.ertek));
const minta = (q: string) => {
  const m = keresesiTerv(q)[0]![0]!;
  return new RegExp((m as { minta: string }).minta.replace("\\M", "(?![a-z0-9])"));
};

describe("the words of a query", () => {
  it("drops the marks at a word's end and keeps those inside it", () => {
    expect(ertekek("XL, (só): 2,5")).toEqual([["xl"], ["so"], ["2,5"]]);
    expect(ertekek(", . !")).toEqual([]);
  });

  it("a hyphenated word is also found spaced and joined", () => {
    expect(ertekek("Biofish-food")).toEqual([["biofish-food", "biofish food", "biofishfood"]]);
  });

  it.each([
    ["68 gramm", "garlic 68g", true],
    ["68g", "garlic 68 gramm", true],
    ["500 milliliter", "adalek 500ml", true],
    ["500ml", "adalek 500 milliliter", true],
    ["5 kg", "so 5 kilogramm", true],
    ["5 kilogramm", "so 5kg", true],
    ["2 liter", "2l", true],
    ["68 g", "garlic 168g", false],
  ])("the quantity %s in %s", (q, cim, talal) => {
    expect(minta(q).test(cim)).toBe(talal);
  });
});

describe("erosFeltetel", () => {
  const eros = (q: string) => erosFeltetel(keresesiTerv(q)[0]!);
  it.each(["garlic", "bassleer", "lehabzó", "Ca", "biofish-food"])("%s may bring a partial result", (q) => {
    expect(eros(q)).toBe(true);
  });
  it.each(["dr", "xl", "68 g", "2000", "vagy", "a"])("%s may not", (q) => {
    expect(eros(q)).toBe(false);
  });
});

describe("valogat", () => {
  const terv = keresesiTerv("bassleer xl");
  const sor = (id: string, mind: boolean[], nev = mind): Sor => ({ id, mind, nev });

  it("full: every condition; partial: a strong word in the name; neither a weak word nor a description alone", () => {
    expect(
      valogat(
        [
          sor("teljes", [true, true]),
          sor("reszben", [true, false]),
          sor("csak_xl", [false, true]),
          sor("leiras", [true, false], [false, false]),
        ],
        terv,
      ),
    ).toEqual({ teljes: ["teljes"], reszleges: ["reszben"] });
  });

  it("when that would leave nothing, whatever any word finds is shown", () => {
    expect(valogat([sor("csak_xl", [false, true]), sor("leiras", [true, false], [false, false])], terv)).toEqual({
      teljes: [],
      reszleges: ["csak_xl", "leiras"],
    });
  });
});

describe("GET /store/termek-kereses with more words", () => {
  const hivas = async (q: string, rows: unknown[]) => {
    let body: unknown;
    const req = { query: { q }, scope: { resolve: () => ({ raw: async () => ({ rows }) }) } };
    await GET(req as never, { json: (v: unknown) => (body = v) } as never);
    return body;
  };

  it("answers the full ones as ids and count, the partial ones apart", async () => {
    expect(
      await hivas("bassleer garlic", [
        { id: "p1", k0: true, e0: true, k1: true, e1: true },
        { id: "p2", k0: true, e0: true, k1: false, e1: false },
      ]),
    ).toEqual({ ids: ["p1"], count: 1, csonkolt: false, reszleges: ["p2"] });
  });

  it("a query of one condition has no partial list", async () => {
    expect(await hivas("bassleer,", [{ id: "p1" }])).toEqual({ ids: ["p1"], count: 1, csonkolt: false });
  });
});
