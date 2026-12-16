#!/usr/bin/env bash
# Move the secret environment variables of the Cloud Run service into Secret Manager.
#
# For each name in SECRET_NAMES that is set as a plain environment variable on the service:
#   1. creates a Secret Manager secret with the same name (or adds a new version if it exists),
#      piping the value straight from the service description, so it is never printed;
#   2. lets the service's runtime account read that secret;
# then, in ONE service update, replaces the plain variables with references to the secrets.
# Values are not changed, so the app behaves the same. It does not delete anything else.
#
# Run from Google Cloud Shell, after deploy.sh:
#   SERVICE=my-service REGION=europe-west2 bash scripts/cloud-run/move-secrets.sh
set -euo pipefail

PROJECT="${PROJECT:-$(gcloud config get-value project 2>/dev/null)}"
: "${SERVICE:?Set SERVICE (the Cloud Run service name)}"
: "${REGION:?Set REGION (the Cloud Run region)}"

SECRET_NAMES=(
  DATABASE_URL DATABASE_URL_UNPOOLED NEON_REALTIME_SECRET
  PAYMOB_API_KEY PAYMOB_SECRET_KEY PAYMOB_HMAC_SECRET
  PADDLE_API_KEY PADDLE_WEBHOOK_SECRET
  TWO_FACTOR_ENCRYPTION_KEY OTP_HMAC_SECRET ANTI_ABUSE_HASH_SECRET
  ADMIN_ACCESS_CODE TURNSTILE_SECRET_KEY
  RESEND_API_KEY SENDGRID_API_KEY SMTP_PASS EMAIL_WEBHOOK_AUTH_TOKEN
  TWILIO_AUTH_TOKEN SMS_WEBHOOK_AUTH_TOKEN
  SQL_PASSWORD SQL_ADMIN_PASSWORD GEMINI_API_KEY
)

gcloud services enable secretmanager.googleapis.com --project "${PROJECT}"

DESC="$(gcloud run services describe "${SERVICE}" --project "${PROJECT}" --region "${REGION}" --format=json)"
RUNTIME_SA="$(jq -r '.spec.template.spec.serviceAccountName // empty' <<<"${DESC}")"
if [[ -z "${RUNTIME_SA}" ]]; then
  PROJECT_NUMBER="$(gcloud projects describe "${PROJECT}" --format='value(projectNumber)')"
  RUNTIME_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
fi
echo "Runtime service account: ${RUNTIME_SA}"

ENV_FILE="$(mktemp)"
trap 'rm -f "${ENV_FILE}"' EXIT
UPDATE_SECRETS=()
MOVED=()

# Plain variables (name + value) currently on the service; secret references have no .value.
while IFS= read -r NAME; do
  if printf '%s\n' "${SECRET_NAMES[@]}" | grep -qx "${NAME}"; then
    if gcloud secrets describe "${NAME}" --project "${PROJECT}" >/dev/null 2>&1; then
      jq -j --arg n "${NAME}" '.spec.template.spec.containers[0].env[] | select(.name==$n) | .value' <<<"${DESC}" \
        | gcloud secrets versions add "${NAME}" --project "${PROJECT}" --data-file=- >/dev/null
    else
      jq -j --arg n "${NAME}" '.spec.template.spec.containers[0].env[] | select(.name==$n) | .value' <<<"${DESC}" \
        | gcloud secrets create "${NAME}" --project "${PROJECT}" --replication-policy=automatic --data-file=- >/dev/null
    fi
    gcloud secrets add-iam-policy-binding "${NAME}" --project "${PROJECT}" \
      --member="serviceAccount:${RUNTIME_SA}" --role=roles/secretmanager.secretAccessor >/dev/null
    UPDATE_SECRETS+=("${NAME}=${NAME}:latest")
    MOVED+=("${NAME}")
  else
    # Keep every other plain variable exactly as it is.
    jq -r --arg n "${NAME}" '.spec.template.spec.containers[0].env[] | select(.name==$n) | "\(.name): \(.value | @json)"' <<<"${DESC}" >>"${ENV_FILE}"
  fi
done < <(jq -r '.spec.template.spec.containers[0].env[]? | select(has("value")) | .name' <<<"${DESC}")

if [[ ${#UPDATE_SECRETS[@]} -eq 0 ]]; then
  echo "No plain secret variables found on ${SERVICE}; nothing to move."
  exit 0
fi

echo "Moving to Secret Manager: ${MOVED[*]}"
UPDATE_ARGS=(--update-secrets "$(IFS=,; echo "${UPDATE_SECRETS[*]}")")
if [[ -s "${ENV_FILE}" ]]; then
  UPDATE_ARGS+=(--env-vars-file "${ENV_FILE}")
else
  UPDATE_ARGS+=(--clear-env-vars)
fi
gcloud run services update "${SERVICE}" --project "${PROJECT}" --region "${REGION}" "${UPDATE_ARGS[@]}"

echo "Done. Variables now read from Secret Manager:"
gcloud run services describe "${SERVICE}" --project "${PROJECT}" --region "${REGION}" --format=json \
  | jq -r '.spec.template.spec.containers[0].env[] | select(.valueFrom.secretKeyRef) | "  \(.name) -> \(.valueFrom.secretKeyRef.name)"'
