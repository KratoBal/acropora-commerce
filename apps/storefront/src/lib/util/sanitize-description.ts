import sanitizeHtml from "sanitize-html"

import { szuroLinkRel } from "@lib/seo/szuro-link"

import { getBaseURL } from "./env"
import { helyorzokraCsereli, youtubeAzonosito } from "./youtube-helyorzo"

/**
 * The product descriptions come from the old shop, where people edit them by
 * hand. They arrive as HTML, so the product page must render them as HTML --
 * but foreign HTML is never inserted raw.
 *
 * Every list below is DERIVED FROM THE DATA, not guessed. Measured on the
 * 2026-09-02 UNAS export (1522 products carrying a description object; the
 * `Short` field on 1390 of them and `Long` on 348), with the fixtures kept at
 * agents/nautilus/measurement/leiras-fixturak/ so the numbers stay checkable.
 *
 * What the measurement found in today's data:
 *
 *   <script>, inline on* handlers, javascript: URLs, <object>, <embed>
 *   and data:text/html            zero occurrences
 *   <iframe>                      27 products, every src on www.youtube.com
 *   markup shapes                 37 distinct tags
 *
 * Zero executable content today does NOT make this redundant: it says we are
 * building a guard against tomorrow's edits rather than patching a hole that
 * is open right now.
 */

/**
 * The 10 CSS properties that survive from the export's style attributes.
 *
 * The style attribute is kept because 189 products carry their technical
 * specifications in tables (5362 td and 2655 tr style attributes); without it
 * those tables collapse into one run of text. But "keep style" and "keep any
 * style" are different promises: none of the properties below can position an
 * element over the page or load a URL, and anything not listed is dropped.
 *
 * `background-color` USED TO BE ON THIS LIST AND IS DELIBERATELY GONE.
 *
 * The reason is not safety, it is that the stored value was chosen for a page
 * we no longer serve. Measured 2026-09-14 over the 1494 stage products: 152 of
 * them carry 1052 background-color declarations, and 1050 of those are the
 * single value #d9d9d9 -- the grey zebra stripe of the old shop's white page.
 * Our product pages carry their own world (`data-vilag`): a livestock page is
 * dark, a technical page is light, and the person who typed #d9d9d9 years ago
 * could not know which one it would land on. Measured on the served page, the
 * result of that mismatch was a light grey band under oklch(0.72) text on an
 * oklch(0.17) page -- roughly 1.7:1 contrast, which is what Balázs saw and
 * called out ("az élőlényeknek ez így nem jó, mindenhol a sötét kellene",
 * 2026-09-14 11:25).
 *
 * The stripe itself is not lost: it moves to `.leiras-tartalom` in globals.css,
 * where it is drawn from `--terv-hatter-halvany` and therefore follows the
 * world of the page. What is dropped is the hard-coded colour, not the banding.
 *
 * THE TEXT COLOUR WENT THE SAME WAY (Picasso 2026-12-28, row 9): a description's own colour was chosen for the old shop's
 * page, and the bright red legal line at the end of a table read like an error message. No `color` survives; the text takes
 * the page's ink.
 *
 * TWO NON-ZEBRA VALUES GO WITH IT, and naming them is the honest part: one
 * #003366 heading band and one #ffff00 warning highlight, one product each.
 * Their text stays; only their fill goes. A rule that kept them would have to
 * ask which greys are zebra and which are intent, and that question has no
 * answer in the data.
 */
const ALLOWED_STYLES = {
  "*": {
    width: [/^\d+(\.\d+)?(px|%|em|rem)$/],
    height: [/^\d+(\.\d+)?(px|%|em|rem)$/],
    "font-weight": [/^(\d{3}|normal|bold|bolder|lighter)$/i],
    "font-size": [/^\d+(\.\d+)?(px|%|em|rem|pt)$/],
    "font-family": [/^[\w\s,'"-]+$/],
    "text-decoration": [/^[a-z\s-]+$/i],
    "text-align": [/^(left|right|center|justify)$/i],
    "border-collapse": [/^(collapse|separate)$/i],
  },
}

/**
 * A LINK TO OUR OWN SHOP (card 838f5567): a path (one slash, then neither a slash nor a backslash), or an http(s) address on the
 * host the shop is configured with (`NEXT_PUBLIC_BASE_URL`). It decides the `rel` value only, never whether a link stays.
 *
 * Everything doubtful is NOT ours, so it keeps the foreign `rel`: whitespace (the browser strips a tab or a newline, and
 * `/<tab>/host` becomes `//host`), a backslash (the browser reads it as a slash), a protocol-relative address, user info before
 * the host, another port, an address that does not parse.
 */
const SHOP_PATH = /^\/(?![/\\])[^\s\\]*$/
const HTTP_ADDRESS = /^https?:\/\/[^\s\\]+$/i

function isOwnShopLink(href: string): boolean {
  if (SHOP_PATH.test(href)) return true
  if (!HTTP_ADDRESS.test(href)) return false
  try {
    const link = new URL(href)
    return (
      !link.username &&
      !link.password &&
      link.host === new URL(getBaseURL()).host
    )
  } catch {
    return false
  }
}

/** Read as the browser reads it, so an odd spelling of an own address is still an own address; unreadable counts as own. */
function onShopHost(address: string): boolean {
  try {
    const base = getBaseURL()
    return new URL(address, base).host === new URL(base).host
  } catch {
    return true
  }
}

/**
 * THE OLD SHOP'S LEGAL LINE IN A TABLE ROW (Picasso 2026-12-28, row 9): "Felhívjuk szíves figyelmét, hogy ... élő állatot ...
 * nem áll módunkban házhoz szállítani" sits in the right cell of the last row beside an EMPTY left cell (measured: 142 rows
 * in the test catalogue). The product page says the same thing in its own box, so the row goes. The row's text starting with
 * the sentence means the label cell was empty; a row with a label keeps its place.
 */
const LEGAL_ROW =
  /^Felhívjuk (szíves )?figyelmét, hogy a jelen hatályos törvények értelmében élő állat/

function isLegalWarningRow(text: string): boolean {
  return LEGAL_ROW.test(text.replace(/&nbsp;|\s+/g, " ").trim())
}

const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    // text
    "p",
    "br",
    "strong",
    "b",
    "em",
    "i",
    "u",
    "span",
    "sup",
    "sub",
    "pre",
    // headings -- h1 through h5 all occur in the source; they leave one level lower (h2..h6, see transformTags)
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    // lists
    "ul",
    "ol",
    "li",
    // tables: the single most important group, 189 products depend on them
    "table",
    "thead",
    "tbody",
    "tfoot",
    "tr",
    "th",
    "td",
    // structure
    "div",
    "section",
    "article",
    "blockquote",
    "figure",
    "figcaption",
    "hr",
    // links, images and embedded video, each narrowed below
    "a",
    "img",
    "iframe",
  ],
  // <meta> is dropped deliberately. It occurs 1563 times across 431 description
  // fields (400 products) as a leftover <meta charset> at the start of the text,
  // and it means nothing inside a product description. The source-side pollution
  // itself is a migration question and is tracked separately.
  allowedAttributes: {
    // no `class`: it would reach the shop's own utility classes (a full-page layer among them). None of the classes in the
    // stored descriptions has a rule here (measured 2026-12-30 over 1497 products), so nothing is lost with them.
    "*": ["style"],
    // the YouTube placeholder marker (see youtube-helyorzo.ts): an id of exactly 11 safe characters or nothing
    div: ["data-yt-embed"],
    a: ["href", "title", "target", "rel"],
    img: ["src", "alt", "title", "width", "height"],
    iframe: [
      "src",
      "width",
      "height",
      "title",
      "allow",
      "allowfullscreen",
      "frameborder",
    ],
    td: ["colspan", "rowspan"],
    th: ["colspan", "rowspan", "scope"],
    table: ["border", "cellpadding", "cellspacing"],
  },
  allowedStyles: ALLOWED_STYLES,
  // Only http and https survive on any URL-bearing attribute. javascript: is
  // absent from today's data -- this is the place a future edit would come in.
  allowedSchemes: ["http", "https"],
  allowedSchemesAppliedToAttributes: ["href", "src"],
  // The export writes protocol-relative sources (//www.youtube.com/embed/...),
  // so this must stay on or every embedded video would be dropped.
  allowProtocolRelative: true,
  // A narrow and measured concession: all 27 embedded videos are YouTube, and an
  // iframe pointing anywhere else does not get through.
  allowedIframeHostnames: [
    "www.youtube.com",
    "youtube.com",
    "www.youtube-nocookie.com",
  ],
  // A description is not trusted content, so outbound links do not get to reach
  // back into the page that opened them. A link to our own shop is not outbound.
  transformTags: {
    // A YOUTUBE EMBED BECOMES A PLACEHOLDER (card dc8cabd2): the iframe itself would call YouTube and Google's ad hosts and set
    // five cookies before any consent (measured). A valid embed keeps only its video id, an invalid one stays an iframe with no
    // src, which the filter below drops. Anything not on the YouTube hosts is untouched here and dropped by the host check.
    iframe: (tagName, attribs) => {
      const host = (() => {
        try {
          return new URL(
            attribs.src?.startsWith("//")
              ? `https:${attribs.src}`
              : (attribs.src ?? ""),
          ).hostname
        } catch {
          return ""
        }
      })()
      if (!/(^|\.)youtube(-nocookie)?\.com$/.test(host))
        return { tagName, attribs }
      const azonosito = youtubeAzonosito(attribs.src)
      return azonosito
        ? { tagName: "div", attribs: { "data-yt-embed": azonosito } }
        : { tagName, attribs: {} }
    },
    // A PICTURE IS A FILE, NEVER AN ADDRESS OF THE SHOP ITSELF: the pictures stand on the backend's or the maker's host (measured
    // on the same products), while an address on the shop's own host is one of its pages or calls. Without a src the img goes.
    img: (tagName, attribs) => {
      if (!attribs.src || !onShopHost(attribs.src)) return { tagName, attribs }
      const { src: _own, ...rest } = attribs
      return { tagName, attribs: rest }
    },
    // Our own link carries no `rel` of its own, whatever the source wrote there; a link to a filtered list keeps the
    // shop-wide `nofollow` of filter links (lib/seo/szuro-link.ts). Every other link stays closed as before.
    a: (tagName, attribs) => {
      const href = attribs.href ?? ""
      const { rel: _sourceRel, ...rest } = attribs
      const rel = isOwnShopLink(href)
        ? szuroLinkRel(href)
        : "noopener noreferrer nofollow"
      return { tagName, attribs: rel ? { ...rest, rel } : rest }
    },
    // ONE h1 PER PAGE (card 4ea3d5cf): the product page's own title is the h1, so a description heading moves one
    // level down, all of them, so their order stays (h1 -> h2 ... h5 -> h6). A source h6 stays an h6.
    h1: "h2",
    h2: "h3",
    h3: "h4",
    h4: "h5",
    h5: "h6",
  },
  // Stripping a disallowed src leaves the element behind, and an <iframe> or an
  // <img> with no src is an empty box on the page rather than nothing. Measured
  // on a synthetic foreign-host iframe: without this the output kept
  // `<iframe></iframe>`. A link keeps its text, because there the text is the
  // content; for these two the src IS the content.
  // `frame.tag` is the tag AS WRITTEN: a YouTube iframe rewritten to the placeholder div is still "iframe" here, and it has no
  // `src` by design, so it is told apart by the marker (an invalid embed keeps no marker and goes).
  exclusiveFilter: (frame) =>
    ((frame.tag === "iframe" || frame.tag === "img") &&
      !frame.attribs.src &&
      !frame.attribs["data-yt-embed"]) ||
    (frame.tag === "tr" && isLegalWarningRow(frame.text)),
}

/**
 * Returns the description as markup safe to insert, or null when there is
 * nothing to show.
 *
 * The null case matters: a description can be markup with no text in it (the
 * export holds records whose entire content is `<p></p> <p></p>`), and the page
 * should render nothing rather than an empty block.
 */
export function sanitizeDescription(
  description: string | null | undefined,
): string | null {
  if (!description) {
    return null
  }

  const clean = helyorzokraCsereli(sanitizeHtml(description, OPTIONS)).trim()

  if (!clean) {
    return null
  }

  // Tags with no text and no media left behind are not worth a block on the page.
  const hasText =
    clean
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/g, " ")
      .trim().length > 0
  const hasMedia = /<(img|iframe|hr)\b/i.test(clean)

  return hasText || hasMedia ? clean : null
}
