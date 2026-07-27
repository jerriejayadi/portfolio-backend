# syntax=docker/dockerfile:1

# Debian-based rather than Alpine: bcrypt ships glibc prebuilds, so musl would
# force a native rebuild at install time.
FROM node:24-slim AS base
WORKDIR /app


# --- deps: full install, needed to compile ------------------------------------
FROM base AS deps
COPY package*.json ./
# prisma.config.ts and the schema must exist before `npm ci`, because the
# postinstall hook runs `prisma generate`.
COPY prisma.config.ts ./
COPY prisma ./prisma
# tsconfig.json must also be present at generate time: without it the generator
# emits `./internal/class.ts` imports instead of `.js`, and the compiled client
# then fails at runtime with MODULE_NOT_FOUND.
COPY tsconfig*.json ./
RUN npm ci


# --- build: emit dist/ --------------------------------------------------------
FROM deps AS build
COPY nest-cli.json ./
COPY src ./src
RUN npm run build


# --- runtime ------------------------------------------------------------------
FROM base AS runtime
ENV NODE_ENV=production

COPY package*.json ./
COPY prisma.config.ts ./
# Migrations ship in the image so the container can apply them at startup.
COPY prisma ./prisma
# Same reason as the deps stage: postinstall re-runs `prisma generate` here.
COPY tsconfig*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# dist/ holds the compiled app (dist/src), the compiled seed (dist/prisma), and
# the compiled Prisma client (dist/generated) that both import at runtime.
COPY --from=build /app/dist ./dist

COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

USER node

# Matches the APP_PORT default in src/config/env.validation.ts.
EXPOSE 3000

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "dist/src/main.js"]
