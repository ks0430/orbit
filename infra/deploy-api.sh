#!/usr/bin/env bash
# Sends the API's code (api/lambda_function.py with agents.py, quests.py and quest_map.py) to the orbit-api Lambda, and nothing else (settings, role and URL stay
# as they are). Needs: AWS credentials for the personal account in the environment.
set -euo pipefail
AWS=${AWS:-aws}
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/.." && pwd)
j() { python3 -c "import json;print(json.load(open('$ROOT/infra.json'))['$1'])"; }
R=$(j region); FN=$(j lambda)
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
python3 -I -c "import zipfile,sys; z=zipfile.ZipFile(sys.argv[1],'w',zipfile.ZIP_DEFLATED); [z.write(sys.argv[2]+'/'+f,f) for f in ('lambda_function.py','agents.py','quests.py','quest_map.py')]; z.close()" $T/fn.zip "$ROOT/api"
$AWS lambda update-function-code --region $R --function-name $FN --zip-file fileb://$T/fn.zip --query LastUpdateStatus --output text
$AWS lambda wait function-updated --region $R --function-name $FN
echo "done: $FN has the code of api/"
