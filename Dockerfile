# syntax=docker/dockerfile:1

FROM node:22-alpine AS builder
WORKDIR /build

# 1. Assemble static web bundle using the repository's zero-build bundler
COPY package.json index.html privacy.html favicon.svg manifest.webmanifest sw.js .nojekyll LICENSE ./
COPY scripts/build-web.mjs ./scripts/build-web.mjs
COPY icons ./icons
COPY css ./css
COPY js ./js
COPY vendor ./vendor
COPY fonts ./fonts
RUN node scripts/build-web.mjs

# 2. Install & compile TypeScript Cloud Run backend (Hono + Firestore Native)
WORKDIR /build/cloud
COPY cloud/package.json cloud/tsconfig.json ./
RUN npm install --no-audit --no-fund
COPY cloud/src ./src
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080 \
    STATIC_DIR=/app/public

COPY cloud/package.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force

COPY --from=builder /build/cloud/dist ./dist
COPY --from=builder /build/dist ./public

USER node
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/healthz').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"

CMD ["node", "dist/server.js"]
