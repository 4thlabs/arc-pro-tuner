# syntax=docker/dockerfile:1

# The server, in Rust. Alpine's Rust targets musl, which links it statically. cargo-chef builds the dependencies in a
# layer of their own, kept until Cargo.lock or a manifest changes.
FROM rust:1-alpine AS chef

# Package versions are coupled to the Alpine base repository.
# hadolint ignore=DL3018
RUN apk add --no-cache musl-dev
RUN cargo install cargo-chef --locked --version 0.1.78

WORKDIR /src

FROM chef AS planner

COPY Cargo.toml Cargo.lock ./
COPY crates ./crates
RUN cargo chef prepare --recipe-path recipe.json

# The contract's OpenAPI document, which the page's TypeScript is written from, as `cargo quoll gen` does. A stage of its
# own, so that the page builds while the server does.
FROM chef AS contract

COPY --from=planner /src/recipe.json ./
RUN cargo chef cook --locked -p arc-api --recipe-path recipe.json

COPY Cargo.toml Cargo.lock ./
COPY crates ./crates
RUN cargo build --locked -p arc-api --bin openapi \
    && target/debug/openapi > openapi.json

FROM chef AS server

COPY --from=planner /src/recipe.json ./
RUN cargo chef cook --release --locked -p arc-server --recipe-path recipe.json

COPY Cargo.toml Cargo.lock ./
COPY crates ./crates
RUN cargo build --release --locked -p arc-server \
    && cp target/release/arc-server /usr/local/bin/

# The page: orval's TypeScript from the document, then Vite's build, as `cargo quoll build` runs them.
FROM node:24-alpine AS page

WORKDIR /web

COPY web/package.json web/package-lock.json ./
RUN npm ci

COPY web ./
COPY --from=contract /src/openapi.json ./
# `--no`: the orval of package-lock.json, which `npm ci` installed, never one npx downloads.
RUN npx --no orval && npm run build

FROM alpine:3

WORKDIR /app

# Port 80, as the nginx image before it: a stack that routes to it keeps working.
# The saved profiles are in /data/profiles.json: mount a volume there to keep them.
ENV HOST=0.0.0.0 \
    PORT=80 \
    ARC_PAGE_DIR=/app/web \
    ARC_DATA_DIR=/data

VOLUME /data

COPY --from=server /usr/local/bin/arc-server /usr/local/bin/
COPY --from=page /web/dist ./web

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
    CMD wget --quiet --spider "http://127.0.0.1:${PORT}/api/health" || exit 1

CMD ["arc-server"]
