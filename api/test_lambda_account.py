"""Tests for deleting an account (POST /account/delete), plain unittest, no AWS: `python3 -m unittest discover -s api`.
The stand-ins for boto3 come from test_lambda_plan.py; the table, S3 and the user pool are replaced here per test."""
import json
import types
import unittest
from unittest import mock

from test_lambda_plan import api

SUB = "0e2a1b6c-1111-4222-8333-444455556666"
OTHER = "99999999-aaaa-4bbb-8ccc-dddddddddddd"


class _Gone(Exception):
    pass


class Table:
    def __init__(self, rows, page=2):
        self.items = {(r["pk"], r["sk"]): r for r in rows}
        self.page = page

    def query(self, KeyConditionExpression, ExclusiveStartKey=None, **_):
        mine = sorted(k for k in self.items if k[0] == KeyConditionExpression)
        start = sum(1 for k in mine if k <= ExclusiveStartKey) if ExclusiveStartKey else 0  # as DynamoDB: the key may be gone by now
        part = mine[start:start + self.page]
        out = {"Items": [{"pk": p, "sk": s} for p, s in part]}
        if start + self.page < len(mine):
            out["LastEvaluatedKey"] = part[-1]
        return out

    def batch_writer(self):
        table = self

        class Batch:
            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

            def delete_item(self, Key):
                table.items.pop((Key["pk"], Key["sk"]), None)
        return Batch()


class S3:
    def __init__(self, keys, page=2, fail=False):
        self.keys, self.page, self.fail, self.prefixes = set(keys), page, fail, []

    def list_objects_v2(self, Bucket, Prefix, ContinuationToken=None):
        self.prefixes.append(Prefix)
        mine = sorted(k for k in self.keys if k.startswith(Prefix))
        start = sum(1 for k in mine if k <= ContinuationToken) if ContinuationToken else 0  # the token stands for a key
        part = mine[start:start + self.page]
        out = {"Contents": [{"Key": k} for k in part], "IsTruncated": start + self.page < len(mine)}
        if out["IsTruncated"]:
            out["NextContinuationToken"] = part[-1]
        return out

    def delete_objects(self, Bucket, Delete):
        if self.fail:
            return {"Errors": [{"Key": Delete["Objects"][0]["Key"]}]}
        for o in Delete["Objects"]:
            self.keys.discard(o["Key"])
        return {}


class Pool:
    exceptions = types.SimpleNamespace(UserNotFoundException=_Gone)

    def __init__(self, users):
        self.users, self.calls = set(users), []

    def admin_delete_user(self, UserPoolId, Username):
        self.calls.append((UserPoolId, Username))
        if Username not in self.users:
            raise _Gone()
        self.users.discard(Username)


def rows(sub):
    pk = f"user#{sub}"
    return [{"pk": pk, "sk": sk} for sk in ("note#a", "note#b", "tag#x", "view#v", "mark#m", "day#2026-12-21", "profile",
                                             "settings", "sent#a#1")]


def event(body, token="good"):
    return {"requestContext": {"http": {"method": "POST", "path": "/account/delete"}},
            "headers": {"Authorization": f"Bearer {token}"}, "body": json.dumps(body)}


class DeleteAccount(unittest.TestCase):
    def setUp(self):
        self.table = Table(rows(SUB) + rows(OTHER))
        self.s3 = S3([f"u/{SUB}/f1/a.png", f"u/{SUB}/f1/thumb.jpg", f"u/{SUB}/f2/b.pdf", f"u/{OTHER}/f9/c.png", f"u/{SUB}x/f3/d.png"])
        self.pool = Pool({"me", "someone"})
        claims = {"sub": SUB, "username": "me"}
        self.patches = [mock.patch.object(api, "TABLE", self.table), mock.patch.object(api, "FILES_BUCKET", "orbit-files-test"),
                        mock.patch.object(api, "POOL_ID", "pool-1"),
                        mock.patch.dict(api._AWS, {"s3": self.s3, "cognito-idp": self.pool}),
                        mock.patch.object(api, "verify", lambda t: dict(claims) if t == "good" else None)]
        for p in self.patches:
            p.start()

    def tearDown(self):
        for p in self.patches:
            p.stop()

    def call(self, body, token="good"):
        r = api.handler(event(body, token), None)
        return r["statusCode"], json.loads(r["body"])

    def test_everything_of_mine_goes_and_nothing_else(self):
        status, out = self.call({"confirm": "DELETE"})
        self.assertEqual(status, 200)
        self.assertEqual(out, {"deleted": True, "rows": 9, "files": 3})
        self.assertEqual({k[0] for k in self.table.items}, {f"user#{OTHER}"})
        self.assertEqual(len(self.table.items), 9)
        self.assertEqual(self.s3.keys, {f"u/{OTHER}/f9/c.png", f"u/{SUB}x/f3/d.png"})
        self.assertEqual(set(self.s3.prefixes), {f"u/{SUB}/"})
        self.assertEqual(self.pool.users, {"someone"})
        self.assertEqual(self.pool.calls, [("pool-1", "me")])

    def test_a_second_call_is_fine(self):
        self.call({"confirm": "DELETE"})
        status, out = self.call({"confirm": "DELETE"})
        self.assertEqual((status, out), (200, {"deleted": True, "rows": 0, "files": 0}))
        self.assertEqual(self.pool.users, {"someone"})

    def test_who_comes_from_the_token_only(self):
        status, _ = self.call({"confirm": "DELETE", "sub": OTHER, "username": "someone"})
        self.assertEqual(status, 200)
        self.assertEqual(len(self.table.items), 9)
        self.assertEqual(self.pool.users, {"someone"})

    def test_it_needs_the_word_and_a_token(self):
        for body in ({}, {"confirm": "delete"}, {"confirm": True}, []):
            self.assertEqual(self.call(body)[0], 400, body)
        self.assertEqual(self.call({"confirm": "DELETE"}, token="bad")[0], 401)
        self.assertEqual(len(self.table.items), 18)
        self.assertEqual(self.pool.calls, [])

    def test_the_user_stays_when_files_could_not_go(self):
        self.s3.fail = True
        status, out = self.call({"confirm": "DELETE"})
        self.assertEqual(status, 500)
        self.assertIn("try again", out["error"])
        self.assertEqual(self.pool.users, {"me", "someone"})  # still signed in, so the app can call again

    def test_no_files_bucket(self):
        with mock.patch.object(api, "FILES_BUCKET", ""):
            status, out = self.call({"confirm": "DELETE"})
        self.assertEqual((status, out["files"]), (200, 0))
        self.assertEqual(self.pool.users, {"someone"})


if __name__ == "__main__":
    unittest.main()
