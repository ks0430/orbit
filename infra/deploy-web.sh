#!/usr/bin/env bash
# Build the web app and upload it to S3 + refresh CloudFront. Needs the personal AWS credentials.
set -euo pipefail
AWS=${AWS:-aws}
cd "$(dirname "$0")/.."
j() { python3 -c "import json;print(json.load(open('infra.json'))['$1'])"; }
BUCKET=$(j bucket); DIST=$(j distribution)
rm -rf dist && npx expo export -p web
# hashed bundles: cache a year; html and the rest: always revalidate
$AWS s3 sync dist/_expo "s3://$BUCKET/_expo" --cache-control "public, max-age=31536000, immutable" --delete
$AWS s3 sync dist "s3://$BUCKET" --exclude "_expo/*" --cache-control "no-cache" --delete
$AWS cloudfront create-invalidation --distribution-id "$DIST" --paths "/*" --query Invalidation.Id --output text
echo "deployed: $(j site)"
