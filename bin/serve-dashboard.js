#!/usr/bin/env node

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const {
  assignVariant,
  createTelemetryEvent,
  evaluateFeatureFlags,
  hashUserId,
  loadExperiments,
  loadFeatureFlags,
  parseUserId,
} = require("./feature-flags");

const MAX_BODY_BYTES = 4096;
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
  "/experiments.html": {
    path: path.join(__dirname, "..", "site", "experiments.html"),
    type: "text/html; charset=utf-8",
  },
};

function send(response, status, body, contentType, extraHeaders = {}, headOnly = false) {
  const contents = Buffer.from(body);
  response.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Length": contents.length,
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  });
  response.end(headOnly ? undefined : contents);
}

function sendJson(response, status, value, extraHeaders = {}) {
  send(response, status, JSON.stringify(value), "application/json; charset=utf-8", extraHeaders);
}

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    const contentType = (request.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
    if (contentType !== "application/json") {
      reject(Object.assign(new TypeError("Content-Type must be application/json."), { statusCode: 415 }));
      request.resume();
      return;
    }

    const declaredLength = Number(request.headers["content-length"] || 0);
    if (declaredLength > MAX_BODY_BYTES) {
      reject(Object.assign(new RangeError("Telemetry event is too large."), { statusCode: 413 }));
      request.resume();
      return;
    }

    const chunks = [];
    let size = 0;
    let tooLarge = false;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
      } else if (!tooLarge) {
        chunks.push(chunk);
      }
    });
    request.on("error", reject);
    request.on("end", () => {
      if (tooLarge) {
        reject(Object.assign(new RangeError("Telemetry event is too large."), { statusCode: 413 }));
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (error) {
        reject(Object.assign(new SyntaxError("Request body must be valid JSON."), { statusCode: 400, cause: error }));
      }
    });
  });
}

async function handleRequest(request, response, flags, experiments, eventLogger) {
  let url;
  try {
    url = new URL(request.url, "http://localhost");
  } catch (error) {
    sendJson(response, 400, { error: "Invalid request URL." });
    return;
  }

  if (url.pathname === "/health") {
    if (request.method !== "GET" && request.method !== "HEAD") {
      send(response, 405, "", "text/plain; charset=utf-8", { Allow: "GET, HEAD" });
      return;
    }
    send(response, 200, "ok", "text/plain; charset=utf-8", {}, request.method === "HEAD");
    return;
  }

  if (url.pathname === "/api/flags" || url.pathname === "/api/experiment") {
    if (request.method !== "GET") {
      sendJson(response, 405, { error: "Method not allowed." }, { Allow: "GET" });
      return;
    }

    let userId;
    try {
      userId = parseUserId(url.searchParams.get("userId"));
    } catch (error) {
      sendJson(response, 400, { error: error.message });
      return;
    }

    if (url.pathname === "/api/flags") {
      sendJson(response, 200, {
        userHash: hashUserId(userId),
        flags: evaluateFeatureFlags(flags, userId),
      });
      return;
    }

    sendJson(response, 200, {
      experimentKey: "dashboard_intro",
      variant: assignVariant(experiments, "dashboard_intro", userId),
    });
    return;
  }

  if (url.pathname === "/api/events") {
    if (request.method !== "POST") {
      sendJson(response, 405, { error: "Method not allowed." }, { Allow: "POST" });
      return;
    }
    let input;
    try {
      input = await readJsonBody(request);
    } catch (error) {
      if (error.statusCode) {
        sendJson(response, error.statusCode, { error: error.message });
        return;
      }
      throw error;
    }
    let event;
    try {
      event = createTelemetryEvent(input, flags, experiments);
    } catch (error) {
      if (error instanceof TypeError || error instanceof RangeError) {
        sendJson(response, 400, { error: error.message });
        return;
      }
      throw error;
    }
    eventLogger(event);
    sendJson(response, 202, { accepted: true });
    return;
  }

  const file = files[url.pathname];
  if (!file) {
    send(response, 404, "", "text/plain; charset=utf-8");
    return;
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    send(response, 405, "", "text/plain; charset=utf-8", { Allow: "GET, HEAD" });
    return;
  }

  try {
    const contents = await fs.promises.readFile(file.path);
    response.writeHead(200, {
      "Cache-Control": "no-cache",
      "Content-Length": contents.length,
      "Content-Type": file.type,
      "X-Content-Type-Options": "nosniff",
    });
    response.end(request.method === "HEAD" ? undefined : contents);
  } catch (error) {
    console.error(`Unable to read dashboard asset: ${error.message}`);
    send(response, 500, "", "text/plain; charset=utf-8");
  }
}

function createServer(options = {}) {
  const flags = options.flags || loadFeatureFlags(process.env.FEATURE_FLAGS_JSON);
  const experiments = options.experiments || loadExperiments(process.env.EXPERIMENTS_JSON);
  const eventLogger = options.eventLogger || ((event) => process.stdout.write(`${JSON.stringify(event)}\n`));
  const server = http.createServer((request, response) => {
    handleRequest(request, response, flags, experiments, eventLogger).catch((error) => {
      console.error(`Dashboard request failed: ${error.message}`);
      if (!response.headersSent) {
        sendJson(response, 500, { error: "Internal server error." });
      } else {
        response.destroy(error);
      }
    });
  });
  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 8080);
  const host = process.env.HOST || "127.0.0.1";
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error("PORT must be an integer between 1 and 65535.");
    process.exitCode = 1;
  } else {
    const server = createServer();
    server.on("error", (error) => {
      console.error(`Unable to start dashboard server: ${error.message}`);
      process.exitCode = 1;
    });
    server.listen(port, host, () => {
      const address = server.address();
      console.log(`Dashboard listening at http://${host}:${address.port}`);
    });
  }
}

module.exports = { createServer };
