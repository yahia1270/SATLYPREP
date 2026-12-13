#!/usr/bin/env bash
# Cap the Cloud Run service's instance count so a flood of requests (DoS) cannot scale it,
# and the bill, without limit. Changes scaling settings only: no code, env vars or secrets.
#
# Run in Google Cloud Shell (already signed in):
#   bash scripts/cloud-run/cap-instances.sh            # lists services, then asks which one
#   SERVICE=my-service REGION=europe-west2 MAX_INSTANCES=3 bash scripts/cloud-run/cap-instances.sh
#
# A redeploy from AI Studio may reset these settings, so run this again after each deploy
# and check the "max" column it prints.
set -euo pipefail

PROJECT="${PROJECT:-$(gcloud config get-value project 2>/dev/null)}"
MAX_INSTANCES="${MAX_INSTANCES:-3}"
CONCURRENCY="${CONCURRENCY:-80}"
TIMEOUT="${TIMEOUT:-60s}"

if [[ -z "${PROJECT}" ]]; then
  echo "No project set. Run: gcloud config set project YOUR_PROJECT_ID" >&2
  exit 1
fi

if [[ -z "${SERVICE:-}" || -z "${REGION:-}" ]]; then
  echo "Cloud Run services in project ${PROJECT}:"
  gcloud run services list --project "${PROJECT}" --format="table(metadata.name,region,status.url)"
  read -r -p "Service name: " SERVICE
  read -r -p "Region (from the list above): " REGION
fi

gcloud run services update "${SERVICE}" \
  --project "${PROJECT}" \
  --region "${REGION}" \
  --max-instances "${MAX_INSTANCES}" \
  --concurrency "${CONCURRENCY}" \
  --timeout "${TIMEOUT}"

gcloud run services describe "${SERVICE}" --project "${PROJECT}" --region "${REGION}" \
  --format="table(status.latestReadyRevisionName:label=revision,spec.template.metadata.annotations.'autoscaling.knative.dev/maxScale':label=max,spec.template.spec.containerConcurrency:label=concurrency,status.url)"
