#!/usr/bin/env bash
# Add (or update) Google sign-in on the Orbit user pool, then re-run setup.sh so the app client offers it.
# Usage: GOOGLE_CLIENT_SECRET=... infra/google.sh <google-client-id>
#   The secret is stored once in SSM /personal/orbit/google-oauth-client-secret (SecureString).
#   Later runs can omit GOOGLE_CLIENT_SECRET and it is read from SSM. Never put it in git.
set -euo pipefail
AWS=${AWS:-aws}
R=ap-southeast-2
HERE=$(cd "$(dirname "$0")" && pwd)
CID=${1:?usage: GOOGLE_CLIENT_SECRET=... $0 <google-client-id>}
P=/personal/orbit/google-oauth-client-secret
if [ -n "${GOOGLE_CLIENT_SECRET:-}" ]; then
  $AWS ssm put-parameter --region $R --name $P --type SecureString --overwrite --value "$GOOGLE_CLIENT_SECRET" >/dev/null
fi
SECRET=$($AWS ssm get-parameter --region $R --name $P --with-decryption --query Parameter.Value --output text)
POOL=$($AWS cognito-idp list-user-pools --region $R --max-results 60 --query "UserPools[?Name=='orbit'].Id | [0]" --output text)
DETAILS="client_id=$CID,client_secret=$SECRET,authorize_scopes=openid email profile"
MAP="email=email,email_verified=email_verified,name=name,username=sub"
if $AWS cognito-idp describe-identity-provider --region $R --user-pool-id $POOL --provider-name Google >/dev/null 2>&1; then
  $AWS cognito-idp update-identity-provider --region $R --user-pool-id $POOL --provider-name Google \
    --provider-details "$DETAILS" --attribute-mapping "$MAP" >/dev/null
else
  $AWS cognito-idp create-identity-provider --region $R --user-pool-id $POOL --provider-name Google --provider-type Google \
    --provider-details "$DETAILS" --attribute-mapping "$MAP" >/dev/null
fi
echo "Google identity provider set on $POOL"
"$HERE/setup.sh"
