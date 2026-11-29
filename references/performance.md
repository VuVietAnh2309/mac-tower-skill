# Performance

Budget: ~1.7k draw calls closed view, 60 fps on an M-series Mac.

- **Merge people**: each walker is ~8 meshes (vertex colours + `onBeforeCompile` patch so emissive follows `vColor`).
- **Layers**: garage on layer 1, hidden outside; in garage mode the camera sees only layer 1.
- **freezeStatic(group)** merges static decor sharing a material signature. It skips pickables, `userData.dyn`,
  textured / envMapped / vertex-coloured / Physical materials. Runs once before `setAnimationLoop` inside try/catch;
  stats in `window.__freezeStats`. A TDZ error there once silently killed the module — keep it last.
- Use `InstancedMesh` for repeats (books, LEDs, handles, trees).
- Measure: `renderer.info.autoReset = false; info.reset(); renderer.render(scene, camera); info.render.calls`.
