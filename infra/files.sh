#!/usr/bin/env bash
# Files and pictures on notes: where they are kept. Creates what is missing and sets the rest again (re-runnable):
#   S3 bucket orbit-files-<account> in the app's region, apart from the website's bucket: nothing in it is public (all
#     public access blocked, no ACLs, TLS only), encrypted at rest, uploads that were begun and never finished are
#     cleared after a day. Browsers may send to and read from it only through the signed addresses the API hands out,
#     and only from the app's own addresses (CORS: the live site, the preview site, the localhost ones the API allows).
#   the API's role (orbit-lambda) may put, read and delete objects in this bucket and in no other
#   the API gets FILES_BUCKET, beside the settings it already has (they are read, merged and written back)
#   infra.json gets "filesBucket"
# The API's code is not touched here (infra/setup.sh sends it). Run this again after infra/setup.sh: that one writes the
# API's settings and infra.json anew, without the bucket, and files are off ("files are not set up") until this has run.
# Needs: AWS credentials for the personal account in the environment.
set -euo pipefail
AWS=${AWS:-aws}
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/.." && pwd)
j() { python3 -c "import json;print(json.load(open('$ROOT/infra.json'))['$1'])"; }
R=$(j region); FN=$(j lambda)
ACC=$($AWS sts get-caller-identity --query Account --output text)
BUCKET=orbit-files-$ACC
ROLE=orbit-lambda
T=$(mktemp -d)

echo "== bucket $BUCKET"
if ! $AWS s3api head-bucket --bucket $BUCKET 2>/dev/null; then
  $AWS s3api create-bucket --bucket $BUCKET --region $R --create-bucket-configuration LocationConstraint=$R >/dev/null
fi
$AWS s3api put-public-access-block --bucket $BUCKET --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
$AWS s3api put-bucket-ownership-controls --bucket $BUCKET --ownership-controls 'Rules=[{ObjectOwnership=BucketOwnerEnforced}]'
$AWS s3api put-bucket-encryption --bucket $BUCKET --server-side-encryption-configuration \
  '{"Rules": [{"ApplyServerSideEncryptionByDefault": {"SSEAlgorithm": "AES256"}, "BucketKeyEnabled": false}]}'
cat > $T/bp.json <<JSON
{"Version": "2012-10-17", "Statement": [{"Sid": "tls-only", "Effect": "Deny", "Principal": "*", "Action": "s3:*",
  "Resource": ["arn:aws:s3:::$BUCKET", "arn:aws:s3:::$BUCKET/*"], "Condition": {"Bool": {"aws:SecureTransport": "false"}}}]}
JSON
$AWS s3api put-bucket-policy --bucket $BUCKET --policy file://$T/bp.json
cat > $T/lc.json <<JSON
{"Rules": [{"ID": "abort-incomplete-multipart", "Status": "Enabled", "Filter": {"Prefix": ""},
  "AbortIncompleteMultipartUpload": {"DaysAfterInitiation": 1}}]}
JSON
$AWS s3api put-bucket-lifecycle-configuration --bucket $BUCKET --lifecycle-configuration file://$T/lc.json >/dev/null

echo "== cors: the app's own addresses"
$AWS lambda get-function-url-config --region $R --function-name $FN --query Cors.AllowOrigins --output json > $T/api-origins.json
python3 - "$ROOT" "$T/api-origins.json" > $T/cors.json <<'PY'
import json, os, sys
root, api = sys.argv[1], json.load(open(sys.argv[2])) or []
origins = [json.load(open(os.path.join(root, "infra.json")))["site"]]
preview = os.path.join(root, "infra.preview.json")
if os.path.exists(preview):
    origins.append(json.load(open(preview))["site"])
# the localhost addresses a dev server runs at: the same ones the API lets in
origins += [o for o in api if o.startswith("http://localhost:")] or ["http://localhost:8081", "http://localhost:8082"]
origins += api  # and the site's own domain (infra/domain.sh)
origins = list(dict.fromkeys(o.rstrip("/") for o in origins))
print(json.dumps({"CORSRules": [{"AllowedOrigins": origins, "AllowedMethods": ["PUT", "GET", "HEAD"], "AllowedHeaders": ["content-type"],
                                 "ExposeHeaders": ["ETag"], "MaxAgeSeconds": 3600}]}))
PY
$AWS s3api put-bucket-cors --bucket $BUCKET --cors-configuration file://$T/cors.json
python3 -c "import json,sys; print('   ' + ' '.join(json.load(open(sys.argv[1]))['CORSRules'][0]['AllowedOrigins']))" $T/cors.json

echo "== the API's role: this bucket's objects, nothing else"
cat > $T/fp.json <<JSON
{"Version": "2012-10-17", "Statement": [
  {"Effect": "Allow", "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"], "Resource": "arn:aws:s3:::$BUCKET/*"}]}
JSON
$AWS iam put-role-policy --role-name $ROLE --policy-name files --policy-document file://$T/fp.json

echo "== the API's settings: FILES_BUCKET beside what is there"
$AWS lambda wait function-updated --region $R --function-name $FN
$AWS lambda get-function-configuration --region $R --function-name $FN --query Environment.Variables --output json > $T/env.json
if python3 - "$T/env.json" "$BUCKET" > $T/env.new.json <<'PY'
import json, sys
env = json.load(open(sys.argv[1])) or {}
if env.get("FILES_BUCKET") == sys.argv[2]:
    sys.exit(1)  # as it should be already
env["FILES_BUCKET"] = sys.argv[2]
print(json.dumps({"Variables": env}))
PY
then
  $AWS lambda update-function-configuration --region $R --function-name $FN --environment file://$T/env.new.json --query LastUpdateStatus --output text
  $AWS lambda wait function-updated --region $R --function-name $FN
else
  echo "   already set"
fi

python3 - "$ROOT/infra.json" "$BUCKET" <<'PY'
import json, sys
path, bucket = sys.argv[1], sys.argv[2]
d = json.load(open(path))
if d.get("filesBucket") != bucket:
    d["filesBucket"] = bucket
    open(path, "w").write(json.dumps(d, indent=2, ensure_ascii=False) + "\n")
PY
rm -rf "$T"
echo "done: files bucket $BUCKET (private), role $ROLE may use it, $FN has FILES_BUCKET"
