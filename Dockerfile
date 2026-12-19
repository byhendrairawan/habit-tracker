# Base image dapat diganti, mis. --build-arg NODE_IMAGE=public.ecr.aws/docker/library/node:24-alpine
ARG NODE_IMAGE=node:24-alpine
# ---- build ----
FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY apps/server/package.json apps/server/
COPY apps/client/package.json apps/client/
COPY apps/desktop/package.json apps/desktop/
RUN ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci --ignore-scripts
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/server apps/server
COPY apps/client apps/client
RUN npm run build -w @habit/client && npm run build -w @habit/server

# ---- runtime ----
FROM ${NODE_IMAGE}
ENV NODE_ENV=production PORT=8787 DB_PATH=/data/habits.db STATIC_DIR=/app/web
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY apps/server/package.json apps/server/
COPY apps/client/package.json apps/client/
COPY apps/desktop/package.json apps/desktop/
RUN npm ci --omit=dev --ignore-scripts -w @habit/server && npm cache clean --force
COPY --from=build /app/apps/server/dist apps/server/dist
COPY --from=build /app/apps/client/dist web
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8787/api/health || exit 1
CMD ["node", "apps/server/dist/index.js"]
