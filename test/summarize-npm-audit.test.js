const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");

const script = path.join(__dirname, "..", ".github", "scripts", "summarize-npm-audit.js");

function createFixture(t, report) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "npm-audit-test-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));

  const reportPath = path.join(directory, "report.json");
  const summaryPath = path.join(directory, "summary.md");
  if (report !== undefined) {
    fs.writeFileSync(reportPath, JSON.stringify(report));
  }

  return { reportPath, summaryPath };
}

function runSummary(reportPath, summaryPath) {
  return execFileSync(process.execPath, [script, reportPath], {
    env: { ...process.env, GITHUB_STEP_SUMMARY: summaryPath },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

test("records a clean audit summary", (t) => {
  const { reportPath, summaryPath } = createFixture(t, {
    auditReportVersion: 2,
    metadata: {
      vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 },
    },
    vulnerabilities: {},
  });

  runSummary(reportPath, summaryPath);
  assert.match(fs.readFileSync(summaryPath, "utf8"), /Found 0 vulnerabilities/);
});

test("fails the audit when high-severity vulnerabilities are present", (t) => {
  const { reportPath, summaryPath } = createFixture(t, {
    auditReportVersion: 2,
    metadata: {
      vulnerabilities: { info: 0, low: 0, moderate: 0, high: 1, critical: 0, total: 1 },
    },
    vulnerabilities: {
      example: {
        name: "example",
        severity: "high",
        isDirect: true,
        fixAvailable: true,
      },
    },
  });

  assert.throws(
    () => runSummary(reportPath, summaryPath),
    (error) => error.status === 1,
  );
  assert.match(fs.readFileSync(summaryPath, "utf8"), /example \| high/);
});

test("fails explicitly when npm audit produced no report", (t) => {
  const { reportPath, summaryPath } = createFixture(t);

  assert.throws(
    () => runSummary(reportPath, summaryPath),
    (error) => error.status === 1 && /did not produce a JSON report/.test(error.stderr.toString()),
  );
});
