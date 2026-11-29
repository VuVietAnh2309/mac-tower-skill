# Mac Tower 🏙️

**Your folders as a 3D glass office tower.** A Claude Code skill + a no-build three.js template that turns a folder
tree (e.g. `~/Documents`) into an interactive night-city high-rise. Every floor is a layer of your disk, and AI agent
"staff" work inside it.

<!-- screenshot -->
<p align="center"><img src="assets/tower.png" alt="Mac Tower — closed view in the night city" width="100%"></p>

## What's inside the building

| Floor | Shows | Fit-out |
|---|---|---|
| **Roof** | backup health | crown + light beam: green ok · amber stale · red failed |
| **4** | git repos & venvs | security floor, laser perimeter, key vault, owner's command office |
| **3** | sub-folders | mind-map whiteboard, brainstorm tables, filing cabinets |
| **2** | top-level folders | bench desks, live kanban fed by the agents, coffee corner |
| **1** | background services | server racks, NOC video wall |
| **S** | machine guide | lobby, reception, café, live info wall |
| **B1** | — | supercar vault with a car that drives in and out |

Plus: day / night, rain, auto-rotate, search (⌘K), backup / GitHub link lines, optional background music, mobile layout.

## Quick start

```bash
git clone https://github.com/VuVietAnh2309/mac-tower-skill && cd mac-tower-skill
python3 scripts/make_demo.py                       # fake data, or scan your own:
python3 scripts/export_tree.py ~/Documents --out template/machine.json --owner YOURNAME
cd template && python3 -m http.server 8765 --bind 127.0.0.1
# open http://127.0.0.1:8765/
```

Keys: **Space** open/close · **0–4** floors · **B** basement · **Esc** back · **N** day/night · **W** weather ·
**A** agents · **M** music · **I** panel · **⌘K** search.

### Privacy
`export_tree.py` is safe by default: sub-folder names are hidden, file names and absolute paths are never exported,
sizes are rounded. `--show-names` includes names — keep that output local. `--hide <folder>` drops a folder's
contents entirely. Music goes in `template/media/` (git-ignored).

## Use it as a Claude Code skill

```bash
git clone https://github.com/VuVietAnh2309/mac-tower-skill ~/.claude/skills/mac-tower
```

Then ask Claude *"build me a 3D tower of my Documents folder"* or *"add a rooftop helipad to the Mac Tower"*.
[SKILL.md](SKILL.md) holds the workflow; [references/](references/) cover the data schema, design language,
performance budget and visual testing.

## Stack
three.js 0.160 (CDN importmap, no build) · CSS2D labels · UnrealBloom · Python 3 stdlib exporter.

## License
MIT
