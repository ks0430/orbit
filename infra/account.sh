#!/usr/bin/env bash
# Deleting an account from the app (POST /account/delete, App Store 5.1.1(v)). Re-runnable, adds to what is there:
#   the API's role (orbit-lambda) may delete a user from the pool (AdminDeleteUser on this pool only) and list the
#   files bucket under u/ (to find an account's own files; deleting them was already allowed by infra/files.sh)
# The API's code is not sent here: infra/deploy-api.sh does that. Needs: AWS credentials for the personal account.
set -euo pipefail
AWS=${AWS:-aws}
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/.." && pwd)
j() { python3 -c "import json;print(json.load(open('$ROOT/infra.json'))['$1'])"; }
R=$(j region); POOL=$(j userPoolId); BUCKET=$(j filesBucket)
ACC=$($AWS sts get-caller-identity --query Account --output text)
ROLE=orbit-lambda
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
cat > $T/p.json <<JSON
{"Version": "2012-10-17", "Statement": [
  {"Effect": "Allow", "Action": ["cognito-idp:AdminDeleteUser"], "Resource": "arn:aws:cognito-idp:$R:$ACC:userpool/$POOL"},
  {"Effect": "Allow", "Action": ["s3:ListBucket"], "Resource": "arn:aws:s3:::$BUCKET",
   "Condition": {"StringLike": {"s3:prefix": ["u/*"]}}}]}
JSON
$AWS iam put-role-policy --role-name $ROLE --policy-name account --policy-document file://$T/p.json
echo "done: $ROLE may delete users from $POOL and list $BUCKET under u/"
