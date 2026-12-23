#!/usr/bin/env python3
"""Scan a folder tree and write machine.json for the Mac Tower 3D view (template/).

    python3 scripts/export_tree.py ~/Documents --out template/machine.json --owner ANHVU
    python3 scripts/export_tree.py ~/Projects --show-names --hide Personal --hide Work
    python3 scripts/export_tree.py ~/Documents --dry-run        # print what would be exported, write nothing

Floors: level-1 folders become "groups" (Tầng 2), level-2 folders "blocks" (Tầng 3), git repos and venvs the top floor.
Privacy by default: level-2 folder names are NOT exported (blocks are unnamed) unless --show-names; --hide drops a
group's children entirely; file names and absolute paths are never exported; sizes are rounded.
The result is checked with validate_machine.py before it is written; on an error nothing is written (exit 1).
Standard library only (sizes come from du, or a Python walk where du is missing). Read-only on the scanned tree.
"""
import argparse
import datetime
import json
import os
import shutil
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from validate_machine import validate  # noqa: E402

GUESS = {  # folder-name keyword -> category (first match wins); override with --category NAME=cat
    "research": "research", "paper": "research", "study": "study", "course": "study", "msc": "study", "school": "study",
    "work": "work", "job": "work", "github": "code", "code": "code", "dev": "code", "app": "code", "src": "code",
    "side": "side", "project": "side", "freelance": "side", "personal": "personal", "photo": "personal",
    "about": "personal", "archive": "archive", "old": "archive", "inbox": "inbox", "download": "inbox",
}
SKIP = {"node_modules", ".git", "__pycache__", ".venv", "venv", "Library", ".cache"}


def du(root):
    """{relative path: KiB} for depth 1 and 2, one du pass; a Python walk where there is no du (e.g. Windows)."""
    if not shutil.which("du"):
        return walk_sizes(root)
    out = subprocess.run(["du", "-k", "-d", "2", root], capture_output=True, text=True).stdout
    res = {}
    for line in out.splitlines():
        kb, path = line.split("\t", 1)
        rel = os.path.relpath(path, root)
        if rel != ".":
            res[rel] = int(kb)
    return res


def walk_sizes(root):
    """Same shape as du(): {relative path: KiB} for depth 1 and 2, from file sizes (symlinks not followed).

    Apparent size rather than disk blocks, so numbers can differ a little from du; the tower only shows rounded sizes.
    """
    total = {}
    for d, dirs, files in os.walk(root, onerror=lambda e: None):
        rel = os.path.relpath(d, root)
        parts = [] if rel == "." else rel.split(os.sep)
        size = 0
        for f in files:
            try:
                size += os.lstat(os.path.join(d, f)).st_size
            except OSError:
                continue
        for depth in (1, 2):
            if len(parts) >= depth:
                key = os.path.join(*parts[:depth])
                total[key] = total.get(key, 0) + size
                if len(parts) == depth:
                    total.setdefault(key, 0)
    return {k: -(-v // 1024) for k, v in total.items()}


def walk(root, depth=4):
    """Yield ("git"|"venv", relative path with "/" on every OS) up to `depth` levels down."""
    base = root.rstrip(os.sep).count(os.sep)
    for d, dirs, files in os.walk(root):
        rel = os.path.relpath(d, root).replace(os.sep, "/")  # callers split and match on "/" (Windows uses "\\")
        if ".git" in dirs or ".git" in files:
            yield "git", rel
        if "pyvenv.cfg" in files:
            yield "venv", rel
            dirs[:] = []
            continue
        if d.count(os.sep) - base >= depth:
            dirs[:] = []
        dirs[:] = [x for x in dirs if x not in SKIP and not x.startswith(".")]


def remote_of(path):
    """origin URL of a repo, or "" (also when git is not installed: the repo is still shown, without a GitHub pin)."""
    try:
        r = subprocess.run(["git", "-C", path, "remote", "get-url", "origin"], capture_output=True, text=True)
    except OSError:
        return ""
    return r.stdout.strip() if r.returncode == 0 else ""


def bucket(kb):
    if kb == 0:
        return "0 MB"
    gb = kb / 1024 / 1024
    if gb >= 1:
        return f"~{round(gb):d} GB" if gb >= 10 else f"~{gb:.1f} GB"
    mb = kb / 1024
    return f"~{max(1, round(mb, -1 if mb >= 100 else 0)):.0f} MB"


def category(name, overrides):
    if name in overrides:
        return overrides[name]
    low = name.lower()
    return next((c for k, c in GUESS.items() if k in low), "other")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("root", nargs="?", default=os.path.expanduser("~/Documents"))
    ap.add_argument("--out", default="machine.json")
    ap.add_argument("--owner", default="OWNER", help="name on the lobby sign and the top-floor office")
    ap.add_argument("--show-names", action="store_true", help="export level-2 folder names (keep the file local)")
    ap.add_argument("--hide", action="append", default=[], help="group whose children are dropped entirely")
    ap.add_argument("--no-backup", action="append", default=[], help="group shown as not backed up")
    ap.add_argument("--backup-remote", default="Cloud")
    ap.add_argument("--category", action="append", default=[], metavar="NAME=CAT")
    ap.add_argument("--no-du", action="store_true",
                    help="size folders with a Python walk instead of du (automatic when du is missing, e.g. Windows)")
    ap.add_argument("--dry-run", action="store_true", help="print a per-group summary and checks; write nothing")
    a = ap.parse_args()
    root = os.path.abspath(os.path.expanduser(a.root))
    overrides = dict(x.split("=", 1) for x in a.category)

    sz = walk_sizes(root) if a.no_du else du(root)
    found = list(walk(root))
    repos = [p for k, p in found if k == "git"]
    venvs = [p for k, p in found if k == "venv"]

    groups = []
    for g in sorted(os.listdir(root)):
        gp = os.path.join(root, g)
        if g.startswith(".") or not os.path.isdir(gp) or os.path.islink(gp):
            continue
        children = []
        if g not in a.hide:
            for c in sorted(os.listdir(gp)):
                cp, rel = os.path.join(gp, c), f"{g}/{c}"
                if c.startswith(".") or not os.path.isdir(cp) or os.path.islink(cp):
                    continue
                inside = [r for r in repos if r == rel or r.startswith(rel + "/")]
                children.append({
                    "name": c if a.show_names else None,
                    "kb": sz.get(rel, 0), "size": bucket(sz.get(rel, 0)),
                    "repos": len(inside),
                    "repo_names": [os.path.basename(r) for r in inside] if a.show_names else [],
                    "github": any("github.com" in remote_of(os.path.join(root, r)) for r in inside),
                    "venv": any(v.startswith(rel + "/") for v in venvs),
                })
            if not a.show_names:
                children.sort(key=lambda x: -x["kb"])
        gv = sum(1 for v in venvs if v.split("/")[0] == g)
        groups.append({
            "id": g, "name": g, "category": category(g, overrides),
            "kb": sz.get(g, 0), "size": bucket(sz.get(g, 0)),
            "backup": g not in a.no_backup, "locked": gv > 0, "launchd": False,
            "children": children, "hidden_children": g in a.hide,
            "repos": sum(1 for r in repos if r.split("/")[0] == g), "venvs": gv,
        })

    data = {
        "generated": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
        "anonymised": not a.show_names,
        "tower": {"owner": a.owner, "root": a.root if a.root.startswith("~") else os.path.basename(root)},
        "guide": {"name": "00_Machine_Guide", "files": ["README.md", "AGENTS.md", "INVENTORY.md"]},
        "services": [],
        "backup": {"remote": a.backup_remote, "schedule": "—", "excluded": sorted(a.no_backup), "last": None},
        "groups": groups,
        "totals": {"repos": len(repos), "venvs": len(venvs), "kb": sum(g["kb"] for g in groups)},
    }
    err, warn = validate(data)
    blocks = sum(len(g["children"]) for g in groups)
    if a.dry_run:
        summary(data, root, a)
    for m in warn:
        print("warning:", m, file=sys.stderr)
    for m in err:
        print("error:", m, file=sys.stderr)
    if err:
        print(f"not written: {len(err)} error(s)", file=sys.stderr)
        sys.exit(1)
    if a.dry_run:
        print(f"dry run: would write {a.out}: {len(groups)} groups, {blocks} blocks, {len(repos)} repos, "
              f"{len(venvs)} venvs, names={'shown' if a.show_names else 'hidden'}")
        return
    with open(a.out, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=1)
    print(f"wrote {a.out}: {len(groups)} groups, {blocks} blocks, "
          f"{len(repos)} repos, {len(venvs)} venvs, names={'shown' if a.show_names else 'hidden'}")


def summary(data, root, a):
    """Per-group table for --dry-run: what each floor will show, largest first."""
    print(f"scan of {root}  ({bucket(data['totals']['kb'])}, generated {data['generated']})")
    print(f"{'group':<24} {'category':<9} {'size':>9} {'blocks':>6} {'repos':>5} {'venvs':>5}  backup")
    for g in sorted(data["groups"], key=lambda g: -g["kb"]):
        name = g["name"] if len(g["name"]) <= 24 else g["name"][:23] + "…"
        blocks = "hidden" if g["hidden_children"] else str(len(g["children"]))
        print(f"{name:<24} {g['category']:<9} {g['size']:>9} {blocks:>6} {g['repos']:>5} {g['venvs']:>5}  "
              f"{'yes' if g['backup'] else 'no'}")
    named = sum(1 for g in data["groups"] for c in g["children"] if c["name"])
    print(f"privacy: level-2 names {'EXPORTED (' + str(named) + ')' if a.show_names else 'hidden'}; "
          f"hidden groups: {', '.join(a.hide) or 'none'}; file names and absolute paths: never")

if __name__ == "__main__":
    main()
