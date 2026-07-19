FROM node:22-alpine

RUN npm install -g pnpm tsx

WORKDIR /app

COPY package.json pnpm-lock.yaml ./

RUN pnpm install --frozen-lockfile --ignore-scripts

COPY src/ ./src/

EXPOSE 3000

CMD ["tsx", "src/webhook-server.ts"]
