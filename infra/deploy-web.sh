#!/usr/bin/env bash
# Build the web app and upload it to S3 + refresh CloudFront. Needs the personal AWS credentials.
#   infra/deploy-web.sh            the live site (infra.json)
#   infra/deploy-web.sh preview    the preview site (infra.preview.json, made by infra/preview.sh): whatever branch is
#                                  checked out, marked with a thin amber line, "Preview" in the tab title and, on wide
#                                  screens, a small label with the branch. It uses the live sign-in and the live notes.
set -euo pipefail
AWS=${AWS:-aws}
cd "$(dirname "$0")/.."
WHERE=${1:-live}
case "$WHERE" in live) F=infra.json ;; preview) F=infra.preview.json ;; *) echo "usage: $0 [preview]" >&2; exit 2 ;; esac
j() { python3 -c "import json;print(json.load(open('$F'))['$1'])"; }
BUCKET=$(j bucket); DIST=$(j distribution)
# the build's short commit and time: shown in Settings > Version; /version.json tells an open page a newer one is live
export EXPO_PUBLIC_BUILD_HASH=$(git rev-parse --short HEAD) EXPO_PUBLIC_BUILD_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)
rm -rf dist && npx expo export -p web
printf '{"build":"%s","at":"%s"}\n' "$EXPO_PUBLIC_BUILD_HASH" "$EXPO_PUBLIC_BUILD_AT" > dist/version.json
if [ "$WHERE" = preview ]; then
  LABEL="Preview · $(git rev-parse --abbrev-ref HEAD) · $(git rev-parse --short HEAD)"
  python3 - "$LABEL" <<'PY'
import html, sys
label = html.escape(sys.argv[1])
mark = ('<style>#preview-line{position:fixed;left:0;right:0;top:0;height:3px;background:#E0A030;z-index:2147483647;pointer-events:none}'
        '#preview-mark{position:fixed;left:10px;bottom:8px;z-index:2147483647;pointer-events:none;font:500 10.5px Inter,system-ui,sans-serif;'
        'color:#7A5410;background:#FBEFD5;border-radius:9px;padding:3px 8px;opacity:.9}@media (max-width:900px){#preview-mark{display:none}}</style>'
        f'<div id="preview-line"></div><div id="preview-mark">{label}</div>'
        '<script>(function(){var t=function(){if(document.title.indexOf("Preview")!==0)document.title="Preview · "+(document.title||"Orbit")};t();'
        'new MutationObserver(t).observe(document.querySelector("title")||document.head,{childList:true,subtree:true,characterData:true})})()</script>')
p = "dist/index.html"; s = open(p, encoding="utf-8").read()
assert "</body>" in s
open(p, "w", encoding="utf-8").write(s.replace("</body>", mark + "</body>", 1))
PY
fi
# hashed bundles and artwork: cache a year; html and the rest: always revalidate
$AWS s3 sync dist/_expo "s3://$BUCKET/_expo" --cache-control "public, max-age=31536000, immutable" --delete
$AWS s3 sync dist/assets "s3://$BUCKET/assets" --cache-control "public, max-age=31536000, immutable" --delete
$AWS s3 sync dist "s3://$BUCKET" --exclude "_expo/*" --exclude "assets/*" --cache-control "no-cache" --delete
$AWS cloudfront create-invalidation --distribution-id "$DIST" --paths "/*" --query Invalidation.Id --output text
echo "deployed ($WHERE): $(j site)"
