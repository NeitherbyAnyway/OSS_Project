FROM nginx:alpine

COPY site/index.html /usr/share/nginx/html/index.html
COPY site/healthz /usr/share/nginx/html/healthz
COPY docs/dora-dashboard.png /usr/share/nginx/html/dora-dashboard.png

EXPOSE 80
