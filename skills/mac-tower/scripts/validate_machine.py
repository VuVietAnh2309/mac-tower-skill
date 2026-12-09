#!/usr/bin/env python3
"""Check a machine.json before the tower loads it.

    python3 scripts/validate_machine.py template/machine.json

Errors are things that break the page (a missing field main.js reads, a wrong type, an empty owner) or leak names from
an anonymised file. Warnings are things that render but look wrong (totals that do not add up, an unknown category).
Exit code 1 if there is any error. export_tree.py runs the same check before it writes. Standard library only.
"""
import json
import sys

CATEGORIES = {"research", "study", "work", "code", "side", "personal", "archive", "inbox", "other"}
GROUP = {"id": str, "name": str, "category": str, "kb": int, "size": str, "backup": bool, "locked": bool,
         "launchd": bool, "children": list, "hidden_children": bool, "repos": int, "venvs": int}
CHILD = {"kb": int, "size": str, "repos": int, "repo_names": list, "github": bool, "venv": bool}


def _type(v, t):
    # bool is an int subclass in Python; a count of True is a bug, not a number
    return isinstance(v, t) and not (t is int and isinstance(v, bool))


def validate(data):
    """Return (errors, warnings), each a list of strings with a JSON-path-like prefix."""
    err, warn = [], []

    def need(obj, key, t, where):
        if not isinstance(obj, dict) or key not in obj:
            err.append(f"{where}.{key}: missing")
            return None
        if not _type(obj[key], t):
            err.append(f"{where}.{key}: expected {t.__name__}, got {type(obj[key]).__name__}")
            return None
        return obj[key]

    if not isinstance(data, dict):
        return ["$: top level must be an object"], []

    need(data, "generated", str, "$")
    anon = need(data, "anonymised", bool, "$")

    tower = data.get("tower", {})
    if not isinstance(tower, dict):
        err.append("$.tower: expected object")
    else:
        for k in ("owner", "ownerTitle", "root", "guide", "car", "backupRemote"):
            if k in tower and not isinstance(tower[k], str):
                err.append(f"$.tower.{k}: expected str")
        if isinstance(tower.get("owner"), str) and not tower["owner"].strip():
            err.append("$.tower.owner: empty (the lobby sign reads its first letter)")

    guide = need(data, "guide", dict, "$")
    if guide is not None:
        files = need(guide, "files", list, "$.guide")
        if files is not None and not all(isinstance(f, str) for f in files):
            err.append("$.guide.files: every entry must be a string")

    services = need(data, "services", list, "$")
    for i, s in enumerate(services or []):
        w = f"$.services[{i}]"
        need(s, "name", str, w)
        if isinstance(s, dict) and s.get("kind") not in ("agent", "db"):
            warn.append(f"{w}.kind: {s.get('kind')!r} is drawn as an agent (expected 'agent' or 'db')")

    backup = need(data, "backup", dict, "$")
    if backup is not None:
        need(backup, "remote", str, "$.backup")
        need(backup, "schedule", str, "$.backup")
        need(backup, "excluded", list, "$.backup")
        if "last" not in backup:
            err.append("$.backup.last: missing (use null when unknown)")
        elif backup["last"] is not None:
            last = backup["last"]
            need(last, "at", str, "$.backup.last")
            need(last, "ok", bool, "$.backup.last")

    groups = need(data, "groups", list, "$")
    if groups is not None and not groups:
        err.append("$.groups: empty (scan a folder that has sub-folders)")
    seen = set()
    for i, g in enumerate(groups or []):
        w = f"$.groups[{i}]"
        if not isinstance(g, dict):
            err.append(f"{w}: expected object")
            continue
        for k, t in GROUP.items():
            need(g, k, t, w)
        gid = g.get("id")
        if gid in seen:
            err.append(f"{w}.id: duplicate {gid!r}")
        seen.add(gid)
        if isinstance(g.get("category"), str) and g["category"] not in CATEGORIES:
            warn.append(f"{w}.category: {g['category']!r} has no colour (add it to PALETTE / CAT_NAME in main.js)")
        if _type(g.get("kb"), int) and g["kb"] < 0:
            err.append(f"{w}.kb: negative")
        for j, c in enumerate(g.get("children") or []):
            cw = f"{w}.children[{j}]"
            if not isinstance(c, dict):
                err.append(f"{cw}: expected object")
                continue
            for k, t in CHILD.items():
                need(c, k, t, cw)
            if "name" not in c:
                err.append(f"{cw}.name: missing (use null for an unnamed block)")
            elif c["name"] is not None and not isinstance(c["name"], str):
                err.append(f"{cw}.name: expected str or null")
            if anon is True and (c.get("name") is not None or c.get("repo_names")):
                err.append(f"{cw}: names present in an anonymised file — re-export without --show-names "
                           f"or set anonymised: false and keep the file local")
        if g.get("hidden_children") is True and g.get("children"):
            warn.append(f"{w}: hidden_children is true but children are listed")

    totals = need(data, "totals", dict, "$")
    if totals is not None and isinstance(groups, list):
        for k in ("repos", "venvs", "kb"):
            need(totals, k, int, "$.totals")
        gs = [g for g in groups if isinstance(g, dict)]
        kb = sum(g["kb"] for g in gs if _type(g.get("kb"), int))
        if _type(totals.get("kb"), int) and totals["kb"] != kb:
            warn.append(f"$.totals.kb: {totals['kb']} but the groups add up to {kb}")
        if kb == 0 and gs:
            err.append("$.groups: every group is 0 KB (the overview panel would divide by zero)")
        for k in ("repos", "venvs"):
            s = sum(g[k] for g in gs if _type(g.get(k), int))
            if _type(totals.get(k), int) and totals[k] < s:
                warn.append(f"$.totals.{k}: {totals[k]} is less than the groups' sum {s}")
    return err, warn


def main(argv):
    if len(argv) != 2:
        print(__doc__.strip().splitlines()[0])
        print("usage: validate_machine.py <machine.json>")
        return 2
    try:
        with open(argv[1], encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, json.JSONDecodeError) as e:
        print(f"error: {argv[1]}: {e}")
        return 1
    err, warn = validate(data)
    for m in err:
        print("error:", m)
    for m in warn:
        print("warning:", m)
    print(f"{argv[1]}: {len(err)} error(s), {len(warn)} warning(s)")
    return 1 if err else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
