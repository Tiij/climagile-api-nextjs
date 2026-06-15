#!/bin/bash
# Apply Drizzle migrations to production DB
set -euo pipefail
cd "$(dirname "$0")/.."
echo "Generating migrations..."
npx drizzle-kit generate
echo "Pushing to database..."
npx drizzle-kit push
echo "Migration complete."
