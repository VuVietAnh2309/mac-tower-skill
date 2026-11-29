# Testing

Load with `?debug` → `window.__tower = { camera, controls, setMode, agents, peds, floors, bgm, commuter, renderer, scene }`.

Headless (Playwright / patchright):
- Wait ~5 s after load for fonts + first frames; keys: Space open, 0–4 floors, B garage, Esc back.
- `controls.dispatchEvent({ type: "start" })` cancels a camera fly before placing the camera manually.
- Collect `pageerror` — an uncaught error mid-module leaves a half-built scene without a visible crash.
- Screenshot every changed view and look at it: overlap, bloom blow-out, objects through floors.
- `python3 -m http.server` has no Range support: audio cannot seek; test the playlist by dispatching `ended`.
