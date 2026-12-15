#!/usr/bin/env python3
"""Write made-up folder data (default: ../template/machine.json, or the path given) so the tower runs without a scan."""
import json, os, random, sys
random.seed(7)
B = lambda kb: f"~{kb/1048576:.1f} GB" if kb >= 1048576 else f"~{max(1, round(kb/1024))} MB"
SPEC = [  # id, category, backup, children
    ("00_Inbox", "inbox", True, []),
    ("Research", "research", True, ["Papers", "datasets", "figures", "baselines", "notes"]),
    ("Study", "study", True, ["Course_ML", "Course_CV", "Thesis"]),
    ("Github", "code", False, ["tower-demo", "dotfiles", "api-starter", "data-tools", "blog"]),
    ("Apps", "code", True, ["mobile-app", "dashboard"]),
    ("Side_projects", "side", True, ["Studio", "Client_A", "Hackathon"]),
    ("Work", "work", False, []),
    ("Personal", "personal", True, []),
    ("_Archive", "archive", True, []),
]
groups, R, V = [], 0, 0
for gid, cat, bk, kids in SPEC:
    ch = []
    for k in kids:
        kb = random.randint(2, 900) * 1024 * random.choice([1, 1, 3])
        r = random.choice([0, 1, 1, 2]) if cat in ("code", "research", "side") else 0
        v = random.random() < 0.25
        ch.append({"name": k, "kb": kb, "size": B(kb), "repos": r, "repo_names": [k] if (r and cat == "code") else [],
                   "github": r > 0, "venv": v})
    kb = sum(c["kb"] for c in ch) or random.randint(20, 400) * 1024
    rr, vv = sum(c["repos"] for c in ch), sum(c["venv"] for c in ch)
    R += rr; V += vv
    groups.append({"id": gid, "name": gid, "category": cat, "kb": kb, "size": B(kb), "backup": bk, "locked": vv > 0,
                   "launchd": gid == "Apps", "children": ch, "hidden_children": not ch and gid in ("Work", "Personal", "_Archive"),
                   "repos": rr, "venvs": vv})
data = {
    "generated": "demo", "anonymised": False,
    "tower": {"owner": "ANHVU", "ownerTitle": "Chief Architect", "root": "~/Documents", "car": "Mac One"},
    "guide": {"name": "00_Machine_Guide", "files": ["README.md", "AGENTS.md", "INVENTORY.md", "scripts/", "logs/"]},
    "services": [{"name": "apps.server", "kind": "agent", "target": "Apps"},
                 {"name": "backup-cloud", "kind": "agent", "target": "00_Machine_Guide"},
                 {"name": "postgresql", "kind": "db", "target": None}],
    "backup": {"remote": "Google Drive", "schedule": "Chủ nhật 21:00", "excluded": ["Github", "Work"],
               "last": {"at": "2026-11-28 21:30", "ok": True}},
    "groups": groups,
    "totals": {"repos": R, "venvs": V, "kb": sum(g["kb"] for g in groups)},
}
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", "template", "machine.json")
with open(out, "w", encoding="utf-8") as fh:
    json.dump(data, fh, ensure_ascii=False, indent=1)
print("wrote", os.path.normpath(out), len(groups), "groups")
