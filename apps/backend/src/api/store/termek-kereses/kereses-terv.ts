import { hajtogat } from "./ekezet-hajtogatas";
import { FAJ_CSOPORTOK } from "./faj-szinonimak";

/**
 * A KERESES TERVE: SZINONIMAK, ROVIDITESEK, TOALAK (V4.1, kartya f59d7d12).
 *
 * A route ezt a TISZTA tervet forditja SQL-re; itt nincs adatbazis, tehat minden
 * dontes unit-tesztelheto.
 *
 * === MIT MERTUNK ELOTTE (teszt Medusa, 2026-11-04, a mai kod) ===
 *
 *   fehérjelefölöző 0, fehérje lefölöző 0, lefölöző 0   (a lehabzó 62)
 *   automata utántöltő 0, calcium reactor 0, ICP-teszt 0
 *   KH 200+, ATO 200+, Ca 200+                          (szo belsejeben is talal)
 *   lehabzók 5                                          (a lehabzó 62)
 *
 * === A HAROM SZABALY ===
 *
 * 1. SZINONIMA-CSOPORT (korall listaja, exchange/otletek-2026-11-04/
 *    kereso-szinonimak.md): ha a kerdes egy szava vagy szokapcsolata egy csoport
 *    tagja, a feltetel a csoport BARMELYIK tagjara teljesul. A tobb szavas tag
 *    (fehérje lefölöző) a kerdesben is felismerheto, kotojellel, perjellel,
 *    szokozzel vagy egybeirva.
 * 2. ROVIDITES (KH, ATO, Ca, Mg, NO3, PO4, RO/DI): szohatarral illeszkedik, nem
 *    szo belsejeben.
 * 3. TOALAK: a gyakori magyar toldalekot levagjuk (lehabzók -> lehabz), de csak
 *    ha legalabb OT betus to marad; a reszszoveg-illesztes a tobbit elvegzi.
 *
 * AMI SZANDEKOSAN NINCS BENNE: a "fény" (korall szerint csak a vilagitas
 * kategoriajara szukitve ertelmes), a "szivattyú/pumpa" az aramoltatoval (nem
 * szinonima), es a talalatok RANGSORA (a route ma letrehozas szerint rendez; a
 * "pumpa" keresesnel az adagolopumpak elore hozasa kulon kerdes).
 */

export type Illesztes =
  /** a hajtogatott oszlop reszszovegkent tartalmazza */
  | { fajta: "resz"; ertek: string }
  /** a hajtogatott oszlopban kulon szokent all (Postgres `\m...\M`) */
  | { fajta: "szo"; ertek: string }
  /** a quantity with its unit, written with or without a space ("22 kg", "22kg"); `ertek`: the joined form, `minta`: the regex */
  | { fajta: "meret"; ertek: string; minta: string };

/** Egy feltetel: a felsorolt illesztesek KOZUL legalabb egy teljesul. A feltetelek kozott ES van. */
export type Feltetel = Illesztes[];

export const SZINONIMA_CSOPORTOK: readonly (readonly string[])[] = [
  [
    "lehabzó",
    "skimmer",
    "protein skimmer",
    "fehérje lefölöző",
    "lefölöző",
    "fehérjeleválasztó",
  ],
  ["áramoltató", "wavemaker", "áramlásgenerátor"],
  ["KH", "karbonátkeménység", "alkalinitás", "lúgosság"],
  ["ATO", "automata utántöltő", "utántöltő", "vízszint-utántöltő"],
  ["refraktométer", "sótartalom-mérő", "szalinitásmérő", "sűrűségmérő"],
  [
    "RO/DI",
    "RODI",
    "ozmózis",
    "ozmózisvíz",
    "fordított ozmózis",
    "ioncserélő gyanta",
  ],
  ["adagolópumpa", "adagoló pumpa", "dózispumpa", "dosing pump"],
  ["kalciumreaktor", "kalcium reaktor", "calcium reactor"],
  ["világítás", "lámpa", "LED lámpa"],
  ["Ca", "kalcium"],
  ["Mg", "magnézium"],
  ["NO3", "nitrát"],
  ["PO4", "foszfát"],
  ["ICP-teszt", "ICP vízelemzés", "vízanalízis", "vízelemzés"],
  ["akklimatizáció", "akklimatizálás"],
];

/** Szohatarral illesztendo rovidites: ezek reszszovegkent szo belsejeben is talalnanak. */
export const ROVIDITESEK: ReadonlySet<string> = new Set(
  ["KH", "ATO", "Ca", "Mg", "NO3", "PO4", "RO/DI"].map(hajtogat),
);

/**
 * QUANTITIES (test shop walk, 2026-12-24): the catalogue writes "22kg" on some products and "22 kg" on others, so "22kg" missed
 * one salt, and "22 kg" (two substrings ANDed) returned 52 products, fish included ("22" in a temperature, "kg" anywhere). A
 * number with a unit is ONE condition: the pair, with or without a space, on word boundaries. "mg" and "m" are left out: they
 * are also magnesium and a size.
 */
// the catalogue writes the unit short or long ("68g", "68 gramm"), so each pattern takes both (Luca, d1170ac0)
const KILO = "k(g|ilo(gramm)?)";
const MILLI = "m(l|illiliter)";
const EGYSEGEK: Readonly<Record<string, string>> = {
  kg: KILO,
  kilo: KILO,
  kilos: KILO,
  kilogramm: KILO,
  kilogrammos: KILO,
  gramm: "g(r|ramm)?",
  grammos: "g(r|ramm)?",
  g: "g(r|ramm)?",
  gr: "g(r|ramm)?",
  l: "l(iter(es)?)?",
  liter: "l(iter(es)?)?",
  literes: "l(iter(es)?)?",
  literhez: "l(iter(es)?)?",
  literre: "l(iter(es)?)?",
  ml: MILLI,
  milliliter: MILLI,
  milliliteres: MILLI,
  cl: "cl",
  cm: "cm",
  centi: "cm",
  centis: "cm",
  mm: "mm",
  w: "w(att)?",
  watt: "w(att)?",
  wattos: "w(att)?",
  db: "db",
};
/* a number, or a range of two ("200-500", the way a skimmer or a pump names its tank size) */
// the digits are capped: the endpoint is public, and eight 900-digit "numbers" ran the pattern for 4.7 s (barracuda, #1242)
const TARTOMANY =
  "\\d{1,6}(?:[.,]\\d{1,3})?(?:[-–]\\d{1,6}(?:[.,]\\d{1,3})?)?";
const SZAM = new RegExp(`^${TARTOMANY}$`);
const SZAM_EGYSEGGEL = new RegExp(`^(${TARTOMANY})([a-z]+(?:-[a-z]+)?)$`);
/* "22 kg-os só", "5 l-es": the Hungarian ending of a unit written with a dash (folded: "-ös" is "-os") */
const EGYSEG_TOLDALEK = /-(os|es|as)$/;

/** The quantity at position `i` of the query: one word ("22kg") or two ("22 kg"); `undefined` if it is not one. */
function meretFeltetel(
  szavak: readonly string[],
  i: number,
): { illesztes: Illesztes; szavak: number } | undefined {
  const elso = hajtogat(szavak[i]!);
  let szam: string;
  let egyseg: string;
  let hossz = 1;
  const egyben = SZAM_EGYSEGGEL.exec(elso);
  if (egyben) {
    [, szam, egyseg] = egyben as unknown as [string, string, string];
  } else {
    if (!SZAM.test(elso) || i + 1 >= szavak.length) return undefined;
    szam = elso;
    egyseg = hajtogat(szavak[i + 1]!);
    hossz = 2;
  }
  egyseg = egyseg.replace(EGYSEG_TOLDALEK, "");
  const alak = Object.prototype.hasOwnProperty.call(EGYSEGEK, egyseg)
    ? EGYSEGEK[egyseg]
    : undefined;
  if (!alak) return undefined;
  // the decimal mark is written both ways; before exactly three digits it may also be a thousands mark ("5.000 ml" = "5000 ml")
  const irva = szam
    .replace(/[.,](?=(\d+))/g, (_, utana: string) =>
      utana.length === 3 ? "[.,]?" : "[.,]",
    )
    .replace(/[-–]/, "[-–]");
  // a lone number also opens a range: "200 l" finds "200-500l" (the end of a range is found as it is)
  const nyito = /[-–]/.test(szam) ? "" : "(-[0-9]+([.,][0-9]+)?)?";
  return {
    illesztes: {
      fajta: "meret",
      ertek: `${szam}${egyseg}`,
      // not `\\m`: a number glued to letters counts ("3x5000ml"); the two lookbehinds keep "7 kg" off "17 kg" and "22,7 kg"
      minta: `(?<![0-9])(?<![0-9][.,])${irva}${nyito} ?${alak}\\M`,
    },
    szavak: hossz,
  };
}

/** A csoport-kereses kulcsa: hajtogatva, kotojel, perjel es szokoz nelkul. */
export function kulcs(szoveg: string): string {
  return hajtogat(szoveg).replace(/[\s\-/]+/g, "");
}

/**
 * Minden csoport: a szakszavak (korall kereso-szinonimak.md) es a fajnevek (korall
 * fajnev-lista.csv, `faj-szinonimak.ts`). Egy kulcs csak egy csoportban allhat (teszt meri).
 */
export const OSSZES_CSOPORT: readonly (readonly string[])[] = [
  ...SZINONIMA_CSOPORTOK,
  ...FAJ_CSOPORTOK,
];

const CSOPORT_INDEX: ReadonlyMap<string, number> = new Map(
  OSSZES_CSOPORT.flatMap((csoport, i) =>
    csoport.map((tag) => [kulcs(tag), i] as const),
  ),
);

/** A leghosszabb tobb szavas tag szoszama: eddig nezunk elore a kerdesben. */
const LEGHOSSZABB_TAG = Math.max(
  ...OSSZES_CSOPORT.flat().map((tag) => tag.split(/\s+/).length),
);

/** Az egyszavas tagok kulcsa es csoportja: a toldalekos alak felismeresehez. */
const EGYSZAVAS_TAGOK: ReadonlyArray<readonly [string, number]> =
  OSSZES_CSOPORT.flatMap((csoport, i) =>
    csoport
      .filter((tag) => !/\s/.test(tag.trim()))
      .map((tag) => [kulcs(tag), i] as const),
  );

/**
 * A TOLDALEKOS ALAK IS A CSOPORTJAT KAPJA (V4.1, 2. szelet; merve a #650 utan: a
 * "lehabzók" 64-et adott a "lehabzó" 70-e helyett, mert csak a tovet kereste). Ha a
 * szobol toldalek esik le, es a to (legalabb ot betu) pontosan EGY csoport egyszavas
 * tagja, vagy a tag legfeljebb egy betuvel hosszabb nala (lehabz -> lehabzo), a szo azt a
 * csoportot kapja. Hosszabb tag-elejre nem: a "korallok" ne egy korall-fajnevet kapjon.
 * Ket csoportnal nem dontunk: akkor a to marad.
 */
function toldalekosCsoport(szo: string): number | undefined {
  const k = kulcs(szo);
  const to = toalak(k);
  if (to === k || to.length < MIN_TO) return undefined;
  const csoportok = new Set(
    EGYSZAVAS_TAGOK.filter(
      ([tag]) => tag.startsWith(to) && tag.length - to.length <= 1,
    ).map(([, i]) => i),
  );
  return csoportok.size === 1 ? [...csoportok][0] : undefined;
}

/**
 * A levaghato toldalekok, a hosszabb elol. Csak hajtogatott alakra (lehabzók ->
 * lehabzok), es csak ha legalabb `MIN_TO` betu marad: a rovid szo (nitrát,
 * teszt) egeszben megy.
 */
const TOLDALEKOK = [
  "okat",
  "eket",
  "akat",
  "kat",
  "ket",
  "ok",
  "ek",
  "ak",
  "ot",
  "et",
  "at",
  "k",
  "t",
];
const MIN_TO = 5;

/**
 * VEDETT SZAVAK: a vegyszernevek -at/-et vege a szo resze, nem targyrag (barracuda,
 * #650): a "szilikát" tove nem "szili" (az a szilikonra is illeszkedne), a
 * "karbonát"-e nem "karbon" (az aktiv szen). Ha a szo ezek egyike, vagy egyike es
 * mogotte egy ismert toldalek, a vedett szo marad (szilikátot -> szilikat); egy
 * osszetett szo (karbonátkeménység) nem vedett.
 */
export const VEDETT_SZAVAK: readonly string[] = [
  "nitrat",
  "foszfat",
  "szilikat",
  "karbonat",
  "szulfat",
];

export function toalak(szo: string): string {
  // csak a szo maga, vagy mogotte egy ismert toldalek: a "karbonátkeménység" nem vedett szo
  const vedett = VEDETT_SZAVAK.find(
    (v) =>
      szo === v ||
      (szo.startsWith(v) && TOLDALEKOK.includes(szo.slice(v.length))),
  );
  if (vedett) return vedett;
  for (const toldalek of TOLDALEKOK)
    if (szo.endsWith(toldalek) && szo.length - toldalek.length >= MIN_TO)
      return szo.slice(0, -toldalek.length);
  return szo;
}

/** Egy tag illesztesei: rovidites szohatarral, kulonben a tag es irasmodjai reszszovegkent. */
function tagIllesztesei(tag: string): Illesztes[] {
  const hajtogatott = hajtogat(tag);
  // A rovid egyszavas tag (Nemo, RODI) is szohatarral megy: reszszovegkent az
  // "anemóna" a "nemo"-t, tehat a bohochal-csoport minden anemonat hozna.
  if (
    ROVIDITESEK.has(hajtogatott) ||
    (hajtogatott.length < MIN_TO && !/\s/.test(hajtogatott))
  )
    return [{ fajta: "szo", ertek: hajtogatott }];
  const alakok = new Set([
    hajtogatott,
    hajtogatott.replace(/[\-/]/g, " "),
    hajtogatott.replace(/[\s\-/]+/g, ""),
  ]);
  return [...alakok].map((ertek) => ({ fajta: "resz", ertek: toalak(ertek) }));
}

function egyedi(illesztesek: Illesztes[]): Illesztes[] {
  const latott = new Set<string>();
  return illesztesek.filter((i) => {
    const k = `${i.fajta}:${i.ertek}`;
    if (latott.has(k)) return false;
    latott.add(k);
    return true;
  });
}

/**
 * A kerdes feltetelekre bontva. Balrol jobbra halad; minden poziciora a
 * LEGHOSSZABB csoport-tagot keresi (a "fehérje lefölöző" ket szava egy
 * feltetel), es ha nincs, a szo maga lesz egy feltetel a toalakjaval.
 */
/**
 * A FELSO HATAR (barracuda, #650): a kereses nyilvanos es hitelesites nelkuli, es
 * egy csoport-szo a csoport minden tagjat viszi mind a negy oszlopra. Egy hosszu
 * `q` (ugyanaz a rovid szo az URL hosszaig) sok ezer OR-olt feltetelt es a
 * bind-parameterek hataranak kozeleben allo lekerdezest adna, egyetlen keresbol.
 * A kirakat keresoje nyolc szonal tobbet ertelmesen nem kap; a tobbi elmarad.
 */
export const MAX_SZO = 8;
/** The longest query text read: the endpoint is public, and the pattern that trims the marks slows with the square of a long run. */
export const MAX_HOSSZ = 200;

export function keresesiTerv(kifejezes: string): Feltetel[] {
  const szavak = kifejezes
    .slice(0, MAX_HOSSZ)
    .trim()
    .split(/\s+/)
    // a comma or a full stop at the end of a word is not part of it ("XL, 68 gramm"); inside a word it stays ("2,5", "RO/DI")
    .map((szo) => szo.replace(IRASJEL_A_SZELEN, ""))
    .filter(Boolean)
    .slice(0, MAX_SZO);
  const feltetelek: Feltetel[] = [];
  // az azonos feltetel (ugyanaz a csoport vagy ugyanaz a to ketszer) egyszer kerul be
  const latott = new Set<string>();
  const felvesz = (feltetel: Feltetel) => {
    const k = JSON.stringify(feltetel);
    if (latott.has(k)) return;
    latott.add(k);
    feltetelek.push(feltetel);
  };
  for (let i = 0; i < szavak.length;) {
    const meret = meretFeltetel(szavak, i);
    if (meret) {
      // "1 000 ml": the thousands written apart; the number before stays a condition of its own ("Sili-Out 2 100ml")
      const ezres =
        i > 0 &&
        /^\d{1,3}$/.test(szavak[i - 1]!) &&
        /^\d{3}(?!\d)/.test(szavak[i]!)
          ? meretFeltetel(
              [szavak[i - 1]! + szavak[i]!, ...szavak.slice(i + 1)],
              0,
            )
          : undefined;
      felvesz(
        ezres ? [meret.illesztes, ezres.illesztes] : [meret.illesztes],
      );
      i += meret.szavak;
      continue;
    }
    let talalt = false;
    for (let n = Math.min(LEGHOSSZABB_TAG, szavak.length - i); n >= 1; n -= 1) {
      const csoport = CSOPORT_INDEX.get(
        kulcs(szavak.slice(i, i + n).join(" ")),
      );
      if (csoport === undefined) continue;
      felvesz(egyedi(OSSZES_CSOPORT[csoport]!.flatMap(tagIllesztesei)));
      i += n;
      talalt = true;
      break;
    }
    if (talalt) continue;
    const toldalekos = toldalekosCsoport(szavak[i]!);
    if (toldalekos !== undefined) {
      felvesz(egyedi(OSSZES_CSOPORT[toldalekos]!.flatMap(tagIllesztesei)));
      i += 1;
      continue;
    }
    const szo = hajtogat(szavak[i]!);
    // "Biofish-food" also finds "Biofish Food" and "Biofishfood": a hyphen or a slash between letters is a way of writing
    const alakok = /\p{L}[-/]\p{L}/u.test(szo) ? [szo, szo.replace(/[-/]/g, " "), szo.replace(/[-/]/g, "")] : [szo];
    felvesz(egyedi(alakok.map((alak) => ({ fajta: "resz" as const, ertek: toalak(alak) }))));
    i += 1;
  }
  return feltetelek;
}

/* the marks that may stand at either end of a typed word */
const IRASJEL_A_SZELEN = /^[.,;:!?…"'“”„‘’()[\]{}\-–—]+|[.,;:!?…"'“”„‘’()[\]{}\-–—]+$/g;

/* words that stand in almost any product text */
const TOLTELEK: ReadonlySet<string> = new Set(["vagy", "mint", "alatt", "felett", "nelkul", "hogy", "illetve"]);

/**
 * MAY THIS CONDITION ALONE BRING A PARTIAL RESULT (d1170ac0)? Not a quantity ("100 ml" is on hundreds of products), not a short word
 * ("dr", "xl"), not a bare number and not a filler word; a synonym group or an abbreviation may. A weak word still counts in the order
 * of the results.
 */
export function erosFeltetel(feltetel: Feltetel): boolean {
  if (feltetel.some((i) => i.fajta === "meret")) return false;
  if (feltetel.length > 1 || feltetel[0]?.fajta === "szo") return true;
  const ertek = feltetel[0]?.ertek ?? "";
  return ertek.length >= 4 && /[a-z]/.test(ertek) && !TOLTELEK.has(ertek);
}

/** One product of a query of more words: which conditions it meets (`mind`), and which of them in its name or article number (`nev`). */
export type Sor = { id: string; mind: boolean[]; nev: boolean[] };

/**
 * THE FULL RESULTS AND THE PARTIAL ONES, both in the order the rows came in. Partial: not every condition, but a strong one in the name
 * or the article number (a word met only in a description is not a result). When that leaves nothing at all, every product meeting any
 * condition is partial; a word of one or two letters does not count there (it is in nearly every product), unless there is no other.
 */
export function valogat(sorok: readonly Sor[], terv: readonly Feltetel[]): { teljes: string[]; reszleges: string[] } {
  const eros = terv.map(erosFeltetel);
  const teljes: string[] = [];
  const reszleges: string[] = [];
  for (const sor of sorok) {
    if (sor.mind.every(Boolean)) teljes.push(sor.id);
    else if (sor.nev.some((talal, i) => talal && eros[i])) reszleges.push(sor.id);
  }
  return { teljes, reszleges: teljes.length || reszleges.length ? reszleges : tartalek(sorok, terv) };
}

/** A word of one or two letters, not a quantity and not an abbreviation or a group: "a", "dr", "xl". */
const aproSzo = (feltetel: Feltetel): boolean =>
  feltetel.length === 1 && feltetel[0]!.fajta === "resz" && feltetel[0]!.ertek.length <= 2;

/** What is shown when nothing better is there: any product meeting a condition that is not a tiny word. */
function tartalek(sorok: readonly Sor[], terv: readonly Feltetel[]): string[] {
  const szamit = terv.map((feltetel) => !aproSzo(feltetel));
  const mindegyik = !szamit.some(Boolean);
  return sorok.filter((sor) => sor.mind.some((talal, i) => talal && (mindegyik || szamit[i]))).map((sor) => sor.id);
}

/** Egy rovidites Postgres-regexe: szohatar elotte es utana, a specialis jelek kiveve. */
export function szoMinta(ertek: string): string {
  return `\\m${ertek.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\M`;
}
