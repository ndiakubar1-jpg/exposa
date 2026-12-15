# stage 1: HTTP only, before the certificate exists
server {
    listen 80;
    listen [::]:80;
    server_name __DOMAIN__ www.__DOMAIN__;
    location ^~ /.well-known/acme-challenge/ { root /var/www/__DOMAIN__/site; default_type text/plain; }
    include /etc/nginx/exposa-site.conf;
}
