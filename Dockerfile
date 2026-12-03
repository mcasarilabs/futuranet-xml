FROM node:22-slim AS build
WORKDIR /repo
RUN corepack enable
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json ./
COPY server/package.json server/package.json
COPY web/package.json web/package.json
RUN pnpm install --frozen-lockfile
COPY server server
COPY web web
RUN pnpm --filter @gestorxml/server build && pnpm --filter @gestorxml/web build

FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /repo
RUN corepack enable
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY server/package.json server/package.json
COPY web/package.json web/package.json
RUN pnpm install --frozen-lockfile --prod --filter @gestorxml/server...
COPY --from=build /repo/server/dist server/dist
COPY --from=build /repo/web/dist web/dist
COPY server/drizzle server/drizzle
COPY server/certs server/certs
EXPOSE 3000
CMD ["node", "server/dist/main-api.js"]
