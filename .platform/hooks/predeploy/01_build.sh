#!/bin/bash
set -euo pipefail

cd /var/app/staging

echo "Installing build dependencies..."
npm install --include=dev --no-audit --no-fund

echo "Building Drake Bowl..."
npm run build

if [ ! -f "/var/app/staging/.next/BUILD_ID" ]; then
  echo "ERROR: Next.js BUILD_ID was not created."
  exit 1
fi

echo "Next.js production build verified."
