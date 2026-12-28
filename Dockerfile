FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
COPY server ./server
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 KYFF_DATABASE=/app/.data/portal.sqlite
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && mkdir -p .data .backups && chown node:node .data .backups
COPY --from=build /app/dist ./dist
COPY --from=build /app/src/*.js ./src/
COPY --from=build /app/server ./server
USER node
EXPOSE 8080
CMD ["node", "server/index.js"]
