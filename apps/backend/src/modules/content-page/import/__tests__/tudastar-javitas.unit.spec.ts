import { createHash } from "crypto";

import { IMPORT_ROWS } from "../data";

/**
 * THE 13 CORRECTED TUDASTAR BODIES (korall, agents/korall/output/tudastar-javitott-13-cikk-2026-12-15.json; acrobot 73372). The correction changes ONLY the markup (a bold that ended in the middle of a word, a space inside / outside a
 * bold, two adjacent bolds merged, straight closing quotes made typographic); the READABLE TEXT must be exactly what it was. The hashes below are of the OLD text (tags removed, whitespace removed, every quote character
 * mapped to one), taken from the bodies before the correction: a changed letter, a lost sentence or an added word turns a row red. The quote mapping is the one allowed difference (three articles had a straight closing quote).
 * MI PIROSIT: if the readable text of any corrected row differs from the old one; if a bold still starts or ends in the middle of a word; if a corrected handle is no longer in the data.
 */
const SZOVEG_LENYOMAT: readonly (readonly [string, string])[] = [
  [
    "anemonak-avagy-a-tengeri-rozsak",
    "ee11079e1119d1bf6c47c90c59f284c45f613dc287b24f28d7ef4165b84542f7",
  ],
  [
    "cegtortenet",
    "1654ad3695105cc75977640aedc5fce744f55db57c7543aa342436718e7babdf",
  ],
  [
    "feny-es-korallok-kapcsolata",
    "c6dfdf2d115a8ba7c826b871c826654112b8555c80197dbb36cc4a16078efa3e",
  ],
  [
    "goniopora-egy-felreertett-szepseg-bemutatasa",
    "d78e8fb43a9726f9ec22c0957f574e0b7d674574c768e4b39661aa48a31b35b5",
  ],
  [
    "korallok-celzott-etetese-miert-hogyan-mivel",
    "0e5e6580f567220aab27bfc360e0ff355a2a95551672575aa1b62fa795120e26",
  ],
  [
    "lagykorallok-az-akvariumban",
    "73fe95c1b4c3d94c41da82875138c08ca75661c694031fe9f143da41a3312388",
  ],
  [
    "mi-is-az-a-korallpolip",
    "610c519d0012a91cc2a26d5ff91c07e92c97365a4f452064bb313201dd1880e3",
  ],
  [
    "mi-is-az-az-icp-teszt",
    "f9e52f508555c3021b8b606214e19653f8e05df36e35e2bad0c1d264869d2ff2",
  ],
  [
    "nano-vagy-nem-nano-ez-itt-a-kerdes",
    "0e7c08d79a3a64c119025468fae4fb285ccde1f1bf061eaff76eab97a2616da6",
  ],
  [
    "top-5-korallfajta-kezdoknek",
    "8c25ffba22984976e53e6f274de1031741aabc3d46fd145303156a38d1798427",
  ],
  [
    "torch-korallok",
    "4f96fc9676901d2d48adf50017756682d29041d21348add9aa31ef70ca28dfba",
  ],
  [
    "vizcsere-de-hogyan-csinaljam",
    "d6df0855eb60a8248bcfd127f784a2df1536e66c859961ddf5358a9dce76b07f",
  ],
  [
    "vizcsere-de-megis-hogyan",
    "69bfd83be484c37003abec6f29a00f18ef5d84013c3045cbf0bf6bee8f7bd19f",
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
