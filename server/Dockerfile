# Core Coding Club (C3) API — production image (Phase 16).
#
# Three stages so the shipped image carries neither TypeScript nor any
# devDependency: `deps` resolves the full dependency tree once (cached across
# rebuilds when only source changes), `build` compiles to plain JS, and the
# final stage installs production-only dependencies fresh rather than copying
# `deps`' node_modules across, so nothing built for compilation lingers in the
# image that actually runs.
#
# No secret is read at build time. Every value in server/.env.example is read
# from the environment at container *startup* (server/src/config/env.ts),
# exactly as it already is outside Docker — this Dockerfile does not change
# that contract.

ARG NODE_VERSION=22-alpine

FROM node:${NODE_VERSION} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:${NODE_VERSION} AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:${NODE_VERSION} AS runtime
ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
# Production dependencies only — no TypeScript, no ESLint, no test tooling.
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/dist ./dist

# node:*-alpine images already declare an unprivileged `node` user (uid 1000);
# reusing it means the final image adds no new user/group of its own.
USER node

EXPOSE 5000

# `env.ts` validates PORT against a default of 5000; the health check follows
# the same default when the operator has not overridden it, matching what
# `docker run -e PORT=...` would otherwise need to also pass here.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Exec form, not shell form: Node runs as PID 1 and receives SIGTERM directly
# from `docker stop`, which is what lets server.ts's existing graceful-shutdown
# handler (stop scheduler → close HTTP → close MongoDB) actually run instead
# of the container being killed out from under a shell wrapper.
CMD ["node", "dist/server.js"]
