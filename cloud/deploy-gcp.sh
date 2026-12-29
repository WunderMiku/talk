#!/usr/bin/env bash
set -euo pipefail

# One-command deployment to Google Cloud Run (Free Tier) + Cloud Firestore Native.
# Usage:
#   GOOGLE_CLOUD_PROJECT=my-gcp-project ./cloud/deploy-gcp.sh
#   # Optional overrides: REGION=us-central1 SERVICE=talk-cloud FIRESTORE_LOCATION=nam5

PROJECT_ID="${GOOGLE_CLOUD_PROJECT:-$(gcloud config get-value project 2>/dev/null || true)}"
REGION="${REGION:-us-central1}"
SERVICE="${SERVICE:-talk-cloud}"
FIRESTORE_LOCATION="${FIRESTORE_LOCATION:-nam5}"

if [[ -z "$PROJECT_ID" ]]; then
  echo "Error: set GOOGLE_CLOUD_PROJECT=<your-project-id> or run 'gcloud config set project <id>'." >&2
  exit 1
fi

echo "==> Project: $PROJECT_ID | Region: $REGION | Service: $SERVICE"

echo "==> Enabling required GCP APIs..."
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  firestore.googleapis.com \
  artifactregistry.googleapis.com \
  --project "$PROJECT_ID"

echo "==> Ensuring Firestore Native database exists..."
if ! gcloud firestore databases describe --database="(default)" --project "$PROJECT_ID" >/dev/null 2>&1; then
  gcloud firestore databases create \
    --database="(default)" \
    --location="$FIRESTORE_LOCATION" \
    --type=firestore-native \
    --project "$PROJECT_ID"
else
  echo "    Firestore (default) already exists."
fi

echo "==> Deploying container to Cloud Run (Free-Tier optimized)..."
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
  --set-env-vars "NODE_ENV=production,STORAGE_BACKEND=firestore,GOOGLE_CLOUD_PROJECT=${PROJECT_ID}"

URL=$(gcloud run services describe "$SERVICE" --region "$REGION" --project "$PROJECT_ID" --format='value(status.url)')
echo ""
echo "==> Deployed successfully!"
echo "    Web App & API URL: $URL"
echo "    Health Check:      $URL/healthz"
echo "    Paste this URL into talk. Settings -> Data -> Talk Cloud (GCP) (or Native Android Cloud settings)."
