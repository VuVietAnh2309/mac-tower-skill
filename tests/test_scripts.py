"""Unit tests for validate_machine.py and export_tree.py. Standard library only:

    python3 -m unittest discover -s tests -v
"""
import copy
import json
import os
import subprocess
import sys
import tempfile
import unittest

SCRIPTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "skills", "mac-tower", "scripts")
sys.path.insert(0, SCRIPTS)
import export_tree  # noqa: E402
from validate_machine import validate  # noqa: E402

TEMPLATE = os.path.join(SCRIPTS, "..", "template", "machine.json")


def write(path, text):
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(text)


def load(path):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def good():
    """A small file that passes with no errors and no warnings."""
    return {
        "generated": "2026-12-23 10:00",
        "anonymised": True,
        "tower": {"owner": "TEST", "root": "~/Documents"},
        "guide": {"name": "00_Machine_Guide", "files": ["README.md"]},
        "services": [{"name": "mytodo", "kind": "agent"}],
        "backup": {"remote": "Cloud", "schedule": "—", "excluded": [], "last": None},
        "groups": [{
            "id": "Github", "name": "Github", "category": "code", "kb": 2048, "size": "~2 MB",
            "backup": True, "locked": False, "launchd": False, "hidden_children": False, "repos": 1, "venvs": 0,
            "children": [{"name": None, "kb": 2048, "size": "~2 MB", "repos": 1, "repo_names": [],
                          "github": True, "venv": False}],
        }],
        "totals": {"repos": 1, "venvs": 0, "kb": 2048},
    }


class Validate(unittest.TestCase):
    def check(self, data):
        return validate(data)

    def test_good_file_is_clean(self):
        self.assertEqual(self.check(good()), ([], []))

    def test_bundled_template_has_no_errors(self):
        err, _ = self.check(load(TEMPLATE))
        self.assertEqual(err, [])

    def test_top_level_must_be_object(self):
        self.assertEqual(self.check([]), (["$: top level must be an object"], []))

    def test_missing_field(self):
        d = good()
        del d["groups"][0]["kb"]
        err, _ = self.check(d)
        self.assertIn("$.groups[0].kb: missing", err)

    def test_bool_is_not_a_count(self):
        d = good()
        d["groups"][0]["repos"] = True
        err, _ = self.check(d)
        self.assertIn("$.groups[0].repos: expected int, got bool", err)

    def test_empty_owner(self):
        d = good()
        d["tower"]["owner"] = "  "
        err, _ = self.check(d)
        self.assertTrue(any(e.startswith("$.tower.owner: empty") for e in err), err)

    def test_no_groups(self):
        d = good()
        d["groups"] = []
        err, _ = self.check(d)
        self.assertTrue(any(e.startswith("$.groups: empty") for e in err), err)

    def test_all_zero_sizes(self):
        d = good()
        d["groups"][0]["kb"] = 0
        d["totals"]["kb"] = 0
        err, _ = self.check(d)
        self.assertTrue(any("every group is 0 KB" in e for e in err), err)

    def test_duplicate_group_id(self):
        d = good()
        d["groups"].append(copy.deepcopy(d["groups"][0]))
        d["totals"].update(kb=4096, repos=2)
        err, _ = self.check(d)
        self.assertIn("$.groups[1].id: duplicate 'Github'", err)

    def test_anonymised_file_with_names_is_refused(self):
        for key, value in (("name", "secret-folder"), ("repo_names", ["secret-repo"])):
            d = good()
            d["groups"][0]["children"][0][key] = value
            err, _ = self.check(d)
            self.assertTrue(any("names present in an anonymised file" in e for e in err), (key, err))

    def test_names_allowed_when_not_anonymised(self):
        d = good()
        d["anonymised"] = False
        d["groups"][0]["children"][0]["name"] = "app"
        self.assertEqual(self.check(d), ([], []))

    def test_child_name_key_required(self):
        d = good()
        del d["groups"][0]["children"][0]["name"]
        err, _ = self.check(d)
        self.assertTrue(any(e.startswith("$.groups[0].children[0].name: missing") for e in err), err)

    def test_backup_last_shape(self):
        d = good()
        del d["backup"]["last"]
        self.assertTrue(any("$.backup.last: missing" in e for e in self.check(d)[0]))
        d["backup"]["last"] = {"at": "2026-12-23", "ok": "yes"}
        self.assertIn("$.backup.last.ok: expected bool, got str", self.check(d)[0])

    def test_warnings_do_not_fail(self):
        d = good()
        d["groups"][0]["category"] = "music"
        d["totals"]["kb"] = 1
        d["services"][0]["kind"] = "robot"
        err, warn = self.check(d)
        self.assertEqual(err, [])
        self.assertEqual(len(warn), 3, warn)

    def test_cli_exit_codes(self):
        with tempfile.TemporaryDirectory() as t:
            ok, bad, broken = (os.path.join(t, n) for n in ("ok.json", "bad.json", "broken.json"))
            write(ok, json.dumps(good()))
            write(bad, json.dumps({**good(), "groups": []}))
            write(broken, "{not json")
            run = lambda p: subprocess.run([sys.executable, os.path.join(SCRIPTS, "validate_machine.py"), p],
                                           capture_output=True, text=True).returncode
            self.assertEqual((run(ok), run(bad), run(broken)), (0, 1, 1))


class Bucket(unittest.TestCase):
    def test_rounding(self):
        cases = {0: "0 MB", 1: "~1 MB", 300: "~1 MB", 5 * 1024: "~5 MB", 123 * 1024: "~120 MB",
                 int(1.5 * 1024 ** 2): "~1.5 GB", 25 * 1024 ** 2: "~25 GB"}
        for kb, want in cases.items():
            self.assertEqual(export_tree.bucket(kb), want, kb)


class Category(unittest.TestCase):
    def test_guess_and_override(self):
        self.assertEqual(export_tree.category("My_Github", {}), "code")
        self.assertEqual(export_tree.category("Study_MSc", {}), "study")
        self.assertEqual(export_tree.category("Misc", {}), "other")
        self.assertEqual(export_tree.category("Misc", {"Misc": "archive"}), "archive")


class Export(unittest.TestCase):
    """Run the exporter on a small fake tree, as a user would."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        r = cls.root = os.path.join(cls.tmp.name, "tree")
        for d in ("Research/Papers", "Github/app/.git", "Github/tool/env", "Personal/photos", "Empty"):
            os.makedirs(os.path.join(r, d))
        write(os.path.join(r, "Github/tool/env/pyvenv.cfg"), "")
        with open(os.path.join(r, "Research/Papers/a.bin"), "wb") as fh:
            fh.write(b"x" * 300_000)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def export(self, *args):
        out = os.path.join(self.tmp.name, "out.json")
        if os.path.exists(out):
            os.remove(out)
        p = subprocess.run([sys.executable, os.path.join(SCRIPTS, "export_tree.py"), self.root, "--out", out,
                            "--owner", "T", *args], capture_output=True, text=True)
        data = load(out) if os.path.exists(out) else None
        return p, data

    def test_walk_sizes(self):
        s = export_tree.walk_sizes(self.root)
        self.assertEqual(s[os.path.join("Research", "Papers")], 293)  # 300 000 B rounded up to KiB
        self.assertEqual(s["Research"], 293)
        self.assertEqual(s["Empty"], 0)

    def test_walk_paths_use_slash(self):
        self.assertEqual(sorted(export_tree.walk(self.root)), [("git", "Github/app"), ("venv", "Github/tool/env")])

    def test_default_export_is_anonymised_and_valid(self):
        p, d = self.export("--no-du")
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertTrue(d["anonymised"])
        self.assertEqual(validate(d)[0], [])
        self.assertTrue(all(c["name"] is None and c["repo_names"] == [] for g in d["groups"] for c in g["children"]))
        self.assertNotIn(self.tmp.name, json.dumps(d))  # no absolute paths
        self.assertEqual(d["totals"]["repos"], 1)
        self.assertEqual(d["totals"]["venvs"], 1)
        g = {x["id"]: x for x in d["groups"]}
        self.assertEqual(g["Github"]["category"], "code")
        self.assertTrue(g["Github"]["locked"])  # a venv lives inside
        self.assertEqual(g["Research"]["size"], "~1 MB")

    def test_show_names_and_hide(self):
        p, d = self.export("--no-du", "--show-names", "--hide", "Personal")
        self.assertEqual(p.returncode, 0, p.stderr)
        g = {x["id"]: x for x in d["groups"]}
        self.assertFalse(d["anonymised"])
        kids = {c["name"]: c for c in g["Github"]["children"]}
        self.assertEqual(sorted(kids), ["app", "tool"])
        self.assertEqual((kids["app"]["repos"], kids["app"]["repo_names"]), (1, ["app"]))  # #11 on Windows
        self.assertTrue(kids["tool"]["venv"])
        self.assertEqual((g["Github"]["repos"], g["Github"]["venvs"]), (1, 1))
        self.assertEqual(g["Personal"]["children"], [])
        self.assertTrue(g["Personal"]["hidden_children"])

    def test_dry_run_writes_nothing(self):
        p, d = self.export("--no-du", "--dry-run")
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertIsNone(d)
        self.assertIn("dry run: would write", p.stdout)

    def test_empty_owner_writes_nothing(self):
        p, d = self.export("--no-du", "--owner", "")
        self.assertEqual(p.returncode, 1)
        self.assertIsNone(d)
        self.assertIn("not written", p.stderr)


if __name__ == "__main__":
    unittest.main()
