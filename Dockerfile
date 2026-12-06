FROM node:22-bookworm-slim AS builder

# Medusa 2.23 needs node >=22.22.0 (engines of @medusajs/medusa, framework and
# cli). `node:22-bookworm-slim` is a moving tag, and a builder with an old cached
# copy of it would build on an older 22.x without a word: pnpm only warns on an
# engines mismatch. This line stops the build instead, and prints the version
# into the build log either way. The runner uses the same tag in the same build.
RUN node -e "const [a,b]=process.versions.node.split('.').map(Number); console.log('node', process.version); if (a<22||(a===22&&b<22)) { console.error('node >=22.22.0 is required (Medusa 2.23)'); process.exit(1) }"

WORKDIR /app

# A PNPM A REPO CSOMAGKEZELOJE (a gyokeri package.json `packageManager` mezoje),
# es a kepnek ugyanazt kell hasznalnia -- kulonben a CI zold lehet ugy, hogy az
# ELES build mas fan epul.
#
# A `corepack` a node:22 kepben benne van, tehat nem kell kulon telepites.
RUN corepack enable && corepack prepare pnpm@10.34.5 --activate

# MIND A KET workspace package.json fajlja kell, nem csak a backende: a
# `--frozen-lockfile` a lockfile-t a TELJES munkateruleteel veti ossze, es egy
# hianyzo workspace-nel megtagadja a telepitest. Ez helyes viselkedes -- csak
# tudni kell rola, mert a korabbi `npm ci` ezt eltürte.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json .npmrc ./
COPY apps/backend/package.json ./apps/backend/package.json
COPY apps/storefront/package.json ./apps/storefront/package.json

# `--filter @dtc/backend...`: csak a backend es a fuggosegei telepulnek, a
# kirakate nem. A harom pont a szuro resze, nem elgepeles.
RUN pnpm install --frozen-lockfile --filter @dtc/backend...

COPY . .

WORKDIR /app/apps/backend

RUN npx medusa build

# A builder szakasz szandekosan NEM deklaralja a GIT_SHA argumentumot: nem
# hasznalja az erteket, tehat ott a deklaracio nem csinalna semmit. A "mindket
# szakaszban kulon kell" szabaly igaz, de csak arra a szakaszra, amelyik
# tenylegesen OLVASSA az erteket, mert a build argumentum nem oroklodik.
# Itt ez a runner.


FROM node:22-bookworm-slim AS runner

ENV NODE_ENV=production

WORKDIR /app

COPY --from=builder /app/apps/backend/.medusa/server ./

# ITT SZANDEKOSAN NPM MARAD, ES EZ NEM FELEDEKENYSEG.
#
# Ez a konyvtar NEM a munkateruletunk: a `medusa build` allitja elo, sajat,
# onallo `package.json` fajllal es lockfile NELKUL. Nincs mit "frozen"-kent
# ellenorizni, es nincs workspace, amibe illeszkedne.
#
# A repo szabalya (AGENTS.md) a REPO parancsaira szol; egy generalt, onallo
# csomagra a `npm install --omit=dev` a legkevesebb feltetelt tamaszto alak.
RUN npm install --omit=dev

# Applies pending migrations before the server starts, and refuses to start
# it if they fail - see the script's own header for why this is an entrypoint
# and not a `&&` chain in CMD. Copied AFTER `npm install` so editing it does
# not invalidate that layer.
COPY apps/backend/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
# NOT ROOT (Security Baseline B13, acrobot's decision 2026-12-06): the image starts as root only so the entrypoint can
# hand /app/static (the file-local uploads, kept on a Coolify volume whose files root wrote) to `node`; then it
# switches to `node` with setpriv before any Medusa step. setpriv comes with util-linux; the build fails without it,
# so the switch can never be skipped silently.
RUN chmod +x /usr/local/bin/docker-entrypoint.sh && command -v setpriv
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]

EXPOSE 9000

# Ugyanaz a szam ket fuggetlen uton. A cimke akkor is olvashato, ha a kontener
# nem fut (docker inspect), a kornyezeti valtozo pedig akkor is, ha valaki a
# kepet atcimkezte (printenv APP_GIT_SHA a futo kontenerben).
#
# Az alapertek szandekosan "unknown" es nem ures: egy ures cimke ugy nez ki,
# mint a hianyzo cimke, az "unknown" viszont kimondja, hogy ezt a kepet nem a
# telepito szkript epitette.
#
# A blokk a szakasz vegen all, hogy a commit valtozasa ne ervenytelenitse az
# npm install reteget.
ARG GIT_SHA=unknown
ENV APP_GIT_SHA=$GIT_SHA
LABEL org.opencontainers.image.revision=$GIT_SHA
LABEL org.opencontainers.image.source=https://github.com/KratoBal/acropora-commerce

# A Coolify a konteneren BELULROL ellenorzi az egeszseget, curl vagy wget
# paranccsal, es a node:22-bookworm-slim kepben egyik sincs. Ezert a kep sajat
# ellenorzest hoz, a node beepitett halozati hivasaval: igy nem kell csomagot
# telepiteni a futtato retegbe.
#
# Az indulasi turelem 60 masodperc, mert a mai naplo szerint az indulas 2,5
# masodperc, de az ELSO indulas migracioval ennel hosszabb lehet.
#
# Amit ez az ellenorzes BIZONYIT: a HTTP kiszolgalo fut es valaszol. Amit NEM:
# hogy a rendszer mukodik. A /health utvonal a Medusa sajat megjegyzese szerint
# is statikus valasz, tehat egy futas kozben elveszett adatbazis mellett is
# zold marad. Az indulasi hibat viszont megfogja, mert akkor kiszolgalo sincs.
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=5 \
  CMD ["node","-e","fetch('http://127.0.0.1:9000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["npx", "medusa", "start", "--host", "0.0.0.0", "--port", "9000"]
