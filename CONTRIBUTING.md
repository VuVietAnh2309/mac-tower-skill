# Contributing

1. `cd skills/mac-tower && python3 scripts/make_demo.py && cd template && python3 -m http.server 8765 --bind 127.0.0.1`
2. Read [SKILL.md](skills/mac-tower/SKILL.md) rules and [references/design.md](skills/mac-tower/references/design.md) before changing the scene.
3. Keep the closed view around 1.7k draw calls ([references/performance.md](skills/mac-tower/references/performance.md)).
4. Open a PR with a before/after screenshot of every view you touched and no console errors.

Changed `export_tree.py`, `make_demo.py` or the schema? Run `python3 skills/mac-tower/scripts/validate_machine.py
skills/mac-tower/template/machine.json` and `python3 -m unittest discover -s tests` — CI runs the same checks.

Never commit real scans made with `--show-names`, personal music, or any private folder data.
