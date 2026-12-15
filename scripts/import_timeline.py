#!/usr/bin/env python3
"""Load the old learning-notes "My timeline" notes into one Orbit account.

  1. export (once):   scripts/import_timeline.py export --out ../_tmp/orbit-export/timeline.json
  2. import:          scripts/import_timeline.py import --email you@example.com --file ../_tmp/orbit-export/timeline.json

The account must exist first (sign in to Orbit once). If one email has two accounts (Google and an
email code), the script lists them; pick one with --sub. Notes keep their time; their ids become
"ln-<old id>", so running it again skips what is already there (and never overwrites edits made in Orbit).
The export holds personal notes: keep it out of git (exports/ and _tmp/ are ignored).

Needs the AWS CLI (AWS=... to point at it) with the personal account's credentials in the environment.
"""
import argparse
import json
import os
import subprocess
import sys
import tempfile
import urllib.request

R = "ap-southeast-2"
AWS = os.environ.get("AWS", "aws")
HERE = os.path.dirname(os.path.abspath(__file__))
OLD_API = "https://uu6vhhagxytmbliqlpt7dfk46i0xqwxf.lambda-url.ap-southeast-2.on.aws"


def aws(*args):
    out = subprocess.run([AWS, *args, "--region", R, "--output", "json"], capture_output=True, text=True)
    if out.returncode:
        sys.exit(out.stderr.strip())
    return json.loads(out.stdout) if out.stdout.strip() else {}


def export(path):
    key = aws("ssm", "get-parameter", "--name", "/personal/learning-notes/key", "--with-decryption")["Parameter"]["Value"]
    req = urllib.request.Request(f"{OLD_API}/notebooks/my-timeline/items", headers={"Authorization": f"Bearer {key}"})
    with urllib.request.urlopen(req, timeout=30) as r:
        items = json.load(r)["items"]
    notes = [{"id": i["id"], "body": i.get("body", ""), "created": int(i.get("created") or 0),
              "edited": int(i["edited"]) if i.get("edited") else None} for i in items if i.get("type") == "note"]
    notes.sort(key=lambda n: n["created"])
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "w") as f:
        json.dump(notes, f, ensure_ascii=False, indent=1)
    os.chmod(path, 0o600)
    print(f"exported {len(notes)} notes to {path}")


def find_sub(email, sub):
    infra = json.load(open(os.path.join(HERE, "..", "infra.json")))
    users = aws("cognito-idp", "list-users", "--user-pool-id", infra["userPoolId"], "--filter", f'email = "{email}"')["Users"]
    subs = [(u["Username"], next(a["Value"] for a in u["Attributes"] if a["Name"] == "sub")) for u in users]
    if sub:
        if sub not in [s for _, s in subs]:
            sys.exit(f"{sub} is not an account of {email}")
        return infra["table"], sub
    if not subs:
        sys.exit(f"no Orbit account for {email} yet: sign in to Orbit once, then run this again")
    if len(subs) > 1:
        sys.exit("several accounts for this email, pick one with --sub:\n" + "\n".join(f"  {u}  sub={s}" for u, s in subs))
    return infra["table"], subs[0][1]


def existing(table, pk):
    have, start = set(), None
    while True:
        args = ["dynamodb", "query", "--table-name", table, "--key-condition-expression", "pk = :p AND begins_with(sk, :s)",
                "--expression-attribute-values", json.dumps({":p": {"S": pk}, ":s": {"S": "note#ln-"}}), "--projection-expression", "sk"]
        if start:
            args += ["--exclusive-start-key", json.dumps(start)]
        r = aws(*args)
        have |= {i["sk"]["S"] for i in r["Items"]}
        start = r.get("LastEvaluatedKey")
        if not start:
            return have


def do_import(email, path, sub, dry):
    notes = json.load(open(path))
    table, sub = find_sub(email, sub)
    pk = f"user#{sub}"
    have = existing(table, pk)
    todo = [n for n in notes if f"note#ln-{n['id']}" not in have and n["body"].strip()]
    print(f"{len(notes)} in file, {len(notes) - len(todo)} already there, {len(todo)} to add for {email} (sub {sub})")
    if dry or not todo:
        return
    for i in range(0, len(todo), 25):
        reqs = [{"PutRequest": {"Item": {
            "pk": {"S": pk}, "sk": {"S": f"note#ln-{n['id']}"}, "body": {"S": n["body"]},
            "created": {"N": str(n["created"])}, "updated": {"N": str(n.get("edited") or n["created"])}, "deleted": {"BOOL": False},
        }}} for n in todo[i:i + 25]]
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
            json.dump({table: reqs}, f, ensure_ascii=False)
        try:
            r = aws("dynamodb", "batch-write-item", "--request-items", f"file://{f.name}")
        finally:
            os.unlink(f.name)
        if r.get("UnprocessedItems"):
            sys.exit("some rows were not written (throttled?): run again, it skips what is there")
    print(f"added {len(todo)}. Open Orbit and it syncs them in.")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sp = ap.add_subparsers(dest="cmd", required=True)
    e = sp.add_parser("export")
    e.add_argument("--out", required=True)
    i = sp.add_parser("import")
    i.add_argument("--email", required=True)
    i.add_argument("--file", required=True)
    i.add_argument("--sub")
    i.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    if a.cmd == "export":
        export(a.out)
    else:
        do_import(a.email.strip().lower(), a.file, a.sub, a.dry_run)
