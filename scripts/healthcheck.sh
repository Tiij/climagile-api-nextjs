#!/bin/bash
# Health check the API
set -euo pipefail
URL="${API_URL:-https://api.climagile.fr/api/health}"
HTTP_CODE=$(curl -s -o /tmp/health.json -w "%{http_code}" "$URL")
if [ "$HTTP_CODE" = "200" ]; then
  cat /tmp/health.json
  echo "OK"
  exit 0
else
  echo "FAILED: HTTP $HTTP_CODE"
  cat /tmp/health.json
  exit 1
fi
