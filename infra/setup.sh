#!/usr/bin/env bash
# One-time (and re-runnable) AWS setup for Orbit, personal account, region ap-southeast-2.
# Creates what is missing, updates what exists:
#   DynamoDB table orbit (pk, sk), on demand
#   S3 bucket orbit-web-<account> (private) + CloudFront (origin access control, SPA fallback)
#   Cognito user pool "orbit" (Essentials), managed login domain, public app client (PKCE)
#     + Google / Apple as identity providers if they were added with infra/google.sh / infra/apple.sh
#   Lambda orbit-api + function URL, and its role
# Writes infra.json (ids and URLs only, no secrets). If the preview site exists (infra/preview.sh), run that again
# afterwards: this script resets the sign-in callback list and the API origins to the live site only. Then run
# infra/files.sh again too: this script writes the API's settings and infra.json without the files bucket.
# Needs: AWS credentials for the personal account in the environment.
set -euo pipefail
AWS=${AWS:-aws}
R=ap-southeast-2
ACC=$($AWS sts get-caller-identity --query Account --output text)
TABLE=orbit
BUCKET=orbit-web-$ACC
FN=orbit-api
POOL_NAME=orbit
DOMAIN_PREFIX=${DOMAIN_PREFIX:-orbit-ks0430}
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/.." && pwd)
T=$(mktemp -d)

echo "== table"
$AWS dynamodb describe-table --region $R --table-name $TABLE >/dev/null 2>&1 || \
  $AWS dynamodb create-table --region $R --table-name $TABLE --billing-mode PAY_PER_REQUEST \
    --attribute-definitions AttributeName=pk,AttributeType=S AttributeName=sk,AttributeType=S \
    --key-schema AttributeName=pk,KeyType=HASH AttributeName=sk,KeyType=RANGE --query TableDescription.TableStatus
$AWS dynamodb wait table-exists --region $R --table-name $TABLE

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
  "CallerReference": "orbit-$(date +%s)",
  "Comment": "Orbit web",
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
SITE_DOMAIN=$($AWS cloudfront get-distribution --id $DIST --query Distribution.DomainName --output text)
SITE=https://$SITE_DOMAIN
cat > $T/bp.json <<EOF
{"Version": "2012-10-17", "Statement": [{"Sid": "cloudfront", "Effect": "Allow",
  "Principal": {"Service": "cloudfront.amazonaws.com"}, "Action": "s3:GetObject", "Resource": "arn:aws:s3:::$BUCKET/*",
  "Condition": {"StringEquals": {"AWS:SourceArn": "arn:aws:cloudfront::$ACC:distribution/$DIST"}}}]}
EOF
$AWS s3api put-bucket-policy --bucket $BUCKET --policy file://$T/bp.json

echo "== cognito user pool"
POOL=$($AWS cognito-idp list-user-pools --region $R --max-results 60 --query "UserPools[?Name=='$POOL_NAME'].Id | [0]" --output text)
if [ "$POOL" = "None" ] || [ -z "$POOL" ]; then
  POOL=$($AWS cognito-idp create-user-pool --region $R --pool-name $POOL_NAME --user-pool-tier ESSENTIALS \
    --username-attributes email --auto-verified-attributes email \
    --policies 'PasswordPolicy={MinimumLength=8,RequireUppercase=false,RequireLowercase=false,RequireNumbers=false,RequireSymbols=false},SignInPolicy={AllowedFirstAuthFactors=[PASSWORD,EMAIL_OTP]}' \
    --email-configuration EmailSendingAccount=COGNITO_DEFAULT --query UserPool.Id --output text)
fi
if [ "$($AWS cognito-idp describe-user-pool --region $R --user-pool-id $POOL --query UserPool.Domain --output text)" = "None" ]; then
  $AWS cognito-idp create-user-pool-domain --region $R --user-pool-id $POOL --domain $DOMAIN_PREFIX --managed-login-version 2 >/dev/null
fi
AUTH_DOMAIN=https://$DOMAIN_PREFIX.auth.$R.amazoncognito.com

# Google is on once infra/google.sh has added it
PROVIDERS=COGNITO
GOOGLE=false
if $AWS cognito-idp describe-identity-provider --region $R --user-pool-id $POOL --provider-name Google >/dev/null 2>&1; then
  PROVIDERS="COGNITO Google"; GOOGLE=true
fi
# Apple is on once infra/apple.sh has added it
if $AWS cognito-idp describe-identity-provider --region $R --user-pool-id $POOL --provider-name SignInWithApple >/dev/null 2>&1; then
  PROVIDERS="$PROVIDERS SignInWithApple"
fi
CALLBACKS="$SITE/auth/callback http://localhost:8081/auth/callback orbit://auth/callback orbit-dev://auth/callback"
LOGOUTS="$SITE/ http://localhost:8081/ orbit:// orbit-dev://"
CLIENT_ARGS=(--region $R --user-pool-id $POOL --client-name orbit-app
  --explicit-auth-flows ALLOW_USER_AUTH ALLOW_REFRESH_TOKEN_AUTH ALLOW_USER_PASSWORD_AUTH
  --supported-identity-providers $PROVIDERS
  --callback-urls $CALLBACKS --logout-urls $LOGOUTS
  --allowed-o-auth-flows code --allowed-o-auth-scopes openid email profile --allowed-o-auth-flows-user-pool-client
  --access-token-validity 60 --id-token-validity 60 --refresh-token-validity 3650
  --token-validity-units AccessToken=minutes,IdToken=minutes,RefreshToken=days
  --prevent-user-existence-errors ENABLED --enable-token-revocation)
CLIENT=$($AWS cognito-idp list-user-pool-clients --region $R --user-pool-id $POOL --query "UserPoolClients[?ClientName=='orbit-app'].ClientId | [0]" --output text)
if [ "$CLIENT" = "None" ] || [ -z "$CLIENT" ]; then
  CLIENT=$($AWS cognito-idp create-user-pool-client "${CLIENT_ARGS[@]}" --no-generate-secret --query UserPoolClient.ClientId --output text)
else
  $AWS cognito-idp update-user-pool-client "${CLIENT_ARGS[@]}" --client-id $CLIENT >/dev/null
fi
# managed login v2 needs a style; Cognito's default look is fine
if ! $AWS cognito-idp describe-managed-login-branding-by-client --region $R --user-pool-id $POOL --client-id $CLIENT >/dev/null 2>&1; then
  $AWS cognito-idp create-managed-login-branding --region $R --user-pool-id $POOL --client-id $CLIENT --use-cognito-provided-values >/dev/null
fi

echo "== lambda role"
ROLE=orbit-lambda
if ! $AWS iam get-role --role-name $ROLE >/dev/null 2>&1; then
  $AWS iam create-role --role-name $ROLE --assume-role-policy-document \
    '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
  $AWS iam attach-role-policy --role-name $ROLE --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
  sleep 10
fi
cat > $T/lp.json <<EOF
{"Version": "2012-10-17", "Statement": [
  {"Effect": "Allow", "Action": ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:DeleteItem", "dynamodb:UpdateItem", "dynamodb:Query", "dynamodb:BatchWriteItem"],
   "Resource": "arn:aws:dynamodb:$R:$ACC:table/$TABLE"}]}
EOF
$AWS iam put-role-policy --role-name $ROLE --policy-name data --policy-document file://$T/lp.json

echo "== lambda"
python3 -I -c "import zipfile,sys; z=zipfile.ZipFile(sys.argv[1],'w',zipfile.ZIP_DEFLATED); [z.write(sys.argv[2]+'/'+f,f) for f in ('lambda_function.py','agents.py','quests.py','quest_map.py')]; z.close()" $T/fn.zip "$ROOT/api"
ENVV="Variables={TABLE=$TABLE,POOL_ID=$POOL,CLIENT_ID=$CLIENT}"
if ! $AWS lambda get-function --region $R --function-name $FN >/dev/null 2>&1; then
  $AWS lambda create-function --region $R --function-name $FN --runtime python3.12 --handler lambda_function.handler \
    --role arn:aws:iam::$ACC:role/$ROLE --zip-file fileb://$T/fn.zip --timeout 15 --memory-size 256 --architectures arm64 \
    --environment "$ENVV" --query FunctionArn --output text
  $AWS lambda wait function-active --region $R --function-name $FN
else
  $AWS lambda update-function-code --region $R --function-name $FN --zip-file fileb://$T/fn.zip --query LastUpdateStatus --output text
  $AWS lambda wait function-updated --region $R --function-name $FN
  $AWS lambda update-function-configuration --region $R --function-name $FN --environment "$ENVV" --query LastUpdateStatus --output text
fi
CORS="AllowOrigins=$SITE,http://localhost:8081,http://localhost:8082,AllowMethods=*,AllowHeaders=authorization,content-type,MaxAge=3600"
if ! API=$($AWS lambda get-function-url-config --region $R --function-name $FN --query FunctionUrl --output text 2>/dev/null); then
  API=$($AWS lambda create-function-url-config --region $R --function-name $FN --auth-type NONE --cors "$CORS" --query FunctionUrl --output text)
  # public function URLs need both statements since Oct 2025
  $AWS lambda add-permission --region $R --function-name $FN --statement-id url --action lambda:InvokeFunctionUrl \
    --principal '*' --function-url-auth-type NONE >/dev/null
  $AWS lambda add-permission --region $R --function-name $FN --statement-id url-invoke --action lambda:InvokeFunction \
    --principal '*' --invoked-via-function-url >/dev/null
else
  $AWS lambda update-function-url-config --region $R --function-name $FN --cors "$CORS" >/dev/null
fi

cat > "$ROOT/infra.json" <<EOF
{
  "region": "$R",
  "table": "$TABLE",
  "bucket": "$BUCKET",
  "distribution": "$DIST",
  "site": "$SITE",
  "api": "${API%/}",
  "lambda": "$FN",
  "userPoolId": "$POOL",
  "clientId": "$CLIENT",
  "authDomain": "$AUTH_DOMAIN",
  "google": $GOOGLE
}
EOF
echo "done: site $SITE  api $API  login $AUTH_DOMAIN  google=$GOOGLE"
