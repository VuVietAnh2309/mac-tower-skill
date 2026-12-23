<h1 align="center">🏙️ Mac Tower</h1>

<p align="center"><b>Your folders as a 3D glass office tower.</b><br>
A Claude Code skill + a no-build three.js template that turns a folder tree (e.g. <code>~/Documents</code>) into an
interactive night-city high-rise. Every floor is a layer of your disk, and AI-agent "staff" work inside it.</p>

<p align="center">
  <img src="https://img.shields.io/badge/three.js-0.160-black?logo=threedotjs" alt="three.js">
  <img src="https://img.shields.io/badge/build-none-brightgreen" alt="no build">
  <img src="https://img.shields.io/badge/Claude%20Code-skill-d97757" alt="Claude Code skill">
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT">
</p>

<p align="center"><img src="assets/tower.png" alt="Mac Tower at dusk with demo data: glass floors with LED fins, rooftop MAC TOWER sign and searchlights, GitHub and Google Drive beacons, patrol helicopter, monorail, plaza fountain and food trucks, overview panel" width="100%"></p>

## Quick start

**As a Claude Code plugin** (recommended):

```
/plugin marketplace add VuVietAnh2309/mac-tower-skill
/plugin install mac-tower@mac-tower
```

Then ask Claude: *"build me a 3D tower of my Documents folder"*.

**Or run it by hand:**

```bash
git clone https://github.com/VuVietAnh2309/mac-tower-skill && cd mac-tower-skill/skills/mac-tower
python3 scripts/make_demo.py                                   # fake data — or scan your own folder:
python3 scripts/export_tree.py ~/Documents --dry-run           # preview what would be exported, write nothing
python3 scripts/export_tree.py ~/Documents --out template/machine.json --owner YOURNAME
cd template && python3 -m http.server 8765 --bind 127.0.0.1    # open http://127.0.0.1:8765/
```

<details>
<summary><b>On Windows</b> (PowerShell)</summary>

<br>

Same scripts, no `du` or `git` needed: folder sizes come from a Python walk and repos without `git` show no GitHub pin.

```powershell
git clone https://github.com/VuVietAnh2309/mac-tower-skill; cd mac-tower-skill\skills\mac-tower
python scripts\make_demo.py                                    # fake data, or scan your own folder:
python scripts\export_tree.py "$HOME\Documents" --dry-run
python scripts\export_tree.py "$HOME\Documents" --out template\machine.json --owner YOURNAME
cd template; python -m http.server 8765 --bind 127.0.0.1     # open http://127.0.0.1:8765/
```

Use `py` instead of `python` if that is how Python is installed. Sizes are file sizes rather than disk blocks, so they
can differ a little from macOS / Linux; the tower only shows rounded sizes. CI runs the export on `windows-latest`.
</details>

Click the tower (or press **Space**) to open it — the facade fades and the storeys lift apart.

<details>
<summary><b>🏢 What's on each floor</b></summary>

<br>

| Floor | Shows | Fit-out |
|---|---|---|
| **Roof** | backup health | crown ring + light beam: 🟢 ok · 🟠 stale · 🔴 failed; infinity pool with floats, SKY BAR with a robot bartender, DJ booth with stage lights |
| **4** | git repos & venvs | security floor — laser perimeter, CCTV, key vault, the owner's command office with trophy cabinet, mini bar and motorised curtains |
| **3** | sub-folders | mind-map whiteboard of your folders, brainstorm tables, filing cabinets |
| **2** | top-level folders | bench desks, a live kanban fed by the agents' tasks, coffee corner |
| **1** | background services | server racks with blinking LEDs, NOC video wall, meeting room |
| **S** | machine guide | lobby with a robot receptionist that waves hello, robot vacuum, brand screen, café, live info wall |
| **B1** | — | supercar vault: turntables, EV chargers with live screens, a service lift with a mechanic, a car that drives in and out on its own |

Block size = folder size, colour = category, white pin = repo on GitHub, red cap = venv, 🔒 = don't move.
</details>

<details>
<summary><b>✨ Features</b></summary>

<br>

- Day / dusk / night sky, rain, snow, a rainbow when rain clears, shooting stars, bloom, reflections, auto-rotate
- A glass panoramic lift with a passenger running up the front facade
- Skyline life: LED facade fins with a rising colour wave, a patrol helicopter that lands on a helipad next door, an elevated monorail with a station, fireworks after dark (<kbd>P</kbd>)
- Guided tour (<kbd>T</kbd>): the camera flies through the plaza, the SKY BAR, every floor, the vault and the skyline, with a caption at each stop
- Plaza: a musical fountain with four choreographed patterns, food trucks with a bistro corner under string lights, a turning gold sculpture
- Animated agents with roles per floor (backup, audit, tidy, index, git…) and seated colleagues typing
- Search any folder with <kbd>⌘K</kbd>, lift bar to jump floors, inspector panel with sizes and backup status
- Backup / GitHub link lines between floors and the beacons on the roof
- Optional background music (your own file, never committed)
- Mobile layout with a bottom sheet
- ~1.7k draw calls closed view, 60 fps — merged people, frozen static decor, layered basement
- Eco mode (<kbd>L</kbd>, automatic on battery): about 30× fewer GPU render passes per second, 20 fps when idle
</details>

<details>
<summary><b>⌨️ Keyboard</b></summary>

<br>

| Key | Action | Key | Action |
|---|---|---|---|
| <kbd>Space</kbd> | open / close the tower | <kbd>N</kbd> | day ↔ night |
| <kbd>0</kbd>–<kbd>4</kbd> | fly to a floor | <kbd>W</kbd> | weather |
| <kbd>B</kbd> | basement B1 | <kbd>A</kbd> | agents on / off |
| <kbd>Esc</kbd> | step back | <kbd>M</kbd> | music |
| <kbd>⌘K</kbd> | search | <kbd>I</kbd> | hide the panel |
| <kbd>T</kbd> | guided tour (<kbd>←</kbd> <kbd>→</kbd> step) | <kbd>P</kbd> | fireworks |
| <kbd>F</kbd> | fullscreen | <kbd>H</kbd> | home view |
| <kbd>L</kbd> | eco mode — 1× pixels, no bloom, ≤ 30 fps (on by itself on battery) | | |

URL options: `?sky=day|night`, `?weather=rain`, `?backup=ok|stale|failed`, `?eco` (start in eco mode), `?debug` (exposes `window.__tower`).
</details>

<details>
<summary><b>🔒 Privacy</b></summary>

<br>

`export_tree.py` is safe by default:

- sub-folder names are **not** exported (blocks are unnamed) — `--show-names` adds them, keep that file local
- file names and absolute paths are never exported; sizes are rounded
- `--hide <folder>` drops a folder's contents entirely; `--no-backup <folder>` marks it as not backed up
- `media/` (music) and `machine-full.json` are git-ignored
- `--dry-run` prints a per-group table and the privacy settings and writes nothing
- every export is checked before it is written; `scripts/validate_machine.py machine.json` checks a hand-edited file
  (it also refuses an anonymised file that still carries folder names)
</details>

<details>
<summary><b>🎨 Personalise</b></summary>

<br>

Add a `tower` block to `machine.json` (the exporter writes `owner` and `root` for you):

```json
"tower": { "owner": "ANHVU", "ownerTitle": "Chief Architect", "root": "~/Documents",
           "guide": "00_Machine_Guide", "car": "Mac One", "backupRemote": "Google Drive" }
```

The owner's name goes on the lobby sign, the floor-4 office nameplate and the agent sitting at its desk.
Full schema: [data-schema.md](skills/mac-tower/references/data-schema.md).
</details>

<details>
<summary><b>🤖 Use it as a Claude Code skill</b></summary>

<br>

Install through the plugin marketplace (above), or copy just the skill folder:

```bash
git clone https://github.com/VuVietAnh2309/mac-tower-skill /tmp/mac-tower
cp -R /tmp/mac-tower/skills/mac-tower ~/.claude/skills/
```

Ask Claude things like *"build me a 3D tower of my Documents folder"* or *"add a rooftop helipad to the Mac Tower"*.
[SKILL.md](skills/mac-tower/SKILL.md) holds the workflow and rules; [references/](skills/mac-tower/references/) cover the
[data schema](skills/mac-tower/references/data-schema.md), [design language](skills/mac-tower/references/design.md),
[performance budget](skills/mac-tower/references/performance.md) and [visual testing](skills/mac-tower/references/testing.md).
</details>

<details>
<summary><b>📁 Repo layout</b></summary>

<br>

```
.claude-plugin/              plugin.json + marketplace.json (installable with /plugin)
skills/mac-tower/
  SKILL.md                   skill entry point for Claude Code
  references/                schema, design, performance, testing notes
  scripts/export_tree.py     scan a folder → machine.json (stdlib only)
  scripts/validate_machine.py  check a machine.json before the page loads it
  scripts/make_demo.py       fake data for a quick look
  template/                  index.html + main.js (three.js via CDN importmap) + machine.json
assets/                      README images
```
</details>

<details>
<summary><b>🩺 Troubleshooting</b></summary>

<br>

| Symptom | Cause and fix |
|---|---|
| Stuck on *Đang dựng tòa nhà…* after opening `index.html` by double-click | Browsers block ES modules on `file://`. Serve the folder: `python3 -m http.server 8765 --bind 127.0.0.1`, open http://127.0.0.1:8765/. The loader says so too. |
| *Không đọc được machine.json* on the loader | The file is missing or not valid JSON. Run `scripts/make_demo.py` or `scripts/export_tree.py`, then `scripts/validate_machine.py machine.json`. |
| `export_tree.py` prints `not written: N error(s)` | The scan would produce a file the page cannot draw (empty `--owner`, a folder with no sub-folders, …). Fix what the `error:` lines say; `--dry-run` shows the table without writing. |
| Console shows `404 media/bgm.m4a` | Harmless — background music is optional. Drop your own `media/bgm.m4a` next to `index.html` or ignore it. |
| Laptop fan spins up, low frame rate | Press <kbd>L</kbd> (eco mode: 1× pixels, no bloom, ≤ 30 fps) or open with `?eco`. It turns on by itself on battery in Chrome / Edge. |
| Loader shows *Lỗi khi dựng: … WebGL …* | WebGL is off or blocked. Turn on hardware acceleration in the browser settings and reload. |
| Edited `machine.json` but nothing changed | Data is fetched without cache, but `main.js` may be cached — hard-reload (<kbd>⌘</kbd><kbd>⇧</kbd><kbd>R</kbd>). |
| Scan of a big disk is slow | `export_tree.py` runs one `du` pass over the root (a Python walk where there is no `du`, e.g. Windows). Scan a narrower root (e.g. `~/Documents`, not `~`). |
| Windows: `python3` not found | Use `python` (or `py`) in the commands above; the scripts need no `du` or `git` there. |
</details>

<details>
<summary><b>🗺️ Roadmap</b></summary>

<br>

Ideas, not promises — open an issue if one matters to you.

- [x] Plugin install, guided tour, eco mode (v1.1 – v1.2)
- [x] `--dry-run` and `validate_machine.py`, CI on the data scripts (v1.3)
- [x] Windows: size the folders without `du` (pure-Python walk, `--no-du`; automatic when `du` is missing) (v1.4)
- [ ] Fill `services` and `backup.last` from the system (launchd / systemd timers, last backup log) instead of by hand
- [ ] Share card: one-click PNG of the current view with the overview panel
- [ ] English UI strings next to the Vietnamese ones (`?lang=en`)
</details>

## License

MIT © Vu Viet Anh
