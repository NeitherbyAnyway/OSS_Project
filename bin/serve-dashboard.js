#!/usr/bin/env node

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const port = Number(process.env.PORT || 8080);
const host = process.env.HOST || "127.0.0.1";

if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error("PORT must be an integer between 0 and 65535.");
  process.exit(1);
}

const files = {
  "/": {
    path: path.join(__dirname, "..", "site", "index.html"),
    type: "text/html; charset=utf-8",
  },
  "/index.html": {
    path: path.join(__dirname, "..", "site", "index.html"),
    type: "text/html; charset=utf-8",
  },
  "/dora-dashboard.png": {
    path: path.join(__dirname, "..", "docs", "dora-dashboard.png"),
    type: "image/png",
  },
};

const server = http.createServer((request, response) => {
  const file = files[new URL(request.url, "http://localhost").pathname];

  if (!file || (request.method !== "GET" && request.method !== "HEAD")) {
    response.writeHead(file ? 405 : 404, {
      Allow: "GET, HEAD",
      "X-Content-Type-Options": "nosniff",
    });
    response.end();
    return;
  }

  fs.readFile(file.path, (error, contents) => {
    if (error) {
      console.error(`Unable to read dashboard asset: ${error.message}`);
      response.writeHead(500, { "X-Content-Type-Options": "nosniff" });
      response.end();
      return;
    }

    response.writeHead(200, {
      "Cache-Control": "no-cache",
      "Content-Length": contents.length,
      "Content-Type": file.type,
      "X-Content-Type-Options": "nosniff",
    });
    response.end(request.method === "HEAD" ? undefined : contents);
  });
});

server.on("error", (error) => {
  console.error(`Unable to start dashboard server: ${error.message}`);
  process.exitCode = 1;
});

server.listen(port, host, () => {
  const address = server.address();
  console.log(`Dashboard listening at http://${host}:${address.port}`);
});
