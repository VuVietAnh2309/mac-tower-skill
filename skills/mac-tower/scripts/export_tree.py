#!/usr/bin/env python3
"""Scan a folder tree and write machine.json for the Mac Tower 3D view (template/).

    python3 scripts/export_tree.py ~/Documents --out template/machine.json --owner ANHVU
    python3 scripts/export_tree.py ~/Projects --show-names --hide Personal --hide Work

Floors: level-1 folders become "groups" (Tầng 2), level-2 folders "blocks" (Tầng 3), git repos and venvs the top floor.
Privacy by default: level-2 folder names are NOT exported (blocks are unnamed) unless --show-names; --hide drops a
group's children entirely; file names and absolute paths are never exported; sizes are rounded.
Standard library only. Read-only on the scanned tree.
"""
import argparse
import datetime
import json
import os
import subprocess

GUESS = {  # folder-name keyword -> category (first match wins); override with --category NAME=cat
    "research": "research", "paper": "research", "study": "study", "course": "study", "msc": "study", "school": "study",
    "work": "work", "job": "work", "github": "code", "code": "code", "dev": "code", "app": "code", "src": "code",
    "side": "side", "project": "side", "freelance": "side", "personal": "personal", "photo": "personal",
    "about": "personal", "archive": "archive", "old": "archive", "inbox": "inbox", "download": "inbox",
}
SKIP = {"node_modules", ".git", "__pycache__", ".venv", "venv", "Library", ".cache"}


def du(root):
    """{relative path: KiB} for depth 1 and 2, one du pass."""
    out = subprocess.run(["du", "-k", "-d", "2", root], capture_output=True, text=True).stdout
    res = {}
    for line in out.splitlines():
        kb, path = line.split("\t", 1)
        rel = os.path.relpath(path, root)
        if rel != ".":
            res[rel] = int(kb)
    return res


def walk(root, depth=4):
    """Yield ("git"|"venv", relative path) up to `depth` levels down."""
    base = root.rstrip(os.sep).count(os.sep)
    for d, dirs, files in os.walk(root):
        rel = os.path.relpath(d, root)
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
    r = subprocess.run(["git", "-C", path, "remote", "get-url", "origin"], capture_output=True, text=True)
    return r.stdout.strip() if r.returncode == 0 else ""


def bucket(kb):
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
    a = ap.parse_args()
    root = os.path.abspath(os.path.expanduser(a.root))
    overrides = dict(x.split("=", 1) for x in a.category)

    sz = du(root)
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
    with open(a.out, "w") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=1)
    print(f"wrote {a.out}: {len(groups)} groups, {sum(len(g['children']) for g in groups)} blocks, "
          f"{len(repos)} repos, {len(venvs)} venvs, names={'shown' if a.show_names else 'hidden'}")


if __name__ == "__main__":
    main()
