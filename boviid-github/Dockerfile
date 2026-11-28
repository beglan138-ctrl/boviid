FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app ./
EXPOSE 3000
# миграции при старте, затем сервер
CMD ["sh", "-c", "npx drizzle-kit migrate && npx tsx scripts/seed.ts && npm start"]
