FROM node:22-alpine

RUN corepack enable

WORKDIR /app

# dependências primeiro, para aproveitar o cache de camadas
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm exec prisma generate && chmod +x ./entrypoint.sh

# APP_MODE: all (API + 1 worker) | api | worker
ENV APP_MODE=all
CMD ["./entrypoint.sh"]
