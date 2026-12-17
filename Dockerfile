FROM node:22-alpine

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@11.25.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --prod --frozen-lockfile

COPY server ./server
COPY public ./public
COPY data ./data

ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "server/server.js"]
