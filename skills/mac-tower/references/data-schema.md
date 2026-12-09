# machine.json

```jsonc
{
  "generated": "2026-11-29 14:34",          // shown in the header
  "anonymised": true,                       // false shows the "đầy đủ" badge and full paths
  "tower": { "owner": "ANHVU", "ownerTitle": "Chief Architect", "root": "~/Documents",
             "guide": "00_Machine_Guide", "car": "Mac One", "backupRemote": "Cloud" },   // all optional
  "guide":   { "name": "00_Machine_Guide", "files": ["README.md", "AGENTS.md"] },        // Sảnh (lobby)
  "services": [ { "name": "apps.server", "kind": "agent|db", "target": "Apps|null" } ],  // Tầng 1
  "backup":  { "remote": "Google Drive", "schedule": "Chủ nhật 21:00", "excluded": ["Github"],
               "last": { "at": "YYYY-MM-DD HH:MM", "ok": true } | null },  // crown colour; ?backup= overrides
  "groups": [                                                             // Tầng 2, one block per group
    { "id": "Research", "name": "Research", "category": "research", "kb": 6116784, "size": "~5.8 GB",
      "backup": true, "locked": false, "launchd": false, "hidden_children": false,
      "repos": 8, "venvs": 2,
      "children": [                                                       // Tầng 3 blocks, Tầng 4 repo/venv pins
        { "name": "Papers" | null, "kb": 335732, "size": "~330 MB", "repos": 1,
          "repo_names": ["..."], "github": true, "venv": false } ] }
  ],
  "totals": { "repos": 33, "venvs": 7, "kb": 19436876 }
}
```

Categories (colour + label): `research study work code side personal archive inbox other`
— edit `PALETTE` / `CAT_NAME` at the top of `template/main.js` to add more.

Check a file with `python3 scripts/validate_machine.py <machine.json>` (exit 1 on an error). Errors: a field main.js
reads is missing or has the wrong type, `tower.owner` is empty, `groups` is empty or all 0 KB, or `anonymised: true`
while a block still has a `name` / `repo_names`. Warnings: totals that do not match the groups, an unknown category,
a service `kind` other than `agent` / `db`.

`name: null` renders an unnamed block (privacy). `hidden_children: true` renders the group with no blocks.
