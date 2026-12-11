# Week 9: GitHub Packages and dependency security

## Package and container

The static dashboard is packaged as `@neitherbyanyway/oss-project-dashboard` and served from an Nginx container. The npm package includes the HTML, dashboard image, and a dependency-free Node.js server command.

| Artifact | Registry | Published tags |
|---|---|---|
| npm package | `https://npm.pkg.github.com` | `package.json` version |
| Container image | `ghcr.io/neitherbyanyway/oss-project-dashboard` | `latest`, package version, commit SHA |

`Package and container` runs package tests, checks the npm tarball contents, builds the Docker image, starts it, and requests both the page and its image. Pull requests only validate. A successful push to `main` publishes both artifacts using the workflow's scoped `GITHUB_TOKEN` permissions; no personal access token is stored.

The initial package version is `1.0.0`. After that version is published from `main`, update both manifests with `npm version patch --no-git-tag-version` and merge the change to publish `1.0.1`. The workflow skips a package version that already exists, so rerunning a release does not attempt to overwrite an immutable version.

## Dependency update policy

Dependabot checks npm, the Docker base image, and GitHub Actions every Monday at 03:00 UTC. Updates are grouped by ecosystem. Version update pull requests are limited to five per ecosystem; security updates are grouped separately.

The auto-merge workflow only enables squash auto-merge for Dependabot patch updates. Major and minor updates require manual review. Enable **Allow auto-merge** in repository settings and configure required `main` status checks; GitHub waits for those checks before completing an automatic merge.

## Security scan and evidence

`Dependency security` runs on dependency changes, pull requests, a weekly Monday 03:30 UTC schedule, and manual dispatch. It writes the `npm audit` result to the Actions summary and uploads `npm-audit.json` as the `npm-audit-report` artifact for 30 days. Critical or high findings fail the scan; lower severities remain visible in the report. An npm registry or report-generation error also fails rather than looking like a clean scan.

The package intentionally has no third-party npm dependencies, so its audit may report zero findings. Dependabot still checks the Docker base image and pinned GitHub Actions. A clean audit is not proof that the application is free of vulnerabilities.

## Local validation

Requires Node.js 20 or newer and Docker:

```bash
npm ci
npm test
npm pack --dry-run
docker build -t oss-project-dashboard .
docker run --rm -p 8080:80 oss-project-dashboard
```

Open `http://127.0.0.1:8080` and confirm the page and `/dora-dashboard.png` load. In CI, this smoke test runs against a locally built image before any registry publish.
