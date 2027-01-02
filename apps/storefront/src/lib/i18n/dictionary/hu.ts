import { CEG, CEG_NYITVA } from "@lib/ceg"
import { STORE_DESCRIPTION } from "@lib/store"

/**
 * THE HUNGARIAN DICTIONARY: the SOURCE of the keys. `en.ts` has the same shape, and a missing English key is a type error.
 *
 * One group per page or part. A text with a number or a name in it carries `{placeholders}`, filled by `t(key, { name: value })`.
 * Words that are not text for a person (a `data-testid`, a class, a handle) do not belong here.
 */
export const hu = {
  // A MARKAOLDAL SABLON SZOVEGEI (card 15b5ad54): a Picasso-mockup szovegei, Korall atneztei (acrobot 74194); az eyebrow a sablon neve (Balazs), nem allit hivatalos kepviseletet
  brandPage: {
    eyebrow: "Márkabolt",
    cta: "Nézd meg a termékeket",
    factsLabel: "A márkáról",
    aboutTitle: "Ismerd meg a márkát",
    tilesTitle: "Termékek kategóriák szerint",
    productsTitle: "Termékek",
    askTitle: "Nem tudod, melyik való neked?",
    askText: "Kérdezz tőlünk: segítünk kiválasztani, mi való a medencédhez.",
    askButton: "Kérdezz tőlünk",
  },
  category: {
    breadcrumbLabel: "Morzsamenü",
    subcategories: "Alkategóriák",
    all: "Összes",
    productCount: "{count} termék",
    productCountOne: "{count} termék",
    filter: "Szűrés",
    filterToggle: "Szűrők",
    clearFilter: "Törlés",
    searchLabel: "Keresés termék vagy márka alapján",
    searchPlaceholder: "Keresés termék vagy márka alapján…",
    searchPlaceholderShort: "Termék vagy márka",
    categoryHeading: "Kategória",
    brandHeading: "Márka",
    moreBrands: "További {count} márka",
    husbandryDifficulty: "Tartási nehézség",
    husbandryTank: "Minimális medence",
    husbandryUnchecked:
      "{count} állat tartási adata még ellenőrzés alatt, ezért a szűrő nem tudja besorolni őket.",
    husbandryUncheckedOne:
      "1 állat tartási adata még ellenőrzés alatt, ezért a szűrő nem tudja besorolni.",
    husbandryShowAll: "Mind mutatása szűrő nélkül",
    husbandryTooMany:
      "Ennek a tartási szűrésnek ebben a kategóriában túl sok állat felel meg, ezért most nem szűrtünk. Válassz alkategóriát.",
    husbandryUnavailable:
      "A tartási szűrő most nem érhető el, ezért a lista szűrés nélkül látszik.",
    activeFilters: "Aktív szűrők:",
    removeBrandFilter: "{name} szűrő levétele",
    unknownBrand: "Ismeretlen márka",
    brandFallback: "Márka",
    products: "Termékek",
    empty: "Ebben a kategóriában még nincs megjeleníthető termék.",
    emptyList: "Még nincs megjeleníthető termék.",
    allProducts: "Minden termék",
    brands: "Márkák",
    emptyBrand: "Ennél a márkánál még nincs megjeleníthető termék.",
    emptySelection: "Ebben a válogatásban most nincs termék.",
    position: "{from} / {count} termék",
    positionOne: "{from} / {count} termék",
    loadMore: "További termékek betöltése",
    details: "Részletek",
    pickupEyebrow: "ÉLŐ ÁLLAT",
    pickupTitle: "Személyes átvétel",
    pickupText: "Élő állatot csak személyesen, üzletünkben adunk át neked.",
    sold: "Nem elérhető",
    piecesLeft: "{count} db",
    uniquePiece: "1 db · Egyedi példány",
    findSimilar: "Hasonlót keresek",
  },
  brandIndex: {
    breadcrumbLabel: "Morzsamenü",
    crumb: "Márkák",
    title: "Forgalmazott márkák",
    count: "{count} márka",
    lettersLabel: "Ugrás betűre",
    empty: "Jelenleg nincs megjeleníthető márka.",
    metaDescription:
      "Az Acropora által forgalmazott márkák: tengeri akvarisztikai termékek gyártói egy helyen.",
  },
  categoryIndex: {
    breadcrumbLabel: "Morzsamenü",
    crumb: "Kategóriák",
    title: "Összes kategória",
    empty: "Jelenleg nincs megjeleníthető kategória.",
    loadError:
      "A kategóriák most nem töltődtek be, próbáld újra egy perc múlva.",
    metaDescription:
      "Az Acropora összes kategóriája egy helyen: élőállat, technika, vegyszer és fogyóanyag a tengeri akváriumhoz.",
  },
  sort: {
    title: "Rendezés",
    newest: "Legújabbak",
    relevance: "Találati sorrend",
    priceAsc: "Ár szerint növekvő",
    priceDesc: "Ár szerint csökkenő",
  },
  search: {
    eyebrow: "Keresés",
    resultsTitle: "Találatok",
    searchLabel: "Keresés",
    countFor: "{count} találat erre: „{query}”",
    countForOne: "{count} találat erre: „{query}”",
    onlyPartial:
      "Nincs teljes találat erre: „{query}”. {count} részleges találat.",
    onlyPartialOne:
      "Nincs teljes találat erre: „{query}”. {count} részleges találat.",
    alsoPartial: ", és {count} részleges találat.",
    alsoPartialOne: ", és {count} részleges találat.",
    partialTitle: "Részleges találatok",
    partialNote: "Ezekre a keresett szavak közül nem mindegyik illik.",
    partialPriceSort:
      "Ár szerinti rendezésnél csak a teljes találatok látszanak. A részleges találatok ({count}) a relevancia szerinti sorrendben nézhetők meg.",
    truncated:
      "Több mint {count} termék illik erre a keresésre, itt a {count} legújabb látszik. Pontosítsd a keresést, ha nem találod, amit keresel.",
    truncatedPriceSort:
      "Az ár szerinti sorrend is csak erre a {count} legújabb találatra érvényes: egy régebbi, olcsóbb termék kimaradhat belőle.",
    rootsLabel: "Találatok kategóriánként",
    all: "Összes",
    filtersButton: "Szűrők",
    filters: "Szűrés",
    clear: "Törlés",
    brand: "Márka",
    noBrandData: "Ezekhez a találatokhoz nincs márkaadat.",
    groupAll: "Minden találat",
    resultCount: "{count} találat",
    resultCountOne: "{count} találat",
    resultsLabel: "Találatok",
    filteredEmpty: "A szűrőkkel együtt nincs találat.",
    position: "{from} / {count} találat",
    positionOne: "{from} / {count} találat",
    more: "További találatok",
    noResultsTitle: "Nincs találat",
    unavailableTitle: "A keresés most nem érhető el",
    unavailableHeading: "Átmeneti hiba",
    unavailableAdvice:
      "A keresőnk most nem válaszolt. Próbáld újra néhány másodperc múlva, vagy böngéssz a kategóriák között.",
    noResultsHeading: "Nem találtunk ilyet",
    noResultsAdvice:
      "Próbáld rövidebb kifejezéssel, márkanévvel, cikkszámmal, magyar vagy tudományos névvel.",
    tipsLabel: "Keresési tippek",
    help: "Segítség a kereséshez",
    categories: "Kategóriák",
    category: "Kategória",
    productCount: "{count} termék",
  },
  stock: {
    outOfStock: "Nincs raktáron",
    inStock: "Raktáron",
    inStockCount: "Raktáron – {count} db",
    orderable: "Rendelhető",
    notOrderable: "Jelenleg nem rendelhető",
  },
  meta: {
    storeDescription: STORE_DESCRIPTION,
    // the home page's title in search results and shares (Balazs 2026-12-28 21:28 UTC)
    homeTitle: "Acropora: tengeri akvarisztikai webáruház",
    categoryDescription:
      "A(z) {name} kategória termékei az {store} webáruházban.",
    brandDescription: "A(z) {name} márka termékei az {store} webáruházban.",
    productDescription: "{title}: rendelés az {store} webáruházban.",
    selectionDescription: "{title}: válogatás az {store} webáruházban.",
    searchTitle: "Keresés: {query}",
    pickupOnly: "Csak személyes átvétel.",
    unavailableTitlePrefix: "Nem elérhető: ",
    searchDescription: "Találatok erre: „{query}” az {store} webáruházban.",
    allProductsTitle: "Összes termék",
    allProductsDescription:
      "Az {store} webáruház teljes kínálata: tengeri akvarisztikai termékek, korallok, szűrők, szivattyúk, világítás és vízkezelő szerek egy helyen.",
    pageSuffix: "{page}. oldal",
  },
  cart: {
    add: "Kosárba",
    adding: "Kosárba teszem…",
    added: "Kosárba került",
    failed: "Nem sikerült, próbáld újra",
    addAria: "{name} kosárba",
  },
  notFound: {
    title: "Nincs ilyen oldal",
    text: "A keresett oldal nem található.",
    cartText:
      "A keresett kosár nem található. Töröld a böngésző sütijeit, és próbáld újra.",
    back: "Vissza a főoldalra",
    search: "Keresés a boltban",
    searchButton: "Keresés",
  },
  /**
   * A NYILVÁNOS LAPOK HIBAOLDALA (`(main)/error.tsx`). NEM szerkeszthető vevői szöveg (az `errorPage` nincs a katalógus csoportjai között),
   * csak fordítás: a hiba pillanatában a bolt nem biztos, hogy el tudja érni a szerkesztett szövegeket. A `global-error.tsx` nem használja:
   * az a gyökér elrendezés helyett rajzol, ott nincs nyelvi környezet.
   */
  errorPage: {
    title: "Hiba történt",
    text: "Az oldal betöltése közben hiba történt.",
    retry: "Próbáld újra",
    staleTitle: "A webshop közben frissült",
    staleText:
      "Az oldal egy korábbi változata volt megnyitva, ezért az utolsó lépés nem sikerült. Töltsd újra az oldalt, és ha kell, add meg újra az adatokat.",
    reload: "Oldal újratöltése",
    home: "Vissza a főoldalra",
    products: "Termékek",
  },
  /** A nem kapható (kifutott) termék lapja (V4.2), korall szövegei (v-feluleti-szovegek.md). */
  discontinued: {
    title: "Ez a termék már nem kapható",
    intro: "{name} már nem szerepel a kínálatunkban.",
    replacementsTitle: "Ezeket találtuk helyette",
    similarTitle: "Hasonló termékek ugyanabból a kategóriából",
    similarFromCategory: "Hasonló termékek ebből a kategóriából: {name}",
    askUs: "Kérdezz tőlünk: segítünk hasonlót találni.",
    none: "Most nem találunk közvetlen helyettesítőt. Nézz körül a kategóriában, vagy keress rá a termékre.",
    backToCategory: "Vissza a kategóriához: {name}",
    search: "Keresés a boltban",
    metaTitlePrefix: "Már nem kapható: ",
    metaDescription:
      "Ez a termék már nem kapható. Mutatjuk a legközelebbi helyettesítőket ugyanabból a kategóriából.",
  },
  header: {
    account: "Fiókom",
    mainMenu: "Fő menü",
    mobile: {
      openMenu: "Menü megnyitása",
      closeMenu: "Menü bezárása",
      search: "Keresés",
      account: "Fiók",
    },
    cart: {
      label: "Kosár",
      aria: "Kosár · {count}",
    },
    freeShipStrip: "Ingyenes szállítás {from}-tól ({carrier})",
  },
  nav: {
    knowledge: "Tudástár",
    services: "Szolgáltatások",
    myAquariums: "Akváriumaim",
  },
  arrivingAnimals: {
    title: "Érkező állatok",
    intro:
      "Az úton lévő élő állataink és a várható érkezésük napja. Az érkezés napja változhat.",
    empty: "Most nincs úton lévő állat, amit itt meg tudnánk mutatni.",
    kind: { FISH: "Halak", INVERTEBRATE: "Gerinctelenek", CORAL: "Korallok" },
    viewProduct: "Megnézem a termék oldalát",
    notify: "Értesíts, ha megérkezik",
  },
  hamarosan: {
    eyebrow: "Hamarosan",
    text: "Ez az oldal még készül.",
    back: "Vissza a főoldalra",
    expert: "Kérdezz a szakértőnktől",
  },
  cartMenu: {
    title: "Kosár",
    quantity: "Mennyiség: {count}",
    remove: "Eltávolítás",
    subtotal: "Részösszeg",
    subtotalNote: "(adók nélkül)",
    goToCart: "Ugrás a kosárhoz",
    empty: "A kosarad üres.",
    allProducts: "Ugrás az összes termékhez",
    discover: "Termékek felfedezése",
  },
  account: {
    auth: {
      eyebrow: "Fiók",
      login: {
        title: "Belépés",
        description: "Lépj be a rendeléseidhez, címeidhez és számláidhoz.",
        mobileDescription: "Lépj be a rendeléseidhez és számláidhoz.",
        email: "E-mail",
        emailTitle: "Adj meg érvényes e-mail-címet.",
        password: "Jelszó",
        submit: "Belépés",
        noAccount: "Nincs még fiókod?",
        toRegister: "Regisztráció",
        forgot: "Elfelejtett jelszó?",
      },
      forgot: {
        title: "Elfelejtett jelszó",
        description:
          "Add meg az e-mail-címedet. Ha van fiókod ezzel a címmel, levélben küldünk egy linket, amin új jelszót állíthatsz be.",
        mobileDescription:
          "Add meg az e-mail-címedet, és levélben küldünk egy linket.",
        email: "E-mail",
        emailTitle: "Adj meg érvényes e-mail-címet.",
        submit: "Link küldése",
        sent: "Megkaptuk a kérésedet. Ha ehhez a címhez tartozik fiók, hamarosan levelet küldünk rá a linkkel. A link rövid ideig érvényes, ezért érdemes hamar megnyitni. Ha pár perc múlva sem érkezik meg, nézd meg a levélszemét mappát is.",
        toLogin: "Vissza a bejelentkezéshez",
      },
      reset: {
        title: "Új jelszó beállítása",
        description:
          "Add meg az új jelszavadat. A link, amelyen idejöttél, egyszer használható.",
        mobileDescription: "Add meg az új jelszavadat.",
        password: "Új jelszó",
        passwordAgain: "Új jelszó újra",
        submit: "Jelszó mentése",
        done: "Az új jelszavad mentve. Most már beléphetsz vele.",
        toLogin: "Belépés",
        noLink:
          "Ez a link nem érvényes. Kérj újat az „Elfelejtett jelszó” oldalon.",
        askNew: "Új link kérése",
      },
      register: {
        title: "Regisztráció",
        description: "Hozd létre az Acropora fiókodat a gyorsabb vásárláshoz.",
        mobileDescription: "Hozd létre az Acropora fiókodat.",
        lastName: "Vezetéknév",
        firstName: "Keresztnév",
        email: "E-mail",
        password: "Jelszó",
        passwordAgain: "Jelszó újra",
        acceptStart: "Elfogadom az",
        termsLink: "ÁSZF-et",
        acceptMiddle: "és az",
        privacyLink: "adatkezelési tájékoztatót",
        submit: "Fiók létrehozása",
        haveAccount: "Már van fiókod?",
        toLogin: "Belépés",
      },
      google: {
        vagy: "vagy",
        loginButton: "Belépés Google-fiókkal",
        registerButton: "Regisztráció Google-fiókkal",
        noAccount:
          "Ezzel a Google-címmel még nincs fiókod. Regisztrálj Google-fiókkal.",
        prefillIntro:
          "Ezzel a Google-címmel még nincs fiókod. Ellenőrizd az adataidat, fogadd el az ÁSZF-et, és kész a regisztráció: nem kell újra a Google-hoz fordulnod.",
        prefillEmail: "E-mail-cím (a Google-fiókodból)",
        prefillSubmit: "Regisztráció befejezése",
        prefillCancel: "Másik módon regisztrálok",
        confirmationSent:
          "Ha megérkezik a megerősítő levél a fiókod e-mail-címére, a benne lévő linkkel összekapcsolhatod a Google-belépést a fiókoddal. Ha nem érkezik meg, nézd meg a levélszemetet, vagy lépj be jelszóval.",
        confirmationUnavailable:
          "A megerősítő levél most nem küldhető el. Lépj be jelszóval, vagy próbáld újra később.",
        confirmTitle: "Google-fiók összekapcsolása",
        confirmQuestion:
          "Összekapcsolod a Google-fiókodat a(z) {email} címhez tartozó fiókkal?",
        confirmQuestionNoAddress:
          "Összekapcsolod a Google-fiókodat a boltbeli fiókoddal?",
        confirmNote:
          "Ha nem te kérted ezt, hagyd ki, vagy zárd be az oldalt: a fiókod változatlan marad.",
        confirmButton: "Igen, összekapcsolom",
        confirmSkip: "Nem, kihagyom",
        linked:
          "Kész: a fiókodhoz kapcsolódott a Google-belépés, mostantól Google-fiókkal is beléphetsz.",
        invalid:
          "A megerősítő link érvénytelen vagy lejárt. Lépj be Google-fiókkal, és új megerősítő levelet kérhetsz.",
        aszfMissing:
          "A Google-fiókkal való regisztrációhoz fogadd el az ÁSZF-et és az adatkezelési tájékoztatót.",
        failed:
          "A Google-belépés most nem sikerült. Próbáld újra, vagy lépj be jelszóval.",
      },
      // the mailed link that confirms the account's address, and the account's band until then
      address: {
        title: "E-mail-cím megerősítése",
        question: "Erősítsd meg, hogy ez az e-mail-cím a tiéd.",
        button: "Megerősítem",
        signIn:
          "Előbb lépj be a fiókodba, utána megerősítheted az e-mail-címed.",
        signInButton: "Belépés",
        done: "Köszönjük, megerősítettük az e-mail-címed. Ha jár neked pont, a fiókodban látod.",
        invalid:
          "Ez a link nem érvényes, lejárt, vagy másik fiókhoz tartozik. A fiókodban új levelet kérhetsz.",
        failed:
          "Most nem sikerült megerősíteni. Próbáld újra egy kicsit később.",
        toAccount: "Ugrás a fiókomhoz",
        band: "Erősítsd meg az e-mail-címed a levelünkben kapott linkkel. Utána írjuk jóvá a pontjaidat. Ha nincs meg a levél, itt kérheted.",
        resend: "Kérem a levelet",
        sent: "Hamarosan megkapod a levelet. Nézd meg a levélszemét mappát is.",
        already: "Az e-mail-címed már meg van erősítve.",
        tooMany: "Ma már több levelet nem tudunk küldeni erre a címre.",
        sendFailed:
          "Most nem sikerült elküldeni a levelet. Próbáld újra egy kicsit később.",
      },
      loginMetaDescription: "Lépj be a(z) {store} fiókodba.",
    },
    menu: {
      eyebrow: "Fiókom",
      navLabel: "Fiók",
      overview: "Áttekintés",
      logout: "Kijelentkezés",
      profile: "Profil",
      orders: "Rendeléseim",
      addresses: "Címek",
      billing: "Számlázási adatok",
      billingShort: "Számlázás",
      settings: "Beállítások",
      ordersDescription: "Aktuális és korábbi rendeléseid egy helyen.",
    },
    orders: {
      empty: "A régi webáruházunkban leadott rendeléseid itt nem látszanak.",
      shop: "Vásárlás",
      previous: "Korábbi rendelések",
      details: "Rendelés részletei",
      itemCount: "{count} tétel",
      itemCountOne: "{count} tétel",
      view: "megtekintés",
      pairLine: "Ugyanabból a vásárlásból: {number}, {kind}",
      pairPickup: "bolti átvétel",
      pairDelivery: "kiszállítás",
      metaTitle: "Rendeléseim",
      metaDescription: "Aktuális és korábbi rendeléseid egy helyen.",
    },
    orderStatus: {
      pending_processing: "Beérkezett",
      confirmed: "Visszaigazolva",
      stocking: "Feldolgozás alatt",
      out_for_delivery: "Úton van",
      ready_for_pickup: "Átvehető",
      closed: "Átvéve",
      closed_unsuccessfully: "Sikertelenül lezárt",
      cancelled: "Lemondva",
    },
    paymentStatus: {
      not_paid: "fizetésre vár",
      awaiting: "fizetésre vár",
      authorized: "összeg zárolva a kártyán",
      partially_authorized: "összeg részben zárolva",
      captured: "kifizetve",
      partially_captured: "részben kifizetve",
      partially_refunded: "részben visszatérítve",
      refunded: "visszatérítve",
      canceled: "fizetés törölve",
      requires_action: "fizetési teendő",
      awaitingRelease: "fizetés az áru megérkezése után",
      onDelivery: "utánvét",
      atStore: "fizetés a boltban, átvételkor",
      advanceReceived: "előleg beérkezett",
      returnedToGiftCard: "az összeget visszaírjuk az ajándékkártyára",
    },
    orderDetails: {
      back: "‹ Rendeléseim",
      eyebrow: "Rendelésem",
      payment: "Fizetés",
      fulfilment: "Teljesítés",
      shipping: "Szállítás",
      giftCard: "Ajándékkártya",
      noShippingMethod: "Szállítási mód nincs megadva",
      shippingAddress: "Szállítási cím: {address}",
      items: "Tételek",
      itemQty: "{count} db",
      summary: "Összesítés",
      billing: "Számlázás",
      question: "Kérdésed van a rendelésről?",
      questionText: "Írj nekünk a rendelési számmal:",
      questionButton: "Kérdés a rendeléssel kapcsolatban",
      mailSubject: "Rendelés {number}",
      sumProducts: "Termékek",
      sumFee: "Díj",
      sumShipping: "Szállítás",
      totalPaid: "Fizetett összeg",
      total: "Végösszeg",
      metaTitle: "Rendelés {number}",
      metaDescription: "A rendelésed részletei.",
    },
    error: {
      invalidCredentials: "Hibás e-mail-cím vagy jelszó.",
      tooManyAttempts: "Túl sok próbálkozás. Próbáld újra pár perc múlva.",
      signInLimit:
        "Túl sok próbálkozás. Később újra beléphetsz. Ha nem emlékszel a jelszavadra, az „Elfelejtett jelszó” oldalon addig is beállíthatsz újat.",
      passwordShort: "A jelszó legalább {min} karakter legyen.",
      emailTaken: "Ezzel az e-mail-címmel már van fiók. Jelentkezz be.",
      generic: "Nem sikerült, próbáld újra. Ha újra előjön, írj nekünk.",
      emailInvalid: "Adj meg érvényes e-mail-címet.",
      importedAccount:
        "Ezzel a címmel már van fiókod a régi webáruházunkból. Lépj be a régi jelszavaddal, vagy kérj új jelszót az „Elfelejtett jelszó” linkkel.",
      importedAccountReset:
        "Ezzel a címmel már van fiókod a régi webáruházunkból. Kérj új jelszót az „Elfelejtett jelszó” oldalon.",
      resetLinkInvalid:
        "Ez a link már nem érvényes (lejárt, vagy már felhasználták). Kérj újat az „Elfelejtett jelszó” oldalon.",
      resetFieldsRequired: "Mindkét jelszómezőt ki kell töltened.",
      aszfRequired:
        "A regisztrációhoz el kell fogadnod az ÁSZF-et és az adatkezelési tájékoztatót.",
      passwordsDiffer: "A két jelszó nem egyezik.",
      namesRequired: "A vezetéknév és a keresztnév kötelező.",
      allFieldsRequired: "Mindhárom mező kitöltése kötelező.",
      newPasswordsDiffer: "A két új jelszó nem egyezik.",
      currentPasswordWrong: "A jelenlegi jelszó nem helyes.",
      billingAddressRequired: "Az irányítószám, a város és az utca kötelező.",
      postcodeFourDigits: "Az irányítószám négy számjegy.",
      companyRequired: "Céges számlához a cégnév kötelező.",
      taxIdFormat: "Az adószámot 12345678-1-23 alakban add meg.",
      taxIdInvalid:
        "Az adószám nem érvényes: az első nyolc számjegy ellenőrző számjegye nem stimmel.",
      addressIdRequired: "A cím azonosítója hiányzik.",
    },
    loyaltyWallet: {
      title: "Törzskártya",
      description:
        "Add hozzá a törzskártyádat a telefonod Walletjéhez, és a boltban a telefonodról mutasd meg a QR-kódját. Kattints a telefonodnak megfelelő gombra. A pontjaidat a bolt és a webshop közösen gyűjti.",
      descriptionSingle:
        "Add hozzá a törzskártyádat a telefonod Walletjéhez, és a boltban a telefonodról mutasd meg a QR-kódját. Kattints a gombra, és a kártya a telefonod Walletjébe kerül. A pontjaidat a bolt és a webshop közösen gyűjti.",
      appleButton: "Hozzáadás az Apple Wallethez",
      googleButton: "Mentés a Google Walletbe",
      opensOnPhone:
        "A gombra a telefonodon kell kattintanod: nyisd meg ezt az oldalt a telefonodon, és ott add hozzá a kártyát.",
      noCard: "Még nincs törzskártyád. A boltban tudsz kérni.",
      unavailable: "A kártya most nem érhető el. Próbáld újra később.",
    },
    profile: {
      lastName: "Vezetéknév",
      firstName: "Keresztnév",
      email: "E-mail",
      emailNote: "Az e-mail-cím itt nem módosítható.",
      phone: "Telefonszám",
      save: "Mentés",
      saved: "Mentve.",
      metaTitle: "Profil",
      metaDescription: "A(z) {store} profilod: név, e-mail-cím, telefonszám.",
    },
    delete: {
      heading: "Fiók törlése",
      intro: "Ha törlöd a fiókodat:",
      keeps:
        "a rendeléseid és a számláid megmaradnak; a számlákat a jogszabály szerint 8 évig meg kell őriznünk;",
      points: "a hűségpontjaid elvesznek;",
      newsletter: "leiratkoztatunk a hírlevélről;",
      signin:
        "a belépésed (jelszó és Google) megszűnik, a mentett címeid törlődnek.",
      final: "A törlés nem vonható vissza.",
      open: "Fiók törlése",
      wordLabel: "A megerősítéshez írd be: TÖRLÉS",
      passwordLabel: "Jelenlegi jelszó",
      passwordHint: "Ha Google-fiókkal lépsz be, hagyd üresen.",
      submit: "Fiók végleges törlése",
      cancel: "Mégse",
      deleted: "A fiókodat töröltük. Köszönjük, hogy nálunk vásároltál.",
      error: {
        word_wrong: "A megerősítéshez írd be pontosan: TÖRLÉS.",
        password_required: "Add meg a jelenlegi jelszavadat.",
        password_wrong: "A jelszó nem jó.",
        too_many_attempts: "Túl sok próbálkozás. Próbáld újra 15 perc múlva.",
        generic: "A törlés nem sikerült. Próbáld újra, vagy írj nekünk.",
      },
    },
    password: {
      heading: "Jelszó módosítása",
      current: "Jelenlegi jelszó",
      next: "Új jelszó",
      nextAgain: "Új jelszó újra",
      save: "Jelszó mentése",
      saved: "A jelszó megváltozott.",
      metaTitle: "Beállítások",
      metaDescription: "A fiók jelszavának módosítása.",
    },
    billing: {
      typeLabel: "Számlázás típusa",
      private: "Magánszemély",
      company: "Cég",
      companyName: "Cégnév",
      taxId: "Adószám",
      companyFilled:
        "A cég adatait az adószám alapján kitöltöttük. Ha valami eltér, javítsd.",
      postalCode: "Irányítószám",
      city: "Város",
      street: "Utca, házszám",
      save: "Mentés",
      saved: "Mentve.",
      metaTitle: "Számlázási adatok",
      metaDescription: "A számlázáshoz használt név, cím és adószám.",
    },
    addresses: {
      heading: "Mentett szállítási címek",
      empty: "Még nincs mentett címed.",
      newAddress: "Új cím",
      addTitle: "Cím hozzáadása",
      editTitle: "Cím szerkesztése",
      fallbackName: "Cím",
      defaultBadge: "Alapértelmezett",
      edit: "Szerkesztés",
      delete: "Törlés",
      cancel: "Mégse",
      save: "Mentés",
      nameField: "A cím neve (pl. Otthon)",
      defaultShipping: "Alapértelmezett szállítási cím",
      firstName: "Keresztnév",
      lastName: "Vezetéknév",
      company: "Cégnév",
      address1: "Cím",
      address2: "Emelet, ajtó stb.",
      postalCode: "Irányítószám",
      city: "Város",
      state: "Megye / állam",
      country: "Ország",
      phone: "Telefonszám",
      metaTitle: "Címek",
      metaDescription: "A mentett szállítási címeid.",
    },
  },
  /**
   * THE HEADER TEXTS THE SHOP OWNER CAN EDIT IN THE OS (the catalogue `fejlec.*` defaults in `modules/kezdolap/szovegek.ts`). The English
   * shop shows the English text only while the OS still holds this exact Hungarian default; an OS text that was changed is shown as
   * written (the editor has no per-language fields yet). `dictionary.spec.ts` keeps this group equal to the catalogue defaults.
   */
  headerText: {
    bar1: "Élő állat kizárólag személyes átvétellel, a budapesti boltban",
    bar2: "Technika és vegyszer: Foxpost automata és GLS házhozszállítás",
    bar3: `Nyitva: ${CEG_NYITVA.join(", ")}`,
    bar4: `Tanácsadás: ${CEG.telefon}`,
    search: "Keresés: korall, tengeri só, LED-lámpa…",
    menuLive: "Élőállat",
    menuTech: "Technika",
    menuChem: "Vegyszer és fogyóanyag",
    menuServices: "Szolgáltatások",
    menuShop: "A boltunk",
    allCategories: "Összes kategória →",
    liveCardTitle: "Jó tudni",
    liveCardText:
      "Az élő állatot csak személyesen, a budapesti boltban adjuk át.",
    techCardTitle: "Nem tudod, melyik lámpa kell?",
    techCardText: "Medencemérethez és korallokhoz ajánlunk.",
    techCardLink: "Kérj tanácsot →",
    chemCardTitle: "Laboratóriumi vízmérés",
    chemCardText: "Hozd be a mintát a boltba.",
    chemCardLink: "Részletek →",
  },
  /**
   * THE FOOTER LABELS: the built-in ones (`hivatkozasok.ts`) and the same words as the OS stores them in its saved footer (the OS editor
   * writes the Hungarian defaults back, so the English shop looks a saved label up here before showing it as written).
   */
  footerText: {
    colSitemap: "Oldaltérkép",
    colAccount: "Vásárlói fiók",
    colInfo: "Információk",
    home: "Főoldal",
    products: "Termékek",
    brands: "Forgalmazott márkák",
    login: "Belépés",
    register: "Regisztráció",
    profile: "Profilom",
    cart: "Kosár",
    orderView: "Rendelés megtekintése",
    contact: "Elérhetőségek",
    about: "Rólunk",
    history: "Cégtörténet",
    payment: "Fizetés",
    shipping: "Szállítás",
    illustratedInfo: "Képes vásárlói tájékoztató",
    legalTerms: "Általános szerződési feltételek",
    legalPrivacy: "Adatkezelési tájékoztató",
    legalImprint: "Impresszum",
    legalWithdrawal: "Tájékoztató az elállási jogról",
    legalWithdrawalForm: "Elállási nyilatkozat (minta)",
    legalWarranty: "Tájékoztató a szavatossági jogokról",
    legalCookies: "Süti tájékoztató",
  },
  /** A Tudástár (a régi blog cikkei) és a tartalmi oldalak: a lap címe, a leírás és a visszalépés; a cikkek szövege az adatból jön, nem szótárból. */
  knowledge: {
    title: "Tudástár",
    metaDescription: "Cikkek az Acropora Tudástárából.",
    back: "Vissza a Tudástárba",
    empty: "A Tudástárban még nincs cikk.",
  },
  /** Az Elérhetőségek oldal (a lábléc "Contact" linkje): a címkék és a lap címe; a cég adatai (`CEG`) nem szótár-szövegek. */
  contactPage: {
    title: "Elérhetőségek",
    metaDescription:
      "Az Acropora Kft. elérhetőségei: cím, telefonszám, e-mail-cím és nyitvatartás.",
    address: "Cím",
    phone: "Telefon",
    email: "E-mail",
    openingHours: "Nyitvatartás",
  },
  footer: {
    openingHours: "Nyitvatartás:",
    rights: "© {year} {name}. Minden jog fenntartva.",
    paymentAlt:
      "Fizetési opciók: Google Pay, Apple Pay, Mastercard, Maestro, Visa",
  },
  /** A süti-hozzájárulás ablaka (d5515c7d). HELYŐRZŐ SZÖVEG: a végleges a jogi ellenőrzés után jön. */
  // A WEBSHOPOS SUTYERAK ABLAKA (kártya 99a83bee); a szövegek Picasso tervéből és a szerződés lapjáról (acrobot elfogadta)
  sutyerak: {
    subtitle: "Az Acropora AI segítője",
    open: "Kérdezd Sutyerákot",
    badge: "Kérdezz!",
    hide: "Sutyerák elrejtése",
    close: "Bezárás",
    noticeGuest:
      "AI válaszol, ezért tévedhet. A kérdésedet egy külső AI-szolgáltató dolgozza fel, a webshopunk nem tárolja a beszélgetést.",
    notice:
      "AI válaszol, ezért tévedhet. A kérdésedet egy külső AI-szolgáltató dolgozza fel.",
    privacy: "Adatkezelés",
    conversation: "Beszélgetés",
    greeting: "Szia! Sutyerák vagyok, segítek eligazodni.",
    askProduct: "Mit szeretnél tudni a termékről?",
    askGeneral: "Mit szeretnél tudni?",
    quickUse: "Mire jó?",
    quickAvailable: "Kapható most?",
    quickDose: "Mennyit adagoljak belőle?",
    quickPrice: "Mennyibe kerül…",
    quickShipping: "Mennyi a szállítás?",
    quickOpening: "Mikor vagytok nyitva?",
    inputLabel: "Kérdés Sutyeráknak",
    placeholder: "Írd ide a kérdésed…",
    send: "Küldés",
    stop: "Leállítás",
    thinking: "Utánanézek…",
    slow: "Még keresem, mindjárt megvan…",
    unavailable:
      "Most nem tudok válaszolni. Próbáld újra egy kicsit később, vagy kérdezd a kollégáinkat.",
    retry: "Próbáld újra",
    limitGuestTitle: "Vendégként most ennyit tudtam segíteni",
    limitEveryoneTitle:
      "Mára sok kérdést kaptam, vendégeknek most nem tudok válaszolni",
    limitGuestText:
      "Regisztrálj, és folytathatjuk, vagy kérdezd a kollégáinkat.",
    limitCustomerTitle: "Mára ennyit tudtam segíteni",
    limitCustomersTitle: "Mára sok kérdést kaptam, most nem tudok válaszolni",
    limitCustomerText: "Holnap folytathatjuk, vagy kérdezd a kollégáinkat.",
    register: "Regisztrálok",
    signIn: "Belépek",
    colleaguesTitle: "Kérdezd a kollégáinkat",
    orderable: "Rendelhető",
    viewProduct: "Megnézem a terméket",
  },
  cookieConsent: {
    title: "Sütik",
    text: "A bolt működéséhez szükséges sütiket mindig használjuk. Statisztikai és marketing sütit csak a hozzájárulásoddal teszünk, és ezt bármikor visszavonhatod a lap alján, a Sütibeállítások gombbal.",
    privacyLink: "Adatkezelési tájékoztató",
    cookieLink: "Süti tájékoztató",
    acceptAll: "Mindet elfogadom",
    necessaryOnly: "Csak a szükségesek",
    settings: "Beállítások",
    save: "Kiválasztottak mentése",
    necessary: "Szükséges",
    necessaryText:
      "A kosár, a belépés és a biztonság sütijei. Nélkülük a bolt nem működik, ezért nem kapcsolhatók ki.",
    statistics: "Statisztika",
    statisticsText:
      "Névtelen látogatottsági adatok, hogy lássuk, mi működik jól a boltban.",
    marketing: "Marketing",
    marketingText: "Hirdetések mérése és személyre szabása más oldalakon.",
    footerButton: "Sütibeállítások",
  },
  newsletter: {
    title: "Hírlevél",
    text: "Iratkozz fel a hírlevelünkre, és értesülj elsőként az újdonságokról, akciókról, ajánlatokról!",
    consent:
      "Hozzájárulok az adataim kezeléséhez és elfogadom az Adatkezelési tájékoztatót.",
    button: "Feliratkozás",
    policyLink: "Adatkezelési tájékoztató",
    consentLinkPattern: "adatkezelési tájékoztató[a-záéíóöőúüű]*",
    name: "Név",
    email: "E-mail",
    // NEM allit kuldott levelet (kuldott-level-allitas.spec.ts): a megerosito level kapcsolo mogott all
    done: "Köszönjük! A feliratkozás a megadott címre érkező levél linkjével erősíthető meg.",
    errorMissing: "Add meg a neved és az e-mail-címed.",
    errorEmail: "Az e-mail-cím formája nem jó.",
    errorConsent: "A feliratkozáshoz el kell fogadnod az adatkezelést.",
    errorLimit:
      "Túl sok feliratkozás érkezett innen. Próbáld újra pár perc múlva.",
    errorOff: "A hírlevél-feliratkozás most nem elérhető.",
    errorFailed: "A feliratkozás most nem sikerült. Próbáld újra később.",
  },
  /** A hírlevél levélben küldött két linkjének lapja (kettős megerősítés, d707cf5f): megerősítés és leiratkozás. */
  newsletterLink: {
    confirmTitle: "Hírlevél-feliratkozás megerősítése",
    confirmIntro: "Egy kattintás, és a feliratkozásod él.",
    confirmButton: "Megerősítem a feliratkozást",
    confirmed: "Köszönjük, a feliratkozásod megerősítve.",
    expired:
      "Ez a link már lejárt. Iratkozz fel újra a lap alján, és küldünk egy újat.",
    leaveTitle: "Leiratkozás a hírlevélről",
    leaveIntro: "Egy kattintás, és több hírlevelet nem küldünk erre a címre.",
    leaveButton: "Leiratkozom",
    left: "Leiratkoztál, több hírlevelet nem küldünk erre a címre.",
    invalid:
      "Ez a link nem érvényes. Ha már használtad, nincs további teendőd.",
    limit: "Most túl sok kérés érkezett. Próbáld újra pár perc múlva.",
    failed: "Ez most nem sikerült. Próbáld újra később.",
  },
  /**
   * "Szólj, ha jön hasonló" (V2.4, 0c1265d2): korall szövegei az eladott egyedi darab lapján. A hozzájárulás betűre a bolt
   * mondata (apps/backend/src/modules/stock-alert/subject.ts, a spec méri). A "már feliratkoztál" hiba szándékosan nincs itt:
   * elárulná, hogy egy cím rajta van-e a listán.
   */
  stockAlert: {
    title: "Szólj, ha jön hasonló",
    text: "Add meg az e-mail-címedet, és értesítünk, amikor ilyen fajt újra kapunk.",
    email: "E-mail-cím",
    consent:
      "Hozzájárulok, hogy a megadott e-mail-címre egyetlen értesítést küldjetek, amikor ilyen fajt újra kaptok. A hozzájárulásomat bármikor visszavonhatom a levélben lévő leiratkozó linken.",
    policyLink: "Adatkezelési tájékoztató",
    button: "Értesítést kérek",
    // NEM allit kuldott levelet (kuldott-level-allitas.spec.ts), es nem igeri az ertesitest megerosites elott
    done: "Köszönjük! A megadott címre érkező levél linkjével erősítsd meg, és szólunk, ha ilyen fajt újra kapunk.",
    productTitle: "Értesíts, ha megérkezik",
    productText:
      "Add meg az e-mail-címedet, és értesítünk, amikor ez a termék megérkezik.",
    productConsent:
      "Hozzájárulok, hogy a megadott e-mail-címre egyetlen értesítést küldjetek, amikor ez a termék újra kapható. A hozzájárulásomat bármikor visszavonhatom a levélben lévő leiratkozó linken.",
    productDone:
      "Köszönjük! A megadott címre érkező levél linkjével erősítsd meg, és szólunk, ha ez a termék megérkezik.",
    errorEmail: "Ellenőrizd az e-mail-címet, valami hiányzik belőle.",
    errorConsent: "Az értesítéshez a hozzájárulás szükséges.",
    errorLimit: "Túl sok kérés érkezett innen. Próbáld újra pár perc múlva.",
    errorOff: "Az értesítéskérés most nem elérhető.",
    errorFailed: "Az értesítéskérés most nem sikerült. Próbáld újra később.",
  },
  /** Egy uton levo elo allat erkezese a termek lapjan (V2.6 S3b): a nap es az allapot, ige nelkul. */
  livestockArrival: {
    title: "Érkezik",
    expected: "Várható érkezés: {date}",
    ordered: "Megrendelve",
    inTransit: "Úton van",
    // a nap mar elmult: nem mondunk datumot a multban, es nem igerunk ujat
    late: "Az érkezés késik, új időpontot még nem tudunk mondani.",
    expectedOrderable: "Rendelhető, várható érkezés: {date}",
    lateOrderable:
      "Rendelhető, de az érkezés késik, új időpontot még nem tudunk mondani.",
  },
  /** Az értesítés-kérés levélben küldött két linkjének lapja (a hírlevélé mintájára). */
  stockAlertLink: {
    confirmTitle: "Értesítéskérés megerősítése",
    confirmIntro: "Egy kattintás, és szólunk, ha ilyen fajt újra kapunk.",
    confirmButton: "Megerősítem az értesítéskérést",
    confirmed: "Köszönjük, az értesítéskérésed megerősítve.",
    expired:
      "Ez a link már lejárt. Kérj újra értesítést a termék lapján, és küldünk egy újat.",
    leaveTitle: "Leiratkozás az értesítésről",
    leaveIntro:
      "Egy kattintás, és erről több értesítést nem küldünk erre a címre.",
    leaveButton: "Leiratkozom",
    left: "Leiratkoztál, erről több értesítést nem küldünk erre a címre.",
    invalid:
      "Ez a link nem érvényes. Ha már használtad, nincs további teendőd.",
    limit: "Most túl sok kérés érkezett. Próbáld újra pár perc múlva.",
    failed: "Ez most nem sikerült. Próbáld újra később.",
  },
  /**
   * THE HOME PAGE TEXTS THE OS CATALOGUE HOLDS (`modules/kezdolap/szovegek.ts`, the non-header keys): the Hungarian value is the
   * catalogue default word for word, the key is the first catalogue key with that text. The English shop translates a text only
   * while it is exactly one of these (see `knownText`); reviews, brand names, the address and the opening hours are data and are not
   * here. `ismert-szovegek.spec.ts` keeps this group equal to the catalogue.
   */
  homeText: {
    heroTenyek1Cim: "Személyes átvétel",
    heroTenyek1Szoveg: "a budapesti boltban",
    heroTenyek2Cim: "Szakmai tanácsadás",
    heroTenyek2Szoveg: "vásárlás előtt és után",
    heroTenyek3Szoveg: "312 vásárlói értékelés",
    mitCim: "Mit keresel ma?",
    mitAlcim:
      "Négy terület, egy bolt. Ha nem tudod, melyikkel kezdd, írj nekünk, és segítünk.",
    mit1Cim: "Élőállat",
    mit1L1Felirat: "Tengeri halak",
    mit1L2Felirat: "SPS-korallok",
    mit1L3Felirat: "LPS-korallok",
    mit1L4Felirat: "Lágykorallok",
    mit1L5Felirat: "Gerinctelenek",
    mit2Cim: "Technika",
    mit2L1Felirat: "Világítás",
    mit2L2Felirat: "Áramoltatók",
    mit2L3Felirat: "Szűréstechnika",
    mit2L4Felirat: "Mérés- és vezérléstechnika",
    mit3Cim: "Vegyszer és fogyóanyag",
    mit3L1Felirat: "Víztesztek",
    mit3L2Felirat: "Tengeri sók",
    mit3L3Felirat: "Adalékanyagok",
    mit3L4Felirat: "Táp",
    mit4Cim: "Szolgáltatások",
    mit4L1Felirat: "Tervezés és telepítés",
    mit4L2Felirat: "Karbantartás",
    mit4L3Felirat: "Szerviz",
    mit4L4Felirat: "Vízmérés",
    kezdoFelirat: "Kezdőknek",
    kezdoCim: "Most rakod össze az első tengeri akváriumodat?",
    kezdoSzoveg:
      "Végigmegyünk veled az egészen: melyik medence, milyen technika, mennyi idő a beüzemelés, és mikor jöhetnek az első lakók.",
    kezdo1Lepes: "1. lépés",
    kezdo1Cim: "Tervezés",
    kezdo1Szoveg: "Méret, hely, költségkeret",
    kezdo2Lepes: "2. lépés",
    kezdo2Cim: "Beüzemelés",
    kezdo2Szoveg: "4–6 hét türelem",
    kezdo3Lepes: "3. lépés",
    kezdo3Cim: "Első lakók",
    kezdo3Szoveg: "Halak és könnyű korallok",
    kezdoGomb1Felirat: "Kezdő útmutató",
    kezdoGomb2Felirat: "Időpont tanácsadásra",
    haladoFelirat: "Tapasztaltaknak",
    haladoCim: "Tudod, mit keresel. Itt megtalálod.",
    halado1Cim: "SPS-fragek, eredet szerint",
    halado1Szoveg: "Ausztrália, Indonézia, saját szaporítás",
    halado2Cim: "Laboratóriumi vízmérés",
    halado2Szoveg: "Mintaleadás a boltban",
    halado3Cim: "Adalékanyagok és nyomelemek",
    halado4Cim: "Vezérlés és adagolópumpák",
    halado4Szoveg: "Alkatrész és szerviz is",
    haladoGombFelirat: "Friss érkezések",
    korallFelirat: "Egyedi korallok",
    korallCim: "Ezt a darabot kapod.",
    korallSzoveg:
      "Minden egyedi korallt a saját rendszerünkben fotózunk, azonos fény mellett. A kódot a tartó talpán is megtalálod, így az átvételkor pontosan a kiválasztott példányt adjuk át.",
    korall1Cim: "Kiválasztod a fotón látható darabot",
    korall1Szoveg: "Méret, eredet és tartási igény minden lapon.",
    korall2Cim: "48 órára félretesszük neked",
    korall2Szoveg: "Addig senki más nem veheti meg.",
    korall3Cim: "Átveszed a budapesti boltban",
    korall3Szoveg: "Átvételi tudnivalók, akklimatizációs útmutató.",
    korallGombFelirat: "Mind a 146 egyedi korall",
    szolgCim: "Az akváriumod első napjától évekig.",
    szolg1Szoveg:
      "Helyszíni felmérés, technikai terv, összeszerelés és beüzemelés.",
    szolg1Felirat: "Ajánlatot kérek →",
    szolg2Cim: "Rendszeres karbantartás",
    szolg2Szoveg:
      "Vízcsere, tisztítás, paraméterek ellenőrzése, heti vagy havi rendben.",
    szolg2Felirat: "Részletek →",
    szolg3Szoveg: "Szivattyúk, lámpák, lehabzók és vezérlők javítása.",
    szolg4Szoveg: "Hozd be a mintát, és elmondjuk, mit jelentenek a számok.",
    markakFelirat: "Márkák, amelyekkel mi is dolgozunk",
    markakOsszesFelirat: "Összes márka →",
    velemenyekCim: "Akik már nálunk vásároltak",
    velemenyekSzoveg: "312 Google-értékelés",
    boltFelirat: "A boltunk",
    boltCim: "Gyere be, nézd meg élőben.",
    boltSzoveg:
      "Az élő állatot csak személyesen adjuk át, így biztosan egészségesen és jól csomagolva viszed haza.",
    boltCimFelirat: "Cím",
    boltNyitvaFelirat: "Nyitvatartás",
    boltGombFelirat: "Útvonaltervezés",
  },
  /** THE DEFAULT HERO SLIDES (`ALAP_DIAK`), field by field; a slide the OS wrote is shown as written. Keys are only numbers. */
  slideText: {
    s01: "Tengeri akvarisztikai szaküzlet · Budapest",
    s02: "A korallos akváriumod darabjait egyenként válogatjuk.",
    s03: "Egyedi korallok, amelyeket pontosan úgy kapsz meg, ahogy a fotón látod. Mellé technika, vegyszer és tanács azoktól, akik maguk is korallos akváriumot tartanak.",
    s04: "Egyedi korallok",
    s05: "Most kezdem a tengeri akváriumot",
    s06: "A fotón: Acropora tenuis, #K-2418",
    s07: "Egyedi példány · 21 900 Ft",
    s08: "Korallos akvárium közelről",
    s09: "Friss érkezés · minden pénteken",
    s10: "Új korallok kerültek a medencékbe.",
    s11: "Ausztrál és indonéz SPS és LPS darabok, mindegyik külön fotózva. Lefoglalod a webshopban, átveszed a budapesti boltban.",
    s12: "Friss érkezések",
    s13: "Értesítést kérek",
    s14: "A fotón: Euphyllia ancora, #K-2409",
    s15: "Egyedi példány · 24 500 Ft",
    s16: "Friss korallok a bolti medencében",
    s17: "Tervezés és telepítés",
    s18: "Megtervezzük és beüzemeljük az akváriumodat.",
    s19: "Helyszíni felmérés, technikai terv, összeszerelés és beüzemelés. Utána karbantartással és vízméréssel is melletted maradunk.",
    s20: "Ajánlatot kérek",
    s21: "Szolgáltatásaink",
    s22: "A fotón: általunk telepített korallos akvárium",
    s23: "Tervezés, telepítés, havi karbantartás",
    s24: "Általunk telepített akvárium egy otthonban",
  },
  sample: {
    label: "Minta adat",
    infoBar: "info-sáv",
    rating: "értékelés",
    caption: "képaláírás, ár, ígéretek",
    brands: "márkák",
    reviews: "vélemények és értékelés",
    origin: "eredet",
    claims: "üzemi állítások és darabszám",
    address: "cím és nyitvatartás",
    text: "szöveg",
  },
  home: {
    featured: "Kiemelt ajánlatok",
    slides: "Diák",
    prevSlide: "Előző dia",
    nextSlide: "Következő dia",
    brands: "Márkák",
  },
  /**
   * THE PRODUCT PAGE FRAME: the section titles and the placeholder lines of an empty section (`lap-vaz/index.tsx`, `MUSZAKI_LAP_SZAKASZAI` and the live-animal overrides), word for word. The English page translates a title or placeholder only while it is exactly one of these. `ismert-szovegek.spec.ts` keeps the group equal to the frame.
   */
  frameText: {
    frameCaption: "A termék neve és a fejléc-műveletek",
    frameFoto: "Termékfotó",
    sizingGuide: "Méretezés-segéd",
    sizingGuideHere: "Ide jön a méretezés-segéd",
    frameTabs: "Leírás és műszaki adatok",
    priceHere: "Ide jön az ár",
    stockDelivery: "Készlet, szállítás, bolti átvétel",
    variantPicker: "Változat-választó",
    quantityCart: "Mennyiség és kosárba tétel",
    bundle: "Csomagajánlat",
    bundleHere: "Ide jön a csomagajánlat",
    askUs: "Kérdezd minket",
    contact: "Kapcsolatfelvétel",
    accessories: "Ami még kellhet hozzá",
    accessoriesHere: "Ide jönnek a tartozékok",
    similar: "Hasonló termékek",
    similarHere: "Ide jönnek a hasonló termékek",
    stickyBar: "A lap alján futó sáv",
    ownPhoto: "Saját fotó: ez a példány",
    placementGuide: "Elhelyezés-segéd",
    placementGuideHere: "Ide jön az elhelyezés-segéd",
    liveTabs:
      "Gondozás, Leírás, Vízparaméterek, Élőállat-szállítás, Értékelések",
    multibuy: "Kötegajánlat",
    multibuyHere: "Ide jön a kötegajánlat",
    askShop: "Kérdezd a boltot",
    morePieces: "További WYSIWYG példányok",
    morePiecesHere: "Ide jönnek a további egyedi példányok",
  },
  /**
   * THE PRODUCT PAGE'S OWN TEXTS (buttons, labels, badges, the order hints and the add-to-cart messages). The Hungarian text of a constant that other code still exports (`UNIQUE_PIECE_PROMISE`, `SOLD_OUT_EXPLANATION`, `SIMILAR_ITEMS_LABEL`, `DOA_MONDAT`, `MENNYISEG_ELUTASITVA`, `KOSAR_MOST_NEM_SIKERULT`) is here word for word; `ismert-szovegek.spec.ts` keeps them equal.
   */
  product: {
    promise:
      "A fotó pontosan ezt a példányt mutatja: ezt kapod, nem egy hasonlót.",
    soldOutExplanation:
      "Egyedi példány, nem pótolható. Nem kerül vissza raktárra.",
    similarItems: "Hasonló példányok megnézése",
    badgeHead: "1 db · Egyedi",
    badgeTail: "példány",
    unavailable: "Nem elérhető",
    stockLabel: "Készlet",
    lastOne: "1 db · utolsó",
    pickupLabel: "Bolti átvétel",
    pickupValue: "Ingyenes, nyitvatartási időben",
    pickupHours: `Nyitva: ${CEG_NYITVA.join(", ")}`,
    pieces: "{count} db",
    chooseVariant: "Válassz változatot",
    stickyOpenCart: "Kosár megnyitása",
    viewingNow: "Ezt nézed most",
    qtyDecrease: "Mennyiség csökkentése",
    qty: "Mennyiség",
    qtyIncrease: "Mennyiség növelése",
    shipping: {
      title: "Szállítás és garancia",
      liveTitle: "Átvétel és garancia",
      aszfShort: "ÁSZF",
      aszfLong: "Általános Szerződési Feltételek",
      warrantyLead: "Jótállás: a jótállás feltételeit az ",
      warrantyTail: " tartalmazzák.",
      openedPackLead:
        "Felbontott csomagot csak hibás vagy sérült terméknél veszünk vissza. A hibát 14 napon belül jelezd, fényképpel. Az elállásról és a jótállásról az ",
      openedPackTail: "-ben olvashatsz.",
      liveLine:
        "Élő állatot csak a boltban, személyesen adunk át, és csak egészségeset. Az átvétel után elhullási garanciát nem vállalunk; részletek: ",
      liveLink: "Élőállat-szállítás",
      moreLead: "A szállítási módokat és a díjakat a ",
      moreLink: "Szállítás",
      moreTail: " oldalon találod.",
      liveSectionTitle: "Élőállat-szállítás",
      liveSection1:
        "Élő állatot (halat, korallt és gerinctelent) nem szállítunk házhoz: minden élő állatot a boltban adunk át, személyesen (Budapest, Pesti Gábor u. 35.). Az átvétel díjmentes. Csak egészséges állatot adunk át, és átvételkor együtt meg is nézzük. Nyitvatartás: kedd-péntek 10:00-18:00, szombat 10:00-14:00; vasárnap és hétfő zárva. Az átvételhez nem kell előre bejelentkezned. Ha élő állatot és más terméket is rendelsz, két rendelés keletkezik: az élő állatot a boltban veheted át, a többi termék házhoz vagy csomagpontra mehet. Bankkártyás fizetésnél a kettőt egyszerre fizeted. Utánvétnél a csomagot átvételkor, az élő állatot a boltban.",
      liveSection2:
        "Miután elhagytad a boltot, elhullási garanciát nem vállalunk: a hazaszállítás és az akklimatizálás a te felelősséged. Mutatjuk, hogyan akklimatizáld az állatot, és új állatot a fő medencébe karantén nélkül ne tegyél.",
      liveLegal:
        "Felhívjuk a figyelmedet, hogy a jelen hatályos törvények értelmében élő állatot (gerincest és gerinctelent egyaránt) nem áll módunkban házhoz szállítani. Minden esetben csak személyes átvétellel tudjuk átadni neked.",
    },
    packSize: "Kiszerelés",
    grossPrice: "Bruttó ár",
    sku: "Cikkszám {sku}",
    uniqueNote: "Egyedi példány, nem pótolható",
    priceFrom: "{price}-tól",
    originalPrice: "Korábbi legalacsonyabb ár:",
    omnibusLine: "Az árcsökkentés előtti 30 nap legalacsonyabb ára: {price}",
    omnibusLineShort:
      "Az árcsökkentés előtti legalacsonyabb ár {since} óta: {price}",
    unitPrice: "Egységár: {price}/{unit}",
    showPhoto: "{n}. fotó megjelenítése",
    imageAlt: "{title} ({n}. kép)",
    accessoriesTitle: "Ami még kellhet hozzá",
    similarTitle: "Hasonló termékek",
    accessoriesSub: "Ezekkel szokták kiegészíteni.",
    similarSub: "Ezek is érdekelhetnek.",
    similarNowTitle: "Most kapható, hasonló darabok",
    similarNowNone: "Most nincs kapható ugyanilyen darabunk.",
    packageContents: "A csomag tartalma",
    tabTechnical: "Műszaki adatok",
    tabTechnicalShort: "Adatok",
    tabDescription: "Leírás",
    tabsLabel: "Termékadatok",
    knowledgeDiffer: "A források eltérnek",
    knowledgeDosing: "Adagolás",
    // V3.1 (kartya 7fdbb15d), korall szovegei: exchange/otletek-2026-11-04/v3-1-adagolo-kalkulator-szovegek.md
    doseCalc: {
      title: "Mennyit adagolj?",
      volumeLabel: "Hány literes a medencéd?",
      volumePlaceholder: "pl. 250",
      volumeUnit: "liter",
      hintDecimal: "A tizedesvessző és a pont is jó.",
      errorEmpty: "Add meg a medence térfogatát literben.",
      errorNotNumber: "Számot írj be, például 250.",
      errorNotPositive: "A térfogat legyen nagyobb nullánál.",
      warnLarge: "Ez szokatlanul nagy érték. Ellenőrizd a literszámot.",
      resultLead: "{volume} literes medencébe alkalmanként",
      resultTail: "kell, {frequency}.",
      exact: "Lefelé kerekítettünk: a pontos adag {exact}.",
      tooSmall:
        "Ilyen kis vízmennyiségnél a pontos adag {exact}, ez túl kevés ahhoz, hogy biztosan ki lehessen mérni. Kövesd a gyártói útmutatót.",
      manufacturer: "A gyártó szerint: {dose}",
      warning:
        "A számolt adag tájékoztató jellegű. A gyártó útmutatója az irányadó.",
      dayOnce: "naponta egyszer",
      dayTimes: "naponta {n} alkalommal",
      weekOnce: "hetente egyszer",
      weekTimes: "hetente {n} alkalommal",
      shortDayOnce: "naponta",
      shortDayTimes: "naponta {n} alkalommal",
      shortWeekOnce: "hetente",
      shortWeekTimes: "hetente {n} alkalommal",
      dropOne: "csepp",
      dropMany: "csepp",
      litreOne: "liter",
      litreMany: "liter",
    },
    knowledgeUse: "Felhasználás",
    knowledgeClaims: "A gyártó szerint",
    knowledgeInfo: "Gyártói adatok",
    knowledgePackage: "A csomag tartalma",
    knowledgeUsageGuide: "Használati útmutató",
    husbandryTitle: "Tartási adatok",
    husbandryDifficulty: "Tartási nehézség",
    husbandryMinTank: "Minimális medence",
    husbandryFeeding: "Etetés",
    husbandryLightFlow: "Fény és áramlás",
    husbandryLight: "Fény",
    husbandryFlow: "Áramlás",
    husbandryMaturity: "Medence-érettség",
    husbandryPlacement: "Elhelyezés",
    husbandrySocial: "Társas viselkedés",
    husbandryTemper: "Viselkedés",
    husbandryCoralEater: "Korallevő",
    husbandryInvertebrateEater: "Gerinctelen-evő",
    husbandryFrequency: "Etetési gyakoriság",
    husbandryLiveFood: "Élő eleség kell",
    husbandryMaxSize: "Kifejlett méret",
    husbandrySourcing: "Származás",
    husbandryForWhom: "Kinek ajánljuk:",
    husbandryNotForWhom: "Kinek nem ajánljuk:",
    husbandryBeforeBuying: "Vásárlás előtt",
    husbandryBeforeTank:
      "Van-e legalább ennyi literes, érett medencéd? ({liter})",
    husbandryBeforeMature:
      "Van-e legalább ennyire érett, stabil medencéd? ({months})",
    husbandryBeforeAnyTank: "Érett medencét nem igényel.",
    husbandryBeforeCompat: "Megfér-e a fajtársaival és a korallokkal?",
    husbandryBeforeQuarantine:
      "Van-e karanténod? Új állatot a fő medencébe karantén nélkül ne tegyél.",
    husbandryVerifiedOn: "Ellenőrizve: {day}",
    husbandryYes: "igen",
    husbandryNo: "nem",
    husbandryHazard: "Csíp vagy mérgező: bánj vele óvatosan.",
    husbandryHazardNoWarning:
      "A kezelési figyelmeztetés ellenőrzés alatt. Érdeklődj a boltban vásárlás előtt.",
    husbandrySting: "Csípés vagy méreg",
    husbandryTemp: "Hőmérséklet",
    husbandrySalinity: "Sótartalom",
    husbandryKh: "Karbonátkeménység (KH)",
    husbandryLifespan: "Várható élettartam",
    husbandryYearsN: "{n} év",
    husbandryQuarantine: "Karantén-ajánlás",
    husbandryWeeksN: "{n} hét",
    husbandryAcclimatization: "Akklimatizáció módja",
    husbandryBreeds: "Szaporítható a medencében",
    hintMinStep:
      "legalább {minimum} darab rendelhető, és {step} darabonként növelhető",
    hintMin: "legalább {minimum} darab rendelhető",
    hintStep: "{step} darabonként rendelhető",
    hintMax: "legfeljebb {max} darab rendelhető",
    hintMinStepUnit:
      "legalább {minimum} {unit} rendelhető, és {step} {unit} lépésközzel növelhető",
    hintMinUnit: "legalább {minimum} {unit} rendelhető",
    hintStepUnit: "{step} {unit} lépésközzel rendelhető",
    hintMaxUnit: "legfeljebb {max} {unit} rendelhető",
    hintBoth: "Ebből a termékből {low}, de {high}.",
    hintOne: "Ebből a termékből {part}.",
    cartFull:
      "Ebből a termékből egy rendelésbe legfeljebb {max} darab tehető, és {inCart} darab már a kosaradban van.",
    cartClipped:
      "Ebből a termékből egy rendelésbe legfeljebb {max} darab tehető, ezért {rest} darabot tettünk a kosárba",
    cartClippedWas: " ({inCart} darab már benne volt).",
    cartRejected:
      "Ezt a mennyiséget nem tudtuk beállítani. Próbáld kisebb mennyiséggel.",
    cartFailed: "A kosár frissítése most nem sikerült. Próbáld meg újra.",
    // V2.3 kosárfoglalás (a terv javaslatai, korall szövegéig)
    holdHeldByOther:
      "Ez a darab most egy másik vevő kosarában van. Körülbelül {perc} perc múlva újra elérhető lehet.",
    holdHeldByOtherNoTime:
      "Ez a darab most egy másik vevő kosarában van. Ha a foglalása lejár, újra elérhető lehet.",
    holdLimit:
      "Egy kosárban legfeljebb {max} egyedi darabot tarthatunk egyszerre.",
    holdBusy:
      "Most többen nézik ezt a darabot. Próbáld újra egy pillanat múlva.",
    holdVisitorLimit:
      "Most nem tehetsz több egyedi darabot kosárba. Próbáld újra fél óra múlva.",
  },
  giftCardPage: {
    title: "Ajándékkártya",
    lead: "Lepj meg valakit tengeri akvarisztikai ajándékkal: a kártyát e-mailben küldjük, és a webshopban beváltható.",
    designHeading: "Válassz dizájnt",
    designCoral: "Korall",
    designReef: "Zátony",
    designFestive: "Ünnepi",
    amountHeading: "Összeg",
    amountCustom: "Más összeg",
    amountCustomLabel: "Összeg forintban",
    messageLabel: "Üzenet a kártyán",
    fromLabel: "Kitől",
    recipientHeading: "Kinek küldjük?",
    recipientEmailLabel: "A címzett e-mail-címe",
    toSelfLabel: "Magamnak kérem, a saját e-mail-címemre",
    whenHeading: "Mikor menjen?",
    whenNow: "Amint kifizetted",
    whenLater: "Megadott időpontban",
    whenDate: "Nap",
    whenTime: "Időpont",
    whenHint: "Magyarországi idő szerint.",
    previewHeading: "Előnézet",
    previewFrom: "Tőle: {name}",
    validity:
      "A kártya a vásárlástól számított 12 hónapig használható, több részletben is.",
    payNote: "Csak bankkártyával fizethető, és külön kosárban vehető meg.",
    submit: "Tovább a pénztárhoz",
    unavailable: "Ajándékkártya most nem vásárolható.",
    errorDesign: "Válassz egy kártyadizájnt.",
    errorAmount:
      "Ezt az összeget nem tudjuk kártyára tenni. Válassz egy címletet, vagy adj meg más összeget.",
    errorMessage: "A kártya szövege legfeljebb 200 karakter lehet.",
    errorFrom: "A „Kitől” mező legfeljebb 40 karakter lehet.",
    errorRecipient:
      "Add meg a címzett e-mail-címét, vagy válaszd, hogy magadnak kéred.",
    errorSendAt:
      "A küldés időpontja nem lehet múltbeli, és legfeljebb egy év múlva lehet.",
    errorMixedCart:
      "Az ajándékkártyát külön kosárban lehet megvenni. Fejezd be vagy ürítsd ki a mostani kosaradat, és utána vedd meg a kártyát.",
    errorGeneric:
      "Most nem sikerült a kártyát a kosárba tenni. Próbáld újra néhány perc múlva.",
  },
  cartPage: {
    freeShipRemaining: "Még {amount} az ingyenes szállításig ({carrier})",
    freeShipReached: "Ingyenes a szállítás ({carrier})",
    freeShipOther: "{carrier}: ingyenes {from}-tól",
    freeShipFreeNow: "Ingyenes a szállítás: {carriers}",
    freeShipHeavy: "A nehézáru termékek szállítása díjas.",
    shippingPending:
      "Az összegben még az előzőleg választott szállítási mód szerepel: válaszd ki az átvételi pontot.",
    shippingAtCheckout: "A pénztárban választod",
    shippingAtCheckoutSplit:
      "A pénztárban választod (a kiszállítandó rendelésre)",
    shippingPickupOnly: "Bolti átvétel, ingyenes",
    shippingSeenAtCheckout: "Az ár a pénztárban látszik",
    shipMethodLegend: "Szállítási mód",
    shipPickupLiveSub: "Élő állatot csak a boltban adunk át · {where}",
    shipFixFromSub: "{fee}, {limit}-tól ingyenes",
    shipFixFromHeavySub:
      "{fee}, {limit}-tól ingyenes (a nehézáru szállítása fizetős)",
    shipFromAddressSub:
      "{limit}-tól ingyenes; a díjat a cím megadása után mutatjuk",
    shipFromAddressHeavySub:
      "{limit}-tól ingyenes (a nehézáru szállítása fizetős); a díjat a cím megadása után mutatjuk",
    shipAddressSub: "A díjat a cím megadása után mutatjuk",
    shipReachedSub: "{limit}-tól ingyenes",
    shipReachedHeavySub: "{limit}-tól ingyenes (a nehézáru szállítása fizetős)",
    codFee: "Utánvét kezelési díj",
    deleteLineShort: "Törlés",
    freeShipProgressLabel: "Haladás az ingyenes szállításig",
    unitPriceEach: "{price} / db",
    payableWithoutShipping: "Szállítási díj nélkül",
    // a pénztár cím-lépésén a szállítás még nincs kiválasztva: a "0 Ft" ezt hamisan állítaná
    shippingNextStep: "a következő lépésben",
    atvetelIngyenes: "Ingyenes",
    atvetelFoxpost: "Foxpost automata",
    // V2.3 kosárfoglalás (a terv javaslatai, korall szövegéig)
    holdMine: "{title}: ezt a darabot {ido}-ig neked tartjuk.",
    holdEnded:
      "{title}: a foglalás lejárt. Ha a darab még szabad, a rendeléskor a tiéd.",
    soldTitle: "Ez a darab közben elkelt",
    soldText:
      "Sajnáljuk, {name} közben elkelt, mielőtt befejezted volna a rendelést. Egyedi darabról van szó, ezért nem tudjuk újra kínálni.",
    soldSimilar: "Hasonló, most kapható darabok:",
    soldNone: "Most nincs kapható hasonló darabunk.",
    soldRemove: "Kiveszem a kosárból",
    soldOthersKept: "A kosarad többi tétele megmaradt.",
    title: "Kosár",
    metaDescription: "A kosarad tartalma.",
    itemCount: "{count} tétel",
    itemCountOne: "{count} tétel",
    colProduct: "Termék",
    colName: "Megnevezés",
    colQuantity: "Mennyiség",
    colUnitPrice: "Egységár",
    colLineTotal: "Sorösszeg",
    quantityLabel: "Mennyiség",
    deleteLine: "Tétel törlése",
    continueShopping: "Vásárlás folytatása",
    vatNote: "Az árak a 27% áfát tartalmazzák.",
    stepsLabel: "Lépések",
    stepCart: "Kosár",
    stepDetails: "Adatok",
    stepPayment: "Fizetés",
    stepOf: "{current} / {total} · {name}",
    summaryHeading: "Összegzés",
    toCheckout: "Tovább a fizetéshez",
    subtotal: "Részösszeg",
    shipping: "Szállítás",
    shippingDiscount: "Szállítási kedvezmény",
    discount: "Kedvezmény",
    vat: "Ebből áfa",
    payable: "Fizetendő",
    signInHeading: "Van már fiókod?",
    signInText: "Jelentkezz be, és gyorsabban végzel.",
    signInButton: "Belépés",
    atvetelTitle: "Átvétel",
    atvetelArCimUtan: "Az ár a cím megadása után látszik",
    atvetelLabjegyzet:
      "Az átvétel módját a pénztárban választod ki, ott adod meg a címet.",
    atvetelFutarResz:
      "A futáros szállítási módok csak a kiszállítandó rendelésre vonatkoznak; az élő állatot a boltban veszed át.",
    fizetesTitle: "Fizetés",
    fizetesSzoveg:
      "A fizetési módot a pénztárban választod ki. Hogy mi választható, az attól függ, hogyan veszed át a rendelést.",
    pickupTitle: "Élő állat a kosárban",
    pickupLead: "Ezt a rendelést a boltban adjuk át.",
    pickupReason:
      "Élő példányt nem adunk fel csomagban, ezért ezt a rendelést a boltban veszed át.",
    pickupLine: "{name} · élő állat, csak boltban adjuk át",
    shopHours: "kedd–péntek 10–18, szombat 10–14",
    holdPromise: "Az élő példányt 5 munkanapig tartjuk fenn.",
    splitTitle: "Két rendelés lesz belőle",
    splitLead: "Az élő állat miatt két rendelésed keletkezik.",
    splitReason:
      "Egyszerre adod le, de két rendelés lesz belőle: az élő állatos rendelés és a kiszállítandó. A fiókodban mindkettőt látod.",
    splitPickup: "Az élő állatot a boltban veszed át.",
    splitReasonPickup:
      "Egyszerre adod le, de két rendelés lesz belőle: az élő állatos rendelés és a többi termék rendelése. A fiókodban mindkettőt látod.",
    splitPickupBoth: "Mindkettőt a boltban veszed át.",
    splitPayNonePickup:
      "Kártyával a két rendelést egy fizetéssel rendezed; ha az átvételkori fizetést választod, a boltban fizetsz.",
    splitPayAtShop: "Ha az átvételkori fizetést választod, a boltban fizetsz.",
    splitLine: "{name} · a boltban veszed át",
    splitPayCard: "Kártyás fizetésnél a két rendelést egy fizetéssel rendezed.",
    splitPayCod:
      "Utánvétnél a kiszállított rendelést a csomag átvételekor fizeted, az élő állatot a boltban.",
    splitPayNone:
      "Kártyával a két rendelést egy fizetéssel rendezed; utánvétnél a kiszállított rendelést átvételkor, az élő állatot a boltban fizeted.",
    lineUnique: "1 db · Egyedi",
    lineSold: "Elkelt",
    lineNotIncrementable: "Nem növelhető",
    lineUniquePromise:
      "A fotón pontosan ezt a példányt látod: ez kerül a kosaradba",
    lineSimilar: "Hasonló példányok",
    emptyLabel: "Üres kosár",
    emptyHeading: "A kosár még üres",
    emptyLead: "Kezdd a koralloknál, vagy a technikánál, ha most építesz.",
    emptyOfferWysiwyg: "Egyedi korallok",
    emptyOfferWysiwygText: "Saját fotóval",
    emptyOfferTech: "Technika",
    emptyOfferTechText: "Lámpa, szivattyú, lehabzó",
    emptyOfferConsumables: "Só, teszt, táp",
    emptyOfferConsumablesText: "Amit havonta újra kell venni",
    emptyOfferCta: "Megnézem →",
    emptyStartTitle: "Most kezdesz akváriumot?",
    emptyStartText: "Kérdésed van? Hívj minket:",
    discountAdd: "Kedvezménykód hozzáadása",
    discountApply: "Alkalmazás",
    discountApplied: "Alkalmazott kedvezmények:",
    discountPending:
      "{code}: a kódot megjegyeztük, de a kosáron most nem érvényesíthető. Ha szállításra szóló kupon, a szállítási mód kiválasztása után újra megpróbáljuk.",
    discountPendingDrop: "Elvetem",
    giftCardAdd: "Ajándékkártya beváltása",
    giftCardAtCheckout: "Ajándékkártyádat a pénztárban írhatod be.",
    giftCardApply: "Beváltás",
    giftCard: "Ajándékkártya",
    giftCardRemove: "Ajándékkártya levétele a rendelésről",
    discountRemove: "Kedvezménykód eltávolítása a rendelésből",
    giftCardRestNote:
      "A fennmaradó összeghez a fizetési módot a kártya beváltása után válaszd ki.",
    discountInvalid:
      "Ez a kedvezménykód nem érvényes. A régi webáruházunk kódjai itt nem használhatók.",
    discountUnavailable:
      "A kedvezménykódot most nem tudjuk ellenőrizni. Próbáld meg újra.",
    discountTooMany: "Túl sok próbálkozás. Próbáld újra néhány perc múlva.",
    discountOwnCouponBlocked:
      "Ezt a kupont nem tudod felhasználni, mert saját kedvezményed van.",
    giftCardInvalid:
      "Ez az ajándékkártya nem használható: hibás a kód, lejárt, ki van kapcsolva, vagy nincs rajta egyenleg. A régi webáruházunk kódjai itt nem használhatók.",
    giftCardUnavailable:
      "Az ajándékkártyát most nem tudjuk ellenőrizni. Próbáld meg újra.",
    // a webshop 4xx válaszainak kódja szerint választott mondatok (t-20261203-backend-4xx-kod): a szöveg a webshop magyar mondata, betűre
    giftCardMixedCart:
      "Az ajándékkártya élő állatot és szállítható árut együtt tartalmazó rendelésnél egyelőre nem használható.",
    giftCardWithLoyalty:
      "Ajándékkártyával együtt a hűségpont egyelőre nem használható: vedd le az ajándékkártyát, vagy a pontot.",
    giftCardNothingToPay: "A kosárban nincs fizetendő összeg.",
    giftCardPurchaseNoCredit:
      "Ajándékkártyát csak bankkártyával lehet venni: ajándékkártyával vagy hűségponttal nem fizethető.",
    giftCardNoCart: "Nincs ilyen kosár.",
    giftCardCartOrdered: "Ebből a kosárból már rendelés lett.",
    transferFailed: "Hiba történt a kosarad átvitelekor",
    transferRetry: "Átvitel újraindítása",
    transferPending: "Átvitel folyamatban…",
  },
  checkoutPage: {
    title: "Pénztár",
    backToCart: "Vissza a kosárhoz",
    back: "Vissza",
    summaryHeading: "A kosaradban",
    shippingAddress: "Szállítási cím",
    billingAddress: "Számlázási cím",
    contact: "Kapcsolat",
    edit: "Szerkesztés",
    sameAddress: "A számlázási és a szállítási cím megegyezik.",
    toShipping: "Tovább a szállításhoz",
    savedAddressNamed: "Szia, {name}! Használod valamelyik mentett címedet?",
    savedAddress: "Használod valamelyik mentett címedet?",
    chooseAddress: "Válassz címet",
    firstName: "Keresztnév",
    lastName: "Vezetéknév",
    address: "Cím",
    company: "Cégnév",
    postalCode: "Irányítószám",
    city: "Város",
    province: "Megye / állam",
    country: "Ország",
    email: "E-mail-cím",
    emailInvalid: "Adj meg érvényes e-mail-címet.",
    phone: "Telefonszám",
    sameAsBilling: "A számlázási cím megegyezik a szállítási címmel",
    // A v2: nem csillag, hanem a ritka (nem kotelezo) mezo kapja a jelolest; egy sor a tetejen mondja, hogy a tobbi kotelezo
    optional: "(nem kötelező)",
    requiredNote: "Ami nincs külön jelölve, kötelező.",
    companyPurchase: "Céges vásárlás: a számlát cégre kérem",
    companyPurchaseLead:
      "A cégnév mezőbe a cég nevét írd, és add meg az adószámot is.",
    taxId: "Adószám",
    taxIdHint: "Magyar adószám, például 12345678-1-23",
    companyFilled:
      "A cég adatait az adószám alapján kitöltöttük. Ha valami eltér, javítsd.",
    taxIdInvalid:
      "Adj meg érvényes magyar adószámot: 11 számjegy, például 12345678-1-23.",
    taxIdSummary: "Adószám",
    companyNameRequired:
      "Céges vásárlásnál add meg a cég nevét (a számlázási cím cégnevét).",
    taxIdFormatError:
      "Az adószám alakja nem jó: 11 számjegy kell, például 12345678-1-23.",
    taxIdChecksumError:
      "Az adószám nem érvényes (az ellenőrző számjegye nem stimmel). Nézd meg újra.",
  },
  ujKezdolap: {
    categoriesTitle: "Kategóriák",
    carouselLabel: "Kiemelések",
    carouselPrev: "Előző",
    carouselNext: "Következő",
    carouselPause: "Szünet",
    carouselPlay: "Lejátszás",
    carouselGo: "{n}. oldal",
    allProducts: "Termékeink",
    arrivalsTitle: "Most érkezett",
    arrivalsHint: "élőállat, a legújabbak elöl",
    arrivalsAll: "Összes élőállat",
    blogHint: "cikkek az akvarisztikáról",
    blogAll: "Összes cikk",
    blogRead: "Elolvasom",
    newBadge: "Új a boltban",
    addedNamed: "Kosárba téve: {name}",
    inCart: "Kosárban",
    goalTitle: "Vásárlási cél szerint",
    goalBeginner: "Kezdő tengeri akvárium",
    goalSoft: "Lágykorall",
    goalSps: "SPS",
    goalLps: "LPS",
    goalNano: "Nano akvárium",
    goalFish: "Halak",
    pickedTitle: "Neked válogattuk",
    pickedHint: "néhány termék a boltból",
    youtubeTitle: "Legutóbbi videóink",
    youtubeAll: "Az összes videó a YouTube-on",
    freshTitle: "Friss a boltból",
    freshHint: "legutóbbi posztjaink a Facebookról",
    freshAll: "Az összes poszt a Facebookon",
    shipTitle: "Átvétel és szállítás",
    shipPickupFree: "Ingyenes",
    pickupOnlyTitle: "Csak személyes átvétel, a budapesti boltban",
    pickupOnlyText:
      "Élő állatot nem szállítunk. Átvétel: {hours} · {address} · akklimatizációs útmutatóval.",
    thisPiece: "Ezt a példányt kapod",
    shipPickupHours: CEG_NYITVA.join(", "),
    shipFreeFrom: "ingyenes {from}-tól",
    shipFoxpost: "Foxpost automata",
    shipGlsNormal: "GLS házhozszállítás és csomagpont",
    shipGlsHeavy: "GLS nehézáru szállítás",
    shipMplHome: "MPL házhozszállítás",
    shipMplPostapont: "MPL Postapont",
    shipMplLocker: "MPL csomagautomata",
    addFailed: "Most nem sikerült, próbáld újra.",
    view: "Megnézem",
    recentTitle: "Nemrég nézted",
    arrivedOn: "Beérkezett {date}",
    viewedTitle: "Ezt nézted meg: {name}",
    viewedHint: "ehhez kell még",
    adviceTitle: "Szaktanácsadás",
    adviceText: "Kérdezz a korallról, a technikáról, a beindításról.",
    shippingTitle: "Foxpost és GLS szállítás",
    shippingTitleFoxpost: "Foxpost szállítás",
    shippingTitleGls: "GLS szállítás",
    shippingText: "Csomagpontra és házhoz; a díjat a pénztárban látod.",
    pickupTitle: "Személyes átvétel",
    serviceTitle: "Szerviz és karbantartás",
    serviceText:
      "Lámpák, lehabzók, vezérlők javítása, rendszeres karbantartás.",
  },
  checkoutShipping: {
    couponNotForMethod: "A kupon erre a szállítási módra nem érvényes.",
    heading: "Szállítás",
    modeHeading: "Szállítási mód",
    modeLead: "Hogyan szeretnéd átvenni a rendelésedet?",
    storePickup: "Átvétel üzletben",
    storeHeading: "Üzlet",
    storeLead: "Itt veheted át:",
    free: "Ingyenes",
    toPayment: "Tovább a fizetéshez",
    chooseFirst: "A továbblépéshez válassz szállítási módot.",
    chooseAgain:
      "Válaszd ki újra a szállítási módot. Ezt új böngészőlapon és a kosár módosítása után kérjük.",
    choosePointFirst: "A továbblépéshez válaszd ki az átvételi pontot.",
    phoneHint: "A futár ezen a számon ér el.",
    phoneFirst: "A továbblépéshez add meg a telefonszámodat.",
    phoneInvalid: "Ez nem tűnik telefonszámnak (például +36 20 123 4567).",
    errorPhoneSave:
      "A telefonszámot most nem sikerült elmenteni. Próbáld újra.",
    summaryMode: "Mód",
    foxpostBlocked: "Ez a tétel nem küldhető automatába: {item}.",
    pickupBlocked:
      "Az üzletben most nincs készleten, ezért bolti átvétellel nem kérheted: {item}.",
    pickupBlockedUnknown:
      "Az üzletben most nincs készleten a kosarad egyik tétele, ezért bolti átvétellel nem kérheted.",
    modePickupWaiting: "az érkezésről értesítünk",
    modeFoxpostText: "Foxpost automata vagy átvételi pont · 1–2 munkanap",
    modeFoxpostWaitingText:
      "Foxpost automata vagy átvételi pont · az érkezésről értesítünk",
    modeGlsPoint: "GLS csomagpont",
    modeGlsPointText: "GLS ParcelShop vagy automata · 1–2 munkanap",
    modeGlsPointWaitingText:
      "GLS ParcelShop vagy automata · az érkezésről értesítünk",
    modeGlsPointHeavy: "GLS nehézáru csomagpont",
    modeGlsPointHeavyText: "GLS ParcelShop · 1–2 munkanap",
    modeGlsPointHeavyWaitingText: "GLS ParcelShop · az érkezésről értesítünk",
    modeGlsHome: "GLS házhozszállítás",
    modeGlsHomeText: "Kézbesítés a megadott címre · 1–2 munkanap",
    modeGlsHomeWaitingText:
      "Kézbesítés a megadott címre · az érkezésről értesítünk",
    modeGlsHomeHeavy: "GLS nehézáru házhozszállítás",
    modeGlsHomeHeavyText: "Kézbesítés a megadott címre · 1–2 munkanap",
    modeGlsHomeHeavyWaitingText:
      "Kézbesítés a megadott címre · az érkezésről értesítünk",
    modeMplHome: "MPL házhozszállítás",
    modeMplHomeText: "Kézbesítés a megadott címre · 1–2 munkanap",
    modeMplHomeWaitingText:
      "Kézbesítés a megadott címre · az érkezésről értesítünk",
    modeMplPostapont: "MPL Postapont",
    modeMplPostapontText: "Átvétel a választott Postaponton · 1–2 munkanap",
    modeMplPostapontWaitingText:
      "Átvétel a választott Postaponton · az érkezésről értesítünk",
    modeMplLocker: "MPL csomagautomata",
    modeMplLockerText: "Átvétel a választott MPL csomagautomatából",
    mplListHeading: "MPL átvételi pontok",
    // a Posta pontkeresője irányítószámra vagy településre keres (az MPL API /deliveryplace)
    mplSearchLabel: "Irányítószám vagy település",
    // "az MPL": a közös listFailed mondat "a {provider}" névelője az MPL elé nem jó
    mplListFailed: "Nem sikerült betölteni az MPL pontokat.",
    tooManySearches: "Túl sok keresés, próbáld újra pár perc múlva.",
    errorRejected:
      "Ezt a szállítási módot nem tudtuk beállítani. Válassz másikat.",
    errorFailed:
      "A szállítási mód beállítása most nem sikerült. Próbáld meg újra.",
    errorNoteSave:
      "A megjegyzést most nem sikerült elmenteni. Próbáld újra, vagy hagyd üresen a mezőt.",
    noteOrder: "Megjegyzés a rendeléshez",
    noteCourier: "Üzenet a futárnak",
    optional: "(nem kötelező)",
    pointHeading: "Átvételi pont kiválasztása",
    pointSelected: "Kiválasztott átvételi pont",
    pointOther: "Másik pont választása",
    foxpostIntro:
      "A Foxpost hivatalos térképes keresője nyílik meg. A hálózat Foxpost automatákat, Z-BOX automatákat és Z-Pont átvevőhelyeket is tartalmaz.",
    glsIntro:
      "A GLS hivatalos térképes keresője. A hálózat GLS ParcelShopokat és GLS Automatákat tartalmaz.",
    glsIntroHeavy:
      "A GLS hivatalos térképes keresője. Nehézárut GLS ParcelShopba küldünk.",
    glsIntroLocker:
      "A GLS hivatalos térképes keresője. A kosárban van egy tétel, ami nem fér csomagautomatába, ezért GLS ParcelShopba küldjük.",
    glsListHeading: "GLS átvételi pontok",
    glsSearchLabel: "Irányítószám, város vagy a pont neve",
    glsLoading: "A GLS térképes kereső betöltése…",
    glsToList: "Keresés listában",
    foxpostLoading: "A Foxpost térképes kereső betöltése…",
    foxpostFrameTitle: "Foxpost térképes átvételipont-kereső",
    foxpostToList: "Inkább listából választanál?",
    listEmpty: "Keress irányítószámra vagy városra.",
    listNone: "Nem találtunk átvételi pontot. Próbáld irányítószámmal.",
    listFailed: "Nem sikerült betölteni a {provider} pontokat.",
    pickedPoint: "Kiválasztott átvételi pont: {name}",
    chooseHint:
      "Válaszd ki, melyik {provider} átvételi pontra kéred a csomagot.",
    searchLabel: "Irányítószám vagy város",
    search: "Keresés",
    unavailable:
      "A {provider} átvételi pontjai most nem érhetők el. Válassz másik szállítási módot.",
    retry: "Újra",
    noResult: "Nincs találat erre a keresésre.",
    whereToFind: "Hol találom?",
    moreResults:
      "{count} találatból az első {shown} látszik; pontosíts a keresésen.",
    dayMon: "H",
    dayTue: "K",
    dayWed: "Sze",
    dayThu: "Cs",
    dayFri: "P",
    daySat: "Szo",
    daySun: "V",
    featureCard: "bankkártya",
    featureCash: "készpénz",
    featureAccessible: "akadálymentes",
    glsNotSelectable: "Jelenleg nem választható.",
    glsHighLoad: "Magas kihasználtság: a kézbesítés hosszabb lehet.",
    foxpostPickupDispatch: "Csomagfeladás és -átvétel",
    foxpostPickupOnly: "Csak csomagátvétel",
    foxpostPayment: "Fizetés: {methods}",
    payCard: "bankkártya",
    payCash: "készpénz",
    payLink: "fizetési link",
    typeFoxpost: "Foxpost automata",
    typeZpoint: "Packeta Z-Pont / átvevőhely",
  },
  checkoutPayment: {
    lead: "Válaszd ki a fizetési módot. A rendelési, számlázási és szállítási adataid már rögzítve vannak.",
    leadDigital:
      "Válaszd ki a fizetési módot. A rendelési és számlázási adataid már rögzítve vannak.",
    leadCovered:
      "Nincs mit fizetned. A rendelési, számlázási és szállítási adataid már rögzítve vannak.",
    leadCoveredDigital:
      "Nincs mit fizetned. A rendelési és számlázási adataid már rögzítve vannak.",
    cardMode: "Fizetési mód",
    cardOrderData: "Rendelési adatok",
    cardContact: "Kapcsolattartás",
    cardBilling: "Számlázás",
    cardFinalize: "Rendelés véglegesítése",
    cardGroups: "Szállítások",
    groupsLead: "A szállítási módok ezen a lépésen már nem módosíthatók.",
    groupDelivery: "Kiszállítás",
    groupPickup: "Átvétel",
    groupLive: "Élőállat",
    groupStore: "Személyes átvétel",
    yourOrder: "Rendelésed",
    summaryShort: "Összesítés",
    products: "Termékek",
    shipping: "Szállítás",
    discount: "Kedvezmény",
    payable: "Fizetendő",
    backToDetails: "Vissza az adatokhoz",
    totalFixed:
      "A rendelés végösszege a fizetési mód kiválasztásakor csak utánvétnél változik: ilyenkor hozzáadódik az utánvét kezelési díja.",
    modeCard: "Bankkártyás fizetés",
    modeCod: "Utánvét",
    modePayAtStore: "Fizetés átvételkor",
    modePayAtStoreLong:
      "Fizetés készpénzzel vagy bankkártyával átvételkor az üzletben",
    codFoxpostAutomata:
      "Fizetés bankkártyával átvételkor a Foxpost automatánál.",
    codGlsAutomata: "Fizetés bankkártyával átvételkor a GLS automatánál.",
    codGlsPont:
      "Fizetés készpénzzel vagy bankkártyával átvételkor a GLS csomagpontban.",
    codGlsPontKartya: "Fizetés bankkártyával átvételkor a GLS csomagpontban.",
    codGlsPontKeszpenz: "Fizetés készpénzzel átvételkor a GLS csomagpontban.",
    codFutar: "Fizetés készpénzzel vagy bankkártyával átvételkor a futárnál.",
    codCsomagpont:
      "Fizetés készpénzzel vagy bankkártyával átvételkor a csomagpontban.",
    codAutomata: "Fizetés bankkártyával átvételkor az automatánál.",
    codNeutral: "Fizetés átvételkor.",
    modeTransfer: "Előre utalás",
    modeTransferText: "Díjbekérő e-mailben, 8 napos fizetési határidővel",
    cardBelowMinimumOtherMethod:
      "Bankkártyával {amount} alatt nem lehet fizetni. Válassz másik fizetési módot.",
    cardBelowMinimumNoMethod:
      "Bankkártyával {amount} alatt nem lehet fizetni. Válassz másik szállítási módot, vagy tegyél még valamit a kosárba.",
    cardWallets: "Kártya · Apple Pay · Google Pay",
    codSurcharge: "+{amount}",
    codGiftCardPartial:
      "Az ajándékkártyád a díjat is fedezi, ameddig az egyenlege tart. Amit nem fedez, azt átvételkor fizeted a futárnak.",
    giftCardCoversAll:
      "Az ajándékkártyád fedezi a teljes összeget, ezért átvételkor nincs mit fizetned.",
    selected: "Kiválasztva",
    loadError: "Nem sikerült betölteni a fizetési módokat.",
    trust:
      "A kártyaadatokat a Stripe biztonságos fizetési rendszere kezeli; az Acropora nem fér hozzá a kártyaadataidhoz.",
    onePayment: "Egy fizetés · {amount}",
    onePaymentBoth: "Egy fizetés · a két rendelés együtt · {amount}",
    noMode:
      "A választott szállítási módhoz jelenleg nincs elérhető fizetési mód. Válassz másik szállítási módot, vagy vedd fel velünk a kapcsolatot.",
    giftCard: "Ajándékkártya",
    codFee:
      "Utánvét kezelési díj: {amount}. A rendelés végösszege ezt tartalmazza.",
    paymentLabel: "Fizetés",
    cardShort: "Bankkártya",
    toReview: "Tovább az ellenőrzéshez",
    needAddress:
      "A megrendeléshez még add meg a címedet és a számlázási adatodat.",
    needAddressLink: "Címek megadása",
    needDelivery: "A megrendeléshez még válassz szállítási módot.",
    needDeliveryLink: "Szállítási mód választása",
    needPayment: "A megrendeléshez még válassz fizetési módot.",
    needPaymentLink: "Fizetési mód választása",
    aszfMissing:
      "A rendelés leadásához fogadd el az ÁSZF-et és az adatkezelési tájékoztatót.",
    aszfPrompt: "Az ellenőrzéshez fogadd el a feltételeket a jelölőnégyzettel.",
    summaryMode: "Fizetési mód",
    edit: "Szerkesztés",
    reviewHeading: "Ellenőrzés",
    placeOrder: "Megrendel",
    processing: "Feldolgozás…",
    checking: "Ellenőrzés…",
    tryAgain: "Próbáld újra",
    paymentProcessing: "Fizetés feldolgozása…",
    paymentChecking: "Fizetés ellenőrzése…",
    dontClose: "Ne zárd be az oldalt.",
    bankChecking: "A banki hitelesítés eredményét ellenőrizzük.",
    threeDs:
      "Ha a bankod további hitelesítést kér, a Stripe biztonságos ablaka most megnyílik. A fizetés addig nincs befejezve.",
    cardDeclined:
      "A kártyás fizetés nem sikerült. Próbáld újra, vagy válassz másik fizetési módot.",
    express: "Gyors fizetés",
    expressLocked: "A gyors fizetéshez előbb fogadd el az ÁSZF-et (lent).",
    expressOr: "vagy bankkártya",
    aszfFirst: "Elfogadom az ",
    aszfDoc: "Általános szerződési feltételeket",
    aszfMiddle: " és az ",
    aszfPrivacy: "Adatkezelési tájékoztatót",
    aszfLast:
      ". Tudomásul veszem, hogy a megrendelés elküldése fizetési kötelezettséggel jár.",
    legalTest:
      "Teszt kirakat: a jogi dokumentumok az átálláskor a Fogyasztóbarátból jönnek.",
    errPaymentRejected:
      "Ezt a fizetési módot nem tudtuk elindítani. Válassz másikat.",
    errPaymentFailed:
      "A fizetés előkészítése most nem sikerült. Próbáld meg újra.",
    errOrderRejected:
      "A rendelést nem tudtuk leadni. Nézd át a kosarat és a megadott adatokat.",
    errNotPlacedReleased:
      "A rendelés nem jött létre, a kártyás zárolást visszavontuk. A kosarad megmaradt, próbáld újra.",
    returnBeingChecked:
      "A fizetésedet ellenőrizzük. Ne fizess újra azonnal: ha a rendelés létrejött, e-mailben elküldjük. Ha néhány percen belül nem jön levél, nyomd meg a Megrendel gombot: előbb megnézzük, nem jött-e már létre.",
    errNotPlacedHoldKept:
      "Nem tudjuk biztosan, hogy a rendelésed létrejött-e, és a kártyádon zárolás maradhat. Menj végig újra a pénztáron: a Megrendel gomb előbb ellenőrzi, nem jött-e már létre. Ha egy tétel hiányzik a kosaradból, nem veszett el. Ha elakadsz, írj nekünk.",
    pickupLinesBack:
      "A bolti átvételes tételeidet visszatettük a kosárba, a rendelést még nem adtuk le. Nézd meg a végösszeget és a szállítást, mielőtt megrendeled.",
    otherCartStarted:
      "Közben új kosarat kezdtél. Az előző kosárhoz tartozó fizetésedet ellenőrizzük: ha a rendelés létrejött, e-mailben elküldjük. Ne rendeld meg újra.",
    otherCartStartedNoMail:
      "Közben új kosarat kezdtél. Az előző kosárhoz tartozó fizetésedet ellenőrizzük. Ne rendeld meg újra: ha kérdésed van, írj nekünk.",
    elsewherePaymentFailed:
      "A kártyás fizetés nem sikerült, a rendelést nem adtuk le. Ha másik böngészőben kezdted a rendelést, a kosarad ott vár: ott próbáld újra.",
    elsewhereReleased:
      "A rendelés nem jött létre, a kártyás zárolást visszavontuk. Ha másik böngészőben kezdted a rendelést, a kosarad ott vár: ott próbáld újra.",
    elsewhereChecking:
      "A fizetésedet ellenőrizzük. Ne rendeld meg újra: ha rövid időn belül nem kapsz visszaigazolást, írj nekünk.",
    errPaymentChanged:
      "A fizetés időközben megváltozott, ezért a rendelést nem adtuk le. Ellenőrizd a kosarat és a fizetési módot, majd nyomd meg a Megrendel gombot.",
    errOrderMadeNoPage:
      "A rendelésed létrejött, csak a visszaigazolást nem tudtuk betölteni. Ne rendeld meg újra: e-mailben is elküldjük.",
    orderAlreadyPlaced:
      "A rendelésedet már leadtuk, a visszaigazolásra viszünk.",
    errOrderFailed:
      "Lehet, hogy a rendelésed létrejött: frissítsd az oldalt, vagy nézd meg a visszaigazoló levelet, mielőtt újra próbálod.",
    errPieceHeld:
      "Ez a darab most egy másik vevő kosarában van, ezért nem tudod megrendelni. Próbáld újra később, vagy válassz hasonló darabot.",
    // ugyanez a darab nevével (több egyedi darabnál látszik, melyikről van szó); a név a bolt hibaüzenetéből jön
    errPieceHeldNamed:
      "{title}: ez a darab most egy másik vevő kosarában van, ezért nem tudod megrendelni. Próbáld újra később, vagy válassz hasonló darabot.",
    errNotEnoughStockReleased:
      "A rendelés nem jött létre, a kártyás zárolást visszavontuk. {title}: ebből nincs ennyi raktáron. Csökkentsd a darabszámot a kosárban (ha két sorban szerepel, töröld a fölösleget), és add le újra a rendelést.",
    errNotEnoughStock:
      "{title}: ebből nincs ennyi raktáron. Csökkentsd a darabszámot a kosárban (ha két sorban szerepel, töröld a fölösleget), és add le újra a rendelést.",
    errPersonalDiscountCoupon:
      "Ezt a kupont nem tudod felhasználni, mert saját kedvezményed van. Vedd le a kupont a kosárból, és próbáld újra.",
    errPhoneMissing:
      "A futáros és csomagpontos szállításhoz telefonszám kell. Menj vissza a Szállítás lépéshez, és add meg.",
    errPriceChanged:
      "Közben megváltozott a kosarad végösszege (például egy másik lapon módosítottad, vagy lejárt egy akció), ezért a kosarad frissült. Nézd át az új végösszeget, és add le újra a rendelést; a kártyádat nem terheltük.",
    errStalePage:
      "A rendelést most nem tudtuk elindítani. Frissítsd az oldalt, nézd át a végösszeget, és add le újra; a kártyádat nem terheltük.",
    errSplitDiscount:
      "Az élő állat miatt a kosarad két rendelésre bomlik, és így a kedvezmény nem érvényesíthető ugyanúgy. Add le az élő állatot külön kosárban, vagy távolítsd el a kupont, és próbáld újra.",
    errLegalMissing:
      "A rendelést most nem tudjuk fogadni: az ÁSZF és az adatkezelési tájékoztató még nincs közzétéve.",
    errAszfSave:
      "Az ÁSZF elfogadását most nem sikerült rögzíteni, ezért a fizetés nem indult el. Próbáld újra.",
  },
  orderConfirmed: {
    metaTitle: "Rendelés visszaigazolása",
    metaDescription: "Rendelés visszaigazolása az Acropora webshopjában.",
    thanksLong: "Köszönjük a rendelésed!",
    thanksShort: "Köszönjük!",
    success: "Rendelés sikeres",
    emailLine: "A rendeléshez megadott e-mail-cím:",
    hiddenTitle: "Ezt a rendelést itt nem tudjuk megmutatni",
    hiddenText:
      "Ha most rendeltél, a részleteket a visszaigazoló levélben találod. A rendelésszámoddal és az e-mail-címeddel itt is megnézheted.",
    hiddenSignIn: "Belépés",
    hiddenOrders: "Rendeléseim",
    hiddenView: "Rendelés megtekintése",
    hiddenContact: "Kapcsolat",
    openOrders: "Rendeléseim megnyitása",
    viewOrderGuest: "Rendelés megtekintése",
    backToShop: "Vissza a webshophoz",
    fulfilment: "Teljesítés",
    twoFulfilments: "A két teljesítés külön rendelésként követhető.",
    whatNext: "Mi történik ezután?",
    nextStep:
      "Összekészítjük a csomagot. A csomagszám akkor jelenik meg, amikor a csomagot feladtuk.",
    nextStepGls:
      "Összekészítjük a csomagot. A GLS csomagszám akkor jelenik meg, amikor a csomagot feladtuk.",
    nextStepTransfer:
      "A díjbekérőt e-mailben küldjük, 8 napos fizetési határidővel. A csomagot a befizetés beérkezése után állítjuk össze; a csomagszám akkor jelenik meg, amikor feladtuk.",
    pickupWhere: "Az átvétel helye: {name}, {address}.",
    pickupPayAtStore: "Az üzletben átvehető. Fizetés átvételkor.",
    pickupHours: "Nyitvatartás: {hours}.",
    pickupPartLabel: "Bolti átvételes rész",
    pickupPreparingTitle: "A bolti átvételes rendelésed még készül",
    pickupPreparingText:
      "Ez a lap magától frissül. Kérjük, ne rendeld meg újra.",
    pickupContactTitle: "A bolti átvételes rendelésed feldolgozás alatt van",
    pickupContactText:
      "Felvesszük veled a kapcsolatot. Kérjük, ne rendeld meg újra.",
    pickupDoneTitle: "A bolti átvételes rendelésed is létrejött",
    pickupUnknownTitle: "A rendelésed részleteit még ellenőrizzük",
    pickupUnknownText:
      "Ha egy kis idő múlva is ezt látod, töltsd újra a lapot. Kérjük, ne rendeld meg újra.",
    pickupNotInTotal:
      "A bolti átvételes rész összege nincs benne a végösszegben.",
    pickupCardHeld: "A kártyádon a két rész összege együtt van zárolva.",
    summary: "Rendelés összesítő",
    orderNumber: "Rendelésszám",
    payment: "Fizetés",
    total: "Végösszeg",
    orders: "Rendelések",
    company: "Cég",
    taxId: "Adószám",
    ordersCount: "{count} db",
    shippingFee: "Szállítás: {amount}",
    codFee: "Utánvét kezelési díj: {amount}",
    payOnReceipt: "Átvételkor fizetendő: {amount}",
    payCard: "Bankkártya",
    payCod: "Utánvét",
    payAtStore: "Fizetés átvételkor",
    labelStore: "{n}. Személyes átvétel",
    labelDelivery: "{n}. Kiszállítandó rendelés",
    labelGiftCard: "{n}. Ajándékkártya",
    giftCardByEmail: "E-mailben küldjük",
    nextStepGiftCard:
      "Az ajándékkártyát e-mailben küldjük el: azonnal, vagy a választott időpontban.",
    shopName: "Acropora üzlet",
    itemLine: "{title} · {quantity} db",
  },
  /** a hűségpont beváltása (Picasso, 2026-12-31): pénztár, kosár, fiók. Minden szám a bolt beállításából jön. */
  loyaltyPoints: {
    have: "{points} hűségpontod van",
    canTake: "Most {amount}-ot vonhatsz le vele.",
    canTakeAll: "Most {amount}-ot vonhatsz le vele, ez a teljes összeg.",
    apply: "Beváltom",
    fewer: "Kevesebbet váltok be",
    howMany: "Hány pontot váltasz be?",
    applyFewer: "Beváltás",
    between: "{min} és {max} között.",
    notBetween: "{min} és {max} közötti számot írj be.",
    applied: "Hűségpont: - {amount}",
    restNote:
      "A fennmaradó összeghez a fizetési módot a pontok beváltása után válaszd ki.",
    coversAll: "A pontjaid a teljes összeget fedezik, nincs mit fizetned.",
    remove: "Hűségpont levétele a rendelésről",
    noGiftCard:
      "Ajándékkártyát a pont mellett nem tudsz beváltani. Ha azt használnád, előbb vedd le a pontot.",
    underOrder: "{min}-os végösszegtől váltható be, még {missing} hiányzik.",
    withGiftCard:
      "Ajándékkártya mellett nem váltható be. Ha a pontot használnád, előbb vedd le a kártyát.",
    mixedCart:
      "Élő állat és szállítható áru együtt van a kosárban, ilyenkor a pont még nem váltható be. A pontjaid megmaradnak.",
    underPoints: "{min} ponttól váltható be.",
    unavailable:
      "A hűségpontjaidat most nem tudjuk lekérni. Próbáld újra később.",
    failed: "A pontjaidat most nem tudtuk beváltani. Próbáld újra.",
    removeFailed: "A pontot most nem tudtuk levenni. Próbáld újra.",
    signInAgain:
      "Lejárt a belépésed. Lépj be újra, és próbáld meg még egyszer.",
    refused:
      "A hűségpontjaidat így nem tudjuk levonni, ezért a rendelést még nem adtuk le. Vedd le a pontot a rendelésről, és ha van elég pontod, váltsd be újra.",
    accountTitle: "Hűségpontjaid",
    accountPoints: "{points} pont",
    accountRule:
      "1 pont {value}-ot ér. A webshopban {minOrder}-os végösszegtől, legalább {min} ponttal válthatod be.",
    accountEmpty: "A pontjaidat a bolt és a webshop közösen gyűjti.",
    accountUnavailable:
      "Az egyenleged most nem érhető el. Próbáld újra később.",
    accountOffEmpty: "1 pont {value}-ot ér. Beváltani most még nem tudod.",
    accountOff:
      "1 pont {value}-ot ér. A pontjaidat most nem tudod beváltani, de megmaradnak.",
    cart: "A pénztárban váltható be.",
    cartFrom: "A pénztárban váltható be, {min}-os végösszegtől.",
    signIn: "Belépve a hűségpontjaidat is beválthatod.",
  },
  guestOrder: {
    pageTitle: "Rendelés megtekintése",
    intro:
      "Add meg a rendelésszámot és a vásárláskor használt e-mail-címet, és megmutatjuk a rendelésed állapotát.",
    orderNumberLabel: "Rendelésszám",
    orderNumberHelp: "Megtalálod a visszaigazoló e-mailben.",
    emailLabel: "E-mail-cím",
    emailHelp: "Az a cím, amellyel rendeltél.",
    submit: "Rendelés megnézése",
    searching: "Keresés…",
    privacyNote:
      "Az adataidat csak a rendelés megkeresésére használjuk. [KITÖLTENDŐ: jogi ellenőrzés]",
    errorRequired: "Kérjük, töltsd ki ezt a mezőt.",
    errorEmail: "Ellenőrizd az e-mail-címet, valami hiányzik belőle.",
    errorNumber: "A rendelésszám csak számjegyekből áll.",
    errorNotFound:
      "Nem találtuk a rendelést ezekkel az adatokkal. Ellenőrizd a rendelésszámot és az e-mail-címet, vagy írj nekünk: " +
      CEG.email +
      ".",
    errorTooMany:
      "Túl sok sikertelen próbálkozás történt, ezért ez az oldal most nem használható. Próbáld újra később. " +
      `Az elállásodat vagy a hibát levélben (${CEG.email}) és telefonon (${CEG.telefon}) is jelezheted.`,
    errorCancelled:
      "Ezt a rendelést lemondtuk, mielőtt elhagyta volna a boltot, ezért ehhez nem tudunk nyilatkozatot vagy bejelentést fogadni. Ha kérdésed van, írj nekünk: " +
      CEG.email +
      ".",
    errorUnavailable:
      "Most nem tudjuk megmutatni a rendelést. Próbáld újra kicsit később, vagy írj nekünk: " +
      CEG.email +
      ".",
    splitNotice:
      "Ez a vásárlás két rendelésből áll, mert élő állat is volt benne. Az egyiket kiszállítjuk, a másikat, az élő állatokat a boltban veheted át.",
    blockShipped: "Kiszállítandó termékek",
    blockPickup: "Élő állatok, átvétel a boltban",
    orderNumber: "Rendelés #{number}",
    placedOn: "Leadva: {date}",
    statusHeading: "Állapot",
    paymentHeading: "Fizetés",
    itemsHeading: "Tételek",
    shippingLine: "Szállítás: {name}",
    totalLine: "Végösszeg",
    refundedLine: "Visszatérítve",
    pointsLine: "Hűségpont",
    pickupPoint: "Átvételi pont: {name}, {address}",
    pickupPointNameOnly: "Átvételi pont: {name}",
    carrierLine: "Szállító: {carrier}",
    trackingButton: "Csomag követése",
    trackingNumber: "Csomagszám: {number}",
    trackingNone:
      "A csomagszám akkor jelenik meg, amikor a futár átvette a csomagot.",
    trackingNoLink:
      "A követés most nem érhető el. A csomagszámmal megnézheted a szállító oldalán.",
    status: {
      pendingProcessing: {
        label: "Beérkezett",
        text: "Megkaptuk a rendelésedet.",
      },
      confirmed: {
        label: "Visszaigazolva",
        text: "Visszaigazoltuk a rendelésedet.",
      },
      stocking: {
        label: "Feldolgozás alatt",
        text: "Összeállítjuk a rendelésedet.",
      },
      outForDelivery: {
        label: "Úton van",
        text: "A csomagot átvette a futárszolgálat.",
      },
      readyForPickup: {
        label: "Átvehető",
        text: "A rendelésed átvehető.",
      },
      closed: {
        label: "Átvéve",
        text: "A rendelés lezárult.",
      },
      closedUnsuccessfully: {
        label: "Sikertelenül lezárt",
        text: "A rendelés nem teljesült. A kifizetett összeget ugyanazzal a fizetési móddal visszatérítjük, 14 napon belül.",
      },
      cancelled: {
        label: "Lemondva",
        text: "A rendelés nem teljesült.",
        maybePaid:
          "A rendelés nem teljesült. Ha már fizettél rá, a pénzedet visszakapod.",
      },
    },
    payment: {
      awaiting: {
        label: "Fizetésre vár",
        text: "A fizetés még nem érkezett meg. Előre utalásnál a díjbekérőn szereplő határidőig (8 nap) várjuk az összeget; ha addig nem érkezik meg, felvesszük veled a kapcsolatot.",
      },
      awaitingRelease: {
        label: "Fizetésre vár",
        text: "A kártyádon zárolt összeget feloldottuk, mert a termék később érkezik. Amikor megérkezik, e-mailben küldünk egy fizetési linket, azon tudod kifizetni a rendelést.",
      },
      awaitingLink: {
        label: "Fizetésre vár",
        text: "A fizetési linket e-mailben küldtük el. A link 6 napig érvényes, a harmadik napon emlékeztetőt küldünk. Ha addig nem érkezik meg a fizetés, a rendelést lezárjuk.",
      },
      paid: {
        label: "Kifizetve",
        text: "A fizetés megérkezett.",
      },
      returnedToGiftCard: {
        label: "Visszaírás az ajándékkártyára",
        text: "Az összeget visszaírjuk az ajándékkártyádra.",
      },
      advanceReceived: {
        label: "Előleg beérkezett",
        text: "Hátralék: {amount}",
        reference:
          "Kérjük, utaláskor a közleménybe írd be ezt a számot: {proformaNumber}",
      },
      refunded: {
        label: "Visszatérítve",
        text: "A visszatérítés megtörtént. Hogy a bankod mikor írja jóvá a számládon, az a banktól függ.",
      },
      partiallyRefunded: {
        label: "Részben visszatérítve",
        text: "A visszatérítés egy része megtörtént. Hogy a bankod mikor írja jóvá a számládon, az a banktól függ.",
      },
    },
    refunds: {
      giftCard: {
        done: "Visszaírtuk az ajándékkártyádra",
        pending: "Visszaírjuk az ajándékkártyádra",
      },
      card: {
        done: "Visszatérítettük a bankkártyádra",
        pending: "Visszatérítjük a bankkártyádra",
      },
      cardHold: {
        done: "Feloldottuk a zárolást a bankkártyádon",
        pending: "Feloldódik a zárolás a bankkártyádon",
      },
      transfer: {
        done: "Visszautaltuk a bankszámládra",
        pending: "Visszautaljuk a bankszámládra",
      },
      other: { done: "Visszatérítettük", pending: "Visszatérítjük" },
      points: {
        done: "Visszaírtuk a hűségpontjaidat",
        pending: "Visszaírjuk a hűségpontjaidat",
      },
      pointsAmount: "{count} pont",
      bankNote: "Hogy a bankod mikor írja jóvá a számládon, az a banktól függ.",
    },
    invoice: {
      button: "Számla letöltése",
      searching: "Számla keresése…",
      none: "A számla még nem készült el. A számlát a csomag feladásakor állítjuk ki, előre utalásnál a kifizetéskor. Amint elkészül, itt tölthető le.",
      error:
        "A számlát most nem tudjuk letölteni. Próbáld újra később, vagy írj nekünk.",
      typeInvoice: "Számla",
      typeAdvance: "Előlegszámla",
      typeFinal: "Végszámla",
      typeCorrection: "Helyesbítő számla",
      download: "{type} letöltése: {number}",
      downloadNoNumber: "{type} letöltése",
    },
    problem: {
      openButton: "Probléma a szállítmánnyal",
      title: "Probléma a szállítmánnyal",
      intro:
        "Írd le, mi történt, és ha tudsz, csatolj fényképet. Minél előbb jelzed, annál gyorsabban tudunk segíteni.",
      liveNote:
        "Élő állatnál kérjük, a hibát még az átvétel napján, vagy minél előbb jelezd, fényképpel. A gyors jelzés és a kép segít, hogy gyorsan dönthessünk. [KITÖLTENDŐ: pontos jelzési határidő és annak jogi megfogalmazása]",
      itemsLabel: "Melyik terméket érinti?",
      kindLabel: "Mi a probléma?",
      kindPlaceholder: "Válassz…",
      kindAnimalDead: "Az állat elpusztult",
      kindAnimalHurt: "Az állat sérült vagy beteg",
      kindItemDamaged: "A termék sérült vagy hibás",
      kindItemMissing: "Hiányzik egy tétel",
      kindOther: "Más",
      receivedLabel: "Mikor vetted át a csomagot?",
      descriptionLabel: "Mi történt pontosan?",
      descriptionHelp: "Röviden írd le, mit látsz.",
      phoneLabel: "Telefonszám (nem kötelező)",
      phoneHelp: "Ha gyorsabban tudunk segíteni telefonon, itt érhetünk el.",
      photosLabel: "Fényképek",
      photosHelp:
        "Az állatról és a csomagolásról is készíts képet, lehetőleg jó fényben.",
      addPhoto: "Kép hozzáadása",
      removePhoto: "Eltávolítás",
      photoErrorSize:
        "Ez a fájl túl nagy. A legnagyobb engedélyezett méret: 5 MB.",
      photoErrorType:
        "Ez a fájltípus nem támogatott. Használj JPG vagy PNG képet.",
      photoErrorCount: "Legfeljebb 5 képet csatolhatsz.",
      photoErrorUpload: "A(z) {name} képet nem tudtuk feltölteni.",
      submit: "Bejelentés elküldése",
      sending: "Küldés…",
      close: "Bezárás",
      errorItems: "Jelölj meg legalább egy terméket.",
      errorKind: "Válaszd ki, mi a probléma.",
      errorDescription: "Írd le röviden, mi történt.",
      errorPhone:
        "A telefonszám csak számjegyet, szóközt, plusz- és kötőjelet tartalmazhat.",
      errorDuplicate:
        "Erről a problémáról már van bejelentésed. Az ügy azonosítóját a rendelésed alatt, a „Már leadott bejelentéseid” részben találod.",
      errorSend:
        "A bejelentést most nem tudtuk elküldeni. A beírt adataid megmaradtak, próbáld újra. Ha nem sikerül, írj nekünk: " +
        CEG.email +
        ".",
      reportsTitle: "Már leadott bejelentéseid",
      reportRef: "Ügy azonosítója: {id}",
      stageReceived: "Beérkezett",
      stageInProgress: "Átvette a csapatunk",
      done: "Megkaptuk a bejelentésedet. Az ügy azonosítója: {id}. 2 munkanapon belül jelentkezünk.",
    },
    payLink: {
      pageTitle: "Rendelés fizetése",
      eyebrow: "RENDELÉS FIZETÉSE",
      openTitle: "Kifizetheted a rendelésedet",
      orders: "Rendelés: {numbers}",
      ordersJoin: " és ",
      amountLabel: "FIZETENDŐ",
      validUntil:
        "A link {date} végéig érvényes. A csomagot a fizetés után indítjuk.",
      paymentHeading: "Fizetés",
      firstOrder: "A rendelésed (#{number})",
      pickupOrder: "Bolti átvételes rendelésed (#{number})",
      paidTitle: "Köszönjük, a fizetésed megérkezett",
      paidText: "A rendelésed feldolgozását folytatjuk.",
      expiredTitle: "Ez a fizetési link lejárt",
      expiredText: "Írj nekünk a webshop@acropora.hu címre, és segítünk.",
      supersededTitle: "Ez a fizetési link már nem érvényes",
      supersededText:
        "Ha van újabb fizetési linked, azt használd; kérdés esetén írj a webshop@acropora.hu címre.",
      failed:
        "A fizetés most nem sikerült. Próbáld meg újra néhány perc múlva.",
      // a webshop 4xx válaszainak kódja szerint választott mondatok (t-20261203-backend-4xx-kod), a webshop magyar mondata betűre
      refusal: {
        paid: "Ezt a rendelést már kifizetted, köszönjük!",
        expired: "Ez a fizetési link lejárt. Írj nekünk, és segítünk.",
        superseded:
          "Ez a fizetési link már nem érvényes. Ha van újabb fizetési linked, azt használd; kérdés esetén írj a webshop@acropora.hu címre.",
        inProgress:
          "A fizetésed már folyamatban van. Frissítsd az oldalt néhány másodperc múlva.",
        notConfirmed:
          "A kártyás fizetés még nem ment végbe, a kártyádat nem terheltük meg. Próbáld újra.",
        notFound: "A fizetési link nem található.",
        tooMany: "Túl sok próbálkozás. Próbáld újra pár perc múlva.",
      },
      cardDeclined:
        "A kártyás fizetés nem sikerült. Próbáld újra, vagy próbálj másik kártyát.",
      cardUnavailable:
        "A kártyás fizetés most nem érhető el. Írj nekünk, és segítünk.",
      belowMinimum:
        "Ilyen kis összeget bankkártyával nem lehet kifizetni. Írj nekünk a webshop@acropora.hu címre, és segítünk.",
      payButton: "Fizetés: {amount}",
    },
    withdrawal: {
      openButton: "Elállás a szerződéstől",
      title: "Elállás a szerződéstől",
      intro:
        "Jelöld meg azokat a termékeket, amelyektől el szeretnél állni, és írd be a neved. [KITÖLTENDŐ: jogi ellenőrzés]",
      // Balázs 2026-12-15 14:03 UTC (4A): az Elállás oldalon, az ÁSZF-hez nem nyúlunk; élesítés előtt a jogi ellenőrzés (K9) mér
      codFeeNote:
        "Az utánvét kezelési díja elállás esetén nem jár vissza, mert a szállítási szolgáltatás része.",
      itemsLabel: "Melyik termékektől állsz el?",
      nameLabel: "A neved",
      nameHelp: "Ezzel a névvel adod le az elállási nyilatkozatot.",
      next: "Tovább a megerősítéshez",
      confirmTitle: "Ellenőrizd a nyilatkozatot",
      confirmText:
        "Ezzel kijelented, hogy elállsz a szerződéstől a(z) {number} számú rendelés következő termékeinél:",
      confirmName: "A nyilatkozat neve: {name}",
      irreversibleLead:
        "A nyilatkozat elküldése után a boltban nem vonható vissza. Kérdés esetén ",
      irreversibleWrite: "írj nekünk",
      irreversibleOr: " vagy ",
      irreversibleCall: "hívj minket",
      confirmButton: "Elállás megerősítése",
      back: "Vissza a szerkesztéshez",
      sending: "Küldés…",
      close: "Bezárás",
      errorItems: "Jelölj meg legalább egy terméket.",
      errorName: "Add meg a nevedet.",
      errorDuplicate:
        "A kijelölt tételekről már van elállási nyilatkozatod. Az azonosítóját a rendelésed alatt, a „Már leadott elállási nyilatkozataid” részben találod.",
      errorUnknown:
        "Az elállási nyilatkozat elküldése közben hiba történt, és nem tudjuk, megérkezett-e. Nézd meg a rendelésed alatt a „Már leadott elállási nyilatkozataid” részt: ha ott megjelenik, nincs több teendőd. Ha nem, próbáld újra, vagy írj nekünk: " +
        CEG.email +
        ".",
      errorSend:
        "Az elállási nyilatkozatot most nem tudtuk elküldeni. A beírt adataid megmaradtak, próbáld újra. Ha nem sikerül, írj nekünk: " +
        CEG.email +
        ".",
      done: "Megkaptuk az elállási nyilatkozatodat. Az azonosítója: {id}. Az átvételét e-mailben is visszaigazoljuk. A terméket a nyilatkozattól számított 14 napon belül küldd vissza nekünk; a határidőt megtartod, ha addig feladod. A visszaküldés közvetlen költségét te viseled; utánvéttel vagy portósan feladott csomagot nem tudunk átvenni. A kifizetett összeget a szállítási díjjal együtt a nyilatkozat beérkezésétől számított 14 napon belül visszautaljuk, ugyanazzal a fizetési móddal, amellyel fizettél, többletköltség nélkül. A szállítási díjat a legolcsóbb szállítási mód díjáig térítjük vissza. A visszautalást addig visszatarthatjuk, amíg a termék vissza nem érkezik hozzánk, vagy amíg nem igazolod, hogy feladtad.",
      donePartial:
        "Ezekről a tételekről korábban már leadtál nyilatkozatot, ezeket nem rögzítettük újra: {items}",
      listTitle: "Már leadott elállási nyilatkozataid",
      listRef: "Azonosító: {id}",
      liveAnimal: "[KITÖLTENDŐ: jogi szöveg élő állatra]",
    },
  },
  // the page a telephone order's link opens (`/kosar-link`)
  phoneCart: {
    pageTitle: "A kosarad",
    eyebrow: "TELEFONOS RENDELÉS",
    title: "Összeállítottuk a kosaradat",
    closedTitle: "Telefonos rendelés",
    intro:
      "Nézd át a tételeket, majd add meg a kért adatot. A rendelést a pénztárban te adod le.",
    loading: "Betöltés…",
    itemsTotal: "Tételek összesen",
    shippingNote: "A szállítási díjat a pénztárban látod.",
    validUntil: "A link {date} végéig érvényes.",
    answerLabel: "Irányítószám vagy telefonszám",
    answerLabelPostcode: "Szállítási irányítószám",
    answerLabelPhone: "Telefonszám",
    empty: "Ez a kosár most üres. Írj nekünk, és segítünk: " + CEG.email + ".",
    replaceQuestion:
      "Ebben a böngészőben már van egy másik kosarad. Ha folytatod, azt ez a kosár váltja fel.",
    replace: "Lecserélem erre",
    keep: "Megtartom a mostanit",
    submit: "Tovább a kosárhoz",
    submitting: "Ellenőrzés…",
    mismatch:
      "A megadott adat nem egyezik. Azt add meg, amit a telefonban mondtál.",
    held: "Ez az egyedi darab most más kosarában van: {names}. Amíg ott van, nem tudod megrendelni.",
    heldUnnamed:
      "A kosaradban lévő egyik egyedi darab most más kosarában van. Amíg ott van, nem tudod megrendelni.",
    completed: "Ezt a rendelést már leadtad, köszönjük!",
    superseded: "Ez a link már nem érvényes. Ha kaptál újabbat, azt használd.",
    expired: "Ez a link lejárt. Írj nekünk, és segítünk: " + CEG.email + ".",
    locked:
      "Túl sok hibás próbálkozás volt, ezért ez a link lezárult. Írj nekünk: " +
      CEG.email +
      ".",
    notFound:
      "Ez a link nem található. Nyisd meg újra a levélben kapott linket, vagy írj nekünk: " +
      CEG.email +
      ".",
    tooMany: "Túl sok próbálkozás volt. Próbáld újra néhány perc múlva.",
    failed: "Most nem sikerült. Próbáld újra néhány perc múlva.",
  },
} as const
