FROM node:22-alpine AS base
WORKDIR /app

# Install production dependencies first for better layer caching
COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src

RUN addgroup -S v2app && adduser -S v2app -G v2app
USER v2app

ENV NODE_ENV=production
ENV PORT=5002
EXPOSE 5002

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:5002/health || exit 1

CMD ["node", "src/server.js"]
