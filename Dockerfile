FROM node:24-bookworm-slim AS build
WORKDIR /srv
RUN npm install -g pnpm@11.9.0
COPY . .
RUN pnpm install --frozen-lockfile && pnpm check && pnpm build
FROM build AS app
USER node
CMD ["node","--import","tsx","apps/api/index.ts"]
FROM caddy:2-alpine AS edge
COPY infra/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /srv/apps/web/dist /srv/web
