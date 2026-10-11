# Core Coding Club (C3) client — production image (Phase 16).
#
# Two stages: build the static Vite bundle with Node, then serve it with
# nginx — the runtime image never contains Node, npm, or any devDependency.
#
# `VITE_API_BASE_URL` is a *build-time* value by construction: Vite inlines
# every `import.meta.env.VITE_*` reference into the compiled JavaScript
# during `vite build` (client/src/services/apiClient.ts), so there is no
# bundle left to read it from at container startup — this is unchanged from
# how the non-Docker production build already works (docs/DEPLOYMENT.md §3)
# and is not something this Dockerfile could turn into a runtime variable
# without changing application source. Pass it with `--build-arg` (see
# docs/DEPLOYMENT.md §14 for the exact command). It is a public API URL, not
# a secret.

ARG NODE_VERSION=22-alpine

FROM node:${NODE_VERSION} AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .

ARG VITE_API_BASE_URL=http://localhost:5000/api
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
RUN npm run build

FROM nginx:alpine AS runtime

COPY docker/nginx.conf /etc/nginx/nginx.conf
# The image's own default vhost binds port 80 as root; removing it means
# only the config above (port 8080, no privilege required) is ever loaded.
RUN rm -f /etc/nginx/conf.d/default.conf

COPY --from=build /app/dist /usr/share/nginx/html

# The nginx:alpine image already declares an `nginx` user; reused here rather
# than creating a new one. Nothing in the config above needs root — no
# privileged port, no PID/temp path outside /tmp — so the whole process,
# master included, can run unprivileged rather than only the workers.
RUN chown -R nginx:nginx /usr/share/nginx/html /etc/nginx/nginx.conf
USER nginx

EXPOSE 8080

# wget ships in the base alpine image already (busybox); nothing added.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --quiet --spider --tries=1 http://127.0.0.1:8080/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
