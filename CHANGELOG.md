# Changelog

## v1.2.0 — 2026-12-01

- Eco mode (L, toolbar 🍃): pixel ratio 1, bloom passes skipped, shadow map refreshed once a second, frame rate capped
  at 30 fps and 20 fps after 15 s without input (any input wakes it). Turns on by itself when the laptop runs on battery
  (Chrome / Edge battery API) until you choose with L; the choice is remembered. `?eco` starts in eco mode. Measured on
  the demo tower: 900 → 30 render calls per second.
- Guided tour (T): scripted camera route — plaza, SKY BAR, open tower, each floor, B1 vault, skyline — with a caption card, progress bar, ← → to step; any drag or key hands control back
- Fireworks key moved from F to P (F already toggled fullscreen, so one press did both)
- Robots: lobby receptionist with greeting bubble, robot vacuum; rooftop SKY BAR (robot bartender), DJ booth with stage lights, pool floats
- Glass lift on the front facade; snow weather; shooting stars; rainbow after rain
- B1: service lift with a mechanic, EV chargers with live charge screens
- Plaza: musical fountain, food trucks + bistro corner, gold sculpture; helipad next door with a landing cycle
- Owner office: trophy cabinet, mini bar, motorised velvet curtains
- Skyline: LED facade fins, patrol helicopter with searchlight, elevated monorail with station, night fireworks

## v1.1.0 — 2026-11-29

- Installable as a Claude Code plugin: `/plugin marketplace add VuVietAnh2309/mac-tower-skill`
- Skill moved to `skills/mac-tower/`; the skill copies the template into a workspace instead of writing into itself
- `make_demo.py` takes an output path

## v1.0.0 — 2026-11-29

First public release.

- three.js template: five-floor glass tower (lobby, services, groups, sub-folders, repos/venvs), roof crown coloured
  by backup health, supercar basement B1 with a car that drives in and out
- Animated agents and seated colleagues, live screens (kanban, NOC wall, mind-map, system core)
- Day / dusk / night, rain, search, lift bar, inspector panel, mobile layout, optional music
- `scripts/export_tree.py`: privacy-safe folder scanner (names hidden by default)
- `scripts/make_demo.py`: fake demo data
- `SKILL.md` + references (schema, design, performance, testing) for use as a Claude Code skill
