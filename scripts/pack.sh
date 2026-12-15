#!/usr/bin/env bash
# Builds dist/exposa-deploy.tgz: site + server + deploy (no node_modules, no data, no .env).
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist
tar --force-local --exclude='server/data' --exclude='server/.env' --exclude='node_modules' -czf dist/exposa-deploy.tgz site server deploy
ls -la dist/exposa-deploy.tgz
