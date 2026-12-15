# Included from the domain's server block (behind the SNI router: PROXY protocol on 127.0.0.1:8443).
root /var/www/__DOMAIN__/site;
index index.html;
absolute_redirect off;
gzip on; gzip_types text/css application/javascript text/javascript application/json image/svg+xml application/xml text/plain;

set $exposa_csp "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

location ^~ /api/ {
    proxy_pass http://127.0.0.1:5442;
    # the real visitor IP (rate limits are per visitor); behind the SNI router $remote_addr is always 127.0.0.1
    proxy_set_header X-Real-IP $proxy_protocol_addr;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto https;
    proxy_read_timeout 60s;
    client_max_body_size 16k;
}
# share links: /t/<token> and /b/<wallet> carry the EXPOSA card for X / Telegram previews
location ~ "^/x/[0-9a-zA-Z]{26,74}$" {
    proxy_pass http://127.0.0.1:5442;
    proxy_set_header X-Real-IP $proxy_protocol_addr;
    proxy_set_header Host $host;
}
location = /studio {
    add_header Strict-Transport-Security "max-age=31536000" always;
    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;
    add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" always;
    add_header Content-Security-Policy $exposa_csp always;
    add_header X-Robots-Tag "noindex, nofollow" always;
    add_header Cache-Control "no-store" always;
    try_files /studio/index.html =404;
}
location = /manifest.webmanifest { types { } default_type application/manifest+json; add_header Cache-Control "no-cache"; add_header X-Content-Type-Options nosniff always; try_files $uri =404; }
location = /sitemap.xml { default_type application/xml; add_header Cache-Control "no-cache"; try_files $uri =404; }
location = /sw.js { add_header Cache-Control "no-cache"; add_header X-Content-Type-Options nosniff always; try_files $uri =404; }
location = /favicon.ico { alias /var/www/__DOMAIN__/site/assets/favicon-64.png; default_type image/png; expires 7d; }
location /vendor/ { expires 7d; add_header Cache-Control "public"; add_header X-Content-Type-Options nosniff always; }
location /assets/ { add_header Cache-Control "no-cache"; add_header X-Content-Type-Options nosniff always; try_files $uri =404; }
location ~* \.(png|jpg|webp|mp4)$ { expires 1d; add_header Cache-Control "public"; try_files $uri =404; }
location = / {
    add_header Cache-Control "no-cache" always;
    add_header Strict-Transport-Security "max-age=31536000" always;
    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;
    add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" always;
    add_header Content-Security-Policy $exposa_csp always;
    try_files /index.html =404;
}
location / {
    add_header Cache-Control "no-cache" always;
    add_header Strict-Transport-Security "max-age=31536000" always;
    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;
    add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" always;
    add_header Content-Security-Policy $exposa_csp always;
    try_files $uri $uri/ =404;
}
error_page 404 /404.html;
location = /404.html { internal; }
