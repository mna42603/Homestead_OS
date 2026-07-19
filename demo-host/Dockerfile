FROM node:22-alpine AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile
COPY . .
RUN pnpm run build:demo:hosted

FROM node:22-alpine
ENV NODE_ENV=production DEMO_STATIC_ROOT=/app/static DEMO_GATEWAY_PORT=8080
WORKDIR /app
COPY --from=build /app/dist-demo-hosted ./static
COPY demo-host/*.mjs ./
RUN addgroup -S homestead && adduser -S homestead -G homestead && mkdir /data && chown homestead:homestead /data
USER homestead
EXPOSE 8080
CMD ["node","server.mjs"]
