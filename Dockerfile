FROM node:22-alpine

WORKDIR /app

COPY --chown=node:node bin ./bin
COPY --chown=node:node site ./site
COPY --chown=node:node docs/dora-dashboard.png ./docs/dora-dashboard.png

ENV HOST=0.0.0.0
ENV PORT=8080

USER node
EXPOSE 8080
CMD ["node", "bin/serve-dashboard.js"]
