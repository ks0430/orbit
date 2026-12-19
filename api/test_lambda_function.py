"""Unit tests for the API's pure parts and its routing. No AWS and no network: boto3 is replaced by a stand-in before
the module is loaded, and the token check (`verify`) is patched.

Run:  python3 -m unittest discover -s api -v        (or, inside api/:  python3 -m unittest -v)
"""
import json
import os
import sys
import types
import unittest
from decimal import Decimal
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))


class FakeS3:
    """remembers what it was asked to sign"""

    def __init__(self):
        self.calls = []

    def generate_presigned_url(self, op, Params=None, ExpiresIn=None, HttpMethod=None):
        self.calls.append({"op": op, "params": Params, "expires": ExpiresIn, "method": HttpMethod})
        return f"https://signed.example/{Params['Bucket']}/{Params['Key']}?op={op}&n={len(self.calls)}"


def load():
    """the module with a stand-in for boto3 / botocore (they are not needed for anything tested here)"""
    boto3 = types.ModuleType("boto3")
    boto3.resource = lambda *_a, **_k: mock.MagicMock()
    boto3.client = lambda *_a, **_k: FakeS3()
    dynamodb = types.ModuleType("boto3.dynamodb")
    conditions = types.ModuleType("boto3.dynamodb.conditions")
    conditions.Key = mock.MagicMock()
    botocore = types.ModuleType("botocore")
    config = types.ModuleType("botocore.config")
    config.Config = lambda **kw: kw
    fakes = {"boto3": boto3, "boto3.dynamodb": dynamodb, "boto3.dynamodb.conditions": conditions, "botocore": botocore, "botocore.config": config}
    with mock.patch.dict(sys.modules, fakes), mock.patch.dict(os.environ, {"FILES_BUCKET": "orbit-files-test", "AWS_REGION": "ap-southeast-2"}):
        sys.modules.pop("lambda_function", None)
        sys.path.insert(0, HERE)
        try:
            import lambda_function
        finally:
            sys.path.remove(HERE)
    return lambda_function


L = load()
SUB = "0e2a1b6c-1111-4222-8333-444455556666"
OTHER = "99999999-aaaa-4bbb-8ccc-dddddddddddd"
A = "3f2b8c1e-5d47-4a9e-9b21-0c7e5a1d2f30"
B = "7a1c2d3e-4f50-4617-8829-3a4b5c6d7e8f"


def event(method, path, body=None, token="good"):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    return {"requestContext": {"http": {"method": method, "path": path}}, "headers": headers, "body": json.dumps(body) if body is not None else ""}


def call(method, path, body=None, token="good", sub=SUB):
    with mock.patch.object(L, "verify", lambda t, now=None: {"sub": sub, "username": "u"} if t == "good" else None):
        r = L.handler(event(method, path, body, token), None)
    return r["statusCode"], json.loads(r["body"])


class Names(unittest.TestCase):
    def test_plain_names_stay(self):
        for n in ["Water bill Q4.pdf", "coast-02.jpg", "笔记 2026.png", "a", "résumé (final).docx"]:
            self.assertEqual(L._safe_name(n), n)

    def test_no_folders(self):
        self.assertEqual(L._safe_name("../../etc/passwd"), "passwd")
        self.assertEqual(L._safe_name("C:\\Users\\me\\Desktop\\scan.pdf"), "scan.pdf")
        self.assertEqual(L._safe_name("a/b/"), "file")
        self.assertEqual(L._safe_name(".."), "file")
        self.assertEqual(L._safe_name("..hidden"), "hidden")
        self.assertNotIn("/", L._safe_name("x/../y/z.txt"))

    def test_no_control_or_invisible_characters(self):
        self.assertEqual(L._safe_name("a\x00b\nc\r\td.txt"), "abcd.txt")
        self.assertEqual(L._safe_name("in\u202evoice\u200b.pdf"), "invoice.pdf")  # right-to-left override, zero width space
        self.assertEqual(L._safe_name("a\u2028b\u2029c"), "abc")
        self.assertEqual(L._safe_name("  spaced .txt  "), "spaced .txt")

    def test_never_empty_never_not_a_string(self):
        for v in ["", "   ", "...", "/", "\x00", None, 7, [], {}]:
            self.assertEqual(L._safe_name(v), "file")

    def test_long_names_keep_their_ending(self):
        n = L._safe_name("x" * 300 + ".pdf")
        self.assertEqual(len(n), L.MAX_NAME)
        self.assertTrue(n.endswith(".pdf"))
        self.assertEqual(len(L._safe_name("y" * 300)), L.MAX_NAME)
        self.assertEqual(len(L._safe_name("图" * 300 + ".jpeg")), L.MAX_NAME)

    def test_the_thumb_keeps_its_name_to_itself(self):
        self.assertEqual(L._safe_name("thumb.jpg"), "_thumb.jpg")
        self.assertEqual(L._safe_name("Thumb.JPG"), "_Thumb.JPG")
        self.assertEqual(L._safe_name("my thumb.jpg"), "my thumb.jpg")

    def test_cleaning_twice_changes_nothing(self):
        for n in ["a/b\\c.txt", "thumb.jpg", "x" * 300 + ".pdf", "e\u200d\u0301.txt", " . .a. . ", "\u202egnp.exe", "z" * 119 + " .p", "q" * 130 + ". pdf", "名" * 200]:
            once = L._safe_name(n)
            self.assertEqual(L._safe_name(once), once, n)
            self.assertTrue(0 < len(once) <= L.MAX_NAME)


class Keys(unittest.TestCase):
    def test_key(self):
        self.assertEqual(L._key(SUB, A, "Water bill Q4.pdf"), f"u/{SUB}/{A}/Water bill Q4.pdf")
        self.assertEqual(L._key(SUB, A, "whatever.png", True), f"u/{SUB}/{A}/thumb.jpg")

    def test_a_name_cannot_leave_its_folder(self):
        self.assertEqual(L._key(SUB, A, f"../../{OTHER}/{B}/secret.pdf"), f"u/{SUB}/{A}/secret.pdf")
        self.assertEqual(L._key(SUB, A, "..\\..\\x"), f"u/{SUB}/{A}/x")
        self.assertEqual(L._key(SUB, A, "thumb.jpg"), f"u/{SUB}/{A}/_thumb.jpg")

    def test_ids_are_uuids(self):
        for bad in ["", "abc", "../" + A, A.upper(), A + "/x", A[:-1], f"{A}\n", None, 5, f"u/{OTHER}/{A}"]:
            self.assertIsNone(L._key(SUB, bad, "a.txt"), bad)

    def test_sub_must_be_plain(self):
        for bad in ["", "a/b", "../x", "a b", None, "x" * 65, f"{SUB}\n"]:
            self.assertIsNone(L._key(bad, A, "a.txt"), bad)

    def test_types_and_sizes(self):
        self.assertEqual(L._mime("image/jpeg"), "image/jpeg")
        self.assertEqual(L._mime(" Application/PDF "), "application/pdf")
        self.assertEqual(L._mime("application/vnd.openxmlformats-officedocument.wordprocessingml.document"), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
        for bad in ["", "text/html; charset=utf-8", "nonsense", "a/b\r\nx-amz-acl: public-read", "a/b\nc", None, 3, "/", "a/"]:
            self.assertEqual(L._mime(bad), "application/octet-stream", bad)
        self.assertEqual(L._size(1, 10), 1)
        self.assertEqual(L._size(10.0, 10), 10)
        self.assertEqual(L._size(Decimal(7), 10), 7)
        for bad in [0, -1, 11, 1.5, True, "5", None, float("nan"), float("inf")]:
            self.assertIsNone(L._size(bad, 10), bad)

    def test_disposition(self):
        self.assertEqual(L._disposition("coast-02.jpg", False), "inline")
        self.assertEqual(L._disposition("A.PNG", False), "inline")
        self.assertTrue(L._disposition("coast-02.jpg", True).startswith("attachment;"))
        self.assertEqual(L._disposition("Water bill Q4.pdf", False), "attachment; filename=\"Water bill Q4.pdf\"; filename*=UTF-8''Water%20bill%20Q4.pdf")
        d = L._disposition('水费 "Q4".pdf', False)
        self.assertEqual(d, "attachment; filename=\"__ _Q4_.pdf\"; filename*=UTF-8''%E6%B0%B4%E8%B4%B9%20%22Q4%22.pdf")
        self.assertTrue(L._disposition("drawing.svg", False).startswith("attachment;"))  # never run in the browser
        self.assertTrue(L._disposition("page.html", False).startswith("attachment;"))
        self.assertTrue(L._disposition("noending", False).startswith("attachment;"))


class NoteFiles(unittest.TestCase):
    def test_keeps_what_it_knows(self):
        got = L._files([
            {"id": A, "name": "coast-02.jpg", "type": "image/jpeg", "size": 345678, "w": 2000, "h": 1500, "thumb": True, "url": "https://evil", "key": "u/x"},
            {"id": B, "name": "Water bill Q4.pdf", "type": "application/pdf", "size": 212000},
        ])
        self.assertEqual(got, [
            {"id": A, "name": "coast-02.jpg", "type": "image/jpeg", "size": 345678, "w": 2000, "h": 1500, "thumb": True},
            {"id": B, "name": "Water bill Q4.pdf", "type": "application/pdf", "size": 212000},
        ])

    def test_drops_what_is_wrong(self):
        ok = {"id": A, "name": "a.txt", "type": "text/plain", "size": 5}
        self.assertEqual(L._files([ok, "x", None, 3, [], {"id": "nope", "name": "a", "size": 1}, {"id": B, "size": 1}, {"id": B, "name": 5, "size": 1},
                                   {"id": B, "name": "big.bin", "size": L.MAX_FILE + 1}, {"id": B, "name": "none.bin", "size": 0}, {"id": B, "name": "x", "size": "12"}, dict(ok)]), [ok])
        for bad in [None, "files", 5, {}, {"id": A}]:
            self.assertEqual(L._files(bad), [])

    def test_cleans_each_part(self):
        got = L._files([{"id": A, "name": "../x/evil\x00.png", "type": "IMAGE/PNG; q=1", "size": 9.0, "w": 10, "h": -3, "thumb": "yes"}])
        self.assertEqual(got, [{"id": A, "name": "evil.png", "type": "application/octet-stream", "size": 9}])
        got = L._files([{"id": A, "name": "p.png", "type": "image/png", "size": 9, "w": 10.0, "h": Decimal(20), "thumb": 1}])
        self.assertEqual(got, [{"id": A, "name": "p.png", "type": "image/png", "size": 9, "w": 10, "h": 20}])

    def test_at_most_ten(self):
        many = [{"id": f"{i:08x}-0000-4000-8000-000000000000", "name": f"{i}.txt", "type": "text/plain", "size": 1} for i in range(14)]
        got = L._files(many)
        self.assertEqual(len(got), L.MAX_FILES)
        self.assertEqual([f["name"] for f in got], [f"{i}.txt" for i in range(10)])

    def test_clean_note(self):
        base = {"kind": "note", "id": "n1", "body": "hi", "created": 5, "updated": 6}
        self.assertNotIn("files", L._clean("note", dict(base)))  # an older app: the field is simply not there
        self.assertNotIn("files", L._clean("note", {**base, "files": []}))
        self.assertNotIn("files", L._clean("note", {**base, "files": "x"}))
        got = L._clean("note", {**base, "body": "", "files": [{"id": A, "name": "a.pdf", "type": "application/pdf", "size": 3}], "evil": 1})
        self.assertEqual(got, {"body": "", "created": 5, "updated": 6, "deleted": False, "files": [{"id": A, "name": "a.pdf", "type": "application/pdf", "size": 3}]})
        self.assertNotIn("files", L._clean("tag", {"kind": "tag", "id": "t", "updated": 1, "files": [{"id": A, "name": "a", "size": 1}]}))
        # the fields from before are cleaned as before
        got = L._clean("note", {**base, "status": "doing", "at": 9, "log": [{"t": 7, "k": "status", "s": "doing"}, {"t": 1, "k": "bad"}]})
        self.assertEqual(got, {"body": "hi", "created": 5, "updated": 6, "deleted": False, "status": "doing", "at": 9, "log": [{"t": 7, "k": "status", "s": "doing"}]})


class Routes(unittest.TestCase):
    def setUp(self):
        self.s3 = FakeS3()
        p = mock.patch.object(L, "_S3", self.s3)
        p.start()
        self.addCleanup(p.stop)

    def test_everything_needs_a_token(self):
        for method, path in [("POST", "/files/upload"), ("POST", "/files/links"), ("POST", "/sync"), ("GET", "/notes"), ("GET", "/me"), ("GET", "/files/upload"), ("PUT", "/files/x")]:
            for token in [None, "bad"]:
                status, body = call(method, path, {"files": [{"id": A, "name": "a.txt", "type": "text/plain", "size": 1}]}, token=token)
                self.assertEqual((status, body), (401, {"error": "sign in again"}), (method, path, token))
        self.assertEqual(self.s3.calls, [])
        self.assertEqual(call("GET", "/health", token=None), (200, {"ok": True}))

    def test_upload_signs_my_own_key_with_size_and_type(self):
        status, body = call("POST", "/files/upload", {"files": [
            {"id": A, "name": "Water bill Q4.pdf", "type": "application/pdf", "size": 212000},
            {"id": B, "name": "../../x/coast 02.JPG", "type": "image/jpeg", "size": 900000, "thumb": True, "thumbSize": 20000},
        ]})
        self.assertEqual(status, 200)
        self.assertEqual(body["expires"], L.UPLOAD_TTL)
        self.assertEqual([(f["id"], f["name"], f["type"], f["size"]) for f in body["files"]], [(A, "Water bill Q4.pdf", "application/pdf", 212000), (B, "coast 02.JPG", "image/jpeg", 900000)])
        self.assertNotIn("thumbUrl", body["files"][0])
        self.assertIn("thumbUrl", body["files"][1])
        self.assertEqual([c["params"] for c in self.s3.calls], [
            {"Bucket": "orbit-files-test", "Key": f"u/{SUB}/{A}/Water bill Q4.pdf", "ContentType": "application/pdf", "ContentLength": 212000},
            {"Bucket": "orbit-files-test", "Key": f"u/{SUB}/{B}/coast 02.JPG", "ContentType": "image/jpeg", "ContentLength": 900000},
            {"Bucket": "orbit-files-test", "Key": f"u/{SUB}/{B}/thumb.jpg", "ContentType": "image/jpeg", "ContentLength": 20000},
        ])
        self.assertTrue(all(c["op"] == "put_object" and c["method"] == "PUT" and c["expires"] == L.UPLOAD_TTL for c in self.s3.calls))

    def test_upload_limits(self):
        f = {"id": A, "name": "a.bin", "type": "application/octet-stream", "size": 10}
        self.assertEqual(call("POST", "/files/upload", {"files": [{**f, "size": L.MAX_FILE}]})[0], 200)
        self.assertEqual(call("POST", "/files/upload", {"files": [{**f, "size": L.MAX_FILE + 1}]}), (413, {"error": "too large", "max": L.MAX_FILE}))
        self.assertEqual(call("POST", "/files/upload", {"files": [{**f, "size": 0}]})[0], 413)
        self.assertEqual(call("POST", "/files/upload", {"files": [{**f, "thumb": True, "thumbSize": L.MAX_THUMB + 1}]}), (413, {"error": "thumb too large", "max": L.MAX_THUMB}))
        self.assertEqual(call("POST", "/files/upload", {"files": [{**f, "thumb": True}]})[0], 413)  # a thumb without its size
        many = [{**f, "id": f"{i:08x}-0000-4000-8000-000000000000"} for i in range(11)]
        self.assertEqual(call("POST", "/files/upload", {"files": many})[0], 400)
        self.assertEqual(call("POST", "/files/upload", {"files": many[:10]})[0], 200)
        for bad in [{}, {"files": []}, {"files": "x"}, {"files": [5]}, {"files": [{**f, "id": "../x"}]}, {"files": [{**f, "name": None}]}, {"files": [{"name": "a", "size": 1}]}, []]:
            self.assertEqual(call("POST", "/files/upload", bad)[0], 400, bad)

    def test_a_raw_key_is_never_taken(self):
        status, body = call("POST", "/files/upload", {"files": [{"id": A, "name": "a.txt", "type": "text/plain", "size": 3, "key": f"u/{OTHER}/{A}/a.txt", "Key": "x", "bucket": "other"}]})
        self.assertEqual(status, 200)
        self.assertEqual(self.s3.calls[0]["params"]["Key"], f"u/{SUB}/{A}/a.txt")
        self.assertEqual(self.s3.calls[0]["params"]["Bucket"], "orbit-files-test")

    def test_links_only_under_my_own_prefix(self):
        status, body = call("POST", "/files/links", {"files": [
            {"id": A, "name": "coast-02.jpg"},
            {"id": A, "name": "coast-02.jpg", "thumb": True},
            {"id": A, "name": "coast-02.jpg", "download": True},
            {"id": B, "name": f"../../{OTHER}/{B}/Water bill Q4.pdf", "key": f"u/{OTHER}/{B}/x"},
            {"id": f"../{OTHER}/{B}", "name": "x.pdf"},
            {"id": B},
            "nonsense",
        ]})
        self.assertEqual(status, 200)
        self.assertEqual(body["expires"], L.LINK_TTL)
        self.assertEqual([(x["id"], x["thumb"], x["download"], x["url"] is not None) for x in body["links"]],
                         [(A, False, False, True), (A, True, False, True), (A, False, True, True), (B, False, False, True), (None, False, False, False), (None, False, False, False), (None, False, False, False)])
        keys = [c["params"]["Key"] for c in self.s3.calls]
        self.assertEqual(keys, [f"u/{SUB}/{A}/coast-02.jpg", f"u/{SUB}/{A}/thumb.jpg", f"u/{SUB}/{A}/coast-02.jpg", f"u/{SUB}/{B}/Water bill Q4.pdf"])
        self.assertTrue(all(k.startswith(f"u/{SUB}/") for k in keys))
        self.assertEqual([c["params"]["ResponseContentDisposition"].split(";")[0] for c in self.s3.calls], ["inline", "inline", "attachment", "attachment"])
        self.assertTrue(all(c["op"] == "get_object" and c["method"] == "GET" and c["expires"] == L.LINK_TTL for c in self.s3.calls))

    def test_another_user_gets_their_own_prefix(self):
        call("POST", "/files/links", {"files": [{"id": A, "name": "a.jpg"}]}, sub=OTHER)
        self.assertEqual(self.s3.calls[0]["params"]["Key"], f"u/{OTHER}/{A}/a.jpg")

    def test_links_limits(self):
        f = {"id": A, "name": "a.jpg"}
        self.assertEqual(call("POST", "/files/links", {"files": [f] * L.MAX_LINKS})[0], 200)
        self.assertEqual(call("POST", "/files/links", {"files": [f] * (L.MAX_LINKS + 1)})[0], 400)
        for bad in [{}, {"files": []}, {"files": {"a": 1}}, []]:
            self.assertEqual(call("POST", "/files/links", bad)[0], 400, bad)

    def test_a_token_whose_sub_is_odd_signs_nothing(self):
        self.assertEqual(call("POST", "/files/upload", {"files": [{"id": A, "name": "a", "type": "x/y", "size": 1}]}, sub="../x")[0], 400)
        status, body = call("POST", "/files/links", {"files": [{"id": A, "name": "a"}]}, sub="a/b")
        self.assertEqual((status, body["links"][0]["url"]), (200, None))
        self.assertEqual(self.s3.calls, [])

    def test_without_a_bucket_files_are_off(self):
        with mock.patch.object(L, "FILES_BUCKET", ""):
            self.assertEqual(call("POST", "/files/upload", {"files": [{"id": A, "name": "a", "size": 1}]})[0], 503)
            self.assertEqual(call("POST", "/files/links", {"files": [{"id": A, "name": "a"}]})[0], 503)


class Sync(unittest.TestCase):
    """what a change does to a note's files (the table is a dict here)"""

    def setUp(self):
        self.rows = {}

        def put(pk, sk, item):
            old = self.rows.get((pk, sk))
            if old and not old["updated"] < item["updated"]:
                return False
            self.rows[(pk, sk)] = {"pk": pk, "sk": sk, **item}
            return True

        for name, f in [("_put_newer", put), ("_all", lambda pk: [r for (p, _), r in self.rows.items() if p == pk])]:
            p = mock.patch.object(L, name, f)
            p.start()
            self.addCleanup(p.stop)
        self.t = int(L.time.time() * 1000)

    def note(self, **kw):
        return {"kind": "note", "id": "n1", "body": "hi", "created": self.t - 5000, **kw}

    def test_files_go_in_and_come_back(self):
        f = [{"id": A, "name": "a.pdf", "type": "application/pdf", "size": 3}]
        status, body = call("POST", "/sync", {"since": 0, "changes": [self.note(updated=self.t - 3000, files=f + [{"bad": 1}])]})
        self.assertEqual((status, body["accepted"]), (200, 1))
        self.assertEqual(self.rows[(f"user#{SUB}", "note#n1")]["files"], f)
        _, body = call("POST", "/sync", {"since": 0, "changes": []})
        self.assertEqual(body["changes"][0]["files"], f)
        _, body = call("GET", "/notes")
        self.assertEqual(body["notes"][0]["files"], f)

    def test_an_app_that_carries_the_field_along_keeps_it(self):
        f = [{"id": A, "name": "a.pdf", "type": "application/pdf", "size": 3}]
        call("POST", "/sync", {"since": 0, "changes": [self.note(updated=self.t - 3000, files=f)]})
        # an older app got the note with `files`, changes the words and sends back all it has
        call("POST", "/sync", {"since": 0, "changes": [self.note(updated=self.t - 2000, body="hi again", files=f)]})
        row = self.rows[(f"user#{SUB}", "note#n1")]
        self.assertEqual((row["body"], row["files"]), ("hi again", f))

    def test_a_change_without_the_field_replaces_the_row(self):
        """as with status, at and log: the row is replaced whole, so a newer change that leaves `files` out takes them off"""
        f = [{"id": A, "name": "a.pdf", "type": "application/pdf", "size": 3}]
        call("POST", "/sync", {"since": 0, "changes": [self.note(updated=self.t - 3000, files=f, status="todo")]})
        call("POST", "/sync", {"since": 0, "changes": [self.note(updated=self.t - 1000, body="rewritten")]})
        row = self.rows[(f"user#{SUB}", "note#n1")]
        self.assertNotIn("files", row)
        self.assertNotIn("status", row)
        # and an older change never wins
        _, body = call("POST", "/sync", {"since": 0, "changes": [self.note(updated=self.t - 2000, files=f)]})
        self.assertEqual(body["accepted"], 0)
        self.assertNotIn("files", self.rows[(f"user#{SUB}", "note#n1")])


if __name__ == "__main__":
    unittest.main()
