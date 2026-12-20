FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY src/lib/rules.js ./src/lib/rules.js
COPY src/lib/seed.js ./src/lib/seed.js
ENV NODE_ENV=production
EXPOSE 8080
CMD ["node", "server/index.js"]