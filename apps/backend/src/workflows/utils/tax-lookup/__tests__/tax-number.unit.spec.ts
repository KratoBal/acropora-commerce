import { wellFormedTaxCore } from "../tax-number";

/**
 * The shape and check digit a tax number must have before the OS or NAV is asked. WHAT TURNS THIS RED: a check that accepts a core whose last digit does
 * not hold (a typo reaches the OS); one that refuses a real number (the prefill never fires); one that lets a wrong length, letters, a wrong VAT code or a
 * path-like string through; one that returns the dashes instead of the bare eight digits.
 */
describe("wellFormedTaxCore", () => {
  it("gives the bare eight-digit core of a well-formed number, with or without the dashes and the VAT and county parts", () => {
    for (const ok of [
      "10773381",
      "10773381-2-44",
      "10773381244",
      "10773381-2",
      "  10773381-2-44 ",
    ])
      expect(wellFormedTaxCore(ok)).toBe("10773381");
  });

  it("refuses a core whose check digit does not hold", () => {
    for (const bad of [
      "10773382",
      "10773391",
      "11773381",
      "12345678",
      "00000001",
    ])
      expect(wellFormedTaxCore(bad)).toBeNull();
  });

  it("refuses a wrong shape: length, letters, a wrong VAT code, junk, a non-string", () => {
    for (const bad of [
      "1077338",
      "1077338111",
      "1077338a",
      "10773381-6-44",
      "10773381-0-44",
      "10773381-2-4",
      "10773381-2-444",
      "",
      "../etc",
      "10773381?x=1",
    ])
      expect(wellFormedTaxCore(bad)).toBeNull();
    for (const notAString of [undefined, null, 10773381, {}, []])
      expect(wellFormedTaxCore(notAString)).toBeNull();
  });
});
