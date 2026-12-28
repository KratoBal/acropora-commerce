import type { TorzskartyaAllapot } from "@lib/data/torzskartya"
import type { Translate } from "@lib/i18n/dictionary"
import type { TelefonPlatform } from "@lib/util/telefon-platform"

/** A kartya szakasz a Profil oldalon (card cbbf69e9): a vevo a telefonjara teheti a torzskartyajat. Az allapotot es a platformot a hivo adja (a teszt egyszeru), az oldal `TorzskartyaSzakasz`-t hasznalja. */
export function Torzskartya({
  allapot,
  platform,
  t,
  googleJelveny = null,
}: {
  allapot: TorzskartyaAllapot
  platform: TelefonPlatform
  /** a vevoi forditas (a felulirasokkal): a szerver-oldali szakasz `vevoiForditas`-t ad */
  t: Translate
  /** A Google HIVATALOS, lokalizalt "Add to Google Wallet" jelvenye (a Google elofirasa: jelveny, nem sajat gomb); `null`: nincs ilyen az adott nyelven, marad a szoveges gomb. */
  googleJelveny?: { src: string; szelesseg: number; magassag: number } | null
}) {
  // iPhone: az Apple; Android: a Google; mas (asztal, tablet): mindketto, a "telefonon kell" mondattal
  const gombok =
    allapot.status === "card"
      ? [
          ...(platform !== "android" && allapot.apple
            ? [
                {
                  href: allapot.apple,
                  szoveg: t("account.loyaltyWallet.appleButton"),
                  id: "apple",
                },
              ]
            : []),
          ...(platform !== "ios" && allapot.google
            ? [
                {
                  href: allapot.google,
                  szoveg: t("account.loyaltyWallet.googleButton"),
                  id: "google",
                },
              ]
            : []),
        ]
      : []
  const uzenet =
    allapot.status === "none"
      ? t("account.loyaltyWallet.noCard")
      : allapot.status === "unavailable" || gombok.length === 0
        ? t("account.loyaltyWallet.unavailable")
        : null

  return (
    <section
      className="fiok-kartya mt-3 flex max-w-[842px] flex-col gap-3 border border-acr-line bg-acr-white p-4 font-acr-sans small:mt-0 small:p-5"
      aria-labelledby="torzskartya-cim"
      data-testid="torzskartya-szakasz"
    >
      <h2
        id="torzskartya-cim"
        className="text-[20px] font-bold leading-[28px] text-acr-ink small:text-[22px] small:leading-[30px]"
      >
        {t("account.loyaltyWallet.title")}
      </h2>
      {uzenet ? (
        <p
          className="text-[14px] leading-[20px] text-[color:var(--muted)]"
          data-testid="torzskartya-uzenet"
        >
          {uzenet}
        </p>
      ) : (
        <>
          <p className="text-[14px] leading-[20px] text-[color:var(--muted)]">
            {/* egy gombos nezeten (iPhone, Android) nincs "melyik a megfelelo": a mondat a gombra mutat */}
            {gombok.length === 1
              ? t("account.loyaltyWallet.descriptionSingle")
              : t("account.loyaltyWallet.description")}
          </p>
          {/* a ket jelveny kozott legalabb 16 px (picasso 76812; az Apple a jelveny magassaganak 0,1-szeresét kéri, 55 px-nel ez 5,5 px) */}
          <div className="flex flex-wrap gap-4">
            {gombok.map((g) =>
              g.id === "google" && googleJelveny ? (
                <a
                  key={g.id}
                  href={g.href}
                  rel="noopener"
                  className="inline-flex min-h-[44px] items-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                  data-testid="torzskartya-google"
                >
                  {/* a Google sajat jelvenye, valtoztatas nelkul (SVG, 55 px magas: a kattinthato terulet legalabb 44) */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={googleJelveny.src}
                    width={googleJelveny.szelesseg}
                    height={googleJelveny.magassag}
                    alt={g.szoveg}
                  />
                </a>
              ) : (
                <a
                  key={g.id}
                  href={g.href}
                  rel="noopener"
                  className="fiok-sarok inline-flex min-h-[44px] items-center border border-acr-ink bg-acr-ink px-4 text-[14px] font-semibold text-acr-white hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                  data-testid={`torzskartya-${g.id}`}
                >
                  {g.szoveg}
                </a>
              ),
            )}
          </div>
          {platform === "mas" ? (
            <p
              className="text-[13px] leading-[18px] text-[color:var(--muted)]"
              data-testid="torzskartya-telefonon"
            >
              {t("account.loyaltyWallet.opensOnPhone")}
            </p>
          ) : null}
        </>
      )}
    </section>
  )
}
