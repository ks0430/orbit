#!/usr/bin/env bash
# The live site's own address (EV0-143): bash infra/domain.sh orbit.example.com
# Only adds: the cloudfront.net address keeps working. 1. a certificate (its DNS record is printed, add it by hand);
# 2. sign-in, the API and the file store let the address in; 3. once the certificate is issued, CloudFront answers to it
# (run it again then). Needs: AWS credentials for the personal account in the environment.
set -euo pipefail
AWS=${AWS:-aws}; HOST=$1; SITE="https://$HOST"
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/.." && pwd)
j() { python3 -c "import json;print(json.load(open('$ROOT/infra.json'))['$1'])"; }
R=$(j region); FN=$(j lambda); POOL=$(j userPoolId); CLIENT=$(j clientId); DIST=$(j distribution); FILES=$(j filesBucket)
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT

echo "== certificate (us-east-1, where CloudFront looks)"
ARN=$($AWS acm list-certificates --region us-east-1 --certificate-statuses ISSUED PENDING_VALIDATION --query "CertificateSummaryList[?DomainName=='$HOST'].CertificateArn | [0]" --output text)
[ "$ARN" != None ] || { ARN=$($AWS acm request-certificate --region us-east-1 --domain-name "$HOST" --validation-method DNS --query CertificateArn --output text); sleep 8; }

echo "== sign-in"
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

echo "== api and files: let the address in"
$AWS lambda get-function-url-config --region $R --function-name $FN --query Cors --output json > $T/api.json
$AWS s3api get-bucket-cors --region $R --bucket $FILES --output json > $T/files.json
python3 - "$SITE" $T/api.json $T/files.json <<'PY'
import json, sys
site, api, files = sys.argv[1:]
c = json.load(open(api)); f = json.load(open(files))
for origins in [c["AllowOrigins"]] + [r["AllowedOrigins"] for r in f["CORSRules"]]:
    if site not in origins: origins.append(site)
json.dump(c, open(api, "w")); json.dump({"CORSRules": f["CORSRules"]}, open(files, "w"))
PY
$AWS lambda update-function-url-config --region $R --function-name $FN --cors file://$T/api.json >/dev/null
$AWS s3api put-bucket-cors --region $R --bucket $FILES --cors-configuration file://$T/files.json

STATE=$($AWS acm describe-certificate --region us-east-1 --certificate-arn $ARN --query Certificate.Status --output text)
if [ "$STATE" != ISSUED ]; then
  echo "certificate: $STATE. Add these DNS records, then run this again:"
  $AWS acm describe-certificate --region us-east-1 --certificate-arn $ARN --query 'Certificate.DomainValidationOptions[0].ResourceRecord.[Name,Type,Value]' --output text
  echo "$HOST CNAME $(j site | sed 's#https://##')"
  exit 0
fi

echo "== cloudfront: answer to it"
$AWS cloudfront get-distribution-config --id $DIST --output json > $T/dist.json
python3 - $T/dist.json "$HOST" "$ARN" > $T/dist.new.json <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))["DistributionConfig"]; host, arn = sys.argv[2:]
names = d.get("Aliases", {}).get("Items", []) or []
if host not in names: names.append(host)
d["Aliases"] = {"Quantity": len(names), "Items": names}
d["ViewerCertificate"] = {"ACMCertificateArn": arn, "SSLSupportMethod": "sni-only", "MinimumProtocolVersion": "TLSv1.2_2021"}
print(json.dumps(d))
PY
$AWS cloudfront update-distribution --id $DIST --if-match "$(python3 -c "import json;print(json.load(open('$T/dist.json'))['ETag'])")" --distribution-config file://$T/dist.new.json --query Distribution.Status --output text
echo "done: $SITE (CloudFront needs a few minutes)"
