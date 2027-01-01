import { loadEnv, defineConfig } from "@medusajs/framework/utils"

import { COMMERCE_SETTINGS_MODULE } from "./src/modules/commerce-settings"
import { stripeProviders } from "./src/workflows/utils/stripe-config"
import {
  googleAuthCustomerMethods,
  googleAuthModules,
} from "./src/workflows/utils/google-login/config"
import { testMailModules, webshopMailModules } from "./src/workflows/utils/webshop-mail-config"
import { STORE_RELATIONS_LIMIT } from "./src/api/store-relations-limit"
import { logLegalGateMode } from "./src/workflows/utils/legal-documents"
import { applyInputLimits } from "./src/input-limits"
import { adminDoorProblem } from "./src/api/admin-door"

// Input limits of Medusa's query parser, set before its API is loaded (src/input-limits.ts).
applyInputLimits()

loadEnv(process.env.NODE_ENV || "development", process.cwd())

// Says which legal gate mode is in force, and loudly why "test" was refused. It only logs: this file
// is loaded by `medusa build` too, and a throw here would break the image build.
logLegalGateMode()
const doorProblem = adminDoorProblem(process.env)
if (doorProblem) console.warn(doorProblem)

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    databaseDriverOptions: {
      connection: {
        ssl: false,
      },
    },
    redisUrl: process.env.REDIS_URL,
    // THE ADMIN STAYS SIGNED IN WHILE IT IS USED (Balázs, 2026-12-31). Medusa's default is a 10 hour cookie that no request renews,
    // so the browser drops it whatever the server keeps. Rolling: every request with a session sends it again, for 30 days. A visitor
    // without a session gets none, and a customer's sign-in still ends with its token (`refuse-stale-sign-in.ts`).
    sessionOptions: { rolling: true, ttl: 30 * 24 * 60 * 60 * 1000 },
    workerMode:
      (process.env.MEDUSA_WORKER_MODE as
        | "shared"
        | "worker"
        | "server") || "shared",
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET,
      cookieSecret: process.env.COOKIE_SECRET,
      // The storefront's category breadcrumb expands five levels of parents;
      // the 2.20 default of 3 would reject it. See the constant's file.
      storeRelationsLimit: STORE_RELATIONS_LIMIT,
      // Google sign-in for customers (card 28d69de0): only with its three keys; without them the key is absent and the config is what it was.
      ...(googleAuthCustomerMethods()
        ? { authMethodsPerActor: { customer: googleAuthCustomerMethods()! } }
        : {}),
    },
  },

  admin: {
    disable: process.env.DISABLE_MEDUSA_ADMIN === "true",
  },

  plugins: [
    // @medusajs/cloud (in every project since 2.22.7) makes the SERVER fetch
    // https://api.prod.medusajs.cloud/v1/announcements when an admin screen asks for the
    // "What's new" list: a call to a third party we did not make before. It is switched off:
    // defineConfig takes the plugin out of the list when `disabled` is set (its admin widgets,
    // routes and module are then not loaded). Measured in @medusajs/utils define-config.js and
    // @medusajs/cloud's service.js (2026-11-23); a spec reads this file.
    { resolve: "@medusajs/cloud", options: { disabled: true } },
  ],

  modules: [
    // the auth module with the Google provider next to emailpass; absent (the stock defaults) without the Google keys
    ...googleAuthModules(),
    {
      resolve: "@medusajs/medusa/fulfillment",
      // Fulfillment providers are instantiated inside the fulfillment module's
      // isolated container. Medusa forwards only declared module dependencies
      // into that container, so this is required for the provider's dynamic
      // pricing settings service.
      dependencies: [COMMERCE_SETTINGS_MODULE],
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/fulfillment-manual",
            id: "manual",
          },
          {
            resolve: "./src/modules/acropora-fulfillment",
            id: "shipping",
          },
        ],
      },
    },
    {
      // The payment module runs with its defaults today, which registers only
      // the built-in system provider. Declaring it here adds ours; the system
      // provider is registered unconditionally by the module loader, so
      // `pp_system_default` does not disappear with this entry.
      resolve: "@medusajs/medusa/payment",
      options: {
        providers: [
          {
            resolve: "./src/modules/acropora-payment",
            id: "cod",
          },
          // prepayment by bank transfer, pp_acropora_transfer (card bb3a6bd5);
          // offered once linked to the region and named by ACROPORA_PP_BANK_TRANSFER
          {
            resolve: "./src/modules/acropora-transfer",
            id: "transfer",
          },
          // Stripe, pp_stripe_stripe, the only card provider: only when
          // STRIPE_API_KEY is set (see src/workflows/utils/stripe-config.ts).
          // Offered once linked to the region and named by ACROPORA_PP_ONLINE_CARD.
          ...stripeProviders(),
        ],
      },
    },
    {
      /**
       * THE PUBLIC ADDRESS OF UPLOADED IMAGES COMES FROM THE ENVIRONMENT.
       *
       * Without this entry the default file module runs with the local
       * provider's own fallback, `http://localhost:9000/static` (measured in
       * @medusajs/file-local, `services/local-file.js`). That address resolves
       * on the server and nowhere else, so the STOREFRONT shows a broken image
       * while every one of our own screens looks fine.
       *
       * DECLARING IT REPLACES THE DEFAULT, IT DOES NOT ADD TO IT. `transformModules`
       * keys by service name and the last entry with the same key wins, and the
       * file module's provider loader registers ONLY `options.providers` - it has
       * no unconditional system provider. That is the difference from the payment
       * module above, whose loader registers the system provider first, which is
       * why that comment says the opposite. The two loaders really do behave
       * differently; the difference is in their source, not in the documentation.
       *
       * NO DEFAULT ON THE VALUE, and that is the point of the whole entry: a
       * fallback here would be the very fault being fixed. The deploy refuses to
       * start without it - see `src/scripts/verify-file-backend-url.ts`, run from
       * the entrypoint. It is checked THERE and not thrown from here because this
       * file is loaded by `medusa build` too, and a throw would break the image
       * build in every environment, including ones that never serve a customer.
       *
       * THE VALUE CARRIES THE PATH, not just the host: the provider appends the
       * file key to the configured pathname.
       */
      resolve: "@medusajs/medusa/file",
      options: {
        providers: [
          {
            // the local provider, with the exports outside the served folder
            resolve: "./src/modules/shop-files",
            id: "local",
            options: {
              backend_url: process.env.MEDUSA_FILE_BACKEND_URL,
            },
          },
        ],
      },
    },
    // The shop's own mail (Gmail), only when ACROPORA_WEBSHOP_MAIL=on and its
    // keys are set; otherwise no entry at all (src/workflows/utils/webshop-mail-config.ts).
    ...webshopMailModules(),
    {
      resolve: "./src/modules/shipping-attributes",
    },
    // SEO P0 PR 11: the brand read model, written by the Acropora OS
    {
      resolve: "./src/modules/brand",
    },
    // SEO P1-14: the landing page read model, written by the Acropora OS
    {
      resolve: "./src/modules/landing-page",
    },
    // The content pages: the Tudástár articles and plain pages moved from the old shop's blog (card d99794b8)
    {
      resolve: "./src/modules/content-page",
    },
    // The home page's editable content, written by the Acropora OS
    {
      resolve: "./src/modules/homepage-content",
    },
    // The customer texts edited in the Acropora OS, laid on the storefront dictionary (card 7bfca4eb)
    {
      resolve: "./src/modules/customer-texts",
    },
    // The footer's newsletter sign-ups (test storefront; nothing is mailed)
    {
      resolve: "./src/modules/newsletter",
    },
    // "Szólj, ha jön hasonló" (V2.4): stock alert sign-ups, behind ACROPORA_STOCK_ALERT (test storefront)
    {
      resolve: "./src/modules/stock-alert",
    },
    // gift cards and their ledger (card 495c0007): a means of payment, redeemed as a cart credit line
    {
      resolve: "./src/modules/gift-card",
    },
    // V2.6 S4a: the live animals on their way, written by the Acropora OS
    {
      resolve: "./src/modules/livestock-arrival",
    },
    // V2.3: a unique piece held for one cart, behind ACROPORA_CART_HOLD (test storefront)
    {
      resolve: "./src/modules/cart-hold",
    },
    {
      resolve: "./src/modules/commerce-settings",
    },
    {
      resolve: "./src/modules/order-business-status",
    },
    // the problem reports customers file from the order page (V1.2); the OS pulls them
    {
      resolve: "./src/modules/order-problem-report",
    },
    // the withdrawal declarations customers make from the order page (V0.3); the OS pulls them
    {
      resolve: "./src/modules/order-withdrawal",
    },
    // the loyalty ledger: one row per movement of a customer's points (card dfb79916)
    {
      resolve: "./src/modules/loyalty",
    },
    // the shop's mails on their way to the OS renderer (Levélsablonok)
    {
      resolve: "./src/modules/webshop-mail-outbox",
    },
    // a test shop keeps its mails instead of sending them (task teszt-levelgyujto-commerce); not loaded on the production shop
    ...testMailModules(),
    {
      resolve: "./src/modules/product-knowledge",
    },
    // the shop's 301 list, projected from the OS (SEO P0 PR 7a)
    {
      resolve: "./src/modules/url-redirect",
    },
    // every discount in whole currency units (forint: 0 decimals): Medusa's promotion math leaves fractions (acrobot 56524)
    {
      resolve: "./src/modules/whole-currency-promotions",
    },
    // the attempt limits' shared count (card d707cf5f, item 5); without REDIS_URL each process counts in memory
    {
      resolve: "./src/modules/rate-limit",
      options: {
        redisUrl: process.env.REDIS_URL,
        // the key HMAC's secret is derived from it (barracuda, #695 review)
        keySecret: process.env.COOKIE_SECRET,
      },
    },
    {
      resolve: "@medusajs/medusa/caching",
      options: {
        providers: [
          {
            resolve: "@medusajs/caching-redis",
            id: "caching-redis",
            is_default: true,
            options: {
              redisUrl: process.env.REDIS_URL,
            },
          },
        ],
      },
    },
    {
      resolve: "@medusajs/medusa/event-bus-redis",
      options: {
        redisUrl: process.env.REDIS_URL,
      },
    },
    {
      resolve: "@medusajs/medusa/workflow-engine-redis",
      options: {
        redis: {
          redisUrl: process.env.REDIS_URL,
        },
      },
    },
    {
      resolve: "@medusajs/medusa/locking",
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/locking-redis",
            id: "locking-redis",
            is_default: true,
            options: {
              redisUrl: process.env.REDIS_URL,
            },
          },
        ],
      },
    },
  ],
})
