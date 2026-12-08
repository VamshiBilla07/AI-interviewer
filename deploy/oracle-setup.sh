#!/usr/bin/env bash
set -euo pipefail

# Oracle Cloud Ubuntu setup script for Honu (Node API + Built Frontend + LiveKit Voice Worker + Caddy HTTPS + PM2)
# Usage:
#   1. Copy .env.example to .env and fill in your keys + HONU_PUBLIC_URL=https://yourdomain.com
#   2. Run: HONU_DOMAIN=yourdomain.com bash deploy/oracle-setup.sh

cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  echo "Missing .env file. Copy .env.example to .env and configure your keys first." >&2
  exit 1
fi

sudo apt-get update -y
sudo apt-get install -y curl git ca-certificates gnupg python3-venv python3-pip

# Install Node.js 22 if missing or older than 22
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | sed 's/v\([0-9]*\).*/\1/')" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

# Install Caddy for automatic Let's Encrypt HTTPS
if ! command -v caddy >/dev/null 2>&1; then
  sudo apt-get install -y debian-keyring debian-archive-keyring apt-transport-https
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
  sudo apt-get update -y
  sudo apt-get install -y caddy
fi

# Install PM2 globally for 24/7 process management
if ! command -v pm2 >/dev/null 2>&1; then
  sudo npm install -g pm2
fi

# Install project dependencies & build frontend
npm --prefix frontend ci
npm --prefix backend ci
npm --prefix frontend run build

# Ensure Python 3.12 venv via uv if system python3 is not 3.11-3.13
if [ ! -x .venv/bin/python ]; then
  if python3 -c 'import sys; sys.exit(not (3, 11) <= sys.version_info[:2] <= (3, 13))'; then
    python3 -m venv .venv
  else
    curl -LsSf https://astral.sh/uv/install.sh | sh
    "$HOME/.local/bin/uv" venv --python 3.12 .venv
  fi
fi

.venv/bin/python -m pip install --upgrade pip
.venv/bin/python -m pip install -r worker/requirements.txt
.venv/bin/python worker/interviewer.py download-files

# Configure Caddy reverse proxy
if [ -n "${HONU_DOMAIN:-}" ]; then
  printf '%s {\n\tencode gzip\n\treverse_proxy 127.0.0.1:8787 {\n\t\theader_up X-Real-IP {remote_host}\n\t}\n}\n' "$HONU_DOMAIN" | sudo tee /etc/caddy/Caddyfile >/dev/null
  sudo systemctl enable caddy
  sudo systemctl restart caddy
fi

# Start API + Voice Worker 24/7 with PM2
mkdir -p .data
pm2 startOrRestart deploy/ecosystem.config.cjs
pm2 save

echo "Honu is running! Run the 'pm2 startup' command printed below if prompted so it survives reboots:"
pm2 startup systemd -u "$USER" --hp "$HOME" || true
