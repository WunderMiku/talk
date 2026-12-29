#!/usr/bin/env bash
set -euo pipefail

# One-command deployment to Google Cloud Run (Free Tier) + Cloud Firestore Native + Secret Manager Vault.
# Usage:
#   GOOGLE_CLOUD_PROJECT=my-gcp-project ALLOWED_GOOGLE_EMAILS=you@gmail.com ./cloud/deploy-gcp.sh

PROJECT_ID="${GOOGLE_CLOUD_PROJECT:-$(gcloud config get-value project 2>/dev/null || true)}"
REGION="${REGION:-us-central1}"
SERVICE="${SERVICE:-talk-cloud}"
FIRESTORE_LOCATION="${FIRESTORE_LOCATION:-nam5}"
SECRET_NAME="${SECRET_NAME:-talk-vault-master-key}"
OWNER_EMAILS="${ALLOWED_GOOGLE_EMAILS:-}"
OAUTH_CLIENT_ID="${GOOGLE_OAUTH_CLIENT_ID:-452409388184-5dd7n8uaqdn3jsrdofsevftp2ihgtq3u.apps.googleusercontent.com}"

if [[ -z "$PROJECT_ID" ]]; then
  echo "Error: set GOOGLE_CLOUD_PROJECT=<your-project-id> or run 'gcloud config set project <id>'." >&2
  exit 1
fi

PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
RUNTIME_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"

echo "==> Project: $PROJECT_ID | Region: $REGION | Service: $SERVICE"

echo "==> Enabling required GCP APIs..."
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  firestore.googleapis.com \
  secretmanager.googleapis.com \
  artifactregistry.googleapis.com \
  --project "$PROJECT_ID"

echo "==> Ensuring Firestore Native database exists..."
if ! gcloud firestore databases describe --database="(default)" --project "$PROJECT_ID" >/dev/null 2>&1; then
  gcloud firestore databases create \
    --database="(default)" \
    --location="$FIRESTORE_LOCATION" \
    --type=firestore-native \
    --project "$PROJECT_ID"
fi

echo "==> Ensuring Vault master key exists in Secret Manager..."
if ! gcloud secrets describe "$SECRET_NAME" --project "$PROJECT_ID" >/dev/null 2>&1; then
  gcloud secrets create "$SECRET_NAME" --replication-policy="automatic" --project "$PROJECT_ID"
  openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add "$SECRET_NAME" --data-file=- --project "$PROJECT_ID"
fi
gcloud secrets add-iam-policy-binding "$SECRET_NAME" \
  --project "$PROJECT_ID" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/secretmanager.secretAccessor" >/dev/null

ENV_VARS="NODE_ENV=production,STORAGE_BACKEND=firestore,GOOGLE_CLOUD_PROJECT=${PROJECT_ID},GOOGLE_OAUTH_CLIENT_ID=${OAUTH_CLIENT_ID}"
if [[ -n "$OWNER_EMAILS" ]]; then
  ENV_VARS="${ENV_VARS},ALLOWED_GOOGLE_EMAILS=${OWNER_EMAILS}"
fi

echo "==> Deploying container to Cloud Run (Free-Tier + Secret Manager Vault)..."
gcloud run deploy "$SERVICE" \
  --source . \
  --project "$PROJECT_ID" \
  --region "$REGION" \
  --platform managed \
  --allow-unauthenticated \
  --memory 256Mi \
  --cpu 1 \
  --min-instances 0 \
  --max-instances 3 \
  --concurrency 80 \
  --cpu-boost \
  --port 8080 \
  --set-secrets "TALK_VAULT_MASTER_KEY=${SECRET_NAME}:latest" \
  --set-env-vars "$ENV_VARS"

URL=$(gcloud run services describe "$SERVICE" --region "$REGION" --project "$PROJECT_ID" --format='value(status.url)')
echo ""
echo "==> Deployed successfully!"
echo "    Web App & API URL: $URL"
echo "    Health Check:      $URL/healthz"
echo "    Remember: add $URL to your Google OAuth Authorized JavaScript origins in Cloud Console."
