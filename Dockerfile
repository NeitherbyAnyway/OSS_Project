FROM nginx:alpine

COPY site/index.html /usr/share/nginx/html/index.html
COPY site/health /usr/share/nginx/html/health
COPY docs/dora-dashboard.png /usr/share/nginx/html/dora-dashboard.png

EXPOSE 80
