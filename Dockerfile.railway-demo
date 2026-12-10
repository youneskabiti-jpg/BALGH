FROM node:24-bookworm-slim AS nodebase
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --omit=dev

FROM postgres:16-bookworm
COPY --from=nodebase /usr/local/bin/node /usr/local/bin/node
RUN groupadd --system balghapp && useradd --system --gid balghapp --no-create-home --shell /usr/sbin/nologin balghapp
WORKDIR /srv/balgh
COPY --from=nodebase /app/node_modules ./node_modules
COPY admin-access.mjs admin-server.mjs admin-schema.sql ./
COPY staging/check-railway-demo.mjs ./
COPY staging/guest-evidence.sql ./staging/guest-evidence.sql
COPY public/balgh-roads-v1.json.gz ./admin-public/balgh-roads-v1.json.gz
COPY lib/photo.mjs ./lib/photo.mjs
COPY admin-public ./admin-public
COPY --chmod=0755 staging/boot-railway-demo.sh /usr/local/bin/balgh-demo
COPY --chmod=0755 staging/init-railway-demo.sh /docker-entrypoint-initdb.d/01-balgh-demo.sh
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/balgh-demo"]