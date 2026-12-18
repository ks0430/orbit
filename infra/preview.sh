#!/usr/bin/env bash
# The preview site: a second, separate web address for looking at a feature branch before it goes live.
# Creates what is missing (re-runnable): S3 bucket orbit-web-preview-<account> (private) + its own CloudFront,
# and lets that address sign in (Cognito callback) and call the API (function URL CORS).
# It shares the live sign-in and the live notes: a preview build reads and writes REAL data.
# Writes infra.preview.json (ids and URLs only). Run again after infra/setup.sh, which resets the two lists.
# Needs: AWS credentials for the personal account in the environment.
set -euo pipefail
AWS=${AWS:-aws}
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/.." && pwd)
j() { python3 -c "import json;print(json.load(open('$ROOT/infra.json'))['$1'])"; }
R=$(j region); POOL=$(j userPoolId); CLIENT=$(j clientId); FN=$(j lambda)
ACC=$($AWS sts get-caller-identity --query Account --output text)
BUCKET=orbit-web-preview-$ACC
T=$(mktemp -d)

echo "== bucket"
if ! $AWS s3api head-bucket --bucket $BUCKET 2>/dev/null; then
  $AWS s3api create-bucket --bucket $BUCKET --region $R --create-bucket-configuration LocationConstraint=$R >/dev/null
  $AWS s3api put-public-access-block --bucket $BUCKET --public-access-block-configuration \
    BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
fi

echo "== cloudfront"
DIST=$($AWS cloudfront list-distributions --query "DistributionList.Items[?Origins.Items[0].DomainName=='$BUCKET.s3.$R.amazonaws.com'].Id | [0]" --output text)
if [ "$DIST" = "None" ] || [ -z "$DIST" ]; then
  OAC=$($AWS cloudfront list-origin-access-controls --query "OriginAccessControlList.Items[?Name=='$BUCKET'].Id | [0]" --output text)
  if [ "$OAC" = "None" ] || [ -z "$OAC" ]; then
    OAC=$($AWS cloudfront create-origin-access-control --origin-access-control-config \
      "Name=$BUCKET,SigningProtocol=sigv4,SigningBehavior=always,OriginAccessControlOriginType=s3" --query OriginAccessControl.Id --output text)
  fi
  cat > $T/dist.json <<EOF
{
  "CallerReference": "orbit-preview-$(date +%s)",
  "Comment": "Orbit web preview",
  "Enabled": true,
  "DefaultRootObject": "index.html",
  "HttpVersion": "http2and3",
  "PriceClass": "PriceClass_All",
  "Origins": {"Quantity": 1, "Items": [{
    "Id": "s3", "DomainName": "$BUCKET.s3.$R.amazonaws.com", "OriginAccessControlId": "$OAC",
    "S3OriginConfig": {"OriginAccessIdentity": ""}}]},
  "DefaultCacheBehavior": {
    "TargetOriginId": "s3", "ViewerProtocolPolicy": "redirect-to-https", "Compress": true,
    "CachePolicyId": "658327ea-f89d-4fab-a63d-7e88639e58f6",
    "AllowedMethods": {"Quantity": 2, "Items": ["GET", "HEAD"]}},
  "CustomErrorResponses": {"Quantity": 2, "Items": [
    {"ErrorCode": 403, "ResponsePagePath": "/index.html", "ResponseCode": "200", "ErrorCachingMinTTL": 0},
    {"ErrorCode": 404, "ResponsePagePath": "/index.html", "ResponseCode": "200", "ErrorCachingMinTTL": 0}]}
}
EOF
  DIST=$($AWS cloudfront create-distribution --distribution-config file://$T/dist.json --query Distribution.Id --output text)
fi
SITE=https://$($AWS cloudfront get-distribution --id $DIST --query Distribution.DomainName --output text)
cat > $T/bp.json <<EOF
{"Version": "2012-10-17", "Statement": [{"Sid": "cloudfront", "Effect": "Allow",
  "Principal": {"Service": "cloudfront.amazonaws.com"}, "Action": "s3:GetObject", "Resource": "arn:aws:s3:::$BUCKET/*",
  "Condition": {"StringEquals": {"AWS:SourceArn": "arn:aws:cloudfront::$ACC:distribution/$DIST"}}}]}
EOF
$AWS s3api put-bucket-policy --bucket $BUCKET --policy file://$T/bp.json

echo "== sign-in: add the preview address to the app client (everything else stays as it is)"
$AWS cognito-idp describe-user-pool-client --region $R --user-pool-id $POOL --client-id $CLIENT --query UserPoolClient --output json > $T/client.json
python3 - "$T/client.json" "$SITE" > $T/client.new.json <<'PY'
import json, sys
c = json.load(open(sys.argv[1])); site = sys.argv[2]
for k in ("ClientSecret", "LastModifiedDate", "CreationDate"): c.pop(k, None)
for key, url in (("CallbackURLs", site + "/auth/callback"), ("LogoutURLs", site + "/")):
    if url not in c.get(key, []): c.setdefault(key, []).append(url)
print(json.dumps(c))
PY
$AWS cognito-idp update-user-pool-client --region $R --cli-input-json file://$T/client.new.json >/dev/null

echo "== api: let the preview address call it"
$AWS lambda get-function-url-config --region $R --function-name $FN --query Cors --output json > $T/cors.json
python3 - "$T/cors.json" "$SITE" > $T/cors.new.json <<'PY'
import json, sys
c = json.load(open(sys.argv[1])); site = sys.argv[2]
if site not in c["AllowOrigins"]: c["AllowOrigins"].append(site)
print(json.dumps(c))
PY
$AWS lambda update-function-url-config --region $R --function-name $FN --cors file://$T/cors.new.json >/dev/null

cat > "$ROOT/infra.preview.json" <<EOF
{
  "bucket": "$BUCKET",
  "distribution": "$DIST",
  "site": "$SITE"
}
EOF
echo "done: preview site $SITE (first time: CloudFront needs a few minutes)"
