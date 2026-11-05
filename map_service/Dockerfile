FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-opencv python3-numpy && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY map_service ./map_service
ENV NODE_ENV=production PORT=8080 GOEN_MAP_CHECKINS=disabled
USER node
CMD ["node","map_service/server.mjs"]
