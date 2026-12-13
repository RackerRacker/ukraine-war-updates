# Ukraine War Updates as an always-on web app. See docker/README.md.
FROM node:22-bookworm-slim

# tzdata: the briefing schedule and "today" follow TZ (Australia/Sydney by default, set in docker-compose.yml).
RUN apt-get update \
 && apt-get install -y --no-install-recommends tzdata ca-certificates \
 && rm -rf /var/lib/apt/lists/*

# The Claude Code CLI writes the daily briefing with your Pro/Max plan (signed in via CLAUDE_CODE_OAUTH_TOKEN).
RUN npm install -g @anthropic-ai/claude-code && npm cache clean --force

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY server.js feeds.js classify.js ./
COPY lib lib
COPY public public
COPY data/estimates.json data/estimates.json

ENV NODE_ENV=production \
    UWU_SERVER=1 \
    UWU_DATA_DIR=/data \
    PORT=3000 \
    TZ=Australia/Sydney

# Caches, saved briefings and settings live in /data (a volume), owned by the unprivileged node user.
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000

HEALTHCHECK --interval=1m --timeout=5s --start-period=30s \
  CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"

CMD ["node", "server.js"]
