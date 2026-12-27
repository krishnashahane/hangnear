# hangnear in a container, for trying it on your own computer. See README.md.
FROM node:26-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS build
ENV CI=true
RUN npm install --global pnpm@12.26.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
# The build only checks that these are set. They are made up, and the real ones are given when it runs.
RUN STANDALONE=1 SITE_URL=http://localhost:3000 APP_SECRET=only-for-building-not-a-real-secret-at-all DATABASE_URL=postgres://nobody@127.0.0.1:1/none pnpm build
RUN pnpm exec esbuild scripts/admin.ts --bundle --platform=node --target=node22 --format=esm --external:@node-rs/argon2 --external:pg-native \
  --banner:js='import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' --outfile=admin.mjs

FROM base
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 SITE_URL=http://localhost:3000 LOCAL_PHOTOS=1
# "admin.mjs world" unpacks the list of towns with it.
RUN apt-get update && apt-get install -y --no-install-recommends unzip && rm -rf /var/lib/apt/lists/* && mkdir -p .tmp/photos && chown -R node:node .tmp
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/admin.mjs ./
COPY --from=build /app/src/db/migrations ./src/db/migrations
RUN mkdir -p .next/cache && chown -R node:node .next/cache
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s CMD ["node", "-e", "fetch('http://127.0.0.1:3000/privacy').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server.js"]
