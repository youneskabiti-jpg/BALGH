FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --chown=node:node server.mjs ./
COPY --chown=node:node lib/ ./lib/
COPY --chown=node:node migrations/ ./migrations/
COPY --chown=node:node public/ ./public/
ENV NODE_ENV=production
USER node
EXPOSE 8080
CMD ["node","server.mjs"]
