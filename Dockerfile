# syntax=docker/dockerfile:1

# The debug server: the page, built for `/`, served by a small Node server that keeps the Bluetooth trace.

# The page, built on the platform of the build: the same files for every image.
FROM --platform=$BUILDPLATFORM node:24-alpine AS page

WORKDIR /web

COPY web/package.json web/package-lock.json ./
RUN npm ci

COPY web ./
RUN npm run build

# The server needs nothing but Node: it runs its TypeScript as it is, its types stripped. No RUN here, so that the
# image of another platform builds without emulation.
FROM node:24-alpine

WORKDIR /app

# Port 80, as the images before it: a stack that routes to it keeps working.
# The trace goes to /data/trace.log: mount a volume there to keep it.
ENV HOST=0.0.0.0 \
    PORT=80 \
    ARC_PAGE_DIR=/app/web \
    ARC_TRACE_FILE=/data/trace.log

VOLUME /data

# package.json for its `"type": "module"`.
COPY web/package.json ./
COPY web/server/debug-api.ts web/server/debug-server.ts web/server/main.ts ./server/
COPY --from=page /web/dist ./web

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
    CMD wget --quiet --spider "http://127.0.0.1:${PORT}/api/health" || exit 1

CMD ["node", "server/main.ts"]
