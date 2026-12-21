#!/usr/bin/env bash
# Add (or update) Sign in with Apple on the Orbit user pool, and offer it on every app client.
# Usage: infra/apple.sh
#   Apple side (done once in the Apple developer account): Services ID $APPLE_SERVICES_ID with the pool's
#   /oauth2/idpresponse as its return URL, and a Sign in with Apple key.
#   The key id and the .p8 private key are read from SSM at run time:
#     /personal/orbit/apple-signin-key-id   /personal/orbit/apple-signin-key-p8 (SecureString). Never put them in git.
# Only adds: other providers, callback URLs and every other client setting stay as they are.
# Does NOT re-run setup.sh (that resets the callback list); setup.sh keeps Apple on once it exists.
set -euo pipefail
AWS=${AWS:-aws}
R=ap-southeast-2
APPLE_SERVICES_ID=${APPLE_SERVICES_ID:-com.ks0430.orbit.signin}
APPLE_TEAM_ID=${APPLE_TEAM_ID:-9R38YC9Q8W}
NAME=SignInWithApple
T=$(mktemp -d); chmod 700 "$T"; trap 'rm -rf "$T"' EXIT

KEY_ID=$($AWS ssm get-parameter --region $R --name /personal/orbit/apple-signin-key-id --query Parameter.Value --output text)
POOL=$($AWS cognito-idp list-user-pools --region $R --max-results 60 --query "UserPools[?Name=='orbit'].Id | [0]" --output text)

# the private key has newlines and commas would break the shorthand syntax: pass the details as JSON
$AWS ssm get-parameter --region $R --name /personal/orbit/apple-signin-key-p8 --with-decryption --query Parameter.Value --output text > "$T/key.p8"
python3 - "$T/key.p8" "$APPLE_SERVICES_ID" "$APPLE_TEAM_ID" "$KEY_ID" > "$T/details.json" <<'PY'
import json, sys
key = open(sys.argv[1]).read().strip() + "\n"
print(json.dumps({"client_id": sys.argv[2], "team_id": sys.argv[3], "key_id": sys.argv[4],
                  "private_key": key, "authorize_scopes": "email name"}))
PY
rm -f "$T/key.p8"
MAP='{"email":"email","name":"name","username":"sub"}'
if $AWS cognito-idp describe-identity-provider --region $R --user-pool-id $POOL --provider-name $NAME >/dev/null 2>&1; then
  $AWS cognito-idp update-identity-provider --region $R --user-pool-id $POOL --provider-name $NAME \
    --provider-details "file://$T/details.json" --attribute-mapping "$MAP" >/dev/null
else
  $AWS cognito-idp create-identity-provider --region $R --user-pool-id $POOL --provider-name $NAME --provider-type SignInWithApple \
    --provider-details "file://$T/details.json" --attribute-mapping "$MAP" >/dev/null
fi
rm -f "$T/details.json"
echo "Apple identity provider set on $POOL"

# update-user-pool-client resets what it is not given: send the whole current client back, plus Apple
for CLIENT in $($AWS cognito-idp list-user-pool-clients --region $R --user-pool-id $POOL --max-results 60 --query "UserPoolClients[].ClientId" --output text); do
  $AWS cognito-idp describe-user-pool-client --region $R --user-pool-id $POOL --client-id $CLIENT --query UserPoolClient --output json > "$T/client.json"
  python3 - "$T/client.json" $NAME > "$T/client.new.json" <<'PY'
import json, sys
c = json.load(open(sys.argv[1])); name = sys.argv[2]
for k in ("ClientSecret", "LastModifiedDate", "CreationDate"): c.pop(k, None)
if name not in c.get("SupportedIdentityProviders", []): c.setdefault("SupportedIdentityProviders", []).append(name)
print(json.dumps(c))
PY
  $AWS cognito-idp update-user-pool-client --region $R --cli-input-json "file://$T/client.new.json" >/dev/null
  echo "client $CLIENT: $($AWS cognito-idp describe-user-pool-client --region $R --user-pool-id $POOL --client-id $CLIENT --query 'UserPoolClient.SupportedIdentityProviders' --output text)"
done
