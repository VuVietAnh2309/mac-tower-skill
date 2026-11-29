# Design notes

## Floors (bottom → top)
| Floor | Data | Fit-out |
|---|---|---|
| B1 | — | Supercar vault: 2 parking rows (A01–A08, B01–B08), 3 turntables, ramp, a resident car that drives in/out (`commuter`) |
| Sảnh (S) | `guide` | Hotel lobby: curved reception, brand screen (`MAC TOWER` / owner), lounge, café, bookshelves, live info wall |
| Tầng 1 | `services` | Server room + NOC: racks with blinking LEDs, cold aisle, cable trays, 3-tile video wall, meeting room |
| Tầng 2 | `groups` | One block per group; bench desks, live kanban fed by agent tasks, coffee corner |
| Tầng 3 | `children` | One block per sub-folder; mind-map whiteboard of groups, brainstorm tables, filing cabinets |
| Tầng 4 | repos / venvs | Security floor: laser perimeter, scan wave, CCTV, key vault, owner's command office |
| Roof | `backup.last` | Crown ring + beam coloured ok / stale / failed / unknown |

Modes: `closed → open → floor → garage`. Esc steps back. URL: `?sky=day|night`, `?weather=clear|mist|rain|snow`,
`?backup=ok|stale|failed|unknown`, `?full`, `?debug`.

## Skyline
`updateExtras(t, dt)`: per-storey LED fins (in each facade group, `userData.dyn`), helicopter orbit + searchlight aimed
just inside its orbit, monorail loop north-west of the tower (station dwell 4 s), pooled fireworks (900 points) behind the tower.

## Look
- Night palette, bloom (UnrealBloomPass) — keep emissive surfaces dim or tint them (a white whiteboard blooms).
- `RoomEnvironment` + PMREM for reflections; cars use `MeshPhysicalMaterial` clearcoat.
- Live screens are `CanvasTexture`s redrawn once a second through `officeFx.screens` (`screen(parent, w, h, cw, ch, draw, x, y, z)`).
- Floating labels are CSS2D (`cssLabel`); ground text via `groundText`.

## People
`makeWalker(hex, { agent })` builds a merged low-poly person (legs / body / head / arms + glow parts) with vertex
colours; `ROLES` assigns agents to floors with a verb shown in their card. Seated colleagues reuse the walker with a
typing pose. Walk cycle: arm swing + rig bob; work pose: face the desk by yaw.

## Cars
`makeSupercar({ paint, finish, wing, roofK, L, W, caliper, rim, glow })`: extruded side profile with per-vertex width
shaping, canopy, wheels in `car.userData.wheels`. Model names are fictional — keep them that way (no real brands).
