---
name: mac-tower
description: Turn a folder tree (e.g. ~/Documents) into an interactive three.js 3D office tower — floors for guide, services, groups, sub-folders and repos/venvs, animated agent "staff", night city, supercar basement. Use when the user wants a 3D map / visualisation of their machine, disk, folders or repos, or wants to extend or restyle the Mac Tower scene.
---

# Mac Tower

A single-page three.js (0.160, importmap, no build step) scene that renders a folder tree as a glass high-rise.
Closed it stands in a night city; Space opens it and the storeys lift apart; 0–4 / B fly to a floor.

## Workflow

1. **Data** – `python3 scripts/export_tree.py <root> --out template/machine.json --owner <NAME>`.
   Defaults are privacy-safe: level-2 names hidden, no file names, no absolute paths, rounded sizes.
   `--show-names` exports names (keep that file local), `--hide <group>` drops a group's children,
   `--category NAME=cat` fixes colours. Without a scan, `python3 scripts/make_demo.py` writes fake data.
   Schema: [references/data-schema.md](references/data-schema.md).
2. **Serve** – `cd template && python3 -m http.server 8765 --bind 127.0.0.1`, open http://127.0.0.1:8765/.
   Optional music: drop `template/media/bgm.m4a` (git-ignored, never publish someone's song).
3. **Personalise** – the `tower` block in machine.json: `owner`, `ownerTitle`, `root`, `guide`, `car`, `backupRemote`.
4. **Extend / restyle** – read [references/design.md](references/design.md) first (floor map, palette, how people,
   decor, garage and screens are built), then [references/performance.md](references/performance.md) before
   adding many meshes.
5. **Verify visually** – never claim a scene change works without a screenshot; see
   [references/testing.md](references/testing.md) (`?debug` exposes `window.__tower`).

## Rules

- Decor is never pickable; only data meshes carry `userData.info`. Agents carry `userData.agent` and must stay out
  of `floorItems` (they broke the lift once).
- Every decor material is `transparent: true` so floor-focus dimming works.
- Rotate people by yaw only (`rotation.set(0, yaw, 0)`), never `lookAt` in world space.
- Anything added after `freezeStatic()` runs, or flagged `userData.dyn`, stays unmerged — flag moving parts.
- Garage (B1) objects live on camera layer 1; re-enable layer 1 on anything merged there.
- UI text is Vietnamese; keep new labels consistent.
