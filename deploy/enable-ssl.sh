#!/usr/bin/env bash
# Run on VPS 3 as root once <domain> and www.<domain> resolve to this server.
set -euo pipefail
DOMAIN=${1:?usage: bash deploy/enable-ssl.sh <domain>}
HERE="$(cd "$(dirname "$0")/.." && pwd)"
IP=$(curl -fsS https://api.ipify.org)
for h in $DOMAIN www.$DOMAIN; do
  got=$(getent ahostsv4 "$h" | awk 'NR==1{print $1}')
  [ "$got" = "$IP" ] || { echo "$h -> ${got:-nothing}, expected $IP. Wait for DNS and retry."; exit 1; }
done
certbot certonly --webroot -w /var/www/$DOMAIN/site -d $DOMAIN -d www.$DOMAIN --non-interactive --agree-tos --register-unsafely-without-email
sed "s/__DOMAIN__/$DOMAIN/g" "$HERE/deploy/ssl.conf.tpl" > /etc/nginx/conf.d/$DOMAIN.conf
nginx -t && systemctl reload nginx
curl -fsS -o /dev/null -w "https://$DOMAIN -> %{http_code}\n" https://$DOMAIN
