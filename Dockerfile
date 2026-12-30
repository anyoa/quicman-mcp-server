FROM node:22-alpine
WORKDIR /app
COPY package.json server.json ./
COPY dist ./dist
COPY skills ./skills
ENTRYPOINT ["node", "dist/index.js"]
