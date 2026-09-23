FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080

COPY package.json ./
RUN npm install --omit=dev --ignore-scripts
COPY server.js ./

RUN addgroup -S app && adduser -S app -G app
USER app
EXPOSE 8080
CMD ["node", "server.js"]
