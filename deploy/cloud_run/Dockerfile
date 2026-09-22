FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080
ENV API_PORT=8080

# アプリケーションコード配置
COPY package.json ./
COPY server/ ./server/

# セキュリティ: 非rootユーザーでの実行
RUN addgroup -g 1001 -S nodejs && adduser -S nextjs -u 1001 -G nodejs
USER nextjs

EXPOSE 8080
CMD ["node", "server/cloud_run_api.js"]
