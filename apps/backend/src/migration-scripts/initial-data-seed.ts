import { MedusaContainer } from "@medusajs/framework";
import {
  ContainerRegistrationKeys,
  MedusaError,
  ModuleRegistrationName,
  Modules,
} from "@medusajs/framework/utils";
import {
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createShippingOptionsWorkflow,
  createStockLocationsWorkflow,
  createTaxRegionsWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateShippingOptionsWorkflow,
} from "@medusajs/medusa/core-flows";

/**
 * The settings this shop actually runs on, so they are typed once and not twice.
 *
 * WHY THIS FILE CHANGED COMPLETELY. Until now it held Medusa's factory example:
 * British, German, Danish, Swedish, French and Italian regions, a "Default
 * Sales Channel" described as "Created by Medusa", and two example shipping
 * options at 10 EUR. Not one line of it was ours. Balázs asked whether the
 * settings that exist on the test machine have to be typed again on production;
 * the answer is no, and this is where that answer lives.
 *
 * All seven values were MEASURED on the test machine on 2026-09-02 by acrobot,
 * with direct read-only SQL, and not derived from names. Where a name looked
 * obvious it was still asked for: the region is called "Hungary", not
 * "Magyarország" - the Hungarian form was a guess in the request and would have
 * produced a second, wrong region.
 *
 * ===================================================================
 * WHAT THIS SCRIPT DOES NOT DO, AND WILL NOT
 * ===================================================================
 *
 * IT CREATES NO SECRETS. Two publishable/secret keys exist on the test machine;
 * production needs NEW ones, issued by hand. A key in a seed is a key in the
 * repository, and this repository is public - see `scripts/scan-secrets.mjs`
 * for what that costs.
 *
 * IT WRITES NO `shipping_payment_rule` ROWS, AND SINCE CARD e0e2378b THERE IS NO
 * NEED: the table is the checkout's only source of the payment matrix, and the
 * module's own migration (`Migration20261118220000`) fills an empty table with
 * the recorded pairs (`SHIPPING_PAYMENT_RULE_SEED`). Writing them here too would
 * be a second writer of the same decision.
 *
 * IT ATTACHES NO SHIPPING RULES. The `shipping_class` rules are applied by
 * `src/scripts/configure-shipping-rules.ts`, which reads the role bindings and
 * runs dry by default. Duplicating that logic here would give two places to
 * change and one to forget.
 *
 * IT DOES NOT RUN ITSELF ANYWHERE. Writing to the live shop needs Balázs's
 * permission for that occasion, every time.
 *
 * ===================================================================
 * THE ONE THING IT CANNOT CARRY ACROSS, AND THE REASON IS STRUCTURAL
 * ===================================================================
 *
 * `CreateShippingOptionDTO` has NO `id` field - measured in the installed
 * package. Medusa generates the id, and a caller cannot ask for a specific one.
 *
 * That matters more here than it would elsewhere, because this codebase
 * identifies shipping options BY ID in three places: the role table in
 * `workflows/utils/shipping-option-roles.ts`, the calculated-pricing contract
 * (`data.id` equals the option's own id), and the six `ACROPORA_SO_*`
 * overrides.
 *
 * So on a fresh database the five other settings transfer exactly, and the
 * shipping options do NOT: their ids are new. This script therefore prints the
 * six override lines at the end, ready to paste, and says what breaks without
 * them. A plan that promised the same guarantee for all seven would have failed
 * at the sixth, in production.
 *
 * ===================================================================
 * IDEMPOTENT, BECAUSE THE FACTORY VERSION WAS NOT
 * ===================================================================
 *
 * The factory seed left twenty-one sales channels and twenty-eight API keys on
 * the test machine, which is what running a non-idempotent seed repeatedly
 * looks like. Every step here asks whether the thing exists first, by name, and
 * skips it if it does. Running this twice creates nothing the second time.
 */

/**
 * A MERT ERTEKEK, EXPORTALVA, HOGY ALLITAST LEHESSEN RAJUK TENNI.
 *
 * Eddig modul-szintu, nem exportalt konstansok voltak, es ezert SEMMI nem
 * merte oket: egy elirt nev vagy egy kiesett szallitasi mod ugyanugy lefordult
 * volna. Egy seed, ami het mert erteket ir be, es amirol egyetlen allitas sem
 * szol, pontosan az az alak, amit a lapunk "megneveztem a lyukat, es kikuldtem
 * rajta a funkciot" nev alatt gyujt.
 *
 * A HOZZA TARTOZO TESZT (`__tests__/initial-data-seed.unit.spec.ts`) a MERESt
 * tartalmazza kulon leirva, nem ebbol szamolja -- kulonben az allitas azt
 * mondana, hogy a konstans egyenlo onmagaval.
 */
const REGIO_NEVE = "Hungary";
const CSATORNA_NEVE = "Acropora Webshop";
const RAKTAR_NEVE = "Acropora Budapest";
const PICKUP_SET_NEVE = "Acropora Budapest pick up";
const SHIPPING_SET_NEVE = "Acropora Budapest shipping";
const PICKUP_ZONA = "Bolti átvétel";
const SHIPPING_ZONA = "Házhozszállítás";

/**
 * A hat szállítási mód, a szerepével együtt.
 *
 * A NEVEK ÉS A SORREND a `workflows/utils/shipping-option-roles.ts` táblájából
 * valók, hogy a kiírt környezeti változók és a szerep-tábla ne tudjanak
 * elcsúszni. A `calculated` mezők a mérésből: öt tétel calculated, egy flat.
 */
const SZALLITASI_MODOK = [
  {
    name: "Bolti átvétel",
    env: "ACROPORA_SO_PICKUP",
    zona: PICKUP_ZONA,
    calculated: false,
  },
  {
    name: "GLS házhozszállítás",
    env: "ACROPORA_SO_GLS_HOME",
    zona: SHIPPING_ZONA,
    calculated: true,
  },
  {
    name: "GLS csomagpont",
    env: "ACROPORA_SO_GLS_POINT",
    zona: SHIPPING_ZONA,
    calculated: true,
  },
  {
    name: "GLS nehézáru házhozszállítás",
    env: "ACROPORA_SO_GLS_HEAVY_HOME",
    zona: SHIPPING_ZONA,
    calculated: true,
  },
  {
    name: "GLS nehézáru csomagpont",
    env: "ACROPORA_SO_GLS_HEAVY_POINT",
    zona: SHIPPING_ZONA,
    calculated: true,
  },
  {
    name: "Foxpost csomagpont",
    env: "ACROPORA_SO_FOXPOST",
    zona: SHIPPING_ZONA,
    calculated: true,
  },
] as const;

/**
 * A SEED HET TETELE, EGY HELYEN, OLVASHATO ALAKBAN.
 *
 * Nem uj forras: ugyanazokat a konstansokat mutatja meg, amikbol a szkript
 * dolgozik. Azert all itt, hogy a teszt ne a fuggveny FUTASABOL kovetkeztessen
 * (ahhoz adatbazis kellene), hanem az ERTEKEKET nezhesse meg.
 */
export const SEED_SETTINGS = {
  regio: { nev: REGIO_NEVE, penznem: "huf" },
  ado: { orszag: "hu", kulcsNeve: "Áfa", kulcsKodja: "HU_VAT_27", szazalek: 27 },
  csatorna: CSATORNA_NEVE,
  raktar: RAKTAR_NEVE,
  szallitasiModok: SZALLITASI_MODOK,
  fizetesiSzolgaltatok: [
    "pp_system_default",
    "pp_acropora_cod",
    // elore utalas (bb3a6bd5)
    "pp_acropora_transfer",
  ],
} as const;

/**
 * AZ ADOTERULET BEMENETE, KULON ES EXPORTALVA -- EZ A VARRAT.
 *
 * MIERT NEM MARADT A HIVASBAN. A `code` hianya 2026-09-03-an eles futason
 * bukott el, es az elso javitas csak a KONSTANST allitotta (van-e kodja). Az
 * viszont epp az a trivialis allitas, amit magunknak tiltunk: ha valaki a
 * `code:` sort a HIVASBOL veszi ki, a konstans valtozatlan marad, a spec zold,
 * es a szkript ugyanugy hagy maga utan kulcs nelkuli adoteruletet.
 *
 * Igy viszont a hivasnak ATADOTT objektum maga is megnezheto, adatbazis nelkul.
 * Ez ugyanaz az elv, amit a teszt-duplaknal hasznalunk: amit a HIVO hasznal, de
 * a teszt nem allit, az a biztos hiba helye.
 */
export function adoteruletBemenet() {
  return [
    {
      country_code: SEED_SETTINGS.ado.orszag,
      provider_id: "tp_system",
      // A `default_tax_rate` MAGA az alapertelmezes: a tipusban nincs
      // `is_default` mezo, es a fordito ezt meg is mondta. A mert
      // "is_default igaz" allapotot eppen ez allitja elo.
      //
      // A `code` KOTELEZO, es ezt eles futas mondta meg, nem a tipus:
      // `Value for TaxRate.code is required, 'undefined' found`. A workflow
      // ekkor MAR letrehozta az adoterulet sorat, es csak a kulcs bukott el
      // rajta -- az eles boltban ezert allt egy magyar adoterulet NULLA
      // kulccsal, keszen allonak latszva.
      default_tax_rate: {
        name: SEED_SETTINGS.ado.kulcsNeve,
        code: SEED_SETTINGS.ado.kulcsKodja,
        rate: SEED_SETTINGS.ado.szazalek,
      },
    },
  ];
}

/** The providers of the seeded shipping options: the flat ones are manual, the calculated ones are ours. */
const FLAT_PROVIDER = "manual_manual";
const CALCULATED_PROVIDER = "acropora_shipping";

/**
 * THE STOCK LOCATION'S LINKS (card 6eaf0d3c). A shipping option is refused unless its zone's fulfillment set hangs on a
 * stock location that has the option's provider enabled ("Providers (manual_manual) are not enabled for the service
 * location"). On the running shops these links were made in the admin, so only an empty database showed the gap. Only
 * what is missing is returned: a set that already hangs on a location stays there.
 */
export function missingLocationLinks(
  locationId: string,
  enabledProviders: readonly string[],
  sets: readonly { id: string; linked: boolean }[],
) {
  const location = { stock_location_id: locationId };
  return [
    ...[FLAT_PROVIDER, CALCULATED_PROVIDER]
      .filter((id) => !enabledProviders.includes(id))
      .map((fulfillment_provider_id) => ({
        [Modules.STOCK_LOCATION]: location,
        [Modules.FULFILLMENT]: { fulfillment_provider_id },
      })),
    ...sets
      .filter((set) => !set.linked)
      .map((set) => ({
        [Modules.STOCK_LOCATION]: location,
        [Modules.FULFILLMENT]: { fulfillment_set_id: set.id },
      })),
  ];
}

export default async function initial_data_seed({
  container,
}: {
  container: MedusaContainer;
}) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const fulfillmentModuleService = container.resolve(
    ModuleRegistrationName.FULFILLMENT,
  );

  /** Létezik-e már egy adott nevű sor. Ez az idempotencia egyetlen eszköze. */
  const letezik = async (entity: string, name: string) => {
    const { data } = await query.graph({
      entity,
      fields: ["id", "name"],
      filters: { name },
    });
    return data?.[0] ?? null;
  };

  /**
   * A SZALLITASI MODNAL A PUSZTA LETEZES NEM ELEG, ezert kap sajat lekerdezest.
   *
   * A szamitott arazasu mod ketreszes: eloszor letrejon, aztan egy MASODIK
   * hivas irja bele a sajat azonositojat (`data.id`). A ketto kozott a sor mar
   * letezik, de meg hasznalhatatlan -- es eles futason pontosan itt szakadt meg
   * a szkript, tehat ez az allapot nem elmeleti.
   *
   * A nevre szuro `letezik` ilyenkor "megvan, kihagyom" valaszt adna, es a
   * hianyzo visszairas SOHA nem potlodna. Ezert kell ide a `data` mezo is.
   */
  const letezoSzallitasiMod = async (name: string) => {
    const { data } = await query.graph({
      entity: "shipping_option",
      fields: ["id", "name", "data"],
      filters: { name },
    });
    return data?.[0] ?? null;
  };

  // --- 1. RÉGIÓ -----------------------------------------------------------
  let region = await letezik("region", REGIO_NEVE);
  if (region) {
    logger.info(`A(z) "${REGIO_NEVE}" régió már létezik, kihagyva.`);
  } else {
    const { result } = await createRegionsWorkflow(container).run({
      input: {
        regions: [
          {
            name: SEED_SETTINGS.regio.nev,
            currency_code: SEED_SETTINGS.regio.penznem,
            countries: [SEED_SETTINGS.ado.orszag],
            // MIND ENGEDELYEZVE a teszt gepen. A pp_acropora_cod a sajat
            // utanvet-szolgaltatonk, a pp_acropora_transfer az elore utalase
            // (bb3a6bd5), a pp_system_default a beepitett.
            payment_providers: [...SEED_SETTINGS.fizetesiSzolgaltatok],
          },
        ],
      },
    });
    region = result[0];
    logger.info(
      `Régió létrehozva: ${SEED_SETTINGS.regio.nev} (${SEED_SETTINGS.regio.penznem})`,
    );
  }

  // --- 2. ADÓTERÜLET ÉS A 27 SZÁZALÉKOS KULCS -----------------------------
  const { data: adoteruletek } = await query.graph({
    entity: "tax_region",
    fields: ["id", "country_code"],
    filters: { country_code: SEED_SETTINGS.ado.orszag },
  });
  if (adoteruletek?.length) {
    logger.info("A magyar adóterület már létezik, kihagyva.");
  } else {
    await createTaxRegionsWorkflow(container).run({
      input: adoteruletBemenet(),
    });
    logger.info(
      `Adóterület létrehozva: ${SEED_SETTINGS.ado.orszag}, ` +
        `${SEED_SETTINGS.ado.szazalek} százalékos alapkulccsal.`,
    );
  }

  // --- 3. ÉRTÉKESÍTÉSI CSATORNA -------------------------------------------
  let csatorna = await letezik("sales_channel", CSATORNA_NEVE);
  if (csatorna) {
    logger.info(`A(z) "${CSATORNA_NEVE}" csatorna már létezik, kihagyva.`);
  } else {
    const { result } = await createSalesChannelsWorkflow(container).run({
      input: { salesChannelsData: [{ name: CSATORNA_NEVE }] },
    });
    csatorna = result[0];
    logger.info(`Értékesítési csatorna létrehozva: ${CSATORNA_NEVE}`);
  }

  // --- 4. RAKTÁR ----------------------------------------------------------
  let raktar = await letezik("stock_location", RAKTAR_NEVE);
  if (raktar) {
    logger.info(`A(z) "${RAKTAR_NEVE}" raktár már létezik, kihagyva.`);
  } else {
    const { result } = await createStockLocationsWorkflow(container).run({
      input: {
        locations: [
          {
            name: RAKTAR_NEVE,
            // A PONTOS UTCA NEM VOLT A MERESBEN, es nem talalom ki: a varos es
            // az orszag a nevbol es a regiobol kovetkezik, az utca ures marad,
            // ugyanugy, ahogy a gyari peldaban is ures volt. Ha szamit, a Medusa
            // adminban egy sor.
            address: { city: "Budapest", country_code: "hu", address_1: "" },
          },
        ],
      },
    });
    raktar = result[0];
    logger.info(`Raktár létrehozva: ${RAKTAR_NEVE}`);

    await linkSalesChannelsToStockLocationWorkflow(container).run({
      input: { id: raktar.id, add: [csatorna.id] },
    });
    logger.info("A raktár és az értékesítési csatorna összekötve.");
  }

  // --- 5. FULFILLMENT SETEK ÉS ZÓNÁK --------------------------------------
  //
  // KETTO A MIENK: egy pickup (bolti atvetel) es egy shipping (hazhozszallitas),
  // mindketto magyar orszag-zonaval. A gyari "European Warehouse delivery" NEM
  // kerul letrehozasra: az a peldabol valo.
  const { data: meglevoSetek } = await query.graph({
    entity: "fulfillment_set",
    fields: ["id", "name", "type", "service_zones.id", "service_zones.name", "locations.id"],
  });
  const setNevSzerint = new Map(
    (meglevoSetek ?? []).map((s: { name: string }) => [s.name, s]),
  );

  const setEloallit = async (
    name: string,
    type: "pickup" | "shipping",
    zona: string,
  ) => {
    const meglevo = setNevSzerint.get(name);
    if (meglevo) {
      logger.info(`A(z) "${name}" fulfillment set már létezik, kihagyva.`);
      return meglevo;
    }
    const letrehozott = await fulfillmentModuleService.createFulfillmentSets({
      name,
      type,
      service_zones: [
        { name: zona, geo_zones: [{ country_code: "hu", type: "country" }] },
      ],
    });
    logger.info(`Fulfillment set létrehozva: ${name} (${type})`);
    return letrehozott;
  };

  const pickupSet = await setEloallit(PICKUP_SET_NEVE, "pickup", PICKUP_ZONA);
  const shippingSet = await setEloallit(
    SHIPPING_SET_NEVE,
    "shipping",
    SHIPPING_ZONA,
  );

  const zonaAzonosito = (set: unknown, nev: string) => {
    const zonak = (set as { service_zones?: { name: string; id: string }[] })
      .service_zones;
    const zona = zonak?.find((z) => z.name === nev);
    if (!zona) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Nem találom a(z) "${nev}" szolgáltatási zónát. A seed itt megáll, mert egy zóna nélkül a szállítási módok rossz helyre kerülnének.`,
      );
    }
    return zona.id;
  };

  // The options below are only accepted once the warehouse carries their providers and the two sets.
  const {
    data: [location],
  } = await query.graph({
    entity: "stock_location",
    fields: ["id", "fulfillment_providers.id"],
    filters: { id: raktar.id },
  });
  const links = missingLocationLinks(
    raktar.id,
    ((location?.fulfillment_providers ?? []) as ({ id: string } | null)[]).flatMap((p) => (p ? [p.id] : [])),
    ([pickupSet, shippingSet] as unknown as { id: string; locations?: unknown[] }[]).map((set) => ({
      id: set.id,
      linked: (set.locations ?? []).filter(Boolean).length > 0,
    })),
  );
  if (links.length) {
    await container.resolve(ContainerRegistrationKeys.LINK).create(links);
    logger.info(`A raktárhoz ${links.length} hiányzó kapcsolat létrejött (szállítási szolgáltatók, fulfillment setek).`);
  }

  // A SZALLITASI PROFIL A GYARI, es ez szandekos: a teszt gepen is egyetlen
  // profil all, a "Default Shipping Profile". Nem cserelni valo.
  const { data: profilok } = await query.graph({
    entity: "shipping_profile",
    fields: ["id", "name"],
  });
  const profil = profilok?.[0];
  if (!profil) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Nincs szállítási profil. A seed itt megáll: profil nélkül egyetlen szállítási mód sem hozható létre.",
    );
  }

  // --- 6. A HAT SZÁLLÍTÁSI MÓD --------------------------------------------
  const kiirandoAzonositok: { env: string; id: string }[] = [];

  for (const mod of SZALLITASI_MODOK) {
    const meglevo = await letezoSzallitasiMod(mod.name);
    if (meglevo) {
      kiirandoAzonositok.push({ env: mod.env, id: meglevo.id });

      const onhivatkozas = (meglevo.data as Record<string, unknown> | null)?.id;

      if (mod.calculated && onhivatkozas !== meglevo.id) {
        // A FELIG LETREHOZOTT MOD POTLASA. Eles futason ez az allapot elo is
        // allt: a mod letrejott, a visszairas viszont elbukott, es a szkript
        // kilepett. Kihagyni ilyenkor annyit jelentene, hogy a sor orokre
        // hasznalhatatlan marad, es semmi nem hivja fel ra a figyelmet.
        await updateShippingOptionsWorkflow(container).run({
          input: [{ id: meglevo.id, data: { id: meglevo.id } }],
        });
        logger.info(
          `A(z) "${mod.name}" szállítási mód létezett, de önhivatkozás nélkül. Pótolva.`,
        );
      } else {
        logger.info(`A(z) "${mod.name}" szállítási mód már létezik, kihagyva.`);
      }

      continue;
    }

    const zonaId = zonaAzonosito(
      mod.zona === PICKUP_ZONA ? pickupSet : shippingSet,
      mod.zona,
    );

    // A KET ALAK KULON AG, ES NEM EGY OBJEKTUM FELTETELES MEZOKKEL.
    //
    // A `price_type` DISZKRIMINAL: a flat alak megkoveteli a `prices` tombot, a
    // calculated pedig tiltja. Az elso valtozatom egy objektumot epitett
    // feltételes spreadekkel, es a fordito jogosan utasitotta el -- pontosan azt
    // az ellenorzest utotte ki, ami itt a leghasznosabb.
    const kozos = {
      name: mod.name,
      service_zone_id: zonaId,
      shipping_profile_id: profil.id,
      type: { label: mod.name, description: mod.name, code: mod.env },
    };

    const { result } = await createShippingOptionsWorkflow(container).run({
      input: [
        mod.calculated
          ? {
              ...kozos,
              price_type: "calculated" as const,
              provider_id: CALCULATED_PROVIDER,
            }
          : {
              ...kozos,
              price_type: "flat" as const,
              provider_id: FLAT_PROVIDER,
              data: { id: "manual-fulfillment" },
              // A BOLTI ATVETEL ARA NULLA, ES KI VAN IRVA, NEM ELHAGYVA. Egy ar
              // nelkuli flat opcio MAST jelent, mint egy nulla forintos: az
              // elso arazatlan, a masodik ingyenes.
              prices: [
                { currency_code: "huf", amount: 0 },
                { currency_code: "eur", amount: 0 },
                { currency_code: "usd", amount: 0 },
              ],
            },
      ],
    });

    const letrehozott = result[0];
    kiirandoAzonositok.push({ env: mod.env, id: letrehozott.id });

    // A SZAMITOTT ARAZAS SZERZODESE: a szolgaltato option data-jaban a `data.id`
    // MEGEGYEZIK az opcio sajat azonositojaval. Ezt csak a letrehozas UTAN lehet
    // beallitani, mert az azonositot a Medusa generalja.
    if (mod.calculated) {
      await updateShippingOptionsWorkflow(container).run({
        input: [{ id: letrehozott.id, data: { id: letrehozott.id } }],
      });
    }

    logger.info(
      `Szállítási mód létrehozva: ${mod.name} (${mod.calculated ? "calculated" : "flat"})`,
    );
  }

  // --- A HAT SOR, AMIT KÉZZEL KELL ÁTVINNI --------------------------------
  logger.info("");
  logger.info("=== A HAT SOR, AMI NEM MEGY AT MAGATOL ===");
  logger.info("");
  for (const { env, id } of kiirandoAzonositok) {
    logger.info(`${env}=${id}`);
  }
  logger.info("");
  logger.info(
    "Ezek a sorok az apps/backend/.env fajlba valok, ebben a kornyezetben.",
  );
  logger.info("");
  logger.info("HA KIMARADNAK, EZ TORIK EL, ES CSENDBEN:");
  logger.info(
    "  1. A szerep-tabla beegetett azonositoi egy MASIK kornyezet opcioira mutatnak,",
  );
  logger.info(
    "     tehat egyetlen szallitasi mod sem kap szerepet. A fizetesi jogosultsag ures",
  );
  logger.info("     listat ad: a vevo nem tud fizetesi modot valasztani.");
  logger.info(
    "  2. A configure-shipping-rules szkript ugyanezt a tablat olvassa, tehat a",
  );
  logger.info("     shipping_class szabalyok sem a helyes opciokra kerulnek.");
  logger.info("");
  logger.info(
    "Egyik sem ad hibauzenetet. A bolt elindul, es a kassza nem mukodik.",
  );
  logger.info("");
  logger.info("A kovetkezo lepes, miutan a hat sor a helyen van:");
  logger.info(
    "  npx medusa exec ./src/scripts/configure-shipping-rules.ts        # terv",
  );
  logger.info(
    "  npx medusa exec ./src/scripts/configure-shipping-rules.ts apply  # alkalmazas",
  );
}
