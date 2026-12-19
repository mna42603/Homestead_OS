# Public-repo multi-stage image for Homestead OS.
# Override the base images at build time when a mirror or pin is required.
ARG NODE_IMAGE=node:22-bookworm-slim
# 1.94 is the minimum toolchain that can compile the current locked AWS SDK crates.
ARG RUST_IMAGE=rust:1.94-bookworm
ARG RUNTIME_IMAGE=gcr.io/distroless/cc-debian12:nonroot

FROM ${NODE_IMAGE} AS web
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
COPY public ./public
COPY scripts ./scripts
COPY config ./config
RUN npm run build

FROM ${RUST_IMAGE} AS api
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY crates ./crates
COPY migrations ./migrations
RUN cargo build --release --locked -p core-api

FROM debian:bookworm-slim AS data
RUN mkdir /data && chown 65532:65532 /data

FROM ${RUNTIME_IMAGE}
USER 65532:65532
COPY --from=api /src/target/release/core-api /opt/homestead/core-api
COPY --from=web /src/dist /opt/homestead/ui
COPY --from=data --chown=65532:65532 /data /data
ENV HOMESTEAD_DATA_DIR=/data HOMESTEAD_PORT=4173
VOLUME ["/data"]
EXPOSE 4173
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD ["/opt/homestead/core-api", "--healthcheck"]
ENTRYPOINT ["/opt/homestead/core-api"]
