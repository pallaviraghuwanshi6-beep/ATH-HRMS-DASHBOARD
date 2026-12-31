# Production container using Node.js 24 LTS (unflagged built-in node:sqlite)
FROM node:24-bookworm-slim AS base
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# Ensure default data directory exists for SQLite database
RUN mkdir -p /app/data

ENV NODE_ENV=production
ENV PORT=3001
ENV HRMS_DB_PATH=/app/data/ath_hrms.sqlite

EXPOSE 3001
CMD ["npm", "start"]
