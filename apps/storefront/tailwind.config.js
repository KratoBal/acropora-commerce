// A Figma Foundations tokenek (P1a): minden kulcs `acr` elotagu, lasd a fajlt.
const acr = require("./tailwind-acropora")
const plugin = require("tailwindcss/plugin")

/*
  A BOLT BETUJE AZ EGYETLEN SZOVEG-BETU (kartya 125456f5). Az alap `sans` es a Medusa UI preset szoveg-osztalyai az Intert
  irtak elo, amit a bolt nem tolt be: ami nem kert kulon betut (suti-sav, urlapok, a `txt-*` feliratok), a bongeszo tartalek
  betujevel allt. A preset az osztalyaiba beirja a csaladot, ezert a `theme` atirasa nem eri el oket: minden Intert kero
  osztalyra ugyanazon a retegen, kesobb, a bolt lanca kerul. A kodbetu (`code-*`, Roboto Mono) marad.
*/
const BOLT_BETU = "var(--acr-font-sans)"
const boltBetuAPresetben = () => {
  const intert = []
  require("@medusajs/ui-preset").plugins[0].handler({
    addBase() {},
    addUtilities() {},
    config: () => "class",
    addComponents: (osztalyok) => {
      for (const [valaszto, szabaly] of Object.entries(osztalyok))
        if (String(szabaly.fontFamily).startsWith("Inter"))
          intert.push(valaszto)
    },
  })
  return Object.fromEntries(
    intert.map((valaszto) => [valaszto, { fontFamily: BOLT_BETU }]),
  )
}

module.exports = {
  darkMode: "class",
  presets: [require("@medusajs/ui-preset")],
  content: [
    "./src/app/**/*.{js,ts,jsx,tsx}",
    "./src/pages/**/*.{js,ts,jsx,tsx}",
    "./src/components/**/*.{js,ts,jsx,tsx}",
    "./src/modules/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      transitionProperty: {
        width: "width margin",
        height: "height",
        bg: "background-color",
        display: "display opacity",
        visibility: "visibility",
        padding: "padding-top padding-right padding-bottom padding-left",
      },
      colors: {
        ...acr.colors,
        // A MEGJELENES SZINEI (Picasso, 2026-12-14; `styles/megjelenes-tokenek.css`): a narancs (`accent`) EGY dolgot jelent, az oldal fo muveletet
        tk: {
          navy: "var(--navy)",
          "navy-2": "var(--navy-2)",
          ink: "var(--ink)",
          muted: "var(--muted)",
          line: "var(--line)",
          bg: "var(--bg)",
          surface: "var(--surface)",
          accent: "var(--accent)",
          "accent-hover": "var(--accent-hover)",
          "accent-press": "var(--accent-press)",
          danger: "var(--danger)",
          ok: "var(--ok)",
          "ok-bg": "var(--ok-bg)",
          "warn-bg": "var(--warn-bg)",
          "warn-ink": "var(--warn-ink)",
          focus: "var(--focus)",
          field: "var(--field-border)",
          "field-hover": "var(--field-border-hover)",
          count: "var(--count-bg)",
        },
        // THE A v2 PALETTE (the A mockup `A.css`): one name per colour, used by every A v2 component instead of a raw hex
        a2: {
          ink: "#1b2733",
          "ink-strong": "#16212b",
          line: "#dfe5ea",
          slate: "#6b7885",
          // small grey text on the pale blue box: the slate above measures 4,19:1 there, this 5,23:1
          "slate-dark": "#5c6975",
          navy: "#0f2a44",
          ocean: "#17426a",
          orange: "#e8672a",
          // TEXT only (the home page's links): 4,96:1 on the page's ground, 5,47:1 on white; the buttons use `orange`
          "orange-dark": "#b04a18",
          green: "#1f8a4c",
        },
        grey: {
          0: "#FFFFFF",
          5: "#F9FAFB",
          10: "#F3F4F6",
          20: "#E5E7EB",
          30: "#D1D5DB",
          40: "#9CA3AF",
          50: "#6B7280",
          60: "#4B5563",
          70: "#374151",
          80: "#1F2937",
          90: "#111827",
        },
      },
      borderRadius: {
        ...acr.borderRadius,
        none: "0px",
        soft: "2px",
        base: "4px",
        rounded: "8px",
        large: "16px",
        circle: "9999px",
      },
      spacing: acr.spacing,
      boxShadow: acr.boxShadow,
      maxWidth: {
        "8xl": "100rem",
      },
      screens: {
        "2xsmall": "320px",
        xsmall: "512px",
        small: "1024px",
        medium: "1280px",
        large: "1440px",
        xlarge: "1680px",
        "2xlarge": "1920px",
      },
      fontSize: {
        ...acr.fontSize,
        "3xl": "2rem",
        /*
          A TIPOGRAFIAI SZEREPEK (Picasso, 2026-12-14; exchange/commerce/megjelenes-2026-12-14-picasso/SPEC.md): a Tailwind-kod az ove, valtozatlanul. Az ertekek a
          `styles/megjelenes-tokenek.css` valtozoibol jonnek, igy a telefon-meret kulon osztaly nelkul (media query a tokenfajlban) valtozik. EGY SZEREPHEZ EGY
          MERET, SULY, SORMAGASSAG A KIRAKATON; a talpas cimbetu nem szerep. A komponens nem ir sajat `text-[..px]` meretet.
        */
        display: [
          "var(--fs-display)",
          {
            lineHeight: "var(--lh-display)",
            letterSpacing: "var(--ls-display)",
            fontWeight: "700",
          },
        ],
        h1: [
          "var(--fs-h1)",
          {
            lineHeight: "var(--lh-h1)",
            letterSpacing: "var(--ls-h1)",
            fontWeight: "700",
          },
        ],
        h2: [
          "var(--fs-h2)",
          {
            lineHeight: "var(--lh-h2)",
            letterSpacing: "var(--ls-h2)",
            fontWeight: "700",
          },
        ],
        h3: ["var(--fs-h3)", { lineHeight: "var(--lh-h3)", fontWeight: "600" }],
        body: ["var(--fs-body)", { lineHeight: "var(--lh-body)" }],
        small: [
          "var(--fs-small)",
          { lineHeight: "var(--lh-small)", fontWeight: "500" },
        ],
        label: [
          "var(--fs-label)",
          {
            lineHeight: "var(--lh-label)",
            letterSpacing: "var(--ls-label)",
            fontWeight: "600",
          },
        ],
        nav: [
          "var(--fs-nav)",
          { lineHeight: "var(--lh-nav)", fontWeight: "600" },
        ],
        button: [
          "var(--fs-button)",
          {
            lineHeight: "1",
            letterSpacing: "var(--ls-button)",
            fontWeight: "700",
          },
        ],
        "button-sm": [
          "var(--fs-button-sm)",
          { lineHeight: "1", fontWeight: "650" },
        ],
        "price-card": [
          "var(--fs-price-card)",
          {
            lineHeight: "1.2",
            letterSpacing: "var(--ls-price)",
            fontWeight: "600",
          },
        ],
        "price-pdp": [
          "var(--fs-price-pdp)",
          {
            lineHeight: "1.1",
            letterSpacing: "var(--ls-price)",
            fontWeight: "600",
          },
        ],
        "price-total": [
          "var(--fs-price-total)",
          {
            lineHeight: "1.1",
            letterSpacing: "var(--ls-price)",
            fontWeight: "600",
          },
        ],
      },
      backgroundColor: acr.backgroundColor,
      textColor: {
        ...acr.textColor,
        /*
          A TERV SZOVEG-TOKENJE UTILITY-KENT -- ES AZERT ITT, MERT EGY
          LEBEGTETETT ALLAPOTOT NEM LEHET BEAGYAZOTT `style`-ban leirni.

          A repo idiomaja: a tokenek beagyazott `style`-ban allnak, a Tailwind
          osztalyok az elrendezest viszik. Ez az idioma egy `:hover` allapotra
          nem mukodik, mert a beagyazott stilus allapotot nem ismer.

          Ugyanaz a megoldas, mint a `kiemelt` betunel: a token EGY nevet kap
          itt, es a lanc maga valtozatlan. Nem uj ertek, csak masodik ut
          ugyanahhoz.
        */
        "terv-szoveg": "var(--terv-szoveg)",
        /*
          A REZ TINTA UGYANEZERT: a lablec kategoria-linkjei lebegtetesre erre
          valtanak (lablec-spec, 2026-09-08), es egy `:hover` allapot itt sem
          irhato le beagyazott stilusban. Nem uj ertek -- a
          `--terv-kiemel-tinta` mar hasznalatban van, csak eddig nem kellett
          allapothoz kotni.
        */
        "terv-kiemel-tinta": "var(--terv-kiemel-tinta)",
      },
      fontFamily: {
        // Picasso: ket csalad, fix szereppel. `text`: minden szoveg (Hanken Grotesk); `num`: CSAK ar, szamlalo, osszeg (Space Grotesk)
        text: ["var(--font-text)"],
        num: ["var(--font-num)"],
        /*
          A KIEMELT (SZERIF) BETU UTILITY-KENT.

          === AMIERT LETREJOTT, ES AMIERT AZ AZ INDOK MA MAR NEM ALL ===

          Eredetileg azert kellett, mert a betu-valasztas SZELESSEG-FUGGONEK
          latszott: a terv 3a lapjan a mobil nezet orokolt betut mutatott, az
          asztali Newsreadert, es egy beagyazott `style` nem tud toresponthoz
          kotodni.

          PICASSO EZT CAFOLTA (2026-09-08, a #250-ben atvezetve): a tervben van
          egy MASODIK 390 pixeles keret is (az "Ures kosar" allapote), es abban
          szerif fut ugyanabban a szerepben. Nem a hasab szelessege az ok, tehat
          a jeloles feltetel nelkul all, es a `small:` elotag mindket helyrol
          kikerult.

          === ES MEGIS EZ MARAD AZ EGYETLEN UT, MAS INDOKKAL ===

          Nem a torespont miatt, hanem mert KET MECHANIZMUS volt ugyanarra: ez
          az osztaly es a beagyazott `style`. Egy meres, ami a szerif-koteseket
          keresi, csak az egyiket latja -- 2026-09-08-an pontosan igy szamoltam
          alul (ket kotest talaltam, harom volt). Az utolso beagyazott alak az
          `empty-cart-message`-ben allt, es ugyanabban a korben atkerult ide.

          A lanc maga valtozatlan; ez nem uj ertek.
        */
        ...acr.fontFamily,
        kiemelt: ["var(--terv-betu-kiemelt-lanc)"],
        sans: [BOLT_BETU],
      },
      keyframes: {
        /* a kezdolap logosavja: a lista ket azonos fele, a fele-szelessegnel
           ugrik vissza, tehat a varrat nem latszik */
        "marka-sav": {
          "0%": { transform: "translateX(0)" },
          "100%": { transform: "translateX(-50%)" },
        },
        ring: {
          "0%": { transform: "rotate(0deg)" },
          "100%": { transform: "rotate(360deg)" },
        },
        "fade-in-right": {
          "0%": {
            opacity: "0",
            transform: "translateX(10px)",
          },
          "100%": {
            opacity: "1",
            transform: "translateX(0)",
          },
        },
        "fade-in-top": {
          "0%": {
            opacity: "0",
            transform: "translateY(-10px)",
          },
          "100%": {
            opacity: "1",
            transform: "translateY(0)",
          },
        },
        "fade-out-top": {
          "0%": {
            height: "100%",
          },
          "99%": {
            height: "0",
          },
          "100%": {
            visibility: "hidden",
          },
        },
        "accordion-slide-up": {
          "0%": {
            height: "var(--radix-accordion-content-height)",
            opacity: "1",
          },
          "100%": {
            height: "0",
            opacity: "0",
          },
        },
        "accordion-slide-down": {
          "0%": {
            "min-height": "0",
            "max-height": "0",
            opacity: "0",
          },
          "100%": {
            "min-height": "var(--radix-accordion-content-height)",
            "max-height": "none",
            opacity: "1",
          },
        },
        enter: {
          "0%": { transform: "scale(0.9)", opacity: 0 },
          "100%": { transform: "scale(1)", opacity: 1 },
        },
        leave: {
          "0%": { transform: "scale(1)", opacity: 1 },
          "100%": { transform: "scale(0.9)", opacity: 0 },
        },
        "slide-in": {
          "0%": { transform: "translateY(-100%)" },
          "100%": { transform: "translateY(0)" },
        },
      },
      animation: {
        "marka-sav": "marka-sav 60s linear infinite",
        ring: "ring 2.2s cubic-bezier(0.5, 0, 0.5, 1) infinite",
        "fade-in-right":
          "fade-in-right 0.3s cubic-bezier(0.5, 0, 0.5, 1) forwards",
        "fade-in-top": "fade-in-top 0.2s cubic-bezier(0.5, 0, 0.5, 1) forwards",
        "fade-out-top":
          "fade-out-top 0.2s cubic-bezier(0.5, 0, 0.5, 1) forwards",
        "accordion-open":
          "accordion-slide-down 300ms cubic-bezier(0.87, 0, 0.13, 1) forwards",
        "accordion-close":
          "accordion-slide-up 300ms cubic-bezier(0.87, 0, 0.13, 1) forwards",
        enter: "enter 200ms ease-out",
        "slide-in": "slide-in 1.2s cubic-bezier(.41,.73,.51,1.02)",
        leave: "leave 150ms ease-in forwards",
      },
    },
  },
  plugins: [
    require("tailwindcss-radix")(),
    plugin(({ addComponents }) => addComponents(boltBetuAPresetben())),
  ],
}
