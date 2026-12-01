# Performance

Budget: ~1.7k draw calls closed view, 60 fps on an M-series Mac.

- **Merge people**: each walker is ~8 meshes (vertex colours + `onBeforeCompile` patch so emissive follows `vColor`).
- **Layers**: garage on layer 1, hidden outside; in garage mode the camera sees only layer 1.
- **freezeStatic(group)** merges static decor sharing a material signature. It skips pickables, `userData.dyn`,
  textured / envMapped / vertex-coloured / Physical materials. Runs once before `setAnimationLoop` inside try/catch;
  stats in `window.__freezeStats`. A TDZ error there once silently killed the module — keep it last.
- Use `InstancedMesh` for repeats (books, LEDs, handles, trees).
- Measure: `renderer.info.autoReset = false; info.reset(); renderer.render(scene, camera); info.render.calls`.

## Eco mode

The full-quality frame is ~15 `renderer.render` calls (scene + shadow map + the bloom mip chain + output) at the
display refresh rate, at up to 2× pixel ratio — enough to keep a laptop GPU warm while the page just sits there.
`eco` (main.js, toggled with **L**) renders the scene once per frame straight to the canvas (no composer), at pixel
ratio 1, with `shadowMap.autoUpdate = false` plus a forced refresh every second, and skips display frames to hold
30 fps (20 fps after 15 s without pointer / wheel / key input; the guided tour counts as activity). It switches on
automatically on battery via `navigator.getBattery()` unless the user has pressed L (`localStorage["tower.eco"]`).
Measure with `?debug`: `__tower.eco.st`, and `__tower.renderer.info.render.frame` deltas.
