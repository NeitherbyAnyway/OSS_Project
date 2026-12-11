# Week 10 submission: deployment workflow or live URL

The primary assignment deliverable is the deployed service URL, not a link to this repository:

**Live dashboard:** <https://oss-project-dashboard-298274749356.asia-northeast3.run.app>

**Health check:** <https://oss-project-dashboard-298274749356.asia-northeast3.run.app/health>

The deployment automation is the [Cloud Run workflow](../../.github/workflows/cloud-run.yml). Its run history is available from the [Cloud Run Actions workflow](https://github.com/NeitherbyAnyway/OSS_Project/actions/workflows/cloud-run.yml).

The latest confirmed deployment is [Cloud Run run #3](https://github.com/NeitherbyAnyway/OSS_Project/actions/runs/48797550351). On 2026-12-11, the existing service returned HTTP 200 for the dashboard and `/health`. The Week 11 experiment page is not in that deployed revision yet; its URL will become available after this PR is merged and the deployment workflow succeeds.
