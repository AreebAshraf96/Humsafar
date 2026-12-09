FROM node:24-bookworm-slim

ENV NODE_ENV=production \
    PORT=8787 \
    SITES_RUNTIME_ROOT=/app/.sites-runtime

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY . .
RUN npm run build

EXPOSE 8787
CMD ["node", "scripts/start-container.mjs"]
