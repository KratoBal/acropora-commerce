import { createHash } from "crypto";

import { IMPORT_ROWS } from "../data";

/**
 * THE 13 CORRECTED TUDASTAR BODIES (korall, agents/korall/output/tudastar-javitott-13-cikk-2026-12-15.json; acrobot 73372). The correction changes ONLY the markup (a bold that ended in the middle of a word, a space inside / outside a
 * bold, two adjacent bolds merged, straight closing quotes made typographic); the READABLE TEXT must be exactly what it was. The hashes below are of the OLD text (tags removed, whitespace removed, every quote character
 * mapped to one), taken from the bodies before the correction: a changed letter, a lost sentence or an added word turns a row red. The quote mapping is the one allowed difference (three articles had a straight closing quote).
 * DELIBERATE TEXT CORRECTION, 2026-12-28 (card 09c25059): the reviewed list of typo pairs went into the data and changed the readable text of all 13 rows on purpose, so the hashes were taken again. The old
 * hashes matched the old data before the change; from here on the rows below guard the CORRECTED text.
 * MI PIROSIT: if the readable text of any corrected row differs from the old one; if a bold still starts or ends in the middle of a word; if a corrected handle is no longer in the data.
 */
const SZOVEG_LENYOMAT: readonly (readonly [string, string])[] = [
  [
    "anemonak-avagy-a-tengeri-rozsak",
    "d91722904069d8bfe23630bfbfa6374ee9477e93d0c74a94c4ea6f29aa05356a",
  ],
  [
    "cegtortenet",
    "431e3a52c4d2a3035e4fe0b9e0f36a92ea49ae9cb396d3931f2e01eb5cf0d24d",
  ],
  [
    "feny-es-korallok-kapcsolata",
    "0ef578660a806d1e7e0b0661cbd93135ac1e6e639eb332e36aab5fe62ce881c7",
  ],
  [
    "goniopora-egy-felreertett-szepseg-bemutatasa",
    "68f42eb7122c1b63038a6986222154642149a359d833b389d6daccf326da7131",
  ],
  [
    "korallok-celzott-etetese-miert-hogyan-mivel",
    "02fe205e341d8d3beb1dcfb0612c537880c9057f878b0780bbd469c9b2b7c800",
  ],
  [
    "lagykorallok-az-akvariumban",
    "508a9754e0ebcbf3343df515fb1a74436a8836cab8663dd8104bd5efa830fd50",
  ],
  [
    "mi-is-az-a-korallpolip",
    "ff832b2f5af66c06f1161e68ea570032d2be73060909d4b68e4ecda75a095372",
  ],
  [
    "mi-is-az-az-icp-teszt",
    "97b1b8e40eb009cd53e31f09ccb55c9510a2b54a20fbf393db418bc21b048b8a",
  ],
  [
    "nano-vagy-nem-nano-ez-itt-a-kerdes",
    "13928f3fc361794a50db345b85c7bce6b926d988c0981ffd50ac6ab8cf7ca548",
  ],
  [
    "top-5-korallfajta-kezdoknek",
    "9588197813a81aab29beef441640246ce856ec60e93e858fd7959e523e5176df",
  ],
  [
    "torch-korallok",
    "228743553ebbce4201bacf4f6d7ca0c5de53acd26a3edddccac5d631fed316f0",
  ],
  [
    "vizcsere-de-hogyan-csinaljam",
    "d02ecf179f77e6fd46c984be0814be73845ffe3a2fea8ae12ee9534e9d71cb34",
  ],
  [
    "vizcsere-de-megis-hogyan",
    "7d6049b2ba57cf49b3624ae6dfdb14769a988e46a38612c353eea927d9448342",
  ],
];

const lenyomat = (html: string) =>
  createHash("sha256")
    .update(
      html
        .replace(/<[^>]*>/g, "")
        .replace(/\s+/g, "")
        .replace(/[„”“"]/g, '"'),
    )
    .digest("hex");

describe("the corrected Tudastar bodies", () => {
  it.each(SZOVEG_LENYOMAT)(
    "%s: the readable text is the old text, letter for letter (quotes aside)",
    (handle, sha) => {
      const row = IMPORT_ROWS.find((r) => r.handle === handle);
      expect(row).toBeDefined();
      expect(lenyomat(row!.body_html)).toBe(sha);
    },
  );

  it.each(SZOVEG_LENYOMAT)(
    "%s: no bold starts or ends in the middle of a word",
    (handle) => {
      const body = IMPORT_ROWS.find((r) => r.handle === handle)!.body_html;
      expect(body).not.toMatch(/[\p{L}\p{N}]<\/strong>[\p{L}\p{N}]/u);
      expect(body).not.toMatch(/[\p{L}\p{N}]<strong>[\p{L}\p{N}]/u);
    },
  );

  /*
    A META CIMEK ES LEIRASOK (korall tudastar-meta-javaslat-2026-12-15.tsv, mind a 24 sor): a seo_title meg volt adva es legfeljebb 55 karakter, a meta_description legfeljebb 135 es NEM mechanikusan levagott (nem "..."-ra vegzodik). MI PIROSIT: ha egy sorban
    megint null a seo_title; ha tul hosszu; ha a leiras ujra levagottnak latszik; ha ket sor ugyanazt a cimet kapja.
  */
  it("every row has a seo_title (at most 55) and a meta_description (at most 135) that is not a mechanical cut", () => {
    expect(IMPORT_ROWS).toHaveLength(24);
    const hibak: string[] = [];
    for (const r of IMPORT_ROWS) {
      if (!r.seo_title) hibak.push(`${r.handle}: no seo_title`);
      else if (r.seo_title.length > 55)
        hibak.push(`${r.handle}: seo_title ${r.seo_title.length} chars`);
      if (!r.meta_description) hibak.push(`${r.handle}: no meta_description`);
      else if (r.meta_description.length > 135)
        hibak.push(
          `${r.handle}: meta_description ${r.meta_description.length} chars`,
        );
      else if (/(\.\.\.|…)$/.test(r.meta_description))
        hibak.push(`${r.handle}: meta_description is a mechanical cut`);
    }
    expect(hibak).toEqual([]);
    const cimek = IMPORT_ROWS.map((r) => r.seo_title);
    expect(new Set(cimek).size).toBe(cimek.length);
  });
});
