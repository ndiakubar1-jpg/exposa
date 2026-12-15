#!/usr/bin/env bash
# Run on VPS 3 as root from the unpacked bundle:  bash deploy/install.sh <domain>
# Installs/updates the EXPOSA site + engine without touching the other sites on the box.
set -euo pipefail
DOMAIN=${1:?usage: bash deploy/install.sh <domain>}
ENGINE=/opt/exposa-engine
WEB=/var/www/$DOMAIN/site
HERE="$(cd "$(dirname "$0")/.." && pwd)"
sub() { sed "s/__DOMAIN__/$DOMAIN/g" "$1"; }

echo "== migrate old SHOR names to EXPOSA (one time)"
if [ -d /opt/shor-engine ] && [ ! -d /opt/exposa-engine ]; then
  systemctl stop shor-engine 2>/dev/null || true; systemctl disable shor-engine >/dev/null 2>&1 || true
  mv /opt/shor-engine /opt/exposa-engine
  [ -d /opt/exposa-engine/backups ] && for f in /opt/exposa-engine/backups/shor-data-*.tgz; do [ -e "$f" ] && mv "$f" "${f/shor-data-/exposa-data-}"; done
  rm -f /etc/systemd/system/shor-engine.service /etc/cron.hourly/shor-backup
  systemctl daemon-reload
  echo "   moved /opt/shor-engine -> /opt/exposa-engine (data kept)"
fi

echo "== site -> $WEB"
mkdir -p "$WEB"
rsync -a --delete "$HERE/site/" "$WEB/"

echo "== engine -> $ENGINE (data in $ENGINE/data is kept)"
mkdir -p "$ENGINE"
rsync -a --exclude data --exclude .env --exclude node_modules "$HERE/server/" "$ENGINE/"
cd "$ENGINE"
npm install --omit=dev --no-audit --no-fund >/dev/null
touch .env
grep -q "^SITE_DOMAIN=" .env || echo "SITE_DOMAIN=$DOMAIN" >> .env
grep -q "^PORT=" .env || echo "PORT=5442" >> .env
grep -q "^STUDIO_PASSWORD=." .env || { sed -i "/^STUDIO_PASSWORD=/d" .env; echo "STUDIO_PASSWORD=$(openssl rand -base64 24 | tr -dc A-Za-z0-9 | head -c 18)" >> .env; echo "   generated STUDIO_PASSWORD (grep STUDIO_PASSWORD $ENGINE/.env)"; }
chmod 600 .env

echo "== systemd"
cp "$HERE/deploy/exposa-engine.service" /etc/systemd/system/exposa-engine.service
systemctl daemon-reload
systemctl enable exposa-engine >/dev/null 2>&1
systemctl restart exposa-engine
iptables -C INPUT -p tcp --dport 5442 ! -i lo -j DROP 2>/dev/null || iptables -I INPUT -p tcp --dport 5442 ! -i lo -j DROP

echo "== hourly backup of the engine data (dream book, burns, picks), 72 kept"
cat > /etc/cron.hourly/exposa-backup <<'CRON'
#!/bin/sh
D=/opt/exposa-engine/backups; mkdir -p $D
tar -czf $D/exposa-data-$(date +%Y%m%d-%H%M).tgz -C /opt/exposa-engine data 2>/dev/null
ls -1t $D/exposa-data-*.tgz | tail -n +73 | xargs -r rm -f
CRON
chmod 755 /etc/cron.hourly/exposa-backup
/etc/cron.hourly/exposa-backup

echo "== nginx"
sub "$HERE/deploy/exposa-site.conf.tpl" > /etc/nginx/exposa-site.conf
if [ -f /etc/letsencrypt/live/$DOMAIN/fullchain.pem ]; then sub "$HERE/deploy/ssl.conf.tpl" > /etc/nginx/conf.d/$DOMAIN.conf
else sub "$HERE/deploy/http.conf.tpl" > /etc/nginx/conf.d/$DOMAIN.conf; fi
[ -f /etc/nginx/shor-site.conf ] && grep -rl "shor-site.conf" /etc/nginx/conf.d >/dev/null 2>&1 || rm -f /etc/nginx/shor-site.conf
nginx -t && systemctl reload nginx
sleep 2
curl -fsS http://127.0.0.1:5442/api/health >/dev/null && echo "engine OK on :5442"
echo "done. When the A records point here: bash deploy/enable-ssl.sh $DOMAIN"
