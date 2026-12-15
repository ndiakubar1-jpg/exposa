# EXPOSA: https://__DOMAIN__ (behind the SNI router on :443, PROXY protocol, like the other sites)
server {
    listen 127.0.0.1:8443 ssl proxy_protocol;
    server_name __DOMAIN__ www.__DOMAIN__;
    ssl_certificate /etc/letsencrypt/live/__DOMAIN__/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/__DOMAIN__/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;
    if ($host = www.__DOMAIN__) { return 301 https://__DOMAIN__$request_uri; }
    include /etc/nginx/exposa-site.conf;
}
server {
    listen 80;
    listen [::]:80;
    server_name __DOMAIN__ www.__DOMAIN__;
    location ^~ /.well-known/acme-challenge/ { root /var/www/__DOMAIN__/site; default_type text/plain; }
    location / { return 301 https://__DOMAIN__$request_uri; }
}
