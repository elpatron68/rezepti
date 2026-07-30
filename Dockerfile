# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS base

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    ffmpeg \
    python3 \
    && rm -rf /var/lib/apt/lists/*

# yt-dlp (standalone binary)
RUN curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp \
      -o /usr/local/bin/yt-dlp \
    && chmod a+rx /usr/local/bin/yt-dlp

WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npx tsc

FROM base AS runtime
ENV NODE_ENV=production
ENV PORT=3000
ENV OBSIDIAN_VAULT_PATH=/vault
ENV OBSIDIAN_RECIPES_FOLDER=Rezepte

COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY public ./public

RUN mkdir -p /vault /tmp/rezepti && chown -R node:node /vault /tmp/rezepti /app

USER node
EXPOSE 3000

CMD ["node", "dist/index.js"]
