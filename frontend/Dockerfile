FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM nginx:1.27-alpine
# API_UPSTREAM: onde está a API (outro container, ou outra máquina). O nginx repassa /v1 para lá.
ENV API_UPSTREAM=http://uoe-backend:3000
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
# controle de acesso por IP (PANEL_ALLOWED_IPS); roda antes do nginx subir
COPY --chmod=755 panel-access.sh /docker-entrypoint.d/30-panel-access.sh
