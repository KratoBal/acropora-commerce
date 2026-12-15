/**
 * A MEGJELENES KOZOS OSZTALYAI (Picasso, 2026-12-14; `exchange/commerce/megjelenes-2026-12-14-picasso/base.css`): a kartya, a link, a gombok. A KOZOS NEVEK EGY HELYEN, hogy a
 * kosar, a termeklap es a tobbi oldal ugyanazt hasznalja, es ne mindenhol sajat valtozat szulessen. A meretek es szinek a `styles/megjelenes-tokenek.css` valtozoibol jonnek
 * (Tailwind: `text-h1`, `bg-tk-accent`, ...); ez a fajl a `src/modules` alatt all, mert a Tailwind a `src/lib` alatti fajlbol nem general CSS-t (lasd `tap-area`).
 *
 * A NARANCS EGY DOLGOT JELENT: az oldal fo muveletet (`BTN_PRIMARY`: Kosarba a termekoldalon, Tovabb a kosarban). A kartya gombja masodlagos (`BTN_SECONDARY`).
 * A fehér felirat a narancson CSAK az elsodleges gomb 19 px / 700 meretevel megfelelo (nagy szoveg); kisebb narancs gombhoz `bg-tk-accent-press` kell.
 */
/** egy kartya: fehér, 10 px sarok, finom arnyek */
export const KARTYA =
  "rounded-[var(--r-card)] bg-tk-surface shadow-[var(--sh-1)]"

/** szovegben allo link: tintaszin, vekony szurke alahuzas (nem kek), ralepve narancs es vastagabb */
export const LINK =
  "text-tk-ink underline decoration-1 decoration-[color:var(--link-underline)] underline-offset-[3px] transition-[text-decoration-color] duration-[var(--dur-fast)] ease-[var(--ease-out)] hover:decoration-2 hover:decoration-tk-accent"

/** az oldal fo muvelete: narancs, 19 px / 700, 52 px magas */
export const BTN_PRIMARY =
  "inline-flex h-[52px] items-center justify-center gap-2 rounded-[var(--r-btn)] bg-tk-accent px-7 font-text text-button text-white transition-[background-color,box-shadow,transform] duration-[var(--dur-fast)] ease-[var(--ease-out)] hover:-translate-y-px hover:bg-tk-accent-hover hover:shadow-[0_8px_18px_-6px_rgba(212,86,26,.55)] active:translate-y-0 active:scale-[.98] active:bg-tk-accent-press active:shadow-none"

/** a fo gomb kikapcsolt allapota: SZURKE, nem narancs (a kesz / nem kesz kulonbseg latszik; Picasso 72867), nincs emelkedes, a ralepes nem szinez; `disabled` es `aria-disabled` egyarant */
export const BTN_KIKAPCSOLT =
  "disabled:cursor-not-allowed disabled:bg-tk-line disabled:text-tk-muted disabled:shadow-none disabled:translate-y-0 disabled:scale-100 aria-disabled:cursor-not-allowed aria-disabled:bg-tk-line aria-disabled:text-tk-muted aria-disabled:shadow-none aria-disabled:translate-y-0 aria-disabled:scale-100 aria-disabled:hover:translate-y-0 aria-disabled:hover:bg-tk-line aria-disabled:hover:shadow-none aria-disabled:active:scale-100 aria-disabled:active:bg-tk-line"

/** masodlagos gomb: korvonalas, ralepve sotet; legalabb 44 px magas */
export const BTN_SECONDARY =
  "inline-flex h-[var(--touch)] items-center justify-center rounded-[var(--r-btn)] border-[1.5px] border-tk-ink bg-transparent px-4 font-text text-button-sm text-tk-ink transition-[background-color,color,border-color,transform] duration-[var(--dur-fast)] ease-[var(--ease-out)] hover:border-tk-navy hover:bg-tk-navy hover:text-white active:scale-[.98]"

/**
 * KOMPAKT ELSODLEGES (kartyan beluli, suru urlap; Picasso Gomb-szintek): 44 px, 15/700, hatter #c94f14 (feher 4,55:1, barmilyen merettel megfelel; a #e8672a-n a kis feher felirat nem eleg). Az oldal fo muvelete
 * a 52 px-es `BTN_PRIMARY`; ez a mellette allo urlap-kuldes.
 */
export const BTN_COMPACT =
  "inline-flex h-[var(--touch)] items-center justify-center gap-2 rounded-[var(--r-btn)] bg-tk-accent-press px-5 font-text text-[15px] font-bold leading-none text-white transition-[filter,transform] duration-[var(--dur-fast)] ease-[var(--ease-out)] hover:brightness-90 active:scale-[.98]"

/**
 * VESZELYES SZINT (Picasso Gomb-szintek): CSAK visszafordithatatlan es szamlazasi/jogi muvelet (elallasi nyilatkozat beküldese, fiok torlese, rendeles visszavonasa), MINDIG megerositessel, soha nem elsodleges es nem
 * narancs. Korvonalas piros: 1,5 px `--danger` keret es felirat (6,7:1 feheren), 14/650, 44 px; ralepve piros kitoltes, feher felirat. Kikapcsolt: halvany keret es felirat, nincs ralepes.
 */
export const BTN_DANGER =
  "inline-flex h-[var(--touch)] items-center justify-center gap-2 rounded-[var(--r-btn)] border-[1.5px] border-tk-danger bg-transparent px-4 font-text text-button-sm text-tk-danger transition-[background-color,color,transform] duration-[var(--dur-fast)] ease-[var(--ease-out)] hover:bg-tk-danger hover:text-white active:scale-[.98] disabled:cursor-not-allowed disabled:border-tk-line disabled:text-tk-muted disabled:hover:bg-transparent disabled:hover:text-tk-muted aria-disabled:cursor-not-allowed aria-disabled:border-tk-line aria-disabled:text-tk-muted aria-disabled:hover:bg-transparent aria-disabled:hover:text-tk-muted"

/** halvany szoveges gomb (Torles): a lathato szoveg kicsi, a terulet 44 px */
export const BTN_TEXT =
  "inline-flex min-h-[var(--touch)] cursor-pointer items-center bg-transparent px-1.5 font-text text-small text-tk-muted underline decoration-[color:var(--link-underline)] underline-offset-[3px] transition-colors duration-[var(--dur-fast)] hover:text-tk-ink hover:decoration-tk-accent"
