import type { BlogImageInput, BlogImagesRequest } from "./mapping"

/**
 * THE OLD BLOG'S IMAGE LIST, AS DATA BESIDE THE SCRIPT (acrobot 66759): the stage container starts a one-off command only through a Coolify
 * scheduled task, whose command field takes about 255 characters, so the 6604-character base64 request does not fit. The command names a
 * request instead: `npx medusa exec ./src/scripts/blog-images/run.js @proba` (or `@eles`).
 *
 * A TS module, not a JSON file: `medusa build` compiles `src/` to `.medusa/server/src`, and a module is sure to be there.
 * The list is murena's extractor output (agents/murena/atadas/blog-atkoltozes/kinyeres/_kep-lista.json, 2026-12-05 19:16): the 36 distinct
 * images of the 22 articles, Rolunk and Cegtortenet, every one on shop.acropora.hu; `page` is the first page that uses it. Public addresses
 * of the old shop only, no secret.
 */
export const BLOG_IMAGE_LIST: BlogImageInput[] = [
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/banneracro.png", page: "cegtortenet" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/tempImageLQitHm.gif", page: "cegtortenet" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/tempImageQ1IZMu.gif", page: "cegtortenet" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/tempImageikLgc3.gif", page: "cegtortenet" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/Capasulifent.png", page: "cegtortenet" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/latvany.png", page: "cegtortenet" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/shutterstock_122792458.jpg", page: "mi-is-az-a-refugium" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/cypastrea.jpeg", page: "cyphastrea-korall" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/89436832_3056855171043200_6128185777475026944_n-forced_bg300-forced_bg300-2.jpg", page: "cyphastrea-korall" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/ebedido.jpeg", page: "cyphastrea-korall" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/cypa.jpeg", page: "cyphastrea-korall" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/778565337_1594383349367921_3522990264503115690_n.jpg", page: "feny-es-korallok-kapcsolata" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/goni2.jpeg", page: "goniopora-egy-felreertett-szepseg-bemutatasa" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/goni1koz.jpeg", page: "goniopora-egy-felreertett-szepseg-bemutatasa" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/goni3.jpeg", page: "goniopora-egy-felreertett-szepseg-bemutatasa" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/gonikoz.jpeg", page: "goniopora-egy-felreertett-szepseg-bemutatasa" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/icpkep.png", page: "mi-is-az-az-icp-teszt" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/Sps.png", page: "mi-is-az-a-korallpolip" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/801101904_1613402500799339_134163875535038551_n.jpg", page: "nano-vagy-nem-nano-ez-itt-a-kerdes" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/hogy-tartod-szinten-a-nyomelemszintedet-az-elparolgott-vizet-potlom-sos-vizzel-112610-1.jpg", page: "vizcsere-de-hogyan-csinaljam" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/tempImageOGN4JP.gif", page: "vezethet-az-evszakvaltozas-algasodashoz-van-egy-elmeletunk" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/481240498_1142123384593922_7493937552654903860_n.jpg", page: "lagykorallok-az-akvariumban" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/481241467_1153981220074805_5731538790436498056_n.jpg", page: "anemonak-avagy-a-tengeri-rozsak" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/480740992_1147364757403118_4062286900956256054_n.jpg", page: "doktorhalak-ismerteto-1-resz" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/gemma.jpg", page: "doktorhalak-ismerteto-2-resz" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/IMG_5562.jpg", page: "dolabella-auricularia-tengeri-nyul" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/IMG_5552.jpg", page: "dolabella-auricularia-tengeri-nyul" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/IMG_5567.jpg", page: "dolabella-auricularia-tengeri-nyul" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/kalapacs.jpg", page: "torch-korallok" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/487505857_1169314345208159_1879416851678507449_n.jpg", page: "alpheus-bellulus-es-cryptocentrus-cinctus-pisztolyrak-es-geb-parosa" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/etetes.jpg", page: "korallok-celzott-etetese-miert-hogyan-mivel" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/490098189_1177494171056843_8211987166000301338_n.jpg", page: "melyik-korallfajta-mennyire-szereti-igenyli-az-etetest-mit-kell-tudni-roluk" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/IMG_1440.jpeg", page: "top-5-korallfajta-kezdoknek" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/aramlas.png", page: "aramlas-a-csendes-parameter" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/810023016_1619145983558324_1056221475462750099_n.jpg", page: "vizcsere-vs-balling-modszer" },
  { legacy_src: "https://shop.acropora.hu/shop_ordered/47679/pic/798341546_1611721077634148_8090466681256694100_n.jpg", page: "vizcsere-de-megis-hogyan" },
]

export const NAMED_REQUESTS: Record<string, BlogImagesRequest> = {
  // downloads and checks every image, stores nothing
  proba: { allowedHosts: ["shop.acropora.hu"], images: BLOG_IMAGE_LIST },
  // stores one public file per content
  eles: { allowedHosts: ["shop.acropora.hu"], images: BLOG_IMAGE_LIST, apply: true },
}
