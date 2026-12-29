# First stage: install everything and build the browser app.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json ./
RUN npm install --no-audit --no-fund
COPY . .
RUN npm run build

# Second stage: the server needs no packages, so only its source and the built app are copied.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data
COPY package.json ./
COPY server server
COPY shared shared
COPY --from=build /app/dist dist
# The database and the encryption key live here. The server runs without root.
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 4600
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.ts"]
