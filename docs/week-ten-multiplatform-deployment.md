# Week 10: Multi-platform deployment automation

## GitHub Pages and pull request previews

The production site is built and tested by `.github/workflows/ci-cd.yml`, then published to the root of the `gh-pages` branch. In **Settings > Pages > Build and deployment**, select **Deploy from a branch**, branch `gh-pages`, and folder `/(root)`.

`.github/workflows/pages-pr-preview.yml` publishes same-repository pull requests under `pr-preview/<PR number>/`, comments with the preview URL, updates the preview on new commits, and removes it when the pull request closes. Fork pull requests are intentionally skipped because their workflows do not receive a write token. The production publisher keeps the `pr-preview/` directory when updating the branch.

## Cloud Run prerequisites

The Cloud Run workflow runs after a successful `Package and container` workflow on `main`, or can be started manually from `main`. Before enabling live deployments:

1. In Google Cloud Shell, select a project with billing enabled. Set the values below to match the project and repository:

   ```bash
   export PROJECT_ID="your-gcp-project-id"
   export PROJECT_NUMBER="your-numeric-project-number"
   export REGION="us-central1"
   export GITHUB_REPOSITORY="NeitherbyAnyway/OSS_Project"
   export ARTIFACT_REPOSITORY="oss-project"
   export POOL_ID="github-actions"
   export PROVIDER_ID="github"
   export DEPLOYER_ACCOUNT="github-deployer"
   export RUNTIME_ACCOUNT="cloud-run-runtime"
   ```

2. Enable the APIs, create the Docker repository and service accounts, and grant the deployer only the roles needed to publish and deploy:

   ```bash
   gcloud config set project "$PROJECT_ID"
   gcloud services enable artifactregistry.googleapis.com run.googleapis.com \
     iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
     logging.googleapis.com monitoring.googleapis.com

   gcloud artifacts repositories create "$ARTIFACT_REPOSITORY" \
     --repository-format=docker --location="$REGION"
   gcloud iam service-accounts create "$DEPLOYER_ACCOUNT"
   gcloud iam service-accounts create "$RUNTIME_ACCOUNT"

   DEPLOYER_EMAIL="${DEPLOYER_ACCOUNT}@${PROJECT_ID}.iam.gserviceaccount.com"
   RUNTIME_EMAIL="${RUNTIME_ACCOUNT}@${PROJECT_ID}.iam.gserviceaccount.com"

   gcloud projects add-iam-policy-binding "$PROJECT_ID" \
     --member="serviceAccount:${DEPLOYER_EMAIL}" --role="roles/run.admin"
   gcloud artifacts repositories add-iam-policy-binding "$ARTIFACT_REPOSITORY" \
     --location="$REGION" --member="serviceAccount:${DEPLOYER_EMAIL}" \
     --role="roles/artifactregistry.writer"
   gcloud iam service-accounts add-iam-policy-binding "$RUNTIME_EMAIL" \
     --member="serviceAccount:${DEPLOYER_EMAIL}" \
     --role="roles/iam.serviceAccountUser"
   ```

3. Configure Workload Identity Federation. The provider condition limits authentication to this repository's `main` branch; no service-account key is created.

   ```bash
   gcloud iam workload-identity-pools create "$POOL_ID" \
     --location="global" --display-name="GitHub Actions"

   gcloud iam workload-identity-pools providers create-oidc "$PROVIDER_ID" \
     --location="global" --workload-identity-pool="$POOL_ID" \
     --display-name="GitHub Actions main branch" \
     --issuer-uri="https://token.actions.githubusercontent.com" \
     --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
     --attribute-condition="assertion.repository == '${GITHUB_REPOSITORY}' && assertion.ref == 'refs/heads/main'"

   gcloud iam service-accounts add-iam-policy-binding "$DEPLOYER_EMAIL" \
     --role="roles/iam.workloadIdentityUser" \
     --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL_ID}/attribute.repository/${GITHUB_REPOSITORY}"
   ```

4. Add these **Actions repository variables** under **Settings > Secrets and variables > Actions > Variables**. They are resource identifiers, not credentials.

   | Variable | Value |
   |---|---|
   | `GCP_PROJECT_ID` | `$PROJECT_ID` |
   | `GCP_REGION` | `$REGION` |
   | `GCP_ARTIFACT_REPOSITORY` | `$ARTIFACT_REPOSITORY` |
   | `GCP_WORKLOAD_IDENTITY_PROVIDER` | `projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/$POOL_ID/providers/$PROVIDER_ID` |
   | `GCP_DEPLOYER_SERVICE_ACCOUNT` | `$DEPLOYER_EMAIL` |
   | `GCP_RUNTIME_SERVICE_ACCOUNT` | `$RUNTIME_EMAIL` |
   | `CLOUD_RUN_SERVICE` | `oss-project-dashboard` |

The first successful deployment creates a public Cloud Run service. GitHub Actions uses a SHA-tagged Docker image, configures Cloud Run startup and liveness HTTP probes on `/health` at port 8080, and checks both `/health` and the dashboard after deployment. The same service exposes the feature-flag and experiment APIs used by the Week 11 lab. Cloud Run sends container logs to Cloud Logging and exposes service/request metrics in Cloud Monitoring; the APIs are enabled by the setup commands above.

## Validation and operations

The `Package and container` workflow builds the Docker image and verifies the dashboard, image asset, and health endpoint before publishing. The Cloud Run workflow only deploys after that validation succeeds. Its Actions summary records the deployed image and service URL. Inspect Cloud Run revisions and request metrics in Google Cloud Console; inspect container output in **Logging > Logs Explorer**.

Do not add service-account JSON keys to GitHub. If the project or identity configuration is not complete, the Cloud Run job is skipped; CI, container validation, and Pages deployments remain available.
