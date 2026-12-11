const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");
const { test } = require("node:test");

function startServer(t) {
  const child = spawn(process.execPath, [path.join(__dirname, "..", "bin", "serve-dashboard.js")], {
    env: { ...process.env, HOST: "127.0.0.1", PORT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });

  t.after(() => child.kill());

  return new Promise((resolve, reject) => {
    let output = "";
    const timeout = setTimeout(() => reject(new Error("Dashboard server did not start.")), 5000);

    child.stdout.on("data", (chunk) => {
      output += chunk.toString();
      const match = output.match(/Dashboard listening at (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) {
        clearTimeout(timeout);
        resolve({ child, baseUrl: match[1] });
      }
    });

    child.stderr.on("data", (chunk) => {
      output += chunk.toString();
    });

    child.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });

    child.once("exit", (code) => {
      clearTimeout(timeout);
      reject(new Error(`Dashboard server exited before starting (${code}): ${output}`));
    });
  });
}

test("serves the dashboard and its image", async (t) => {
  const { baseUrl } = await startServer(t);

  const page = await fetch(baseUrl);
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-type"), /text\/html/);
  assert.match(await page.text(), /OSS Project/);

  const image = await fetch(`${baseUrl}/dora-dashboard.png`);
  assert.equal(image.status, 200);
  assert.match(image.headers.get("content-type"), /image\/png/);
  assert.ok((await image.arrayBuffer()).byteLength > 0);
});

test("does not expose paths outside the published assets", async (t) => {
  const { baseUrl } = await startServer(t);

  const unknown = await fetch(`${baseUrl}/package.json`);
  assert.equal(unknown.status, 404);

  const unsupportedMethod = await fetch(baseUrl, { method: "POST" });
  assert.equal(unsupportedMethod.status, 405);
});
