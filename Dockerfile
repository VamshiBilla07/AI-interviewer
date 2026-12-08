FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-venv \
    python3-pip \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY backend/package*.json ./backend/
RUN npm --prefix backend ci

COPY worker/requirements.txt ./worker/
RUN python3 -m venv .venv \
  && .venv/bin/python -m pip install --no-cache-dir -r worker/requirements.txt

COPY . .

EXPOSE 8787
CMD ["node", "backend/server.mjs"]
