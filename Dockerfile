FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.js ./
COPY src src
COPY public public
RUN npm run build
FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/dist dist
COPY --from=build /app/node_modules node_modules
COPY enigma enigma
COPY src/engine.js src/engine.js
COPY package.json .
RUN mkdir /app/state && chown node:node /app/state
USER node
ENV HOST=0.0.0.0 PORT=4481 COOKIE_SECURE=1
EXPOSE 4481
CMD ["node","enigma/server.mjs"]
