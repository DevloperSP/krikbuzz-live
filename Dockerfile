FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json ./
COPY client/package.json ./client/
COPY server/package.json ./server/
RUN npm install

COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY package.json ./
COPY client/package.json ./client/
COPY server/package.json ./server/
RUN npm install --omit=dev

COPY --from=builder /app/client/dist ./client/dist
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/server/src/db/schema.sql ./server/dist/db/schema.sql

EXPOSE 3001
CMD ["node", "server/dist/index.js"]
