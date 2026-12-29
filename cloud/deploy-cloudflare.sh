#!/usr/bin/env bash
set -euo pipefail

# One-command cardless Cloudflare Workers + D1 bootstrap & deploy script.
# Zero credit card required — Free Tier hard-stops at daily caps instead of billing.
#
# Usage:
#   ALLOWED_GOOGLE_EMAILS=you@gmail.com ./cloud/deploy-cloudflare.sh
# Optional env vars:
#   CF_WORKER_NAME=talk-cloud
#   CF_D1_DB_NAME=talk-cloud-db
#   GOOGLE_OAUTH_CLIENT_ID=<your-oauth-client-id>
#   ALLOW_SPACE_TOKEN_FALLBACK=false

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
WORKER_NAME="${CF_WORKER_NAME:-talk-cloud}"
DB_NAME="${CF_D1_DB_NAME:-talk-cloud-db}"
OWNER_EMAILS="${ALLOWED_GOOGLE_EMAILS:-}"
OAUTH_CLIENT_ID="${GOOGLE_OAUTH_CLIENT_ID:-452409388184-5dd7n8uaqdn3jsrdofsevftp2ihgtq3u.apps.googleusercontent.com}"
DEPLOY_CFG="$SCRIPT_DIR/wrangler.deploy.jsonc"

echo "==> 1/5 Preparing static web assets (cloud/public/)..."
node "$SCRIPT_DIR/scripts/prepare-cf-assets.mjs"

echo "==> 2/5 Ensuring Cloudflare D1 database ($DB_NAME) exists..."
DB_LIST_JSON="$(npx --yes wrangler@4 d1 list --json)"
DB_ID="$(node -e '
  const list = JSON.parse(process.argv[1] || "[]");
  const name = process.argv[2];
  const hit = list.find((d) => d.name === name);
  if (hit && hit.uuid) console.log(hit.uuid);
' "$DB_LIST_JSON" "$DB_NAME")"

if [[ -z "$DB_ID" ]]; then
  echo "    Creating D1 database $DB_NAME..."
  CREATE_OUT="$(npx --yes wrangler@4 d1 create "$DB_NAME")"
  DB_ID="$(printf '%s\n' "$CREATE_OUT" | grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' | head -n 1)"
fi

if [[ -z "$DB_ID" ]]; then
  echo "Error: could not determine D1 database UUID for $DB_NAME" >&2
  exit 1
fi
echo "    D1 database ID: $DB_ID"

echo "==> 3/5 Writing gitignored deployment config ($DEPLOY_CFG)..."
node -e '
  const fs = require("fs");
  const outPath = process.argv[1];
  const cfg = {
    name: process.argv[2],
    main: "src/worker.ts",
    compatibility_date: "2026-12-01",
    assets: {
      directory: "./public",
      binding: "ASSETS",
      run_worker_first: ["/api/*", "/healthz"]
    },
    d1_databases: [
      {
        binding: "DB",
        database_name: process.argv[3],
        database_id: process.argv[4]
      }
    ],
    vars: {
      NODE_ENV: "production",
      STORAGE_BACKEND: "d1",
      GOOGLE_OAUTH_CLIENT_ID: process.argv[5]
    }
  };
  const emails = (process.argv[6] || "").trim();
  if (emails) cfg.vars.ALLOWED_GOOGLE_EMAILS = emails;
  const fallback = (process.argv[7] || "").trim();
  if (fallback) cfg.vars.ALLOW_SPACE_TOKEN_FALLBACK = fallback;
  fs.writeFileSync(outPath, JSON.stringify(cfg, null, 2) + "\n", "utf8");
' "$DEPLOY_CFG" "$WORKER_NAME" "$DB_NAME" "$DB_ID" "$OAUTH_CLIENT_ID" "$OWNER_EMAILS" "${ALLOW_SPACE_TOKEN_FALLBACK:-}"

echo "==> 4/5 Applying D1 schema & deploying Worker + Static Assets..."
npx --yes wrangler@4 d1 execute "$DB_NAME" --remote --file="$SCRIPT_DIR/schema.sql" -c "$DEPLOY_CFG"
npx --yes wrangler@4 deploy -c "$DEPLOY_CFG"

echo "==> 5/5 Ensuring TALK_VAULT_MASTER_KEY & GOOGLE_OAUTH_CLIENT_SECRET in Cloudflare Workers Secrets..."
SECRET_LIST="$(npx --yes wrangler@4 secret list -c "$DEPLOY_CFG" 2>/dev/null || echo '[]')"
has_secret() {
  node -e '
    const raw = process.argv[1] || "[]";
    const name = process.argv[2];
    try {
      const arr = JSON.parse(raw);
      console.log(arr.some((s) => s.name === name) ? "yes" : "no");
    } catch { console.log("no"); }
  ' "$SECRET_LIST" "$1"
}

if [[ "$(has_secret TALK_VAULT_MASTER_KEY)" != "yes" ]]; then
  echo "    Generating random 256-bit TALK_VAULT_MASTER_KEY directly into Cloudflare Workers Secrets..."
  openssl rand -hex 32 | tr -d '\n' | npx --yes wrangler@4 secret put TALK_VAULT_MASTER_KEY -c "$DEPLOY_CFG"
else
  echo "    TALK_VAULT_MASTER_KEY already exists in Workers Secrets (preserving existing key)."
fi

if [[ -n "${GOOGLE_OAUTH_CLIENT_SECRET:-}" ]]; then
  echo "    Uploading GOOGLE_OAUTH_CLIENT_SECRET into Cloudflare Workers Secrets..."
  printf '%s' "$GOOGLE_OAUTH_CLIENT_SECRET" | npx --yes wrangler@4 secret put GOOGLE_OAUTH_CLIENT_SECRET -c "$DEPLOY_CFG"
elif [[ "$(has_secret GOOGLE_OAUTH_CLIENT_SECRET)" != "yes" ]]; then
  echo "    Note: GOOGLE_OAUTH_CLIENT_SECRET not set yet."
  echo "          To enable zero-expiry Google Drive auto-renewal, run:"
  echo "            npx --yes wrangler@4 secret put GOOGLE_OAUTH_CLIENT_SECRET -c cloud/wrangler.deploy.jsonc"
else
  echo "    GOOGLE_OAUTH_CLIENT_SECRET already exists in Workers Secrets."
fi

echo ""
echo "====================================================================="
echo "  Cloudflare Workers + D1 Deployment Complete!"
echo "  For automatic GitHub Actions pushes, add to GitHub repo Settings:"
echo "    Variables: CF_D1_DATABASE_ID=$DB_ID"
echo "    Variables: CLOUDFLARE_ACCOUNT_ID=<your-account-id>"
if [[ -n "$OWNER_EMAILS" ]]; then
  echo "    Variables: ALLOWED_GOOGLE_EMAILS=$OWNER_EMAILS"
fi
echo "    Secrets:   CLOUDFLARE_API_TOKEN=<Workers Scripts Edit + D1 Edit token>"
echo "  In Google OAuth Client settings, add:"
echo "    Authorized JS Origin:    https://<worker>.<subdomain>.workers.dev"
echo "    Authorized Redirect URI: https://<worker>.<subdomain>.workers.dev/api/v1/auth/google/callback"
echo "====================================================================="
