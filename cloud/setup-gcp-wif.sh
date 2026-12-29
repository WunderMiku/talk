#!/usr/bin/env bash
set -euo pipefail

# One-time bootstrap script (run in Google Cloud Shell or local gcloud CLI).
# Sets up:
#   1. Required GCP APIs (Cloud Run, Firestore, Secret Manager, Cloud Build, Artifact Registry, IAM)
#   2. Cloud Firestore Native (default) database
#   3. Server-side AES-256-GCM master key in GCP Secret Manager ("talk-vault-master-key")
#   4. Keyless GitHub Actions Workload Identity Federation (WIF) scoped strictly to WunderMiku/talk
#
# Usage:
#   GOOGLE_CLOUD_PROJECT=my-project ALLOWED_GOOGLE_EMAILS=you@gmail.com ./cloud/setup-gcp-wif.sh

PROJECT_ID="${GOOGLE_CLOUD_PROJECT:-$(gcloud config get-value project 2>/dev/null || true)}"
OWNER_EMAILS="${ALLOWED_GOOGLE_EMAILS:-}"
GITHUB_REPO="${GITHUB_REPO:-WunderMiku/talk}"
REGION="${REGION:-us-central1}"
FIRESTORE_LOCATION="${FIRESTORE_LOCATION:-nam5}"
POOL_ID="${POOL_ID:-github-actions-pool}"
PROVIDER_ID="${PROVIDER_ID:-github-provider}"
SA_NAME="${SA_NAME:-talk-cloud-deployer}"
SECRET_NAME="${SECRET_NAME:-talk-vault-master-key}"

if [[ -z "$PROJECT_ID" ]]; then
  echo "Error: set GOOGLE_CLOUD_PROJECT=<your-gcp-project-id> first." >&2
  exit 1
fi

PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
SA_EMAIL="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
RUNTIME_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"

echo "==> Project: $PROJECT_ID (#$PROJECT_NUMBER) | GitHub Repo: $GITHUB_REPO"

echo "==> 1/5 Enabling required Google Cloud APIs..."
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  firestore.googleapis.com \
  secretmanager.googleapis.com \
  artifactregistry.googleapis.com \
  iam.googleapis.com \
  iamcredentials.googleapis.com \
  --project "$PROJECT_ID"

echo "==> 2/5 Ensuring Cloud Firestore Native database exists..."
if ! gcloud firestore databases describe --database="(default)" --project "$PROJECT_ID" >/dev/null 2>&1; then
  gcloud firestore databases create \
    --database="(default)" \
    --location="$FIRESTORE_LOCATION" \
    --type=firestore-native \
    --project "$PROJECT_ID"
else
  echo "    Firestore (default) already exists."
fi

echo "==> 3/5 Ensuring AES-256-GCM Vault master key exists in Secret Manager..."
if ! gcloud secrets describe "$SECRET_NAME" --project "$PROJECT_ID" >/dev/null 2>&1; then
  gcloud secrets create "$SECRET_NAME" --replication-policy="automatic" --project "$PROJECT_ID"
  openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add "$SECRET_NAME" --data-file=- --project "$PROJECT_ID"
  echo "    Generated random 256-bit key in Secret Manager ($SECRET_NAME)."
else
  echo "    Secret $SECRET_NAME already exists (preserving existing key)."
fi

# Grant Cloud Run runtime service account access to read the vault master key & Firestore
gcloud secrets add-iam-policy-binding "$SECRET_NAME" \
  --project "$PROJECT_ID" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/secretmanager.secretAccessor" >/dev/null

echo "==> 4/5 Creating GitHub Actions deployer service account & minimal IAM roles..."
if ! gcloud iam service-accounts describe "$SA_EMAIL" --project "$PROJECT_ID" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$SA_NAME" \
    --display-name="Talk Cloud GitHub Deployer" \
    --project "$PROJECT_ID"
fi

for ROLE in \
  roles/run.admin \
  roles/cloudbuild.builds.editor \
  roles/artifactregistry.writer \
  roles/storage.admin \
  roles/datastore.user \
  roles/secretmanager.secretAccessor \
  roles/iam.serviceAccountUser; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" \
    --member="serviceAccount:${SA_EMAIL}" \
    --role="$ROLE" >/dev/null
done

echo "==> 5/5 Configuring Keyless Workload Identity Federation (WIF) for ${GITHUB_REPO}..."
if ! gcloud iam workload-identity-pools describe "$POOL_ID" --location="global" --project "$PROJECT_ID" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools create "$POOL_ID" \
    --location="global" \
    --display-name="GitHub Actions Pool" \
    --project "$PROJECT_ID"
fi

if ! gcloud iam workload-identity-pools providers describe "$PROVIDER_ID" \
  --workload-identity-pool="$POOL_ID" --location="global" --project "$PROJECT_ID" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER_ID" \
    --location="global" \
    --workload-identity-pool="$POOL_ID" \
    --display-name="GitHub OIDC Provider" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.actor=assertion.actor,attribute.repository=assertion.repository" \
    --attribute-condition="assertion.repository=='${GITHUB_REPO}'" \
    --project "$PROJECT_ID"
fi

WIF_PROVIDER="projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL_ID}/providers/${PROVIDER_ID}"
gcloud iam service-accounts add-iam-policy-binding "$SA_EMAIL" \
  --project "$PROJECT_ID" \
  --role="roles/iam.workloadIdentityUser" \
  --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL_ID}/attribute.repository/${GITHUB_REPO}" >/dev/null

echo ""
echo "====================================================================="
echo "  Google Cloud Setup Complete! Add these to GitHub Actions Settings:"
echo "  Repo -> Settings -> Secrets and variables -> Actions"
echo "====================================================================="
echo ""
echo "[Variables]"
echo "  GCP_PROJECT_ID        = ${PROJECT_ID}"
echo "  GCP_REGION            = ${REGION}"
echo "  ALLOWED_GOOGLE_EMAILS = ${OWNER_EMAILS:-<your-gmail@gmail.com>}"
echo ""
echo "[Secrets]"
echo "  GCP_WIF_PROVIDER      = ${WIF_PROVIDER}"
echo "  GCP_SERVICE_ACCOUNT   = ${SA_EMAIL}"
echo ""
echo "Once added, every push to GitHub automatically deploys talk-cloud to Cloud Run!"
