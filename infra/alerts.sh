#!/usr/bin/env bash
# Reminder emails (api/alerts.py). Creates what is missing and sets the rest again (re-runnable):
#   role orbit-alerts: the job may read the notes table (scan / get) and write its "sent" records, look up an account's
#     own address in the user pool, and send email with SES; logs kept 30 days
#   Lambda orbit-alerts (Python 3.12, arm64, 128 MB): api/alerts.py with the tzdata package (time zones), its code sent
#     again on every run
#   EventBridge Scheduler: schedule orbit-alerts runs it every 15 minutes (role orbit-alerts-scheduler may only invoke it)
#   the API's role (orbit-lambda) may read an account's own address from the user pool, see whether SES can write to it
#     and ask SES for the confirmation mail (GET/POST /settings)
#   infra.json gets "alertsLambda"
# Not here: the address itself. In the SES sandbox an address has to be confirmed once before mail can be sent to it
# (POST /settings {verify: true} asks for the account's own one). Nothing asks for SES production access.
# The API's code is not touched here. Needs: AWS credentials for the personal account in the environment.
set -euo pipefail
AWS=${AWS:-aws}
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/.." && pwd)
j() { python3 -c "import json;print(json.load(open('$ROOT/infra.json'))['$1'])"; }
R=$(j region); TABLE=$(j table); POOL=$(j userPoolId); SITE=$(j site); API_ROLE=orbit-lambda
FN=orbit-alerts; ROLE=orbit-alerts; SROLE=orbit-alerts-scheduler; SCHEDULE=orbit-alerts
ACC=$($AWS sts get-caller-identity --query Account --output text)
TZDATA_URL=https://files.pythonhosted.org/packages/0a/66/9a06c2227fedfd4919f0eaaa8b94377d9730882a7e4f95823c9a331ab5e1/tzdata-2026.6-py2.py3-none-any.whl
TZDATA_SHA=0a10eec6e13ef16b627fabed9a5f2ba61a62b1c67f327305f4e7e412a70b4aec
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT

echo "== role $ROLE"
if ! $AWS iam get-role --role-name $ROLE >/dev/null 2>&1; then
  $AWS iam create-role --role-name $ROLE --assume-role-policy-document \
    '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
  sleep 10 # a new role takes a moment before Lambda accepts it
fi
$AWS iam attach-role-policy --role-name $ROLE --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
cat > $T/p.json <<JSON
{"Version": "2012-10-17", "Statement": [
  {"Effect": "Allow", "Action": ["dynamodb:Scan", "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:DeleteItem"],
   "Resource": "arn:aws:dynamodb:$R:$ACC:table/$TABLE"},
  {"Effect": "Allow", "Action": ["cognito-idp:ListUsers"], "Resource": "arn:aws:cognito-idp:$R:$ACC:userpool/$POOL"},
  {"Effect": "Allow", "Action": ["ses:SendEmail", "ses:GetIdentityVerificationAttributes"], "Resource": "*"}]}
JSON
$AWS iam put-role-policy --role-name $ROLE --policy-name alerts --policy-document file://$T/p.json

echo "== code: api/alerts.py + tzdata"
curl -sSfL -o $T/tz.whl "$TZDATA_URL"
echo "$TZDATA_SHA  $T/tz.whl" | sha256sum -c --quiet
python3 -I - "$T/fn.zip" "$ROOT/api/alerts.py" "$T/tz.whl" <<'PY'
import sys, zipfile
out, src, whl = sys.argv[1:4]
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z, zipfile.ZipFile(whl) as w:
    z.write(src, "alerts.py")
    for n in w.namelist():
        if n.startswith("tzdata/"):
            z.writestr(n, w.read(n))
PY
ENVV="{\"Variables\":{\"TABLE\":\"$TABLE\",\"POOL_ID\":\"$POOL\",\"SITE\":\"$SITE\"}}"
if ! $AWS lambda get-function --region $R --function-name $FN >/dev/null 2>&1; then
  $AWS lambda create-function --region $R --function-name $FN --runtime python3.12 --handler alerts.handler \
    --role arn:aws:iam::$ACC:role/$ROLE --zip-file fileb://$T/fn.zip --timeout 60 --memory-size 128 --architectures arm64 \
    --environment "$ENVV" --query FunctionArn --output text
  $AWS lambda wait function-active --region $R --function-name $FN
else
  $AWS lambda update-function-code --region $R --function-name $FN --zip-file fileb://$T/fn.zip --query LastUpdateStatus --output text
  $AWS lambda wait function-updated --region $R --function-name $FN
  $AWS lambda update-function-configuration --region $R --function-name $FN --environment "$ENVV" --query LastUpdateStatus --output text
  $AWS lambda wait function-updated --region $R --function-name $FN
fi
$AWS logs create-log-group --region $R --log-group-name /aws/lambda/$FN 2>/dev/null || true
$AWS logs put-retention-policy --region $R --log-group-name /aws/lambda/$FN --retention-in-days 30

echo "== schedule: every 15 minutes"
if ! $AWS iam get-role --role-name $SROLE >/dev/null 2>&1; then
  $AWS iam create-role --role-name $SROLE --assume-role-policy-document \
    "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Principal\":{\"Service\":\"scheduler.amazonaws.com\"},\"Action\":\"sts:AssumeRole\",\"Condition\":{\"StringEquals\":{\"aws:SourceAccount\":\"$ACC\"}}}]}" >/dev/null
  sleep 10
fi
$AWS iam put-role-policy --role-name $SROLE --policy-name invoke --policy-document \
  "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"lambda:InvokeFunction\",\"Resource\":\"arn:aws:lambda:$R:$ACC:function:$FN\"}]}"
TARGET="{\"Arn\":\"arn:aws:lambda:$R:$ACC:function:$FN\",\"RoleArn\":\"arn:aws:iam::$ACC:role/$SROLE\",\"Input\":\"{}\",\"RetryPolicy\":{\"MaximumRetryAttempts\":2,\"MaximumEventAgeInSeconds\":600}}"
if $AWS scheduler get-schedule --region $R --name $SCHEDULE >/dev/null 2>&1; then
  $AWS scheduler update-schedule --region $R --name $SCHEDULE --schedule-expression "rate(15 minutes)" \
    --flexible-time-window Mode=OFF --target "$TARGET" --state ENABLED --query ScheduleArn --output text
else
  $AWS scheduler create-schedule --region $R --name $SCHEDULE --schedule-expression "rate(15 minutes)" \
    --flexible-time-window Mode=OFF --target "$TARGET" --state ENABLED --query ScheduleArn --output text
fi

echo "== the API's role: the account's own address, and SES's word on it"
cat > $T/api.json <<JSON
{"Version": "2012-10-17", "Statement": [
  {"Effect": "Allow", "Action": ["cognito-idp:AdminGetUser"], "Resource": "arn:aws:cognito-idp:$R:$ACC:userpool/$POOL"},
  {"Effect": "Allow", "Action": ["ses:GetIdentityVerificationAttributes", "ses:VerifyEmailIdentity"], "Resource": "*"}]}
JSON
$AWS iam put-role-policy --role-name $API_ROLE --policy-name alerts --policy-document file://$T/api.json

python3 - "$ROOT/infra.json" "$FN" <<'PY'
import json, sys
path, fn = sys.argv[1], sys.argv[2]
d = json.load(open(path))
if d.get("alertsLambda") != fn:
    d["alertsLambda"] = fn
    open(path, "w").write(json.dumps(d, indent=2, ensure_ascii=False) + "\n")
PY
echo "done: $FN every 15 minutes (schedule $SCHEDULE), role $ROLE; $API_ROLE may read the address and SES's state"
