const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createServer } = require("../bin/serve-dashboard");
const {
  DEFAULT_EXPERIMENTS,
  DEFAULT_FLAGS,
  assignVariant,
} = require("../bin/feature-flags");

async function startServer(t, options = {}) {
  const server = createServer(options);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

test("serves the dashboard, image, experiment lab, and health endpoint", async (t) => {
  const baseUrl = await startServer(t);

  const page = await fetch(baseUrl);
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-type"), /text\/html/);
  assert.match(await page.text(), /OSS Project/);

  const image = await fetch(`${baseUrl}/dora-dashboard.png`);
  assert.equal(image.status, 200);
  assert.match(image.headers.get("content-type"), /image\/png/);
  assert.ok((await image.arrayBuffer()).byteLength > 0);

  const experimentPage = await fetch(`${baseUrl}/experiments.html`);
  assert.equal(experimentPage.status, 200);
  assert.match(await experimentPage.text(), /Feature flag lab/);

  const health = await fetch(`${baseUrl}/health`);
  assert.equal(health.status, 200);
  assert.equal(await health.text(), "ok");

  const healthHead = await fetch(`${baseUrl}/health`, { method: "HEAD" });
  assert.equal(healthHead.status, 200);
  assert.equal(await healthHead.text(), "");
});

test("serves deterministic flags and experiment assignment without exposing user IDs", async (t) => {
  const baseUrl = await startServer(t);
  const missingUser = await fetch(`${baseUrl}/api/flags`);
  assert.equal(missingUser.status, 400);
  const invalidUser = await fetch(`${baseUrl}/api/flags?userId=someone%40example.com`);
  assert.equal(invalidUser.status, 400);

  const flagsResponse = await fetch(`${baseUrl}/api/flags?userId=visitor-1`);
  assert.equal(flagsResponse.status, 200);
  const flagData = await flagsResponse.json();
  assert.equal(Object.keys(flagData.flags).length, 3);
  assert.equal(flagData.userHash.length, 16);
  assert.equal(JSON.stringify(flagData).includes("visitor-1"), false);

  const firstAssignment = await fetch(`${baseUrl}/api/experiment?userId=visitor-1`);
  const secondAssignment = await fetch(`${baseUrl}/api/experiment?userId=visitor-1`);
  assert.equal(firstAssignment.status, 200);
  assert.deepEqual(await secondAssignment.json(), await firstAssignment.json());
});

test("validates and logs anonymous experiment events", async (t) => {
  const events = [];
  const baseUrl = await startServer(t, {
    flags: DEFAULT_FLAGS,
    experiments: DEFAULT_EXPERIMENTS,
    eventLogger: (event) => events.push(event),
  });
  const response = await fetch(`${baseUrl}/api/events`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      eventName: "experiment_conversion",
      experimentKey: "dashboard_intro",
      variant: assignVariant(DEFAULT_EXPERIMENTS, "dashboard_intro", "visitor-1"),
      userId: "visitor-1",
    }),
  });
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { accepted: true });
  assert.equal(events.length, 1);
  assert.equal(events[0].eventName, "experiment_conversion");
  assert.equal("userId" in events[0], false);

  const invalidEvent = await fetch(`${baseUrl}/api/events`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ eventName: "unknown", userId: "visitor-1" }),
  });
  assert.equal(invalidEvent.status, 400);
  assert.match((await invalidEvent.json()).error, /Unsupported telemetry/);

  const invalidJson = await fetch(`${baseUrl}/api/events`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{",
  });
  assert.equal(invalidJson.status, 400);

  const unsupportedContentType = await fetch(`${baseUrl}/api/events`, {
    method: "POST",
    headers: { "content-type": "text/plain" },
    body: "{}",
  });
  assert.equal(unsupportedContentType.status, 415);

  const oversized = await fetch(`${baseUrl}/api/events`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ padding: "x".repeat(5000) }),
  });
  assert.equal(oversized.status, 413);
});

test("returns explicit method and path errors", async (t) => {
  const baseUrl = await startServer(t);
  const unknown = await fetch(`${baseUrl}/package.json`);
  assert.equal(unknown.status, 404);

  const unsupportedMethod = await fetch(baseUrl, { method: "POST" });
  assert.equal(unsupportedMethod.status, 405);
  assert.equal(unsupportedMethod.headers.get("allow"), "GET, HEAD");

  const unsupportedApiMethod = await fetch(`${baseUrl}/api/events`);
  assert.equal(unsupportedApiMethod.status, 405);
  assert.equal(unsupportedApiMethod.headers.get("allow"), "POST");
});
