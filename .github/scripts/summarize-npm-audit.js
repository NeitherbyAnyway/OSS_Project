const fs = require("node:fs");

const reportPath = process.argv[2];
if (!reportPath || !fs.existsSync(reportPath)) {
  console.error("npm audit did not produce a JSON report.");
  process.exit(1);
}

let report;
try {
  report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
} catch (error) {
  console.error(`Unable to parse npm audit report: ${error.message}`);
  process.exit(1);
}

if (report.error) {
  console.error(`npm audit failed: ${report.error.summary || report.error.code || "unknown error"}`);
  process.exit(1);
}

const counts = report.metadata && report.metadata.vulnerabilities;
if (!counts) {
  console.error("npm audit report is missing vulnerability totals.");
  process.exit(1);
}

const vulnerabilities = Object.values(report.vulnerabilities || {});
const lines = [
  "## npm dependency security scan",
  "",
  `Found ${counts.total} vulnerabilities: ${counts.critical} critical, ${counts.high} high, ${counts.moderate} moderate, ${counts.low} low, ${counts.info} informational.`,
  "",
];

if (vulnerabilities.length > 0) {
  lines.push("| Package | Severity | Direct | Fix available |", "| --- | --- | --- | --- |");
  for (const vulnerability of vulnerabilities) {
    lines.push(
      `| ${vulnerability.name} | ${vulnerability.severity} | ${vulnerability.isDirect ? "yes" : "no"} | ${vulnerability.fixAvailable ? "yes" : "no"} |`,
    );
  }
  lines.push("");
}

lines.push("The complete npm audit JSON is retained as the `npm-audit-report` workflow artifact for 30 days.");

if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join("\n")}\n`);
} else {
  console.log(lines.join("\n"));
}

if (counts.critical > 0 || counts.high > 0) {
  console.error("High or critical npm vulnerabilities must be resolved before the audit passes.");
  process.exitCode = 1;
}
