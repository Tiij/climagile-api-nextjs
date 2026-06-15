#!/bin/bash
# Deploy the Next.js app to o2switch via rsync over SSH
set -euo pipefail
REMOTE_HOST="${REMOTE_HOST:-user@climagile.fr}"
REMOTE_DIR="${REMOTE_DIR:-/home/user/climagile-api-nextjs}"
echo "Building locally..."
npm run build
echo "Syncing to $REMOTE_HOST:$REMOTE_DIR..."
rsync -avz --delete \
  --exclude='.env' --exclude='.env.local' --exclude='node_modules' \
  --exclude='.git' --exclude='*.log' \
  .next/standalone/ "$REMOTE_HOST:$REMOTE_DIR/"
rsync -avz .next/static/ "$REMOTE_HOST:$REMOTE_DIR/.next/static/"
rsync -avz public/ "$REMOTE_HOST:$REMOTE_DIR/public/" 2>/dev/null || true
rsync -avz package.json "$REMOTE_HOST:$REMOTE_DIR/"
echo "Restarting server on remote..."
ssh "$REMOTE_HOST" "cd $REMOTE_DIR && pm2 restart climagile-api || pm2 start ecosystem.config.js"
echo "Deploy complete. Tail the logs with: ssh $REMOTE_HOST 'pm2 logs climagile-api'"
