// Mac Tower: a folder tree (default ~/Documents) as a glass high-rise. Closed, it stands in a night city; click it and the facade
// fades while the storeys lift apart; click a storey to fly to it. Esc closes the building again.
// Data: machine.json from ../scripts/export_tree.py (or the bundled demo). Optional "tower" block personalises it.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const PALETTE = {
  research: "#a294ff", study: "#5ad68a", work: "#ffa463", code: "#63b6ff", side: "#45d3c3",
  personal: "#ff86b5", archive: "#93a1b3", inbox: "#d9b8ff", other: "#b0b8c4",
};
const CAT_NAME = {
  research: "Nghiên cứu", study: "Học tập", work: "Công việc", code: "Code / app", side: "Dự án ngoài",
  personal: "Cá nhân", archive: "Lưu trữ", inbox: "Inbox",
};
const FLOORS = [
  { name: "Sảnh", sub: "guide", tag: "S" },
  { name: "Tầng 1", sub: "Dịch vụ nền", tag: "1" },
  { name: "Tầng 2", sub: "Nhóm chính", tag: "2" },
  { name: "Tầng 3", sub: "Thư mục con", tag: "3" },
  { name: "Tầng 4", sub: "Repo & venv", tag: "4" },
];
const CELL = 1.55, PAD = 0.5, STRIP = 1.05;
const STORY = 4.2, OPEN = 7.0;
const BLUE = { slab: 0x12233d, grid: 0x2b4a78, edge: 0x6f9be0, line: 0x9cc3ff };

const full = new URLSearchParams(location.search).has("full");
const DATA_FILE = full ? "machine-full.json" : "machine.json";
const data = await fetch(DATA_FILE, { cache: "no-store" })
  .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
  .catch(e => {
    window.towerFail?.(`Không đọc được <code>${DATA_FILE}</code> (${e.message}).<br>Tạo nó bằng <code>python3 scripts/make_demo.py</code> ` +
      `hoặc <code>scripts/export_tree.py</code>, rồi kiểm tra bằng <code>scripts/validate_machine.py</code>.`);
    throw e;
  });
// personalisation: owner name on the lobby sign / floor-4 office, the scanned root, guide + backup labels, owner car
const T = { owner: "OWNER", ownerTitle: "Chief Architect", root: "~/Documents", guide: "00_Machine_Guide",
  backupRemote: "Cloud", car: "Mac One", ...(data.tower ?? {}) };
const OWNER_UP = T.owner.toUpperCase(), OWNER_CAP = T.owner[0].toUpperCase() + T.owner.slice(1).toLowerCase();
FLOORS[0].sub = T.guide;
await document.fonts.ready;
const $ = id => document.getElementById(id);

// ---------- renderer / scene ----------
const host = $("scene");
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
host.appendChild(renderer.domElement);
const css = new CSS2DRenderer();
css.setSize(innerWidth, innerHeight);
Object.assign(css.domElement.style, { position: "fixed", inset: "0", pointerEvents: "none" });
host.appendChild(css.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x081120);
scene.fog = new THREE.FogExp2(0x0b1830, 0.0055);
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 800);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.485;
controls.minDistance = 6; controls.maxDistance = 220;
controls.autoRotateSpeed = 0.45;

const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x0a1426, 1.0);
scene.add(hemi);
const moon = new THREE.DirectionalLight(0xdfe9ff, 1.5);
moon.position.set(-25, 60, 35);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
moon.shadow.radius = 4;
Object.assign(moon.shadow.camera, { left: -45, right: 45, top: 60, bottom: -45, far: 200 });
scene.add(moon);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.6, 0.55, 0.72);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------- layout: one district per group, the same footprint on every storey ----------
const districts = [];
{
  const sizes = data.groups.map(g => {
    const n = Math.max(1, g.children.length);
    const cols = Math.ceil(Math.sqrt(n * 1.4)), rows = Math.ceil(n / cols);
    return { g, cols, w: cols * CELL + PAD, d: rows * CELL + PAD + STRIP };
  });
  const area = sizes.reduce((a, s) => a + (s.w + PAD) * (s.d + PAD), 0);
  const ROW = Math.max(12, Math.sqrt(area) * 1.25);
  let x = 0, z = 0, rowD = 0;
  for (const s of sizes) {
    if (x > 0 && x + s.w > ROW) { x = 0; z += rowD + PAD; rowD = 0; }
    districts.push({ ...s, x, z });
    x += s.w + PAD; rowD = Math.max(rowD, s.d);
  }
  const W = Math.max(...districts.map(t => t.x + t.w)), D = Math.max(...districts.map(t => t.z + t.d));
  for (const t of districts) { t.x -= W / 2; t.z -= D / 2; }
  districts.W = W; districts.D = D;
}
const SW = districts.W + 3, SD = districts.D + 3;   // storey footprint
const cellPos = (t, i) => ({
  x: t.x + PAD / 2 + (i % t.cols) * CELL + CELL / 2,
  z: t.z + PAD / 2 + Math.floor(i / t.cols) * CELL + CELL / 2,
});
const logH = (kb, a, b) => a + b * Math.log10(kb / 1024 + 1);
const col = (hex, toWhite = 0) => new THREE.Color(hex).lerp(new THREE.Color(0xffffff), toWhite);

// ---------- helpers ----------
const pickables = [];
function groundText(text, { x, z, maxW, h = 0.42, color = "#cfe0ff", weight = 600, parent }) {
  const fs = 96, pad = 12;
  const c = document.createElement("canvas"), g = c.getContext("2d");
  g.font = `${weight} ${fs}px "Be Vietnam Pro", system-ui, sans-serif`;
  c.width = Math.ceil(g.measureText(text).width) + pad * 2; c.height = fs + pad * 2;
  g.font = `${weight} ${fs}px "Be Vietnam Pro", system-ui, sans-serif`;
  g.fillStyle = color; g.textBaseline = "middle"; g.fillText(text, pad, c.height / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  let w = h * c.width / c.height;
  if (maxW && w > maxW) { h *= maxW / w; w = maxW; }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.015, z);
  parent.add(m);
  return m;
}
function rect(x, z, w, d, color, opacity, parent) {
  const pts = [[x, z], [x + w, z], [x + w, z + d], [x, z + d], [x, z]].map(([a, b]) => new THREE.Vector3(a, 0.012, b));
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
  parent.add(l);
}
function block({ w, h, d, hex, x, z, parent, info, ghost = false, glow = 0 }) {
  const c = col(hex, ghost ? 0 : 0.08);
  const mat = new THREE.MeshStandardMaterial({
    color: ghost ? c.clone().lerp(new THREE.Color(BLUE.slab), 0.55) : c, roughness: 0.5, metalness: 0.05,
    transparent: true, opacity: ghost ? 0.55 : 0.95, emissive: c, emissiveIntensity: glow,
  });
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, h / 2, z);
  m.castShadow = !ghost; m.receiveShadow = true;
  m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry),
    new THREE.LineBasicMaterial({ color: col(hex, 0.6), transparent: true, opacity: ghost ? 0.35 : 0.85 })));
  m.userData.info = info;
  m.userData.hex = hex;
  m.userData.floor = parent.userData.i;
  parent.add(m);
  pickables.push(m);
  return m;
}
function cssLabel(html, cls, obj, pos, center = [0.5, 1]) {
  const el = document.createElement("div");
  el.className = cls; el.innerHTML = html;
  const l = new CSS2DObject(el);
  l.position.copy(pos); l.center.set(...center);
  obj.add(l);
  return l;
}

// ---------- surroundings: sky, street grid, plaza, city blocks, traffic ----------
function windowTexture(seed) {
  const c = document.createElement("canvas"); c.width = 64; c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#0b1526"; g.fillRect(0, 0, 64, 128);
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let y = 2; y < 128; y += 6) for (let x = 2; x < 64; x += 6) {
    const r = rnd();
    g.fillStyle = r > 0.86 ? (rnd() > 0.45 ? "#ffd59a" : "#bfe0ff") : r > 0.66 ? "#1a2639" : "#111b2c";
    g.fillRect(x, y, 3.5, 3.5);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter;
  return t;
}
function radialTexture(inner, outer) {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d"), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, inner); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const city = { cars: [], blinkers: [], water: null, winMats: [], lampMats: [], doors: [] };
let seedC = 11;
const rndC = () => ((seedC = (seedC * 16807) % 2147483647) / 2147483647);
const LOT = Math.ceil(Math.max(SW, SD) + 26);     // the tower's own block: ~11 units of plaza round the podium (fountain, food trucks)
const ROAD = 8, PITCH = LOT + ROAD, N = 3;         // 7 x 7 blocks
const KC = 1, XC = (KC + 0.5) * PITCH;             // this north-south street is a canal instead
const Y0 = -1;                                     // street level
{
  // sky dome + stars + moon
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x03070f) }, mid: { value: new THREE.Color(0x0b1830) }, bot: { value: new THREE.Color(0x1a2e52) } },
    vertexShader: "varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
    fragmentShader: "uniform vec3 top, mid, bot; varying vec3 p; void main(){ float h = p.y; vec3 c = h > .12 ? mix(mid, top, smoothstep(.12,.7,h)) : mix(bot, mid, smoothstep(-.05,.12,h)); gl_FragColor = vec4(c,1.); }",
  }));
  scene.add(sky); city.sky = sky;
  const sp = [];
  for (let i = 0; i < 900; i++) {
    const u = rndC() * Math.PI * 2, v = 0.15 + rndC() * 0.85;
    const r = 380, y = v * r, rr = Math.sqrt(r * r - y * y);
    sp.push(Math.cos(u) * rr, y, Math.sin(u) * rr);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
  city.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xcfe0ff, size: 1.3, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8 }));
  scene.add(city.stars);
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture("rgba(255,244,220,1)", "rgba(255,244,220,0)"), fog: false, depthWrite: false }));
  moon.position.set(-160, 170, -260); moon.scale.set(40, 40, 1); scene.add(moon);
  const moonCore = new THREE.Mesh(new THREE.CircleGeometry(7, 32), new THREE.MeshBasicMaterial({ color: 0xfff3dc, fog: false }));
  moonCore.position.copy(moon.position); moonCore.lookAt(0, 0, 0); scene.add(moonCore);
  moon.material.transparent = moonCore.material.transparent = true;
  city.moonSprite = moon; city.moonCore = moonCore;
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture("rgba(255,236,200,1)", "rgba(255,200,120,0)"), fog: false, depthWrite: false, transparent: true }));
  sun.scale.set(70, 70, 1); scene.add(sun); city.sun = sun;

  // asphalt everywhere, blocks raised as sidewalks
  const span = (2 * N + 1) * PITCH + 200;
  const asphalt = new THREE.Mesh(new THREE.PlaneGeometry(span, span), new THREE.MeshStandardMaterial({ color: 0x0a0f18, roughness: 0.95 }));
  asphalt.rotation.x = -Math.PI / 2; asphalt.position.y = Y0; asphalt.receiveShadow = true; city.asphalt = asphalt.material;
  scene.add(asphalt);

  // lane dashes + crosswalk-free intersections, as one instanced mesh
  const dashes = [];
  for (let k = -N - 1; k <= N; k++) {
    const c = (k + 0.5) * PITCH;
    for (let s = -N * PITCH - LOT / 2; s < N * PITCH + LOT / 2; s += 3) {
      const near = Math.abs(((s + PITCH / 2) % PITCH + PITCH) % PITCH - PITCH / 2) < ROAD / 2 + 0.5;
      if (near) continue;
      dashes.push([s, c, 0]); if (c !== XC) dashes.push([c, s, 1]);
    }
  }
  const dash = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.4, 0.16), new THREE.MeshBasicMaterial({ color: 0x5a6a82 }), dashes.length);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S1 = new THREE.Vector3(1, 1, 1);
  dashes.forEach(([a, b, dir], i) => {
    E.set(-Math.PI / 2, 0, dir ? Math.PI / 2 : 0); Q.setFromEuler(E);
    M.compose(new THREE.Vector3(dir ? a : a, Y0 + 0.01, dir ? b : b), Q, S1);
    if (dir) M.setPosition(a, Y0 + 0.01, b); else M.setPosition(a, Y0 + 0.01, b);
    dash.setMatrixAt(i, M);
  });
  scene.add(dash);

  const texes = [1, 2, 3, 4, 5].map(windowTexture);
  const lampSpots = [];
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x152033, roughness: 0.9 }); city.curb = curbMat;
  const camAz = Math.atan2(0.85, 0.6);
  for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) {
    const cx = i * PITCH, cz = j * PITCH;
    // sidewalk slab
    const curb = new THREE.Mesh(new THREE.BoxGeometry(LOT, 0.25, LOT), curbMat);
    curb.position.set(cx, Y0 + 0.125, cz); curb.receiveShadow = true; scene.add(curb);
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]])
      lampSpots.push([cx + dx * (LOT / 2 - 0.6), cz + dz * (LOT / 2 - 0.6)]);
    if (i === 0 && j === 0) continue;                         // the tower's own block
    if (i === 1 && j === 2) continue;                         // the expressway ramp sweeps over this block
    // buildings: 1–4 per block, lower in front of the default camera
    const dist = Math.hypot(i, j), az = Math.atan2(j, i);
    const inView = Math.abs(Math.atan2(Math.sin(az - camAz), Math.cos(az - camAz))) < 0.7 && dist < 2.6;
    const parts = dist < 1.5 ? 4 : rndC() < 0.35 ? 1 : rndC() < 0.6 ? 2 : 4;
    const sub = parts === 1 ? [[0, 0, 1, 1]] : parts === 2 ? (rndC() < 0.5 ? [[-0.25, 0, 0.5, 1], [0.25, 0, 0.5, 1]] : [[0, -0.25, 1, 0.5], [0, 0.25, 1, 0.5]])
      : [[-0.25, -0.25, 0.5, 0.5], [0.25, -0.25, 0.5, 0.5], [-0.25, 0.25, 0.5, 0.5], [0.25, 0.25, 0.5, 0.5]];
    for (const [ox, oz, fw, fd] of sub) {
      const inset = 3.2;
      const w = (LOT - inset * 2) * fw - (fw < 1 ? 1.2 : 0), d = (LOT - inset * 2) * fd - (fd < 1 ? 1.2 : 0);
      let h = 4 + Math.pow(rndC(), 1.4) * (dist < 1.5 ? 8 : dist < 2.5 ? 26 : 64);
      if (inView) h = Math.min(h, 7 + rndC() * 5);
      const tex = texes[Math.floor(rndC() * 5)].clone(); tex.repeat.set(w / 5, h / 7); tex.needsUpdate = true;
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({
        color: 0x0f1a2c, map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.34, roughness: 0.75 }));
      b.position.set(cx + ox * (LOT - inset * 2), Y0 + 0.25 + h / 2, cz + oz * (LOT - inset * 2));
      b.castShadow = b.receiveShadow = true; city.winMats.push(b.material);
      if (dist < 2.3) {                                       // a lit doorway for pedestrians
        const zFace = sub.length === 1 || (oz !== 0 && (ox === 0 || Math.abs(oz) >= Math.abs(ox)));
        const sx = zFace ? 0 : Math.sign(ox), sz = zFace ? (Math.sign(oz) || 1) : 0;
        const fx = b.position.x + sx * w / 2, fz = b.position.z + sz * d / 2;
        const door = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.7), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }));
        door.position.set(fx + sx * 0.03, Y0 + 0.25 + 0.85, fz + sz * 0.03); door.rotation.y = Math.atan2(sx, sz); scene.add(door);
        city.doors.push({ block: `${i},${j}`, at: new THREE.Vector3(fx + sx * 0.5, Y0 + 0.25, fz + sz * 0.5),
          rect: { cx, cz, hw: LOT / 2 - 1.6, hd: LOT / 2 - 1.6 } });
      }
      scene.add(b);
      const roofM = new THREE.Mesh(new THREE.BoxGeometry(w * 0.6, 1.2, d * 0.6), new THREE.MeshStandardMaterial({ color: 0x111b2b }));
      roofM.position.set(b.position.x, Y0 + 0.25 + h + 0.6, b.position.z); scene.add(roofM);
      if (h > 24) {
        const blink = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4433 }));
        blink.position.set(b.position.x, Y0 + h + 2, b.position.z); scene.add(blink);
        city.blinkers.push({ m: blink, ph: rndC() * 6 });
        const crown = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.05, 0.1, d + 0.05)),
          new THREE.LineBasicMaterial({ color: rndC() < 0.5 ? 0x8fc0ff : 0xffb27a }));
        crown.position.set(b.position.x, Y0 + 0.25 + h, b.position.z); scene.add(crown);
      }
    }
  }

  // street lamps (instanced poles + glowing heads + light pools)
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.09, 4.2, 6), new THREE.MeshStandardMaterial({ color: 0x3a4a62 }), lampSpots.length);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), lampSpots.length);
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshBasicMaterial({
    map: radialTexture("rgba(255,200,130,0.32)", "rgba(255,200,130,0)"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), lampSpots.length);
  const R = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), I = new THREE.Quaternion();
  lampSpots.forEach(([x, z], k) => {
    poles.setMatrixAt(k, M.compose(new THREE.Vector3(x, Y0 + 0.25 + 2.1, z), I, S1));
    heads.setMatrixAt(k, M.compose(new THREE.Vector3(x, Y0 + 0.25 + 4.25, z), I, S1));
    pools.setMatrixAt(k, M.compose(new THREE.Vector3(x, Y0 + 0.27, z), R, S1));
  });
  scene.add(poles, heads, pools); city.heads = heads.material; city.pools = pools.material;

  // traffic: head-/tail-light pairs gliding along the avenues
  const carGeo = new THREE.BoxGeometry(1.0, 0.35, 0.45);
  const white = new THREE.MeshBasicMaterial({ color: 0xfff4e0 }), red = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  const lim = (N + 0.5) * PITCH;
  for (let k = 0; k < 70; k++) {
    const axis = k % 2, road = Math.floor(rndC() * (2 * N + 2)) - N - 1, lane = rndC() < 0.5 ? -1 : 1;
    if (axis === 1 && road === KC) continue;          // no cars in the canal
    const g = new THREE.Group();
    const front = new THREE.Mesh(carGeo, white), back = new THREE.Mesh(carGeo, red);
    front.position.x = 0.9; back.position.x = -0.9;
    g.add(front, back);
    scene.add(g);
    city.cars.push({ g, axis, c: (road + 0.5) * PITCH + lane * 1.8, dir: lane, s: (rndC() * 2 - 1) * lim, v: 6 + rndC() * 7, lim });
  }

  // the tower's plaza: paving, planters with trees, fountain, entrance canopy
  const tile = document.createElement("canvas"); tile.width = tile.height = 64;
  const tg = tile.getContext("2d"); tg.fillStyle = "#1c2840"; tg.fillRect(0, 0, 64, 64); tg.strokeStyle = "#26365a"; tg.lineWidth = 2; tg.strokeRect(0, 0, 64, 64);
  const tt = new THREE.CanvasTexture(tile); tt.wrapS = tt.wrapT = THREE.RepeatWrapping; tt.repeat.set(LOT / 2, LOT / 2); tt.colorSpace = THREE.SRGBColorSpace;
  const plaza = new THREE.Mesh(new THREE.PlaneGeometry(LOT - 1, LOT - 1), new THREE.MeshStandardMaterial({ map: tt, roughness: 0.8 }));
  plaza.rotation.x = -Math.PI / 2; plaza.position.y = Y0 + 0.26; plaza.receiveShadow = true; scene.add(plaza);

  const trees = [];
  const edgeX = (SW + 5) / 2 + 2.6, edgeZ = (SD + 5) / 2 + 2.6;
  for (let x = -edgeX; x <= edgeX + 0.01; x += (2 * edgeX) / 6) trees.push([x, -edgeZ]);
  for (let z = -edgeZ + (2 * edgeZ) / 5; z < edgeZ - 0.1; z += (2 * edgeZ) / 5) { trees.push([-edgeX, z]); if (Math.abs(z) > 13) trees.push([edgeX, z]); }   // east edge stays clear for the B1 driveway
  for (const x of [-edgeX, -edgeX * 0.62, edgeX * 0.62, edgeX]) trees.push([x, edgeZ]);
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.16, 1.4, 6), new THREE.MeshStandardMaterial({ color: 0x3b2d22 }), trees.length);
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.15, 0), new THREE.MeshStandardMaterial({ color: 0x1f4a35, flatShading: true, roughness: 0.8 }), trees.length);
  const planter = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.9, 0.9, 0.4, 12), new THREE.MeshStandardMaterial({ color: 0x2a3650 }), trees.length);
  trees.forEach(([x, z], k) => {
    const sc = 0.85 + rndC() * 0.35;
    planter.setMatrixAt(k, M.compose(new THREE.Vector3(x, Y0 + 0.46, z), I, S1));
    trunk.setMatrixAt(k, M.compose(new THREE.Vector3(x, Y0 + 1.3, z), I, S1));
    crown.setMatrixAt(k, M.compose(new THREE.Vector3(x, Y0 + 2.5 * sc, z), I, new THREE.Vector3(sc, sc * 1.15, sc)));
  });
  trunk.castShadow = crown.castShadow = true;
  scene.add(planter, trunk, crown);

  const fz = (SD + 5) / 2 + 6.4;
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, 0.5, 32), new THREE.MeshStandardMaterial({ color: 0x2c3a55, roughness: 0.6 }));
  basin.position.set(0, Y0 + 0.5, fz); scene.add(basin);
  const water = new THREE.Mesh(new THREE.CircleGeometry(2.35, 32), new THREE.MeshStandardMaterial({ color: 0x1a5f8a, emissive: 0x2a9fd6, emissiveIntensity: 0.6, roughness: 0.1, metalness: 0.3 }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, Y0 + 0.72, fz); scene.add(water);
  const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.22, 2.2, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.55 }));
  jet.position.set(0, Y0 + 1.8, fz); scene.add(jet);

  // ---- canal with sodium-lit banks, arched street bridges, and an elevated expressway with light trails ----
  {
    const span2 = (2 * N + 1) * PITCH + 200;
    const waterM = new THREE.MeshStandardMaterial({ color: 0x061322, emissive: 0x0a2340, emissiveIntensity: 0.35, roughness: 0.1, metalness: 0.75 });
    const canal = new THREE.Mesh(new THREE.PlaneGeometry(ROAD - 0.3, span2), waterM);
    canal.rotation.x = -Math.PI / 2; canal.position.set(XC, Y0 + 0.03, 0); scene.add(canal);
    city.canal = waterM;

    // bank lamps (orange sodium) every 6 units on both banks, with reflections on the water
    const bank = [];
    for (let z = -lim; z <= lim; z += 6) {
      const roadNear = Math.abs((((z + PITCH / 2) % PITCH) + PITCH) % PITCH - PITCH / 2) > LOT / 2 - 1;  // skip bridge crossings
      if (!roadNear) bank.push([XC - ROAD / 2 - 0.5, z], [XC + ROAD / 2 + 0.5, z]);
    }
    const bankHeadM = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true });
    const bankPole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.07, 3, 5), new THREE.MeshStandardMaterial({ color: 0x3a4a62 }), bank.length);
    const bankHead = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 8, 6), bankHeadM, bank.length);
    const reflM = new THREE.MeshBasicMaterial({ map: radialTexture("rgba(255,160,64,0.55)", "rgba(255,160,64,0)"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const refl = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), reflM, bank.length);
    bank.forEach(([x, z], k) => {
      bankPole.setMatrixAt(k, M.compose(new THREE.Vector3(x, Y0 + 0.25 + 1.5, z), I, S1));
      bankHead.setMatrixAt(k, M.compose(new THREE.Vector3(x, Y0 + 0.25 + 3.05, z), I, S1));
      const toward = x < XC ? 1 : -1;
      refl.setMatrixAt(k, M.compose(new THREE.Vector3(x + toward * 2.0, Y0 + 0.05, z), R, new THREE.Vector3(3.6, 0.7, 1)));
    });
    scene.add(bankPole, bankHead, refl);
    city.lampMats.push(bankHeadM, reflM);

    // arched street bridges where every cross street meets the canal
    const archM = new THREE.LineBasicMaterial({ color: 0x8fc0ff, transparent: true, opacity: 0.9 });
    const deckM = new THREE.MeshStandardMaterial({ color: 0x1c2638, roughness: 0.8 });
    for (let k = -N - 1; k <= N; k++) {
      const z = (k + 0.5) * PITCH;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(ROAD + 1.6, 0.3, ROAD), deckM);
      deck.position.set(XC, Y0 + 0.12, z); deck.receiveShadow = true; scene.add(deck);
      for (const side of [-1, 1]) {
        const zz = z + side * (ROAD / 2 - 0.1);
        const arc = new THREE.QuadraticBezierCurve3(new THREE.Vector3(XC - ROAD / 2 - 0.8, Y0 + 0.3, zz),
          new THREE.Vector3(XC, Y0 + 4.2, zz), new THREE.Vector3(XC + ROAD / 2 + 0.8, Y0 + 0.3, zz));
        const pts = arc.getPoints(24);
        scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), archM));
        const hang = [];
        for (let q = 3; q < 22; q += 3) hang.push(pts[q], new THREE.Vector3(pts[q].x, Y0 + 0.3, zz));
        scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(hang), archM));
      }
    }

    // elevated expressway: runs above the canal, then curves west and ramps down onto a street
    const HY = Y0 + 7.5, P = PITCH;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(XC, HY, -lim - 20), new THREE.Vector3(XC, HY, 0.6 * P), new THREE.Vector3(XC - 0.08 * P, HY, 1.6 * P),
      new THREE.Vector3(XC - 0.55 * P, HY - 2.2, 2.42 * P), new THREE.Vector3(XC - 1.3 * P, Y0 + 2.2, 2.5 * P), new THREE.Vector3(XC - 1.9 * P, Y0 + 0.45, 2.5 * P),
    ], false, "centripetal");
    const SP = curve.getSpacedPoints(700), TG = SP.map((p, i) => SP[Math.min(i + 1, SP.length - 1)].clone().sub(SP[Math.max(i - 1, 0)]).normalize());
    const SIDE = TG.map(t => new THREE.Vector3(-t.z, 0, t.x).normalize());
    const segs = Math.floor((SP.length - 1) / 2);
    const deckI = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x222c3e, roughness: 0.7 }), segs);
    const LM = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), mid = new THREE.Vector3();
    for (let s = 0; s < segs; s++) {
      const a = SP[s * 2], b = SP[s * 2 + 2];
      Q.setFromRotationMatrix(LM.lookAt(a, b, up));
      deckI.setMatrixAt(s, M.compose(mid.lerpVectors(a, b, 0.5).setY(mid.y - 0.3), Q, new THREE.Vector3(6.2, 0.55, a.distanceTo(b) * 1.04)));
    }
    deckI.castShadow = deckI.receiveShadow = true; scene.add(deckI);
    // glowing parapets
    for (const s of [-1, 1]) {
      const rail = SP.map((p, i) => p.clone().addScaledVector(SIDE[i], s * 3.05).setY(p.y + 0.25));
      scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(rail), new THREE.LineBasicMaterial({ color: s < 0 ? 0xffb070 : 0xff8a3a })));
    }
    // piers + lamps
    const piers = [], lamps = [];
    SP.forEach((p, i) => {
      if (i % 26 === 13 && p.y > Y0 + 2) piers.push(p);
      if (i % 12 === 0) for (const s of [-1, 1]) lamps.push(p.clone().addScaledVector(SIDE[i], s * 3.0).setY(p.y + 2.3));
    });
    const pierI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.55, 0.7, 1, 10), new THREE.MeshStandardMaterial({ color: 0x2c3850, roughness: 0.8 }), piers.length);
    piers.forEach((p, k) => { const h = p.y - 0.55 - Y0; pierI.setMatrixAt(k, M.compose(new THREE.Vector3(p.x, Y0 + h / 2, p.z), I, new THREE.Vector3(1, h, 1))); });
    scene.add(pierI);
    const hwLampM = new THREE.MeshBasicMaterial({ color: 0xffb25a, transparent: true });
    const hwLamp = new THREE.InstancedMesh(new THREE.SphereGeometry(0.18, 8, 6), hwLampM, lamps.length);
    lamps.forEach((p, k) => hwLamp.setMatrixAt(k, M.compose(p, I, S1)));
    scene.add(hwLamp); city.lampMats.push(hwLampM);

    // light trails: long-exposure streaks, white heading in, red heading out
    const trailGeo = new THREE.BoxGeometry(0.14, 0.1, 1);
    const tw = new THREE.InstancedMesh(trailGeo, new THREE.MeshBasicMaterial({ color: 0xfff1d6 }), 40);
    const tr = new THREE.InstancedMesh(trailGeo, new THREE.MeshBasicMaterial({ color: 0xff3a2a }), 40);
    tw.frustumCulled = tr.frustumCulled = false; scene.add(tw, tr);
    const trails = [];
    for (let k = 0; k < 80; k++) trails.push({ m: k < 40 ? tw : tr, i: k % 40, dir: k < 40 ? 1 : -1, lane: (k < 40 ? -1 : 1) * (rndC() < 0.5 ? 0.9 : 2.1), u: rndC(), v: 0.035 + rndC() * 0.03, len: 3 + rndC() * 4 });
    city.hw = { SP, TG, SIDE, trails, tw, tr };
  }
  city.water = { water, jet };
}

// ---------- podium, lobby entrance ----------
{
  const pod = new THREE.Mesh(new THREE.BoxGeometry(SW + 5, 0.75, SD + 5), new THREE.MeshStandardMaterial({ color: 0x2a3549, roughness: 0.85 }));
  pod.position.y = Y0 + 0.25 + 0.375; pod.receiveShadow = pod.castShadow = true;
  scene.add(pod);
  const topEdge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(SW + 5, SD + 5)), new THREE.LineBasicMaterial({ color: 0xff9b54 }));
  topEdge.rotation.x = -Math.PI / 2; topEdge.position.y = Y0 + 1.005; scene.add(topEdge);
  for (let k = 0; k < 3; k++) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(8 - k * 0.6, 0.25, 0.9), new THREE.MeshStandardMaterial({ color: 0x334058, roughness: 0.85 }));
    st.position.set(0, Y0 + 0.25 + 0.125 + k * 0.25, (SD + 5) / 2 + 2.25 - k * 0.9);
    scene.add(st);
  }
  // canopy over the entrance
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(9, 0.18, 3.2), new THREE.MeshStandardMaterial({ color: 0x1b2a42, metalness: 0.6, roughness: 0.3 }));
  canopy.position.set(0, 2.9, SD / 2 + 1.6); scene.add(canopy);
  const under = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 2.9), new THREE.MeshBasicMaterial({ color: 0xffd6a0 }));
  under.rotation.x = Math.PI / 2; under.position.set(0, 2.8, SD / 2 + 1.6); scene.add(under);
  for (const x of [-4.2, 4.2]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.8, 8), new THREE.MeshStandardMaterial({ color: 0x9fb2cc, metalness: 0.8 }));
    col.position.set(x, 1.4, SD / 2 + 3.0); scene.add(col);
  }
}
function updateCity(t, dt) {
  for (const c of city.cars) {
    c.s += c.dir * c.v * dt;
    if (c.s > c.lim) c.s = -c.lim; else if (c.s < -c.lim) c.s = c.lim;
    if (c.axis === 0) { c.g.position.set(c.s, Y0 + 0.4, c.c); c.g.rotation.y = c.dir > 0 ? 0 : Math.PI; }
    else { c.g.position.set(c.c, Y0 + 0.4, c.s); c.g.rotation.y = c.dir > 0 ? -Math.PI / 2 : Math.PI / 2; }
  }
  for (const b of city.blinkers) b.m.visible = Math.sin(t * 2.2 + b.ph) > 0.2;
  city.water.water.material.emissiveIntensity = 0.5 + 0.2 * Math.sin(t * 2);
  city.water.jet.scale.y = 0.9 + 0.12 * Math.sin(t * 5);
  const { SP, TG, SIDE, trails, tw, tr } = city.hw, last = SP.length - 1, TP = new THREE.Vector3(), TQ = new THREE.Quaternion(), TL = new THREE.Matrix4(), TS = new THREE.Vector3();
  for (const c of trails) {
    c.u += c.dir * c.v * dt; if (c.u > 1) c.u -= 1; else if (c.u < 0) c.u += 1;
    const i = Math.round(c.u * last);
    TP.copy(SP[i]).addScaledVector(SIDE[i], c.lane); TP.y += 0.35;
    TQ.setFromRotationMatrix(TL.lookAt(TP, TS.copy(TP).add(TG[i]), THREE.Object3D.DEFAULT_UP));
    c.m.setMatrixAt(c.i, TL.compose(TP, TQ, TS.set(1, 1, c.len)));
  }
  tw.instanceMatrix.needsUpdate = tr.instanceMatrix.needsUpdate = true;
}

// ---------- storeys ----------
const floors = [], facades = [], slabsForPick = [];
FLOORS.forEach((f, i) => {
  const grp = new THREE.Group();
  grp.userData.i = i;
  scene.add(grp);
  floors.push(grp);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(SW, 0.22, SD),
    new THREE.MeshStandardMaterial({ color: 0x1a2840, roughness: 0.85, transparent: true, opacity: 0.9 }));
  plate.position.y = -0.11; plate.receiveShadow = true;
  plate.userData.floor = i; plate.userData.slab = true;
  grp.add(plate); slabsForPick.push(plate);
  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(SW + 0.04, 0.24, SD + 0.04)),
    new THREE.LineBasicMaterial({ color: 0x8fc0ff }));
  edge.position.y = -0.11;
  grp.add(edge);
  const pts = [];
  for (let x = -SW / 2; x <= SW / 2 + 1e-6; x += 1) pts.push(x, 0.006, -SD / 2, x, 0.006, SD / 2);
  for (let z = -SD / 2; z <= SD / 2 + 1e-6; z += 1) pts.push(-SW / 2, 0.006, z, SW / 2, 0.006, z);
  const gg = new THREE.BufferGeometry(); gg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  const grid = new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: BLUE.grid, transparent: true, opacity: 0 }));
  grid.userData.openOnly = 0.3;
  grp.add(grid);
  grp.userData.label = cssLabel(`<span class="fn">${f.tag}</span><span><b>${f.name}</b><br>${f.sub}</span>`, "lbl floor",
    grp, new THREE.Vector3(-SW / 2 - 0.5, 0.2, SD / 2), [1, 0.5]);

  // facade: glass, mullions, spandrel band, warm ceiling glow
  const fac = new THREE.Group(); grp.add(fac); facades.push(fac);
  const glassH = STORY - 0.45;
  const glass = new THREE.MeshStandardMaterial({ color: 0x8fbcff, metalness: 0.6, roughness: 0.08, transparent: true,
    opacity: 0.2, emissive: 0x3a6fb8, emissiveIntensity: 0.12, side: THREE.DoubleSide, depthWrite: false });
  const metal = new THREE.MeshStandardMaterial({ color: 0x2a3d5c, metalness: 0.7, roughness: 0.35, transparent: true });
  const band = new THREE.MeshStandardMaterial({ color: 0x1a2944, metalness: 0.6, roughness: 0.4, transparent: true });
  fac.userData.mats = { glass, metal, band };
  for (const [w, x, z, ry] of [[SW, 0, SD / 2, 0], [SW, 0, -SD / 2, 0], [SD, SW / 2, 0, Math.PI / 2], [SD, -SW / 2, 0, Math.PI / 2]]) {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, glassH), glass);
    pane.position.set(x, glassH / 2, z); pane.rotation.y = ry;
    pane.userData.floor = i; pane.userData.facade = true;
    fac.add(pane);
    const sp = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.45, 0.12), band);
    sp.position.set(x, glassH + 0.225, z); sp.rotation.y = ry;
    fac.add(sp);
  }
  const spots = [], step = 1.5;
  for (let x = -SW / 2; x <= SW / 2 + 1e-6; x += step) spots.push([x, SD / 2], [x, -SD / 2]);
  for (let z = -SD / 2 + step; z < SD / 2 - 1e-6; z += step) spots.push([SW / 2, z], [-SW / 2, z]);
  const mull = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, glassH, 0.09), metal, spots.length);
  const M = new THREE.Matrix4();
  spots.forEach(([x, z], k) => mull.setMatrixAt(k, M.makeTranslation(x, glassH / 2, z)));
  fac.add(mull);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(SW - 0.3, SD - 0.3),
    new THREE.MeshBasicMaterial({ color: 0xffd8a8, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = glassH - 0.02;
  fac.add(ceil);
  fac.userData.ceil = ceil;
});

// ---------- roof, crown, antennas ----------
const roof = new THREE.Group(); scene.add(roof);
// Luxury crown: gold-trimmed slab, infinity-pool terrace, glass penthouse with gold fins, three setback tiers
// outlined in gold LED, a glass pyramid lantern, a gold spire, and searchlights that sweep the night sky.
const roofGlow = [];                          // gold LED materials, dimmed by daylight in applyEnv
const PENT_H = 2.6;                           // antennas stand on the penthouse roof
{
  const GOLD = 0xe2bd78, GOLD_HOT = 0xffd28a;
  const gold = new THREE.MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: 0.28, emissive: 0x3a2808, emissiveIntensity: 0.6 });
  const stone = new THREE.MeshStandardMaterial({ color: 0x1a2232, roughness: 0.5, metalness: 0.2 });
  const led = hex => { const m = new THREE.LineBasicMaterial({ color: hex, transparent: true }); m.userData.base = new THREE.Color(hex); roofGlow.push(m); return m; };
  const outline = (geo, pos, hex = GOLD_HOT) => { const l = new THREE.LineSegments(new THREE.EdgesGeometry(geo), led(hex)); l.position.copy(pos); roof.add(l); return l; };
  const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; roof.add(m); return m; };

  // slab + gold cornice
  box(SW + 0.3, 0.5, SD + 0.3, stone, 0, 0.25, 0);
  box(SW + 0.5, 0.14, SD + 0.5, gold, 0, 0.52, 0);
  outline(new THREE.BoxGeometry(SW + 0.52, 0.16, SD + 0.52), new THREE.Vector3(0, 0.52, 0));

  // penthouse: dark glass, warm interior, gold fins all round
  const pw = SW * 0.78, pd = SD * 0.56, pz = -SD * 0.17, py = 0.59;
  const glassM = new THREE.MeshStandardMaterial({ color: 0x1b2d4a, metalness: 0.9, roughness: 0.08, transparent: true, opacity: 0.6 });
  box(pw, PENT_H, pd, glassM, 0, py + PENT_H / 2, pz);
  const warm = new THREE.Mesh(new THREE.BoxGeometry(pw - 0.3, PENT_H - 0.4, pd - 0.3), new THREE.MeshBasicMaterial({ color: 0xffc98a, transparent: true, opacity: 0.28 }));
  warm.position.set(0, py + PENT_H / 2, pz); roof.add(warm); roof.userData.warm = warm;
  const fins = [];
  for (let x = -pw / 2; x <= pw / 2 + 1e-3; x += pw / Math.round(pw / 0.9)) fins.push([x, pz + pd / 2], [x, pz - pd / 2]);
  for (let z = pz - pd / 2 + pd / Math.round(pd / 0.9); z < pz + pd / 2 - 1e-3; z += pd / Math.round(pd / 0.9)) fins.push([-pw / 2, z], [pw / 2, z]);
  const finI = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, PENT_H + 0.1, 0.22), gold, fins.length);
  const FM = new THREE.Matrix4();
  fins.forEach(([x, z], k) => finI.setMatrixAt(k, FM.makeTranslation(x, py + PENT_H / 2, z)));
  roof.add(finI);
  box(pw + 0.4, 0.18, pd + 0.4, gold, 0, py + PENT_H + 0.09, pz);
  outline(new THREE.BoxGeometry(pw + 0.42, 0.2, pd + 0.42), new THREE.Vector3(0, py + PENT_H + 0.09, pz));

  // infinity-pool terrace in front of the penthouse
  const tz0 = pz + pd / 2 + 0.4, tz1 = SD / 2 - 0.35, tw = SW * 0.84;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(tw, 0.12, tz1 - tz0), new THREE.MeshStandardMaterial({ color: 0x6b4a33, roughness: 0.7 }));
  deck.position.set(0, 0.62, (tz0 + tz1) / 2); roof.add(deck);
  const poolD = (tz1 - tz0) * 0.55, poolZ = tz1 - poolD / 2 - 0.15;
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(tw - 0.6, poolD), new THREE.MeshStandardMaterial({ color: 0x0a4f6a, emissive: 0x1797c0, emissiveIntensity: 0.9, roughness: 0.05, metalness: 0.2 }));
  pool.rotation.x = -Math.PI / 2; pool.position.set(0, 0.69, poolZ); roof.add(pool); roof.userData.pool = pool;
  outline(new THREE.BoxGeometry(tw - 0.6, 0.02, poolD), new THREE.Vector3(0, 0.7, poolZ), 0x7fe8ff);
  // glass balustrade with a gold handrail
  const rail = new THREE.Mesh(new THREE.PlaneGeometry(tw, 0.7), new THREE.MeshStandardMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.18, side: THREE.DoubleSide }));
  rail.position.set(0, 1.0, tz1 + 0.05); roof.add(rail);
  box(tw, 0.05, 0.06, gold, 0, 1.36, tz1 + 0.05);
  // loungers + umbrellas + planters along the deck
  const lounger = new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.6 });
  const nL = Math.max(3, Math.floor(tw / 2.2));
  for (let k = 0; k < nL; k++) {
    const x = -tw / 2 + 1.1 + k * (tw - 2.2) / (nL - 1), z = tz0 + 0.55;
    const l = box(0.55, 0.12, 1.3, lounger, x, 0.78, z); l.rotation.x = -0.12;
    if (k % 2 === 1) {
      const pole = box(0.04, 1.3, 0.04, gold, x + 0.6, 1.3, z);
      const um = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.3, 8), new THREE.MeshStandardMaterial({ color: 0xf6e7c8, roughness: 0.8 }));
      um.position.set(x + 0.6, 2.0, z); roof.add(um); pole.castShadow = false;
    }
  }
  for (const x of [-tw / 2 + 0.4, tw / 2 - 0.4]) {
    box(0.6, 0.5, 0.6, stone, x, 0.93, tz0 + 0.3);
    const tree = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), new THREE.MeshStandardMaterial({ color: 0x2f6b45, flatShading: true }));
    tree.position.set(x, 1.6, tz0 + 0.3); roof.add(tree);
  }

  // three setback tiers with gold LED edges and vertical gold ribs
  let y = py + PENT_H + 0.18;
  const tiers = [[0.58, 1.9], [0.42, 1.6], [0.28, 1.4]];
  const tierM = new THREE.MeshStandardMaterial({ color: 0x15233a, metalness: 0.7, roughness: 0.25 });
  tiers.forEach(([f, h], i) => {
    const w = SW * f, d = SD * f * 0.8;
    box(w, h, d, tierM, 0, y + h / 2, pz);
    outline(new THREE.BoxGeometry(w + 0.02, h, d + 0.02), new THREE.Vector3(0, y + h / 2, pz));
    const ribM = new THREE.MeshBasicMaterial({ color: GOLD_HOT }); ribM.userData.base = new THREE.Color(GOLD_HOT); roofGlow.push(ribM);
    const ribs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, h * 0.86, 0.06), ribM, 8);
    [-0.3, -0.1, 0.1, 0.3].forEach((u, k) => {
      ribs.setMatrixAt(k * 2, FM.makeTranslation(u * w, y + h / 2, pz + d / 2 + 0.03));
      ribs.setMatrixAt(k * 2 + 1, FM.makeTranslation(u * w, y + h / 2, pz - d / 2 - 0.03));
    });
    roof.add(ribs);
    if (i === 0) cssLabel("MAC TOWER", "lbl sign", roof, new THREE.Vector3(0, y + h / 2, pz + d / 2 + 0.06), [0.5, 0.5]);
    y += h;
  });

  // glass pyramid lantern with a breathing inner glow
  const pyrH = 3.2, pyrR = SW * 0.28 * 0.62;
  const pyr = new THREE.Mesh(new THREE.ConeGeometry(pyrR, pyrH, 4, 1), new THREE.MeshStandardMaterial({ color: 0x2b4466, metalness: 0.9, roughness: 0.1, transparent: true, opacity: 0.55 }));
  pyr.rotation.y = Math.PI / 4; pyr.position.set(0, y + pyrH / 2, pz); roof.add(pyr);
  const pe = outline(pyr.geometry, pyr.position); pe.rotation.y = Math.PI / 4;
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(pyrR * 0.32, 0), new THREE.MeshBasicMaterial({ color: GOLD_HOT }));
  core.position.set(0, y + pyrH * 0.32, pz); roof.add(core); roof.userData.core = core;
  // backup-health crown: a glowing ring round the lantern and a light beam from the spire tip
  const crownRing = new THREE.Mesh(new THREE.TorusGeometry(pyrR * 1.18, 0.11, 10, 64), new THREE.MeshBasicMaterial({ color: 0x3ddc84, transparent: true }));
  crownRing.rotation.x = Math.PI / 2; crownRing.position.set(0, y + 0.08, pz); roof.add(crownRing); roof.userData.crownRing = crownRing;
  const hbGeo = new THREE.CylinderGeometry(1.4, 0.12, 70, 20, 1, true); hbGeo.translate(0, 35, 0);
  const healthBeam = new THREE.Mesh(hbGeo, new THREE.MeshBasicMaterial({ color: 0x3ddc84, transparent: true, opacity: 0.15, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  healthBeam.position.set(0, y + pyrH + 5.8, pz); roof.add(healthBeam); roof.userData.healthBeam = healthBeam;

  // gold spire + aviation light
  const sh = 6;
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.14, sh, 10), gold);
  spire.position.set(0, y + pyrH + sh / 2 - 0.2, pz); roof.add(spire);
  for (const k of [0.25, 0.5, 0.75]) box(0.34 - k * 0.2, 0.06, 0.34 - k * 0.2, gold, 0, y + pyrH - 0.2 + sh * k, pz);
  const tipLight = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 8), new THREE.MeshBasicMaterial({ color: 0xff5544 }));
  tipLight.position.set(0, y + pyrH + sh - 0.1, pz); roof.add(tipLight); roof.userData.tip = tipLight;

  // searchlights: four soft beams sweeping the sky from the terrace corners (night only)
  const beamTex = (() => {
    const c = document.createElement("canvas"); c.width = 4; c.height = 128;
    const g = c.getContext("2d"), gr = g.createLinearGradient(0, 128, 0, 0);
    gr.addColorStop(0, "rgba(255,230,180,0.35)"); gr.addColorStop(0.35, "rgba(255,230,180,0.12)"); gr.addColorStop(1, "rgba(255,230,180,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 4, 128);
    return new THREE.CanvasTexture(c);
  })();
  const beamM = new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const beamGeo = new THREE.CylinderGeometry(1.6, 0.08, 80, 16, 1, true); beamGeo.translate(0, 40, 0);
  roof.userData.beams = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], k) => {
    const pivot = new THREE.Group(); pivot.position.set(sx * (SW / 2 - 0.4), 0.6, sz * (SD / 2 - 0.4)); roof.add(pivot);
    pivot.add(new THREE.Mesh(beamGeo, beamM));
    box(0.35, 0.3, 0.35, gold, pivot.position.x, 0.75, pivot.position.z);
    return { pivot, ph: k * 1.7 };
  });
  roof.userData.beamM = beamM;
}
const HEALTH_HEX = { ok: 0x3ddc84, stale: 0xffb020, failed: 0xff3344, unknown: 0xdfe8ff };
const RED = new THREE.Color(0xff3344), AMBER = new THREE.Color(0xffb020);
function updateRoof(t, lamps) {
  const { beams, core, warm, pool, crownRing, healthBeam } = roof.userData;
  const hp = health === "failed" ? 0.5 + 0.5 * Math.sin(t * 6) : health === "stale" ? 0.5 + 0.5 * Math.sin(t * 2.2) : 0.5 + 0.5 * Math.sin(t * 1.1);
  crownRing.material.color.setHex(HEALTH_HEX[health]).multiplyScalar(0.55 + 0.6 * hp);
  core.material.color.setHex(health === "ok" ? 0xffd28a : HEALTH_HEX[health]).multiplyScalar(0.7 + 0.4 * hp);
  healthBeam.material.color.setHex(HEALTH_HEX[health]);
  healthBeam.material.opacity = (0.05 + 0.16 * lamps) * (0.6 + 0.4 * hp);
  roof.userData.tip.material.color.setHex(health === "ok" ? 0xff5544 : HEALTH_HEX[health]);
  for (const b of beams) b.pivot.rotation.set(0.32 * Math.sin(t * 0.35 + b.ph), 0, 0.32 * Math.cos(t * 0.28 + b.ph));
  roof.userData.beamM.opacity = 0.22 * lamps;
  core.scale.setScalar(0.9 + 0.15 * Math.sin(t * 1.6)); core.rotation.y = t * 0.6;
  warm.material.opacity = 0.08 + 0.25 * lamps;
  pool.material.emissiveIntensity = 0.2 + 0.3 * lamps + 0.05 * Math.sin(t * 1.3);
  for (const m of roofGlow) {                 // gold LED outlines blush red / amber when the backup is in trouble
    m.color.copy(m.userData.base);
    if (health === "failed") m.color.lerp(RED, 0.8 * hp); else if (health === "stale") m.color.lerp(AMBER, 0.35 * hp);
    m.color.multiplyScalar(0.6 + 0.5 * lamps);
  }
}
function antenna(title, sub, hex, x, z, hgt) {
  const g = new THREE.Group(); g.position.set(x, 0.59 + PENT_H + 0.18, z); roof.add(g);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, hgt, 8), new THREE.MeshStandardMaterial({ color: 0x9fb2cc, metalness: 0.8, roughness: 0.3 }));
  mast.position.y = hgt / 2; g.add(mast);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 16), new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1.4 }));
  ball.position.y = hgt + 0.3; g.add(ball);
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.78, 48), new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
  halo.rotation.x = Math.PI / 2; ball.add(halo);
  cssLabel(`<b>${title}</b><br><span>${sub}</span>`, "lbl beacon", ball, new THREE.Vector3(0, 0.9, 0));
  ball.userData.info = { title, lines: [sub], tags: [] };
  ball.userData.halo = halo;
  pickables.push(ball);
  return ball;
}

// ---------- contents: Sảnh = the guide ----------
let guideMesh;
{
  const g = floors[0];
  guideMesh = block({ w: 7, h: 0.8, d: 2.4, hex: "#ff9b54", x: 0, z: -0.8, parent: g, glow: 0.15,
    info: { title: T.guide, lines: ["Bản đồ máy + quy tắc cho AI agent", `Được backup lên ${data.backup.remote ?? T.backupRemote}`], tags: ["nguồn sự thật"] } });
  groundText(T.guide, { x: 0, z: 1.0, h: 0.6, color: "#ffd2b0", parent: g });
  const files = data.guide.files.concat(["tower/"]);
  const fw = 1.25, gap = 0.25, total = files.length * fw + (files.length - 1) * gap;
  const about = { "README.md": "Bản đồ thư mục", "AGENTS.md": "Quy tắc cho AI agent",
    "INVENTORY.md": "Danh sách repo, venv, dịch vụ (tự sinh)", "scripts/": "inventory.py, export_map.py",
    "logs/": "Nhật ký di chuyển + hoàn tác, log backup", "backup/": "backup.sh + filter.txt", "tower/": "Trang 3D này" };
  files.forEach((f, i) => {
    const x = -total / 2 + fw / 2 + i * (fw + gap);
    block({ w: fw, h: 0.22, d: 0.9, hex: "#ffc79e", x, z: 2.3, parent: g, info: { title: f, lines: [about[f] ?? ""], tags: [] } });
    groundText(f, { x, z: 3.1, h: 0.26, maxW: fw + gap, color: "#ffd9bd", weight: 500, parent: g });
  });
}

// Tầng 2: groups
const groupMesh = {}, pills = [];
for (const t of districts) {
  const g = t.g, hex = PALETTE[g.category] ?? PALETTE.other;
  const bodyD = t.d - STRIP - 0.25;
  const h = logH(g.kb, 0.3, 0.5);
  groupMesh[g.id] = block({ w: t.w - 0.3, h, d: bodyD, hex, x: t.x + t.w / 2, z: t.z + 0.15 + bodyD / 2, parent: floors[2],
    info: { title: g.name, lines: [`Dung lượng: ${g.size}`, `${g.repos} repo · ${g.venvs} venv`,
      g.hidden_children ? "Thư mục con được ẩn ở bản công khai" : `${g.children.length} thư mục con`],
    tags: [CAT_NAME[g.category] ?? g.category, g.backup ? "☁ có backup" : "không backup", g.locked ? "🔒 không di chuyển" : ""] } });
  groupMesh[g.id].userData.group = g;
  const name = `${g.locked ? "🔒 " : ""}${g.name}`;
  groundText(name, { x: t.x + t.w / 2, z: t.z + t.d - STRIP / 2, h: 0.62, maxW: t.w - 0.2, color: col(hex, 0.55).getStyle(), parent: floors[2] });
  const p = cssLabel(name, "lbl pill", groupMesh[g.id], new THREE.Vector3(0, h / 2 + 0.05, bodyD / 2), [0.5, 1]);
  p.element.style.setProperty("--c", hex);
  pills.push(p); groupMesh[g.id].userData.pill = p;
  for (const f of [floors[2], floors[3], floors[4]]) rect(t.x, t.z, t.w, t.d, col(hex, 0.3), f === floors[2] ? 0.7 : 0.4, f);
  for (const f of [floors[3], floors[4]])
    groundText(g.name, { x: t.x + t.w / 2, z: t.z + t.d - STRIP / 2, h: 0.5, maxW: t.w - 0.2, color: col(hex, 0.3).getStyle(), weight: 500, parent: f })
      .material.opacity = 0.55;
}

// Tầng 3 + 4: children, repos, venvs
const subLabels = [], ghAnchors = [];
function pin(mesh, x, y, z, info) {
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.userData.info = info; mesh.userData.floor = 4;
  floors[4].add(mesh); pickables.push(mesh);
  return mesh;
}
for (const t of districts) {
  const g = t.g, hex = PALETTE[g.category] ?? PALETTE.other;
  g.children.forEach((c, i) => {
    const p = cellPos(t, i);
    const h = logH(c.kb, 0.14, 0.42);
    const hidden = c.name === null;
    const m = block({ w: CELL * 0.7, h, d: CELL * 0.7, hex, x: p.x, z: p.z, parent: floors[3], ghost: hidden,
      info: { title: hidden ? `${g.name} / (ẩn tên)` : `${g.name} / ${c.name}`,
        lines: [`Dung lượng: ${c.size}`, c.repos ? `${c.repos} git repo bên trong` : ""],
        tags: [c.venv ? "🔒 có venv" : "", c.github ? "GitHub" : ""] } });
    m.userData.child = c; m.userData.parentGroup = g;
    if (!hidden) subLabels.push(cssLabel(c.name, "lbl small", m, new THREE.Vector3(0, h / 2 + 0.15, 0)));
    if (c.repos) {
      const r = 0.17 + 0.04 * Math.min(c.repos, 6);
      const cyl = pin(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.75, 24), new THREE.MeshStandardMaterial({
        color: c.github ? 0xf2f6ff : 0x7f8ea3, roughness: 0.35, emissive: c.github ? 0x223355 : 0x000000 })),
        p.x - (c.venv ? 0.28 : 0), 0.375, p.z,
        { title: c.repo_names?.length ? c.repo_names.join(", ") : `${c.repos} git repo`,
          lines: [hidden ? "Tên repo được ẩn" : `${g.name} / ${c.name}`], tags: [c.github ? "remote GitHub" : "local / remote khác"] });
      if (c.github) ghAnchors.push(cyl);
    }
    if (c.venv) pin(new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.62, 4), new THREE.MeshStandardMaterial({
      color: 0xff6b6b, roughness: 0.45, emissive: 0x3a0a0a })), p.x + (c.repos ? 0.3 : 0), 0.31, p.z,
      { title: "venv Python", lines: ["Di chuyển thư mục cha sẽ làm hỏng venv"], tags: ["🔒"] });
  });
  if (!g.children.length && (g.repos || g.venvs))
    pin(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.75, 24), new THREE.MeshStandardMaterial({ color: 0x7f8ea3, emissive: 0x000000 })),
      t.x + t.w / 2, 0.375, t.z + (t.d - STRIP) / 2,
      { title: `${g.name}: ${g.repos} repo · ${g.venvs} venv`, lines: ["Chi tiết được ẩn"], tags: [] });
}

// Tầng 1: services, wired to what they depend on
const svcLinks = [];
{
  const n = data.services.length, step = 3.6;
  data.services.forEach((s, i) => {
    const x = (i - (n - 1) / 2) * step;
    const m = block({ w: 1.3, h: 1.9, d: 1.0, hex: "#2c5a45", x, z: 0, parent: floors[1], glow: 0.12,   // a server rack per service
      info: { title: s.name, lines: [s.target ? `Phụ thuộc: ${s.target}` : "Tác vụ nền theo lịch"], tags: ["launchd agent"] } });
    groundText("⚙ " + s.name, { x, z: 1.35, h: 0.34, maxW: step - 0.2, color: "#b9f0cc", parent: floors[1] });
    const target = s.target === T.guide ? guideMesh : groupMesh[s.target];
    if (target) svcLinks.push({ from: m, to: target, kind: s.target === T.guide ? "down" : "up" });
  });
}

const github = antenna("GitHub", `${ghAnchors.length} thư mục có repo trên GitHub`, 0xdfe8ff, -SW * 0.32, -SD * 0.25, 4.2);
// the exporter does not know the backup schedule and writes "—"; say nothing rather than "Mỗi —"
const SCHED = data.backup.schedule && data.backup.schedule !== "—" ? data.backup.schedule : "";
const EXCL = data.backup.excluded.length ? data.backup.excluded.join(", ") : "không có";
const drive = antenna(data.backup.remote ?? T.backupRemote, SCHED ? `backup ${SCHED}` : "backup", 0x4fd486, SW * 0.32, -SD * 0.25, 3.2);
drive.userData.info.lines.push("Không backup: " + EXCL);

// ---------- links ----------
const dashed = hex => new THREE.LineDashedMaterial({ color: hex, dashSize: 0.4, gapSize: 0.22, transparent: true, opacity: 0.9 });
const thin = hex => new THREE.LineBasicMaterial({ color: hex, transparent: true, opacity: 0.3 });
const links = [
  ...svcLinks.map(l => ({ ...l, mat: dashed(0x5ad68a) })),
  ...districts.filter(t => t.g.backup).map(t => ({ from: groupMesh[t.g.id], to: drive, mat: thin(0x4fd486), kind: "detail" })),
  ...ghAnchors.map(a => ({ from: a, to: github, mat: thin(0xdfe8ff), kind: "detail" })),
];
for (const L of links) {
  L.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), L.mat);
  L.line.visible = false;
  scene.add(L.line);
}
const va = new THREE.Vector3(), vb = new THREE.Vector3();
const halfH = o => (o.geometry?.parameters?.height ?? 0) / 2;
function updateLinks() {
  for (const L of links) {
    if (!L.line.visible) continue;
    L.from.getWorldPosition(va); L.to.getWorldPosition(vb);
    if (L.kind === "down") { va.y -= halfH(L.from); vb.y += halfH(L.to); }
    else if (L.kind === "up") { va.y += halfH(L.from); vb.y -= halfH(L.to); }
    else va.y += halfH(L.from);
    L.line.geometry.setFromPoints([va.clone(), vb.clone()]);
    L.line.computeLineDistances();
  }
}

// ---------- environment: time of day (real clock), weather (backup health), data flowing out ----------
// Weather is a status light: clear = last backup succeeded within a week, mist = overdue, rain = last run failed.
const qs = new URLSearchParams(location.search);
const C = h => new THREE.Color(h), V = (x, y, z) => new THREE.Vector3(x, y, z);
const PRESETS = {
  night: { top: C(0x03070f), mid: C(0x0b1830), bot: C(0x1a2e52), fog: C(0x0b1830), dens: 0.0055, hSky: C(0xcfe0ff), hGnd: C(0x0a1426), hInt: 1.0,
    sunC: C(0xdfe9ff), sunI: 1.5, sunPos: V(-25, 60, 35), exp: 1.05, bloom: 0.6, win: 0.34, lamps: 1, stars: 1, moon: 1, sun: 0,
    bldg: C(0x0f1a2c), asph: C(0x0a0f18), curb: C(0x152033) },
  dawn: { top: C(0x1d3a6b), mid: C(0x7d7aa8), bot: C(0xf2a774), fog: C(0x8a7f9c), dens: 0.0045, hSky: C(0xffd9c0), hGnd: C(0x30283a), hInt: 1.25,
    sunC: C(0xffb27a), sunI: 2.0, sunPos: V(62, 16, 38), exp: 1.0, bloom: 0.45, win: 0.18, lamps: 0.45, stars: 0.12, moon: 0.2, sun: 1,
    bldg: C(0x2a3348), asph: C(0x1c2230), curb: C(0x3a4458) },
  day: { top: C(0x2f6fd0), mid: C(0x7fb2ea), bot: C(0xd6e8f7), fog: C(0xbcd4ea), dens: 0.0032, hSky: C(0xeaf3ff), hGnd: C(0x5a6a80), hInt: 1.6,
    sunC: C(0xfff6e8), sunI: 2.8, sunPos: V(32, 78, 40), exp: 0.95, bloom: 0.22, win: 0.03, lamps: 0, stars: 0, moon: 0, sun: 1,
    bldg: C(0x55657e), asph: C(0x3a4250), curb: C(0x6b7688) },
  dusk: { top: C(0x14204a), mid: C(0x6a4a7a), bot: C(0xff8a50), fog: C(0x5a4566), dens: 0.005, hSky: C(0xffc0a0), hGnd: C(0x251a2e), hInt: 1.1,
    sunC: C(0xff8a4a), sunI: 1.8, sunPos: V(-70, 14, -30), exp: 1.0, bloom: 0.55, win: 0.3, lamps: 0.85, stars: 0.3, moon: 0.4, sun: 1,
    bldg: C(0x1e2438), asph: C(0x141824), curb: C(0x2a3046) },
};
const mixEnv = (a, b, k) => Object.fromEntries(Object.keys(a).map(key => {
  const x = a[key], y = b[key];
  return [key, x.isColor || x.isVector3 ? x.clone().lerp(y, k) : x + (y - x) * k];
}));
// hour → preset blend, so "auto" drifts through dawn and dusk instead of snapping
const KEYS = [[0, "night"], [5, "night"], [6.2, "dawn"], [7.6, "day"], [16.6, "day"], [18.1, "dusk"], [19.6, "night"], [24, "night"]];
function presetAt(h) {
  for (let i = 0; i < KEYS.length - 1; i++) {
    const [h0, a] = KEYS[i], [h1, b] = KEYS[i + 1];
    if (h >= h0 && h <= h1) return mixEnv(PRESETS[a], PRESETS[b], h1 === h0 ? 0 : (h - h0) / (h1 - h0));
  }
  return PRESETS.night;
}
const nowHour = () => qs.has("hour") ? +qs.get("hour") : new Date().getHours() + new Date().getMinutes() / 60;

// backup health → weather
const last = data.backup.last;
const lastAt = last ? new Date(last.at.replace(" ", "T")) : null;
const ageDays = lastAt ? (Date.now() - lastAt) / 864e5 : Infinity;
const health = ["ok", "stale", "failed", "unknown"].includes(qs.get("backup")) ? qs.get("backup")   // ?backup=failed to preview
  : !last ? "unknown" : !last.ok ? "failed" : ageDays > 8 ? "stale" : "ok";
const autoWeather = { ok: "clear", stale: "mist", failed: "rain", unknown: "mist" }[health];
const syncing = (() => { const d = new Date(); return d.getDay() === 0 && d.getHours() >= 21; })();   // Sunday 21:00 run

const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const SKY_MODES = ["auto", "day", "dusk", "night"], WX_MODES = ["auto", "clear", "mist", "rain", "snow"];
let skyMode = qs.get("sky") ?? store.get("tower.sky") ?? "auto";
let wxMode = qs.get("weather") ?? store.get("tower.wx") ?? "auto";
if (!SKY_MODES.includes(skyMode)) skyMode = "auto";
if (!WX_MODES.includes(wxMode)) wxMode = "auto";

// rain: streaks animated entirely in the vertex shader, following the camera target
const rain = (() => {
  const n = 4000, pos = new Float32Array(n * 6), tail = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = (Math.random() - 0.5) * 150, y = Math.random() * 90, z = (Math.random() - 0.5) * 150;
    pos.set([x, y, z, x, y, z], i * 6); tail[i * 2 + 1] = 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("tail", new THREE.BufferAttribute(tail, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { time: { value: 0 }, amount: { value: 0 }, center: { value: new THREE.Vector3() } },
    vertexShader: `attribute float tail; uniform float time; uniform vec3 center; varying float vT;
      void main(){ vec3 p = position; p.y = mod(position.y - time * 48.0, 90.0) - 1.0 + tail * 1.5; p.x += center.x + tail * 0.18; p.z += center.z;
        vT = tail; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform float amount; varying float vT; void main(){ gl_FragColor = vec4(0.72, 0.82, 0.96, amount * (0.15 + 0.4 * vT)); }`,
  });
  const l = new THREE.LineSegments(g, m); l.frustumCulled = false; l.visible = false; scene.add(l);
  return l;
})();

// snow: soft flakes drifting down round the camera target, swaying in the vertex shader
const snow = (() => {
  const n = 5000, pos = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) { pos.set([(Math.random() - 0.5) * 160, Math.random() * 90, (Math.random() - 0.5) * 160], i * 3); seed[i] = Math.random() * 6.28; }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { time: { value: 0 }, amount: { value: 0 }, center: { value: new THREE.Vector3() } },
    vertexShader: `attribute float seed; uniform float time; uniform vec3 center;
      void main(){ vec3 p = position; p.y = mod(position.y - time * (2.2 + seed * 0.25), 90.0) - 1.0;
        p.x += center.x + sin(time * 0.7 + seed * 3.0) * 1.2; p.z += center.z + cos(time * 0.5 + seed * 2.0) * 1.2;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = clamp(260.0 / -mv.z, 1.5, 7.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float amount; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(0.95, 0.97, 1.0, amount * (1.0 - d * 1.6)); }`,
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.visible = false; scene.add(pts);
  return pts;
})();
const SNOW_C = new THREE.Color(0xc9d4e2);

// Google Drive: a cloud above the Drive antenna, packets rising into it
const driveCloud = new THREE.Group(); scene.add(driveCloud);
{
  const mat = new THREE.MeshStandardMaterial({ color: 0xe6f0ff, emissive: 0x4fd486, emissiveIntensity: 0.18, roughness: 0.9, transparent: true, opacity: 0.92, flatShading: true });
  for (const [x, y, z, r] of [[0, 0, 0, 2.4], [2.4, -0.4, 0.3, 1.8], [-2.3, -0.5, -0.2, 1.7], [1.0, 1.1, -0.4, 1.6], [-0.9, 0.9, 0.6, 1.5], [3.9, -0.9, 0, 1.1], [-3.8, -1.0, 0.2, 1.0]]) {
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mat); s.position.set(x, y, z); driveCloud.add(s);
  }
  driveCloud.userData.mat = mat;
  cssLabel(`<b>MacBackup</b>`, "lbl small", driveCloud, new THREE.Vector3(0, 3.2, 0));
}
// GitHub: a small satellite orbiting the city, packets beamed up to it
const sat = new THREE.Group(); scene.add(sat);
{
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.8), new THREE.MeshStandardMaterial({ color: 0xc9d6ea, metalness: 0.8, roughness: 0.3 }));
  const panelM = new THREE.MeshStandardMaterial({ color: 0x1d3f7a, emissive: 0x3a6fd8, emissiveIntensity: 0.6, metalness: 0.4, side: THREE.DoubleSide });
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.3), panelM); p.position.x = s * 2.5; sat.add(p); }
  const dish = new THREE.Mesh(new THREE.ConeGeometry(0.6, 0.5, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
  dish.rotation.x = Math.PI; dish.position.y = -0.9; sat.add(body, dish);
  const blink = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), new THREE.MeshBasicMaterial({ color: 0x9cc3ff }));
  blink.position.y = 0.8; sat.add(blink); sat.userData.blink = blink;
}
function packets(n, hex, size) {
  const m = new THREE.InstancedMesh(new THREE.OctahedronGeometry(size, 0), new THREE.MeshBasicMaterial({ color: hex }), n);
  m.frustumCulled = false; scene.add(m);
  return m;
}
const drivePk = packets(36, 0x4fd486, 0.22), ghPk = packets(14, 0xeaf2ff, 0.18);
const pa = new THREE.Vector3(), pb = new THREE.Vector3(), pc = new THREE.Vector3(), pq = new THREE.Vector3();
const PM = new THREE.Matrix4(), PQ = new THREE.Quaternion(), PS = new THREE.Vector3();
function stream(mesh, from, to, t, { rate, shown, bend, fail = false }) {
  pc.lerpVectors(from, to, 0.5).add(bend);
  for (let i = 0; i < mesh.count; i++) {
    let u = (t * rate + i / mesh.count) % 1, s = i < shown ? 1 : 0;
    if (fail && u > 0.55) s *= Math.max(0, 1 - (u - 0.55) * 8);          // failed runs fizzle out halfway
    const a = 1 - u;
    pq.copy(from).multiplyScalar(a * a).addScaledVector(pc, 2 * a * u).addScaledVector(to, u * u);
    PQ.setFromAxisAngle(PS.set(0, 1, 0), t * 3 + i);
    mesh.setMatrixAt(i, PM.compose(pq, PQ, PS.setScalar(s * (0.6 + 0.4 * Math.sin(u * Math.PI)))));
  }
  mesh.instanceMatrix.needsUpdate = true;
}

// put backup health on the Drive antenna's card
drive.userData.info.lines.push(last ? `Lần gần nhất: ${last.at} · ${last.ok ? "thành công" : "LỖI"}` : "Chưa có log backup");

let env = presetAt(nowHour()), envTarget = env, flash = 0, nextFlash = 4, wxAmt = { mist: 0, rain: 0, snow: 0 };
const skyNow = () => skyMode === "auto" ? (h => h < 6 || h >= 19.6 ? "night" : h < 7.6 ? "dawn" : h < 16.6 ? "day" : "dusk")(nowHour()) : skyMode;
const wxNow = () => wxMode === "auto" ? autoWeather : wxMode;
function retarget() { envTarget = skyMode === "auto" ? presetAt(nowHour()) : PRESETS[skyMode]; }
setInterval(retarget, 60000);

const grey = C(0x2a3442), mistC = C(0x8593a6);
const CANAL_DAY = new THREE.Color(0x3f8fb0), CANAL_NIGHT = new THREE.Color(0x061322), CANAL_DAY_EM = new THREE.Color(0x1d5f7a), CANAL_NIGHT_EM = new THREE.Color(0x0a2340);
function applyEnv(e, t) {
  const rainK = wxAmt.rain, snowK = wxAmt.snow, mistK = Math.max(wxAmt.mist, rainK * 0.8, snowK * 0.6);
  const u = city.sky.material.uniforms;
  u.top.value.copy(e.top).lerp(grey, rainK * 0.7);
  u.mid.value.copy(e.mid).lerp(mistC, mistK * 0.45).lerp(grey, rainK * 0.5);
  u.bot.value.copy(e.bot).lerp(mistC, mistK * 0.55).lerp(grey, rainK * 0.4);
  const fogC = e.fog.clone().lerp(u.bot.value, 0.35 + 0.4 * mistK);
  scene.fog.color.copy(fogC); scene.background.copy(fogC);
  scene.fog.density = e.dens * (1 + 1.6 * mistK + 0.4 * rainK);
  hemi.color.copy(e.hSky); hemi.groundColor.copy(e.hGnd);
  hemi.intensity = e.hInt * (1 - 0.25 * rainK) + flash * 3;
  moon.color.copy(e.sunC); moon.intensity = e.sunI * (1 - 0.55 * Math.max(rainK, mistK * 0.7));
  moon.position.copy(e.sunPos);
  renderer.toneMappingExposure = e.exp;
  bloom.strength = e.bloom;
  for (const m of city.winMats) { m.emissiveIntensity = e.win; m.color.copy(e.bldg); }
  city.asphalt.color.copy(e.asph).lerp(C(0x05080d), rainK * 0.4);
  city.asphalt.roughness = 0.95 - 0.6 * rainK;                    // wet streets shine
  city.curb.color.copy(e.curb).lerp(SNOW_C, snowK * 0.75);
  city.asphalt.color.lerp(SNOW_C, snowK * 0.45);
  city.heads.color.setRGB(1, 0.85, 0.63).multiplyScalar(0.25 + 0.75 * e.lamps);
  city.pools.opacity = e.lamps;
  for (const m of city.lampMats) m.opacity = 0.25 + 0.75 * e.lamps;
  updateRoof(t, e.lamps);
  // water: teal and lighter by day (so it no longer reads as asphalt), deep navy mirror at night
  city.canal.color.lerpColors(CANAL_DAY, CANAL_NIGHT, e.lamps);
  city.canal.emissive.lerpColors(CANAL_DAY_EM, CANAL_NIGHT_EM, e.lamps);
  city.canal.metalness = 0.15 + 0.6 * e.lamps; city.canal.roughness = 0.18 - 0.08 * e.lamps;
  city.canal.emissiveIntensity = 0.25 + 0.1 * e.lamps;
  city.stars.material.opacity = 0.8 * e.stars * (1 - Math.max(mistK, rainK));
  city.moonSprite.material.opacity = city.moonCore.material.opacity = e.moon * (1 - 0.8 * Math.max(mistK, rainK));
  city.sun.material.opacity = e.sun * (1 - 0.85 * Math.max(mistK, rainK));
  city.sun.position.copy(e.sunPos).normalize().multiplyScalar(330);
  city.sun.material.color.copy(e.sunC);
  rain.material.uniforms.amount.value = rainK;
  rain.visible = rainK > 0.01;
  snow.material.uniforms.amount.value = snowK; snow.visible = snowK > 0.01;
}

const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
let envLast = 0;
function updateEnv(t) {
  const dt = Math.min(0.05, t - envLast); envLast = t;
  env = mixEnv(env, envTarget, 0.04);
  const w = wxNow();
  wxAmt.rain += ((w === "rain" ? 1 : 0) - wxAmt.rain) * 0.03;
  wxAmt.mist += ((w === "mist" ? 1 : 0) - wxAmt.mist) * 0.03;
  wxAmt.snow += ((w === "snow" ? 1 : 0) - wxAmt.snow) * 0.02;
  snow.material.uniforms.time.value = t; snow.material.uniforms.center.value.copy(controls.target);
  // lightning only in a real storm
  if (wxAmt.rain > 0.5 && t > nextFlash) { flash = 1; nextFlash = t + 6 + Math.random() * 9; }
  flash = Math.max(0, flash - dt * 6) * (Math.random() < 0.2 ? 0.4 : 1);
  applyEnv(env, t);
  rain.material.uniforms.time.value = t;
  rain.material.uniforms.center.value.copy(controls.target);

  drive.getWorldPosition(tmpA);
  driveCloud.position.set(tmpA.x + 7, tmpA.y + 20 + Math.sin(t * 0.4) * 0.6, tmpA.z - 6);
  driveCloud.userData.mat.emissiveIntensity = (health === "failed" ? 0 : 0.12) + (syncing ? 0.25 + 0.15 * Math.sin(t * 4) : 0);
  driveCloud.userData.mat.emissive.set(health === "failed" ? 0xff5544 : 0x4fd486);
  tmpB.copy(driveCloud.position).y -= 1.6;
  drivePk.material.color.set(health === "failed" ? 0xff5544 : 0x4fd486);
  stream(drivePk, tmpA, tmpB, t, { rate: syncing ? 0.35 : 0.1, shown: syncing ? 36 : 7, bend: PS.set(-3, 2, 3).clone(), fail: health === "failed" });

  const R = 70, a = t * 0.04;
  sat.position.set(Math.cos(a) * R, FLOORS.length * STORY + 34, Math.sin(a) * R);
  sat.lookAt(0, sat.position.y, 0);
  sat.userData.blink.visible = Math.sin(t * 5) > 0.6;
  github.getWorldPosition(tmpA);
  tmpB.copy(sat.position).y -= 1;
  stream(ghPk, tmpA, tmpB, t, { rate: 0.08, shown: 14, bend: PS.set(0, 6, 0).clone() });
}

// header chips + toolbar buttons
const SKY_LABEL = { auto: "Tự động", day: "Ngày", dusk: "Hoàng hôn", night: "Đêm" };
const PHASE_LABEL = { night: "Đêm", dawn: "Bình minh", day: "Ngày", dusk: "Hoàng hôn" };
const WX_LABEL = { auto: "Theo backup", clear: "Quang", mist: "Sương mù", rain: "Mưa", snow: "Tuyết" };
const fmtDay = at => at ? `${at.slice(8, 10)}/${at.slice(5, 7)} ${at.slice(11, 16)}` : "";
const HEALTH = {
  ok: ["ok", `Backup ổn · ${fmtDay(last?.at).slice(0, 5)}`],
  stale: ["warn", `Backup quá hạn · ${Math.floor(ageDays)} ngày`],
  failed: ["bad", `Backup lỗi · ${fmtDay(last?.at)}`],
  unknown: ["warn", "Chưa có log backup"],
}[health];
function renderEnvUI() {
  const phase = skyNow();
  $("env-sky").innerHTML = `<i class="ico-${phase}"></i>${PHASE_LABEL[phase]}${skyMode === "auto" ? "" : " · ghim"}`;
  $("env-health").className = `chip ${HEALTH[0]}`;
  $("env-health").innerHTML = `<i></i>${HEALTH[1]}${syncing ? " · đang đồng bộ" : ""}${wxMode === "auto" ? "" : ` · xem thử ${WX_LABEL[wxMode].toLowerCase()}`}`;
  $("t-sky-tt").textContent = `Thời gian: ${SKY_LABEL[skyMode]} (N)`;
  $("t-wx-tt").textContent = `Thời tiết: ${WX_LABEL[wxMode]} (W)`;
  $("t-sky").setAttribute("aria-pressed", String(skyMode !== "auto"));
  $("t-wx").setAttribute("aria-pressed", String(wxMode !== "auto"));
}
function cycleSky() { skyMode = SKY_MODES[(SKY_MODES.indexOf(skyMode) + 1) % SKY_MODES.length]; store.set("tower.sky", skyMode); retarget(); renderEnvUI(); }
function cycleWx() { wxMode = WX_MODES[(WX_MODES.indexOf(wxMode) + 1) % WX_MODES.length]; store.set("tower.wx", wxMode); renderEnvUI(); }
$("t-sky").onclick = $("env-sky").onclick = cycleSky;
$("t-wx").onclick = $("env-health").onclick = cycleWx;
addEventListener("keydown", e => {
  if (e.target.tagName === "INPUT" || e.metaKey || e.ctrlKey || document.querySelector(".scrim.on")) return;
  if (e.key === "n" || e.key === "N") cycleSky();
  else if (e.key === "w" || e.key === "W") cycleWx();
});
retarget(); env = envTarget; wxAmt[wxNow()] = 1; renderEnvUI();

// ---------- state: closed → open → floor ----------
let mode = "closed", focus = null;
let open = 0, openGoal = 0;                       // 0 = closed building, 1 = exploded
const gapOf = k => STORY + (OPEN - STORY) * k;
function place() {
  const gap = gapOf(open);
  floors.forEach((f, i) => (f.position.y = i * gap));
  roof.position.y = (FLOORS.length - 1) * gap + STORY + open * 9;   // lift the crown well clear of the open storeys
  for (const fac of facades) {
    const k = 1 - open;
    fac.visible = k > 0.01;
    const { glass, metal, band } = fac.userData.mats;
    glass.opacity = 0.2 * k; metal.opacity = k; band.opacity = k;
    fac.userData.ceil.material.opacity = 0.16 * k;
    fac.scale.set(1 + open * 0.08, 1, 1 + open * 0.08);
  }
  floors.forEach(f => f.traverse(o => { if (o.userData.openOnly) o.material.opacity = o.userData.openOnly * open; }));
}

const camGoal = { pos: new THREE.Vector3(), target: new THREE.Vector3(), active: false };
function fly(pos, target) { camGoal.pos.copy(pos); camGoal.target.copy(target); camGoal.active = true; }
const closedH = FLOORS.length * STORY + 15;
function view(which) {
  const [p, t] = view0(which);
  const k = Math.max(1, Math.pow(1.25 / camera.aspect, 0.85));   // narrow screens: step back so the tower fits
  return [t.clone().add(p.clone().sub(t).multiplyScalar(k)), t];
}
function view0(which) {
  if (which === "garage") return [new THREE.Vector3(GW / 2 - 4.5, GY + 3.4, GD / 2 - 7.5), new THREE.Vector3(-3, GY + 0.5, -1)];
  if (which === "closed") {
    const d = Math.max(closedH, SW) * 2.3;
    return [new THREE.Vector3(d * 0.6, closedH * 0.25 + d * 0.22, d * 0.85), new THREE.Vector3(0, closedH * 0.4, 0)];
  }
  if (which === "open") {
    const H = (FLOORS.length - 1) * OPEN + STORY + 4;
    const d = Math.max(H, SW) * 1.85;
    return [new THREE.Vector3(d * 0.62, H * 0.45 + d * 0.3, d * 0.9), new THREE.Vector3(0, H * 0.42, 0)];
  }
  const y = which * OPEN;
  return [new THREE.Vector3(SW * 0.55, y + SW * 0.8, SD * 0.5 + SW * 0.85), new THREE.Vector3(0, y + 0.6, 0)];
}
const isFacadeMat = o => o.parent?.userData?.mats !== undefined;
let selected = null;

function setMode(m, f = null, { keepSelection = false } = {}) {
  mode = m; focus = f;
  tip.style.display = "none";
  if (!keepSelection) select(null, { silent: true });
  openGoal = m === "closed" || m === "garage" ? 0 : 1;
  controls.minDistance = m === "garage" ? 2.5 : 6; controls.maxDistance = m === "garage" ? 18 : 220;
  fly(...view(m === "floor" ? f : m));
  controls.autoRotate = m === "closed" && spin;
  if (m !== "closed") $("hint").classList.add("hide");
  $("t-toggle-tt").textContent = m === "closed" ? "Mở tòa nhà (Space)" : "Đóng tòa nhà (Space)";
  renderNav(); renderElevator(); renderInspector();
  applyVisibility();
}
function applyVisibility() {
  const isOpen = mode !== "closed" && mode !== "garage";
  floors.forEach((grp, i) => {
    const dim = mode === "floor" && focus !== i;
    grp.traverse(o => {
      if (o.material && !o.userData.openOnly && !isFacadeMat(o)) {
        if (o.userData.op0 === undefined) o.userData.op0 = o.material.opacity;
        o.material.opacity = dim ? o.userData.op0 * 0.1 : o.userData.op0;
      }
    });
    grp.userData.label.visible = isOpen;
    grp.userData.label.element.classList.toggle("dim", dim);
  });
  pills.forEach(p => { p.visible = isOpen; p.element.classList.toggle("dim", mode === "floor" && focus !== 2); });
  subLabels.forEach(l => (l.visible = isOpen && showSub && (mode !== "floor" || focus === 3)));
  for (const L of links) L.line.visible = isOpen && mode !== "floor" && (L.kind !== "detail" || showLinks);
}

// ---------- selection ----------
function select(mesh, { silent = false } = {}) {
  if (selected) {
    selected.material.emissive.copy(selected.userData.selEm0);
    selected.material.emissiveIntensity = selected.userData.selEi0;
    selected.userData.pill?.element.classList.remove("sel");
  }
  selected = mesh;
  if (mesh) {
    if (hovered === mesh) unhover();
    mesh.userData.selEm0 = mesh.material.emissive.clone();
    mesh.userData.selEi0 = mesh.material.emissiveIntensity;
    mesh.material.emissive.set(0xff9b54); mesh.material.emissiveIntensity = 0.55;
    mesh.userData.pill?.element.classList.add("sel");
  }
  if (!silent) { renderInspector(); renderNav(); }
}
function goTo(mesh) {
  const f = mesh.userData.floor ?? null;
  if (mesh.userData.garage) { if (mode !== "garage") setMode("garage", null, { keepSelection: true }); select(mesh); flyToCar(mesh.userData.car); return; }
  if (f === null) { select(mesh); return; }
  if (!(mode === "floor" && focus === f)) setMode("floor", f, { keepSelection: true });
  select(mesh);
}

// ---------- formatting ----------
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmtGB = kb => kb >= 1048576 ? (kb / 1048576).toFixed(1) + " GB" : Math.max(1, Math.round(kb / 1024)) + " MB";
const totalKB = data.groups.reduce((a, g) => a + g.kb, 0);
const backupKB = data.groups.filter(g => g.backup).reduce((a, g) => a + g.kb, 0);
const item = ({ dot, name, sub, right, attrs = "", cls = "" }) =>
  `<button class="item ${cls}" ${attrs}><span class="dot" style="background:${dot ?? "transparent"}"></span>` +
  `<span class="nm">${esc(name)}${sub ? `<small>${esc(sub)}</small>` : ""}</span><span class="rt">${esc(right ?? "")}</span></button>`;
const head = (eyebrow, title, lead, sw) => `<div class="eyebrow">${esc(eyebrow)}</div>` +
  `<h2>${sw ? `<span class="sw" style="background:${sw}"></span>` : ""}${esc(title)}</h2>${lead ? `<p class="lead">${lead}</p>` : ""}`;

// ---------- inspector ----------
const H_ = $("insp-head"), B_ = $("insp-body");
function renderInspector() {
  if (selected) return renderSelection();
  if (mode === "closed") return renderOverview();
  if (mode === "garage") return renderGarage();
  if (mode === "open") return renderFloors();
  return renderFloor(focus);
}
function renderOverview() {
  H_.innerHTML = head("Tổng quan", T.root, "Mỗi tầng của tòa nhà là một lớp thư mục. Bấm vào tòa nhà để mở các tầng.");
  const top = [...data.groups].sort((a, b) => b.kb - a.kb).slice(0, 5);
  const nb = data.groups.filter(g => g.backup).length;
  B_.innerHTML = `<div class="fade-in">
    <div class="stats">
      <div class="stat"><b>${fmtGB(totalKB)}</b><span>dung lượng</span></div>
      <div class="stat"><b>${data.totals.repos}</b><span>git repo</span></div>
      <div class="stat"><b>${data.totals.venvs}</b><span>venv</span></div>
    </div></div>
    <div class="fade-in"><div class="eyebrow" style="margin-bottom:8px">Lớn nhất</div><div class="bars">
      ${top.map(g => `<div class="bar"><span>${esc(g.name)}</span><span>${esc(g.size)}</span>
        <div class="track"><i style="width:${(g.kb / top[0].kb * 100).toFixed(1)}%;background:${PALETTE[g.category]}"></i></div></div>`).join("")}
    </div></div>
    <div class="fade-in"><div class="eyebrow" style="margin-bottom:8px">Sao lưu</div>
      <div class="kv"><span>${nb}/${data.groups.length} nhóm được backup</span><b>${Math.round(backupKB / totalKB * 100)}%</b></div>
      <div class="meter"><i style="width:${(backupKB / totalKB * 100).toFixed(1)}%"></i></div>
      ${data.backup.last ? `<div class="kv" style="margin-top:8px"><span>Lần gần nhất ${esc(data.backup.last.at)}</span><b style="color:${data.backup.last.ok ? "#5ad68a" : "#ff5544"}">${data.backup.last.ok ? "thành công" : "lỗi"}</b></div>` : ""}
      <p class="note" style="margin:8px 0 0">${SCHED ? `Mỗi ${esc(SCHED)}. ` : ""}Không backup: ${esc(EXCL)}.</p></div>
    <div class="fade-in"><button class="btn primary" id="cta-open">Mở tòa nhà</button></div>
    <div class="fade-in"><div class="eyebrow" style="margin-bottom:8px">Chú giải</div><div class="legend">
      ${Object.entries(CAT_NAME).filter(([k]) => data.groups.some(g => g.category === k))
        .map(([k, v]) => `<span><i style="background:${PALETTE[k]}"></i>${v}</span>`).join("")}</div>
      <p class="note" style="margin:10px 0 0">🔒 có venv hoặc dịch vụ nền, đừng di chuyển · trụ trắng = repo trên GitHub · chóp đỏ = venv${data.anonymised ? " · khối mờ = tên được ẩn" : ""}.</p></div>`;
  $("cta-open").onclick = () => setMode("open");
}
const floorCount = i => [data.guide.files.length + 1, data.services.length, data.groups.length,
  data.groups.reduce((a, g) => a + g.children.length, 0), data.totals.repos + data.totals.venvs][i];
const floorUnit = ["mục", "dịch vụ", "nhóm", "thư mục", "repo + venv"];
function renderFloors() {
  H_.innerHTML = head("Tòa nhà đang mở", "Các tầng", "Chọn một tầng để đi tới. Rê chuột vào khối để xem nhanh, bấm để xem chi tiết.");
  B_.innerHTML = `<div class="list fade-in">${FLOORS.map((f, i) => [f, i]).reverse().map(([f, i]) =>
    item({ dot: "#8fc0ff", name: `${f.name} · ${f.sub}`, sub: floorBlurb[i], right: `${floorCount(i)} ${floorUnit[i]}`, attrs: `data-floor="${i}"` })).join("")}</div>
    <div class="fade-in note">Mẹo: phím <kbd>0</kbd>–<kbd>4</kbd> để đi thẳng tới tầng, <kbd>⌘K</kbd> để tìm thư mục.</div>`;
  B_.querySelectorAll("[data-floor]").forEach(b => (b.onclick = () => setMode("floor", +b.dataset.floor)));
}
const floorBlurb = ["Bản đồ + quy tắc của máy", "Dịch vụ nền (launchd / cron)", `Thư mục cấp 1 trong ${T.root}`,
  "Thư mục cấp 2", "Git repo và môi trường Python"];
function floorItems(i) {
  return pickables.filter(m => m.userData.floor === i && m.userData.info && !m.userData.agent);
}
function renderFloor(i) {
  const f = FLOORS[i];
  H_.innerHTML = head(`${f.name}`, f.sub, floorBlurb[i]);
  let rows = floorItems(i);
  if (i === 2) rows = rows.sort((a, b) => b.userData.group.kb - a.userData.group.kb);
  if (i === 3) rows = rows.sort((a, b) => (a.userData.child.name === null) - (b.userData.child.name === null)
    || (a.userData.parentGroup.name + (a.userData.child.name ?? "")).localeCompare(b.userData.parentGroup.name + (b.userData.child.name ?? "")));
  B_.innerHTML = `<div class="list fade-in">${rows.map((m, k) => {
    const inf = m.userData.info;
    const right = m.userData.group ? m.userData.group.size : m.userData.child ? m.userData.child.size : "";
    return item({ dot: m.userData.hex ?? (inf.tags.includes("🔒") ? "#ff6b6b" : "#dfe8ff"), name: inf.title, sub: inf.lines.filter(Boolean)[0],
      right, attrs: `data-k="${k}"` });
  }).join("")}</div>`;
  B_.querySelectorAll("[data-k]").forEach(b => (b.onclick = () => select(rows[+b.dataset.k])));
}
function renderSelection() {
  const m = selected, inf = m.userData.info, g = m.userData.group, c = m.userData.child, pg = m.userData.parentGroup;
  const f = m.userData.floor;
  H_.innerHTML = head(f !== undefined ? `${FLOORS[f].name} · ${FLOORS[f].sub}` : m.userData.garage ? "Hầm B1 · Supercar Vault" : "Trên mái", inf.title, null, m.userData.hex);
  const tags = inf.tags.filter(Boolean).map(t => `<span class="tag ${t.includes("🔒") ? "warn" : t.includes("☁") ? "ok" : ""}">${esc(t)}</span>`).join("");
  let body = `<div class="fade-in">${inf.lines.filter(Boolean).map(l => `<div class="kv"><span>${esc(l)}</span></div>`).join("")}</div>`;
  if (tags) body += `<div class="tags fade-in">${tags}</div>`;
  const path = g ? `${T.root}/${g.id}` : c && c.name && !data.anonymised ? `${T.root}/${pg.id}/${c.name}` : null;
  if (path && !data.anonymised) body += `<div class="fade-in"><div class="eyebrow" style="margin-bottom:6px">Đường dẫn</div><div class="path">${esc(path)}</div></div>`;
  if (g && g.children.length) {
    const kids = pickables.filter(x => x.userData.parentGroup === g);
    body += `<div class="fade-in"><div class="eyebrow" style="margin-bottom:6px">Thư mục con (${g.children.length})</div><div class="list">${kids.map((k, i) =>
      item({ dot: k.userData.hex, name: k.userData.child.name ?? "(ẩn tên)", right: k.userData.child.size, attrs: `data-kid="${i}"` })).join("")}</div></div>`;
    setTimeout(() => B_.querySelectorAll("[data-kid]").forEach(b => (b.onclick = () => goTo(kids[+b.dataset.kid]))));
  }
  if (c && pg) {
    body += `<div class="row-btns fade-in"><button class="btn" id="sel-parent">↓ Nhóm ${esc(pg.name)}</button></div>`;
    setTimeout(() => ($("sel-parent").onclick = () => goTo(groupMesh[pg.id])));
  }
  body += `<div class="row-btns fade-in"><button class="btn" id="sel-close">Bỏ chọn</button></div>`;
  B_.innerHTML = body;
  $("sel-close").onclick = () => select(null);
}

// ---------- nav / elevator ----------
function renderNav() {
  const parts = [`<a data-go="closed">Mac Tower</a>`];
  if (mode === "garage") parts.push(`<a data-go="garage">Hầm B1</a>`);
  else if (mode !== "closed") parts.push(`<a data-go="open">Các tầng</a>`);
  if (mode === "floor") parts.push(`<a data-go="floor">${FLOORS[focus].name}</a>`);
  if (selected) parts.push(`<span class="cur">${esc(selected.userData.info.title.split(" / ").pop())}</span>`);
  else parts[parts.length - 1] = parts[parts.length - 1].replace(/<a data-go="\w+">(.*)<\/a>/, '<span class="cur">$1</span>');
  $("crumb").innerHTML = parts.join('<span class="chev">›</span>');
  $("crumb").querySelectorAll("[data-go]").forEach(a => (a.onclick = () => {
    const g = a.dataset.go;
    if (g === "floor") { select(null); } else setMode(g);
  }));
  $("nav-back").disabled = mode === "closed" && !selected;
}
const elev = $("elevator");
function renderElevator() {
  const cur = mode === "floor" ? FLOORS[focus].tag : mode === "open" ? "ALL" : mode === "garage" ? "B1" : "—";
  elev.innerHTML = `<div class="cap">LIFT</div><div class="disp">${cur}</div>` +
    FLOORS.map((f, i) => [f, i]).reverse().map(([f, i]) =>
      `<button class="lift ${mode === "floor" && focus === i ? "on" : ""}" data-i="${i}" aria-label="${f.name}">${f.tag}` +
      `<span class="lbl-r">${f.name} <small>· ${f.sub}</small></span></button>`).join("") +
    `<button class="lift lift-b ${mode === "garage" ? "on" : ""}" data-b="1" aria-label="Hầm B1">B<span class="lbl-r">Hầm B1 <small>· Siêu xe</small></span></button>`;
  elev.querySelector(".lift-b").onclick = () => setMode(mode === "garage" ? "closed" : "garage");
  elev.querySelectorAll(".lift[data-i]").forEach(b => (b.onclick = () => {
    const i = +b.dataset.i;
    mode === "floor" && focus === i ? setMode("open") : setMode("floor", i);
  }));
}

// ---------- search ----------
const searchIndex = pickables.filter(m => m.userData.info && !/ẩn tên|venv Python/.test(m.userData.info.title) && m.userData.floor !== undefined)
  .map(m => ({ m, title: m.userData.info.title, sub: `${FLOORS[m.userData.floor].name} · ${m.userData.info.lines.filter(Boolean)[0] ?? ""}`,
    key: m.userData.info.title.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "") }));
let results = [], active = 0;
const scrim = $("search-scrim"), input = $("search-input"), resBox = $("search-results");
function openSearch() { scrim.classList.add("on"); input.value = ""; runSearch(); setTimeout(() => input.focus(), 20); }
function closeSearch() { scrim.classList.remove("on"); }
function runSearch() {
  const q = input.value.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  results = (q ? searchIndex.filter(r => r.key.includes(q)).sort((a, b) => a.key.indexOf(q) - b.key.indexOf(q)) : searchIndex.filter(r => r.m.userData.group)).slice(0, 40);
  active = 0; paintResults();
}
function paintResults() {
  resBox.innerHTML = results.length ? results.map((r, i) => item({ dot: r.m.userData.hex ?? "#dfe8ff", name: r.title, sub: r.sub,
    right: FLOORS[r.m.userData.floor].tag, attrs: `data-r="${i}"`, cls: i === active ? "active" : "" })).join("")
    : `<div class="empty">Không thấy gì khớp${data.anonymised ? " (bản công khai ẩn một số tên)" : ""}.</div>`;
  resBox.querySelectorAll("[data-r]").forEach(b => (b.onclick = () => pickResult(+b.dataset.r)));
  resBox.querySelector(".active")?.scrollIntoView({ block: "nearest" });
}
function pickResult(i) { const r = results[i]; if (!r) return; closeSearch(); goTo(r.m); }
input.addEventListener("input", runSearch);
input.addEventListener("keydown", e => {
  if (e.key === "ArrowDown") { active = Math.min(results.length - 1, active + 1); paintResults(); e.preventDefault(); }
  if (e.key === "ArrowUp") { active = Math.max(0, active - 1); paintResults(); e.preventDefault(); }
  if (e.key === "Enter") pickResult(active);
  if (e.key === "Escape") { closeSearch(); e.stopPropagation(); }
});
scrim.addEventListener("click", e => { if (e.target === scrim) closeSearch(); });
$("search-open").onclick = openSearch;
const help = $("help-scrim");
help.addEventListener("click", () => help.classList.remove("on"));

// ---------- toolbar ----------
let spin = true, showLinks = false, showSub = false;
const press = (id, v) => $(id).setAttribute("aria-pressed", String(v));
$("t-spin").onclick = () => { spin = !spin; press("t-spin", spin); controls.autoRotate = spin && mode === "closed"; };
$("t-links").onclick = () => { showLinks = !showLinks; press("t-links", showLinks); applyVisibility(); };
$("t-labels").onclick = () => { showSub = !showSub; press("t-labels", showSub); applyVisibility(); };
$("t-toggle").onclick = () => setMode(mode === "closed" ? "open" : "closed");
const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());
$("t-full").onclick = fullscreen;
$("t-help").onclick = () => help.classList.add("on");

const back = () => {
  if (selected) return select(null);
  if (mode === "floor") return setMode("open");
  if (mode === "open" || mode === "garage") return setMode("closed");
};
const home = () => { setMode("closed"); spin = true; press("t-spin", true); controls.autoRotate = true; };
$("nav-back").onclick = back;
$("nav-home").onclick = home;
addEventListener("keydown", e => {
  if (scrim.classList.contains("on")) return;
  if (help.classList.contains("on")) { help.classList.remove("on"); return; }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openSearch(); return; }
  if (e.target.tagName === "INPUT") return;
  const k = e.key;
  if (k === "/") { e.preventDefault(); openSearch(); }
  else if (k === "Escape") back();
  else if (k === "h" || k === "H") home();
  else if (k === "f" || k === "F") fullscreen();
  else if (k === "?") help.classList.add("on");
  else if (k === " ") { e.preventDefault(); setMode(mode === "closed" ? "open" : "closed"); }
  else if (/^[0-4]$/.test(k)) setMode("floor", +k);
  else if (k === "b" || k === "B") setMode(mode === "garage" ? "closed" : "garage");
  else if (k === "ArrowUp" || k === "ArrowDown") {
    e.preventDefault();
    const cur = mode === "floor" ? focus : k === "ArrowUp" ? -1 : FLOORS.length;
    const nxt = Math.max(0, Math.min(FLOORS.length - 1, cur + (k === "ArrowUp" ? 1 : -1)));
    setMode("floor", nxt);
  }
});
controls.addEventListener("start", () => (camGoal.active = false));

// ---------- agents: little workers commuting in and out, riding the lift, working at the blocks ----------
// Each role has a home storey and a verb; a tooltip shows what an agent is doing right now.
const ROLES = [
  { key: "guide", name: "Agent thủ thư", hex: 0xffd28a, floor: 0, verb: "Cập nhật", n: 2 },
  { key: "svc", name: "Agent dịch vụ", hex: 0xa294ff, floor: 1, verb: "Theo dõi", n: 3 },
  { key: "backup", name: "Agent backup", hex: 0x4fd486, floor: 2, verb: "Sao lưu", n: 6 },
  { key: "audit", name: "Agent kiểm toán dung lượng", hex: 0x5ad6c8, floor: 2, verb: "Đo dung lượng", n: 4 },
  { key: "tidy", name: "Agent dọn dẹp", hex: 0xff9b54, floor: 3, verb: "Sắp xếp", n: 6 },
  { key: "index", name: "Agent lập chỉ mục", hex: 0xff6fa8, floor: 3, verb: "Lập chỉ mục", n: 4 },
  { key: "git", name: "Agent git", hex: 0x9cc3ff, floor: 4, verb: "Kiểm tra", n: 3 },
];
// stylised people: proportioned figure, hair, swinging arms; agents wear a role-coloured blazer + glowing headset
const agentGeo = {
  torso: (() => { const g = new THREE.CylinderGeometry(0.1, 0.075, 0.27, 14); g.scale(1, 1, 0.68); return g; })(),
  hips: (() => { const g = new THREE.CylinderGeometry(0.075, 0.08, 0.07, 12); g.scale(1, 1, 0.7); return g; })(),
  skirt: new THREE.CylinderGeometry(0.078, 0.14, 0.2, 14, 1, true),
  neck: new THREE.CylinderGeometry(0.026, 0.03, 0.05, 8),
  head: new THREE.SphereGeometry(0.075, 20, 14),
  hair: new THREE.SphereGeometry(0.081, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
  bun: new THREE.SphereGeometry(0.035, 10, 8),
  tail: new THREE.CapsuleGeometry(0.025, 0.08, 3, 8),
  arm: (() => { const g = new THREE.CapsuleGeometry(0.026, 0.22, 3, 8); g.translate(0, -0.13, 0); return g; })(),
  hand: new THREE.SphereGeometry(0.027, 8, 6),
  leg: (() => { const g = new THREE.CapsuleGeometry(0.034, 0.3, 3, 8); g.translate(0, -0.18, 0); return g; })(),
  shoe: (() => { const g = new THREE.BoxGeometry(0.06, 0.035, 0.11); g.translate(0, -0.36, 0.025); return g; })(),
  lapel: new THREE.ConeGeometry(0.04, 0.12, 3),
  badge: new THREE.BoxGeometry(0.035, 0.045, 0.01),
  phone: new THREE.TorusGeometry(0.082, 0.009, 6, 16, Math.PI),
  mic: new THREE.SphereGeometry(0.014, 8, 6),
  bag: new THREE.BoxGeometry(0.05, 0.12, 0.13),
  halo: new THREE.RingGeometry(0.12, 0.155, 24), screen: new THREE.PlaneGeometry(0.24, 0.15),
};
const SKIN = [0xf6d3b3, 0xe9b98f, 0xd39b6e, 0xa8714a, 0x7b4f32];
const HAIR = [0x1b1412, 0x2e1f17, 0x5a3a22, 0x8a5a2b, 0xc9a06a, 0x3a3a44];
const anyOf = a => a[Math.floor(Math.random() * a.length)];
const stdM = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });
// hex = accent (role colour for agents, outfit tint for pedestrians); opts.agent switches to the work uniform
// Each figure is baked into a handful of vertex-coloured meshes (body, head, 2 arms, 2 legs, 2 glow bits) instead of ~26,
// so 70+ people stay cheap. Emissive is scaled by the vertex colour so they still read at night.
const _wm = new THREE.Matrix4(), _wq = new THREE.Quaternion(), _we = new THREE.Euler(), _wc = new THREE.Color();
function part(geo, hex, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) {
  const g = geo.clone();
  g.applyMatrix4(_wm.compose(new THREE.Vector3(...pos), _wq.setFromEuler(_we.set(...rot)), new THREE.Vector3(...scl)));
  _wc.setHex(hex);
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = _wc.r; c[i * 3 + 1] = _wc.g; c[i * 3 + 2] = _wc.b; }
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g;
}
function walkerMat() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, emissive: 0xffffff, emissiveIntensity: 0.28 });
  m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace("vec3 totalEmissiveRadiance = emissive;", "vec3 totalEmissiveRadiance = emissive * vColor.rgb;"); };
  m.customProgramCacheKey = () => "walker-emissive-by-vcolor";
  return m;
}
const glowMat = () => new THREE.MeshBasicMaterial({ vertexColors: true });
function makeWalker(hex, opts = {}) {
  const agent = !!opts.agent, g = new THREE.Group(), rig = new THREE.Group(); g.add(rig);
  const mat = walkerMat();
  const skin = anyOf(SKIN), hair = anyOf(HAIR);
  const bottom = agent ? 0x1c2433 : anyOf([0x1c2433, 0x2b3550, 0x3a3a44, 0xd9d2c3, 0x51607a]);
  const shoe = agent ? 0x0d0f14 : anyOf([0x0d0f14, 0xf2efe8, 0x6b4a33]);
  const dress = !agent && Math.random() < 0.35;
  const mesh = (geos, m, parent, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(mergeGeometries(geos, false), m); o.position.set(x, y, z); parent.add(o); geos.forEach(q => q.dispose()); return o; };
  const G = agentGeo;
  // legs (pivot at the hip, shoe baked in)
  const legs = [-0.045, 0.045].map(x => mesh([part(G.leg, bottom), part(G.shoe, shoe)], mat, rig, x, 0.4, 0));
  // static body: hips, (skirt), torso, (shirt, lapels), neck
  const bodyParts = [part(G.hips, bottom, [0, 0.405, 0]), part(G.torso, hex, [0, 0.555, 0]), part(G.neck, skin, [0, 0.705, 0])];
  if (dress) bodyParts.push(part(G.skirt, hex, [0, 0.33, 0]));
  if (agent) {
    bodyParts.push(part(new THREE.PlaneGeometry(0.05, 0.12), 0xf4f6fb, [0, 0.62, 0.069]));
    for (const sx of [-1, 1]) bodyParts.push(part(G.lapel, hex, [sx * 0.03, 0.62, 0.064], [0, 0, sx * 0.25], [1, 1, 0.25]));
  }
  const body = mesh(bodyParts, mat, rig); body.castShadow = true;
  // head: face, hair style, eyes, (headset band); glowing headset bits in a separate basic mesh
  const headParts = [part(G.head, skin), part(G.hair, hair, [0, 0.012, -0.006], [-0.25, 0, 0])];
  const style = Math.random();
  if (style < 0.3) headParts.push(part(G.bun, hair, [0, 0.06, -0.06]));
  else if (style < 0.55) headParts.push(part(G.tail, hair, [0, -0.02, -0.085], [0.35, 0, 0]));
  for (const sx of [-1, 1]) headParts.push(part(G.mic, 0x1a1410, [sx * 0.026, 0.008, 0.068], [0, 0, 0], [0.55, 0.55, 0.55]));
  if (agent) headParts.push(part(G.phone, 0x20242c, [0, 0.01, 0]));
  const head = mesh(headParts, mat, rig, 0, 0.775, 0); head.scale.set(0.95, 1.05, 1);
  if (agent) {
    mesh([part(G.mic, hex, [0.05, -0.045, 0.06]), ...[-1, 1].map(sx => part(G.mic, hex, [sx * 0.08, 0.005, 0], [0, 0, 0], [1.6, 1.6, 1.6]))], glowMat(), head);
    mesh([part(G.badge, hex, [-0.05, 0.56, 0.068])], glowMat(), rig);
  }
  // arms (pivot at the shoulder, hand baked in); some pedestrians carry a bag
  const bag = !agent && Math.random() < 0.4 ? anyOf([0x6b4a33, 0x1c2433, 0xb8865a]) : null;
  const arms = [-1, 1].map(sx => {
    const parts = [part(G.arm, hex), part(G.hand, skin, [0, -0.27, 0])];
    if (sx > 0 && bag) parts.push(part(G.bag, bag, [0.03, -0.3, 0]));
    const a = mesh(parts, mat, rig, sx * 0.112, 0.66, 0); a.rotation.z = sx * 0.08; return a;
  });
  return { g, rig, body, head, legs, arms, skin: mat, headY: 0.775 };
}

const ELEV = new THREE.Vector3(0, 0, -SD / 2 + 0.75);             // lift doors at the back of every storey
for (const f of floors) {                                         // a gold-framed lift door per storey
  const door = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.5), new THREE.MeshBasicMaterial({ color: 0x2a3a58 }));
  door.position.set(0, 0.75, -SD / 2 + 0.12); f.add(door);
  const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1.0, 1.6)), new THREE.LineBasicMaterial({ color: 0xffd28a }));
  frame.position.set(0, 0.8, -SD / 2 + 0.13); f.add(frame);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0x5ad68a }));
  lamp.position.set(0.62, 1.45, -SD / 2 + 0.14); f.add(lamp);
}

// walk around the edge of a rectangle (cx, cz, half-width, half-depth) so routes skirt the contents
function route(from, to, rect) {
  const { cx, cz, hw, hd } = rect;
  const C = [[cx - hw, cz - hd], [cx + hw, cz - hd], [cx + hw, cz + hd], [cx - hw, cz + hd]];
  const proj = p => {
    const d = [p.z - (cz - hd), (cx + hw) - p.x, (cz + hd) - p.z, p.x - (cx - hw)].map(Math.abs);
    const e = d.indexOf(Math.min(...d));
    const q = e === 0 ? [p.x, cz - hd] : e === 1 ? [cx + hw, p.z] : e === 2 ? [p.x, cz + hd] : [cx - hw, p.z];
    return { e, q: [Math.min(cx + hw, Math.max(cx - hw, q[0])), Math.min(cz + hd, Math.max(cz - hd, q[1]))] };
  };
  const a = proj(from), b = proj(to), y = to.y;
  const pts = [new THREE.Vector3(a.q[0], y, a.q[1])];
  if (a.e !== b.e) {
    const fwd = [], bwd = [];
    for (let e = a.e; e !== b.e; e = (e + 1) % 4) fwd.push(C[(e + 1) % 4]);
    for (let e = a.e; e !== b.e; e = (e + 3) % 4) bwd.push(C[e]);
    const len = list => [a.q, ...list, b.q].reduce((s, p, i, arr) => i ? s + Math.hypot(p[0] - arr[i - 1][0], p[1] - arr[i - 1][1]) : 0, 0);
    for (const [x, z] of len(fwd) <= len(bwd) ? fwd : bwd) pts.push(new THREE.Vector3(x, y, z));
  }
  pts.push(new THREE.Vector3(b.q[0], y, b.q[1]), to.clone());
  return pts;
}
const floorRect = { cx: 0, cz: 0, hw: SW / 2 - 0.6, hd: SD / 2 - 0.6 };
const isFloorTarget = (m, i) => m.parent === floors[i] && m.userData.info && !m.userData.agent && m.geometry;
const targetsOf = FLOORS.map((_, i) => pickables.filter(m => isFloorTarget(m, i)));
function workSpot(m) {
  m.geometry.computeBoundingBox();
  const bb = m.geometry.boundingBox, hx = (bb.max.x - bb.min.x) / 2, hz = (bb.max.z - bb.min.z) / 2, p = m.position;
  const d = [[0, -1, p.z + SD / 2], [1, 0, SW / 2 - p.x], [0, 1, SD / 2 - p.z], [-1, 0, p.x + SW / 2]].sort((a, b) => a[2] - b[2])[0];
  return { at: new THREE.Vector3(p.x + d[0] * (hx + 0.32), 0, p.z + d[1] * (hz + 0.32)), face: new THREE.Vector3(p.x, 0, p.z) };
}

// plaza: the lobby door and the path down the steps
const PLAZA_Y = Y0 + 0.26;
const DOOR = new THREE.Vector3(0, 0, SD / 2 + 0.4);
const outPath = side => [new THREE.Vector3(0, 0, SD / 2 + 2.3), new THREE.Vector3(0, PLAZA_Y, SD / 2 + 5.2),
  new THREE.Vector3(side * (2 + Math.random() * 3), PLAZA_Y, SD / 2 + 5.8 + Math.random()),
  new THREE.Vector3(side * (LOT / 2 - 1.2), PLAZA_Y, SD / 2 + 5.5 + Math.random() * 2)];

const agents = [];
let agentsOn = true;
const agentRoot = new THREE.Group(); scene.add(agentRoot);
function setTask(a, text) { a.task = text; a.w.body.userData.info.lines[0] = text; }
function place2(a, parent, pos) { parent.add(a.w.g); a.w.g.position.copy(pos); a.w.body.userData.floor = parent.userData.i ?? 0; a.floor = parent.userData.i ?? null; }
function walk(a, pts, then) { a.path = pts; a.then = then; a.working = false; }
function after(a, s, then) { a.wait = s; a.then = then; a.path = []; }
function vanish(a, then) { a.scaleGoal = 0; after(a, 0.45, () => { a.w.g.visible = false; then(); }); }
function appear(a) { a.w.g.visible = true; a.w.g.scale.setScalar(0.01); a.scaleGoal = a.size; }

function arrive(a) {
  const side = Math.random() < 0.5 ? -1 : 1, path = outPath(side).reverse();
  place2(a, agentRoot, path.shift()); appear(a);
  setTask(a, "Đang tới làm việc");
  walk(a, [...path, DOOR.clone()], () => vanish(a, () => enterFloor(a, Math.random() < 0.8 ? a.role.floor : Math.floor(Math.random() * FLOORS.length))));
}
function enterFloor(a, i) {
  place2(a, floors[i], ELEV); appear(a);
  a.tasks = 2 + Math.floor(Math.random() * 3);
  nextTask(a);
}
function nextTask(a) {
  const noBackup = new Set(data.groups.filter(g => !g.backup).map(g => g.name));
  const list = a.role.key === "backup" ? targetsOf[a.floor].filter(m => !noBackup.has(m.userData.info.title)) : targetsOf[a.floor];
  if (a.tasks-- <= 0 || !list.length) return leave(a);
  const m = list[Math.floor(Math.random() * list.length)], { at, face } = workSpot(m);
  setTask(a, `Đang tới: ${m.userData.info.title}`);
  walk(a, route(a.w.g.position, at, floorRect), () => {
    a.w.g.rotation.set(0, Math.atan2(face.x - a.w.g.position.x, face.z - a.w.g.position.z), 0);   // local coords: lookAt would use world space and tip the figure over
    a.working = true; setTask(a, `${a.role.verb} ${m.userData.info.title}`);
    after(a, 2.5 + Math.random() * 4.5, () => { a.working = false; nextTask(a); });
  });
}
function leave(a) {
  setTask(a, "Đi thang máy");
  walk(a, route(a.w.g.position, ELEV, floorRect), () => vanish(a, () => {
    if (Math.random() < 0.35) return enterFloor(a, Math.floor(Math.random() * FLOORS.length));
    const side = Math.random() < 0.5 ? -1 : 1;
    place2(a, agentRoot, DOOR); appear(a); setTask(a, "Tan ca, ra về");
    walk(a, outPath(side), () => vanish(a, () => after(a, 4 + Math.random() * 10, () => arrive(a))));
  }));
}

for (const role of ROLES) for (let k = 0; k < role.n; k++) {
  const w = makeWalker(role.hex, { agent: true });
  w.body.userData.agent = true;
  w.body.userData.info = { title: role.name, lines: [""], tags: ["agent", FLOORS[role.floor].name] };
  pickables.push(w.body);
  const halo = new THREE.Mesh(agentGeo.halo, new THREE.MeshBasicMaterial({ color: role.hex, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
  halo.rotation.x = -Math.PI / 2; halo.position.y = 0.95; w.g.add(halo);
  const screen = new THREE.Mesh(agentGeo.screen, new THREE.MeshBasicMaterial({ color: role.hex, transparent: true, opacity: 0.75, side: THREE.DoubleSide }));
  screen.position.set(0, 0.6, 0.3); screen.rotation.x = -0.35; w.g.add(screen);
  const a = { w, role, halo, screen, path: [], wait: 0, then: null, working: false, scaleGoal: 1, ph: Math.random() * 6, speed: 1.1 + Math.random() * 0.4, floor: null, size: 1.6 };
  agents.push(a);
  // most start inside already at work; a few are on their way in
  if (Math.random() < 0.8) enterFloor(a, role.floor);
  else { a.w.g.visible = false; after(a, Math.random() * 6, () => arrive(a)); }
}

// pedestrians in the neighbouring blocks, popping in and out of building doors
const peds = [];
{
  const byBlock = {};
  for (const d of city.doors) (byBlock[d.block] ??= []).push(d);
  const tones = [0xe8d5b5, 0x9cc3ff, 0xff9bb0, 0xb9f0cc, 0xd8c8ff, 0xf2efe8, 0xe0705a, 0x4f7fd6, 0xf0c24f];
  for (const [key, doors] of Object.entries(byBlock)) {
    if (doors.length < 2) continue;
    const rect = doors[0].rect;
    for (let k = 0; k < 3; k++) {
      const w = makeWalker(tones[Math.floor(Math.random() * tones.length)]);
      w.g.scale.setScalar(1.25); scene.add(w.g);
      const p = { w, doors, rect, path: [], wait: Math.random() * 5, then: null, ph: Math.random() * 6, speed: 1.4 + Math.random() * 0.6, scaleGoal: 1.25, ped: true };
      w.g.visible = false;
      p.then = () => pedGo(p, doors[Math.floor(Math.random() * doors.length)]);
      peds.push(p);
    }
  }
}
function pedGo(p, from) {
  let to = from; while (to === from) to = p.doors[Math.floor(Math.random() * p.doors.length)];
  p.w.g.position.copy(from.at); p.w.g.visible = true; p.w.g.scale.setScalar(0.01); p.scaleGoal = 1.25;
  p.path = route(from.at, to.at, p.rect); p.then = () => { p.scaleGoal = 0; p.wait = 0.4 + 2 + Math.random() * 6; p.then = () => pedGo(p, to); };
}

const stepV = new THREE.Vector3();
function tick(a, t, dt) {
  const g = a.w.g;
  const sg = a.scaleGoal;
  if (g.visible) g.scale.setScalar(g.scale.x + (sg - g.scale.x) * Math.min(1, dt * 10));
  if (a.ped && sg === 0 && g.scale.x < 0.05) g.visible = false;
  if (a.path.length) {
    const tgt = a.path[0];
    stepV.subVectors(tgt, g.position);
    const dist = stepV.length(), step = a.speed * dt;
    if (dist <= step) { g.position.copy(tgt); a.path.shift(); }
    else {
      g.position.addScaledVector(stepV, step / dist);
      if (Math.hypot(stepV.x, stepV.z) > 1e-3) g.rotation.y = Math.atan2(stepV.x, stepV.z);
    }
    const sw = Math.sin(t * 9 + a.ph) * 0.55;
    a.w.legs[0].rotation.x = sw; a.w.legs[1].rotation.x = -sw;
    a.w.arms[0].rotation.x = -sw * 0.8; a.w.arms[1].rotation.x = sw * 0.8;
    a.w.rig.position.y = Math.abs(Math.cos(t * 9 + a.ph)) * 0.018;
    a.w.rig.rotation.y = sw * 0.08;
    if (!a.path.length && a.then) { const f = a.then; a.then = null; f(); }
  } else {
    a.w.legs[0].rotation.x = a.w.legs[1].rotation.x = 0; a.w.rig.rotation.y = 0; a.w.rig.position.y = 0;
    if (a.working) {                                   // typing on the floating screen
      a.w.arms[0].rotation.x = -1.05 + Math.sin(t * 14 + a.ph) * 0.07;
      a.w.arms[1].rotation.x = -1.05 + Math.sin(t * 14 + a.ph + 1.7) * 0.07;
    } else { a.w.arms[0].rotation.x = a.w.arms[1].rotation.x = Math.sin(t * 1.5 + a.ph) * 0.04; }
    if (a.wait > 0) { a.wait -= dt; if (a.wait <= 0 && a.then) { const f = a.then; a.then = null; f(); } }
  }
  g.rotation.x = g.rotation.z = 0;                       // stay upright whatever the parent / path did
  if (a.halo) {
    a.halo.visible = a.screen.visible = a.working;
    if (a.working) { a.halo.rotation.z = t * 3; a.w.head.rotation.x = 0.12 + Math.sin(t * 2 + a.ph) * 0.05; }
  }
}
let agentLast = 0;
function updateAgents(t) {
  const dt = Math.min(0.05, t - agentLast); agentLast = t;
  if (!agentsOn) return;
  for (const a of agents) tick(a, t, dt);
  for (const p of peds) tick(p, t, dt);
}
function setAgents(on) {
  agentsOn = on;
  for (const a of [...agents, ...peds]) a.w.g.visible = on && a.w.g.scale.x > 0.02;
  $("t-agents").setAttribute("aria-pressed", String(on));
}
$("t-agents").onclick = () => setAgents(!agentsOn);
addEventListener("keydown", e => {
  if (e.target.tagName === "INPUT" || e.metaKey || e.ctrlKey || document.querySelector(".scrim.on")) return;
  if (e.key === "a" || e.key === "A") setAgents(!agentsOn);
});

// ---------- music: local-only song (media/bgm.m4a), autoplays on open, M toggles ----------
const PLAYLIST = ["media/bgm.m4a"];                           // add more files here; they play in turn, forever
let track = 0, badTracks = 0;
const bgm = new Audio(PLAYLIST[0]);
bgm.volume = 0.5; bgm.preload = "auto"; bgm.loop = PLAYLIST.length === 1;
bgm.addEventListener("ended", () => { track = (track + 1) % PLAYLIST.length; bgm.src = PLAYLIST[track]; bgm.play().catch(() => {}); });
let musicOn = true;
try { musicOn = localStorage.getItem("tower.music") !== "off"; } catch {}
function showMusic() { $("t-music").setAttribute("aria-pressed", String(musicOn && !bgm.paused)); }
function playMusic() {
  if (!musicOn) return;
  bgm.play().then(showMusic).catch(() => {
    // browsers block sound until the first interaction: start on the first click / key
    const go = () => { removeEventListener("pointerdown", go, true); removeEventListener("keydown", go, true); if (musicOn) bgm.play().then(showMusic).catch(() => {}); };
    addEventListener("pointerdown", go, true); addEventListener("keydown", go, true);
  });
}
function setMusic(on) {
  musicOn = on;
  try { localStorage.setItem("tower.music", on ? "on" : "off"); } catch {}
  if (on) bgm.play().catch(() => {}).finally(showMusic); else { bgm.pause(); showMusic(); }
}
bgm.addEventListener("error", () => {                            // missing file: skip it; none at all (public deploy) hides the button
  if (++badTracks >= PLAYLIST.length) { $("t-music").hidden = true; return; }
  track = (track + 1) % PLAYLIST.length; bgm.src = PLAYLIST[track]; if (musicOn) bgm.play().catch(() => {});
});
bgm.addEventListener("playing", () => { badTracks = 0; });
bgm.addEventListener("play", showMusic); bgm.addEventListener("pause", showMusic);
$("t-music").onclick = () => setMusic(!(musicOn && !bgm.paused));
addEventListener("keydown", e => {
  if (e.target.tagName === "INPUT" || e.metaKey || e.ctrlKey || document.querySelector(".scrim.on")) return;
  if (e.key === "m" || e.key === "M") setMusic(!(musicOn && !bgm.paused));
});
playMusic();

// ---------- office fit-out: Sảnh = hotel-style lobby, Tầng 1 = server room + NOC ----------
// Decor is not pickable; every material is transparent (and per floor) so the floor-focus dimming still works.
const officeFx = { leds: [], screens: [], lastLed: 0, lastScr: -9 };
{
  const HS = SW / 2, HD = SD / 2;
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, transparent: true, ...o });
  const glow = color => new THREE.MeshBasicMaterial({ color, transparent: true });
  const put = (parent, geo, m, x, y, z, ry = 0) => {
    const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.y = ry;
    o.castShadow = o.receiveShadow = true; parent.add(o); return o;
  };
  const boxG = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const line = (parent, pts, color) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true })); parent.add(l); return l; };
  // live canvas screens: draw(g, w, h, t) is re-run once a second
  const screen = (parent, w, h, cw, ch, draw, x, y, z, ry = 0) => {
    const c = document.createElement("canvas"); c.width = cw; c.height = ch;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const s = { g: c.getContext("2d"), cw, ch, tex, draw };
    draw(s.g, cw, ch, 0); tex.needsUpdate = true; officeFx.screens.push(s);
    const m = put(parent, new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }), x, y, z, ry);
    m.castShadow = false; return m;
  };
  const plant = (parent, x, z, s = 1) => {
    put(parent, new THREE.CylinderGeometry(0.32 * s, 0.24 * s, 0.55 * s, 12), mat(0xe9e4da, { roughness: 0.4 }), x, 0.275 * s, z);
    const leaf = mat(0x2f7a4c, { flatShading: true });
    put(parent, new THREE.IcosahedronGeometry(0.55 * s, 0), leaf, x, 0.95 * s, z);
    put(parent, new THREE.IcosahedronGeometry(0.4 * s, 0), leaf, x + 0.25 * s, 1.35 * s, z - 0.1 * s);
  };
  const chair = (parent, x, z, ry, color) => {
    const m = mat(color, { roughness: 0.5 });
    put(parent, boxG(0.5, 0.08, 0.5), m, x, 0.45, z, ry);
    const back = put(parent, boxG(0.5, 0.5, 0.07), m, x - Math.sin(ry) * 0.22, 0.72, z - Math.cos(ry) * 0.22, ry);
    back.rotation.x = 0;
    put(parent, new THREE.CylinderGeometry(0.03, 0.03, 0.42, 6), mat(0x9aa4b5, { metalness: 0.8, roughness: 0.3 }), x, 0.22, z);
    put(parent, new THREE.CylinderGeometry(0.24, 0.24, 0.03, 10), mat(0x2a3140), x, 0.02, z);
  };
  const fmtClock = () => new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  const font = (px, w = 600) => `${w} ${px}px Inter, system-ui, sans-serif`;

  // ===== Sảnh: reception, lounge, café, library wall, live info wall =====
  {
    const g = floors[0];
    const gold = mat(0xe2bd78, { metalness: 1, roughness: 0.3, emissive: 0x3a2808, emissiveIntensity: 0.5 });
    const marble = mat(0xf1ede6, { roughness: 0.25, metalness: 0.05 });
    // entrance carpet with gold edge
    const rug = put(g, new THREE.PlaneGeometry(4.2, 5.2), mat(0x5a1f2b, { roughness: 0.9 }), 0, 0.015, HD - 2.9); rug.rotation.x = -Math.PI / 2; rug.castShadow = false;
    line(g, [[-2.1, -2.6], [2.1, -2.6], [2.1, 2.6], [-2.1, 2.6], [-2.1, -2.6]].map(([x, z]) => new THREE.Vector3(x, 0.03, HD - 2.9 + z)), 0xe2bd78);

    // curved reception desk facing the doors, gold rim + warm LED strip
    const R = 2.6, cz = HD - 8.2;
    const desk = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 1.05, 40, 1, true, -1.05, 2.1), new THREE.MeshStandardMaterial({ color: 0xf1ede6, roughness: 0.25, side: THREE.DoubleSide, transparent: true }));
    desk.position.set(0, 0.525, cz); desk.castShadow = true; g.add(desk);
    const arc = (r, y) => Array.from({ length: 41 }, (_, k) => { const th = -1.05 + 2.1 * k / 40; return new THREE.Vector3(Math.sin(th) * r, y, cz + Math.cos(th) * r); });
    const top = new THREE.Mesh(new THREE.RingGeometry(R - 0.45, R + 0.08, 40, 1, Math.PI / 2 - 1.05, 2.1), gold);
    top.material = gold.clone(); top.material.side = THREE.DoubleSide; top.rotation.x = -Math.PI / 2; top.position.set(0, 1.06, cz); top.scale.y = -1; g.add(top);
    line(g, arc(R + 0.01, 0.12), 0xffc070); line(g, arc(R + 0.01, 0.9), 0xffd28a);
    for (const sx of [-0.9, 0.9]) {                                // receptionist monitors + stools
      put(g, boxG(0.6, 0.38, 0.04), mat(0x0d1320), sx, 1.32, cz + R - 0.55, Math.PI);
      put(g, new THREE.PlaneGeometry(0.54, 0.32), glow(0x8fc0ff), sx, 1.32, cz + R - 0.575, Math.PI).castShadow = false;
    }
    // brand wall behind the desk
    put(g, boxG(5.2, 1.5, 0.18), mat(0x141c2b, { roughness: 0.35, metalness: 0.4 }), 0, 1.45, cz - 0.5);
    screen(g, 4.8, 1.4, 960, 280, (c, w, h) => {
      c.clearRect(0, 0, w, h); const gr = c.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, "#c89b55"); gr.addColorStop(0.5, "#ffe3a8"); gr.addColorStop(1, "#c89b55");
      c.fillStyle = gr; c.font = font(120, 700); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("MAC TOWER", w / 2, h * 0.38);
      c.fillStyle = "rgba(255,227,168,.85)"; c.font = font(56, 600); c.fillText(OWNER_UP.split("").join(" "), w / 2, h * 0.82);
    }, 0, 1.5, cz - 0.4);

    // lounge (left): rug, two sofas facing over a coffee table, floor lamp
    {
      const lx = -HS + 5.2, lz = HD - 5.2;
      const r = put(g, new THREE.CircleGeometry(2.5, 40), mat(0x2b3a55, { roughness: 0.95 }), lx, 0.016, lz); r.rotation.x = -Math.PI / 2; r.castShadow = false;
      const fabric = mat(0xd9cbb4, { roughness: 0.9 });
      for (const s of [-1, 1]) {
        const z = lz + s * 1.35, ry = s > 0 ? Math.PI : 0;
        put(g, boxG(2.6, 0.42, 0.9), fabric, lx, 0.21, z, ry);
        put(g, boxG(2.6, 0.55, 0.22), fabric, lx, 0.62, z + s * 0.38, ry);
        for (const ax of [-1.35, 1.35]) put(g, boxG(0.2, 0.62, 0.9), fabric, lx + ax, 0.31, z, ry);
        for (const k of [-0.6, 0.6]) put(g, boxG(0.5, 0.34, 0.12), mat([0xe0705a, 0xf0c24f][(k > 0) + 0]), lx + k, 0.55, z + s * 0.22, ry);
      }
      put(g, new THREE.CylinderGeometry(0.7, 0.7, 0.06, 32), mat(0x1b1f27, { roughness: 0.15, metalness: 0.5 }), lx, 0.42, lz);
      put(g, new THREE.CylinderGeometry(0.06, 0.2, 0.4, 12), gold, lx, 0.2, lz);
      put(g, new THREE.CylinderGeometry(0.1, 0.12, 0.18, 10), mat(0xf6f2ea), lx + 0.2, 0.54, lz - 0.1);   // vase
      put(g, new THREE.CylinderGeometry(0.02, 0.02, 1.9, 6), gold, lx - 2.0, 0.95, lz);
      put(g, new THREE.SphereGeometry(0.22, 16, 10), glow(0xffd9a0), lx - 2.0, 1.95, lz).castShadow = false;
      plant(g, lx + 2.3, lz - 1.9, 0.9);
    }

    // café (right): L-counter, espresso machine, stools, pendant lights, menu screen
    {
      const cx = HS - 5, czz = HD - 5;
      const wood = mat(0x6b4a33, { roughness: 0.55 });
      put(g, boxG(3.6, 1.0, 0.8), wood, cx, 0.5, czz - 0.8);
      put(g, boxG(0.8, 1.0, 2.0), wood, cx + 1.4, 0.5, czz + 0.6);
      put(g, boxG(3.7, 0.06, 0.9), marble, cx, 1.03, czz - 0.8);
      put(g, boxG(0.9, 0.06, 2.1), marble, cx + 1.4, 1.03, czz + 0.6);
      put(g, boxG(0.6, 0.45, 0.4), mat(0xb8c2d0, { metalness: 0.9, roughness: 0.2 }), cx - 1, 1.28, czz - 0.95);
      put(g, new THREE.SphereGeometry(0.05, 8, 6), glow(0xff5544), cx - 0.85, 1.42, czz - 0.74).castShadow = false;
      for (let k = 0; k < 3; k++) {
        const x = cx - 1.2 + k * 1.0;
        put(g, new THREE.CylinderGeometry(0.2, 0.2, 0.06, 14), mat(0x2a3140), x, 0.75, czz);
        put(g, new THREE.CylinderGeometry(0.03, 0.03, 0.72, 6), gold, x, 0.37, czz);
        put(g, new THREE.CylinderGeometry(0.006, 0.006, 1.6, 4), mat(0x20242c), x, 3.2, czz - 0.8);
        put(g, new THREE.ConeGeometry(0.2, 0.22, 16, 1, true), mat(0x20242c, { side: THREE.DoubleSide }), x, 2.35, czz - 0.8);
        put(g, new THREE.SphereGeometry(0.08, 10, 8), glow(0xffd28a), x, 2.26, czz - 0.8).castShadow = false;
      }
      put(g, boxG(2.4, 1.0, 0.06), mat(0x0d1320), cx - 0.2, 2.1, czz - 1.75);
      screen(g, 2.3, 0.92, 520, 208, (c, w, h) => {
        c.fillStyle = "#101826"; c.fillRect(0, 0, w, h);
        c.fillStyle = "#ffd28a"; c.font = font(38, 700); c.textAlign = "left"; c.textBaseline = "top"; c.fillText("☕ Agent Café", 24, 18);
        c.fillStyle = "#cfe0ff"; c.font = font(24, 500);
        [["Espresso", "Build"], ["Cold brew", "Backup"], ["Matcha", "Refactor"]].forEach(([a, b], i) => {
          c.fillText(a, 24, 78 + i * 40); c.fillStyle = "#8fa3c4"; c.textAlign = "right"; c.fillText(b, w - 24, 78 + i * 40); c.textAlign = "left"; c.fillStyle = "#cfe0ff";
        });
      }, cx - 0.2, 2.1, czz - 1.715);
    }

    // library wall either side of the lift: shelves with instanced books
    {
      const wood = mat(0x3a2a20, { roughness: 0.7 });
      const books = [];
      for (const sx of [-1, 1]) for (const cx of [3.6, 8.2]) {
        const x0 = sx * cx, z = -HD + 0.3;
        put(g, boxG(4.0, 2.7, 0.42), wood, x0, 1.35, z);
        for (let row = 0; row < 4; row++) {
          const y = 0.25 + row * 0.64;
          put(g, boxG(3.9, 0.04, 0.44), wood, x0, y - 0.02, z + 0.02);
          for (let x = x0 - 1.85; x < x0 + 1.8;) {
            const bw = 0.06 + Math.random() * 0.07, bh = 0.34 + Math.random() * 0.18;
            if (Math.random() < 0.08) { x += 0.2; continue; }
            books.push([x + bw / 2, y + bh / 2, z + 0.06, bw, bh]); x += bw + 0.008;
          }
        }
      }
      const bookI = new THREE.InstancedMesh(boxG(1, 1, 0.3), new THREE.MeshStandardMaterial({ roughness: 0.7, transparent: true }), books.length);
      const BM = new THREE.Matrix4(), BC = new THREE.Color(), pal = [0x9b2c2c, 0x2c5b9b, 0x2f7a4c, 0xc9a06a, 0x553c7b, 0xe8e2d4, 0x1c2433, 0xb8865a];
      books.forEach(([x, y, z, w, h], k) => {
        bookI.setMatrixAt(k, BM.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(w, h, 1)));
        bookI.setColorAt(k, BC.setHex(pal[k % pal.length]).offsetHSL(0, 0, (Math.random() - 0.5) * 0.1));
      });
      bookI.castShadow = true; g.add(bookI);
    }

    // live info wall on the west side: clock, groups, backup health, agents on duty
    put(g, boxG(0.16, 2.3, 6.2), mat(0x0d1320, { roughness: 0.3 }), -HS + 0.12, 1.45, -2);
    screen(g, 6.0, 2.1, 1024, 360, (c, w, h) => {
      const L = data.backup.last;
      c.fillStyle = "#0b1220"; c.fillRect(0, 0, w, h);
      c.strokeStyle = "rgba(143,192,255,.18)"; c.lineWidth = 2; c.strokeRect(6, 6, w - 12, h - 12);
      c.textBaseline = "top"; c.textAlign = "left";
      c.fillStyle = "#ffd28a"; c.font = font(120, 700); c.fillText(fmtClock(), 40, 40);
      c.fillStyle = "#8fa3c4"; c.font = font(30, 500); c.fillText(new Date().toLocaleDateString("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit" }), 44, 178);
      const rows = [["Nhóm thư mục", `${data.groups.length}`], ["Git repo", `${data.totals.repos}`],
        ["Backup", L ? `${L.ok ? "✓" : "✗"} ${L.at.slice(5, 16)}` : "—"], ["Agent đang làm", `${agents.filter(a => a.working).length}/${agents.length}`]];
      rows.forEach(([k, v], i) => {
        const y = 46 + i * 70;
        c.fillStyle = "#8fa3c4"; c.font = font(28, 500); c.fillText(k, 560, y);
        c.fillStyle = k === "Backup" ? (L?.ok ? "#5ad68a" : "#ff6b6b") : "#e8f0ff"; c.font = font(36, 700); c.textAlign = "right"; c.fillText(v, w - 44, y - 4); c.textAlign = "left";
      });
      c.fillStyle = "rgba(143,192,255,.5)"; c.font = font(22, 500); c.fillText("Sảnh · thông tin trực tiếp", 44, h - 56);
    }, -HS + 0.21, 1.45, -2, Math.PI / 2);

    for (const [x, z] of [[-HS + 1.2, HD - 1.2], [HS - 1.2, HD - 1.2], [-HS + 1.2, -HD + 1.4], [HS - 1.2, -HD + 1.4], [-3.2, HD - 1.0], [3.2, HD - 1.0]]) plant(g, x, z, 1.1);
  }

  // ===== Tầng 1: hot/cold-aisle server racks, NOC video wall, operator desks, glass meeting room =====
  {
    const g = floors[1];
    const rackM = mat(0x161c27, { roughness: 0.35, metalness: 0.6 });
    const leds = [];                                          // [x, y, z, facing]
    const rackLeds = (x, z, face, h = 1.9) => {
      for (let r = 0; r < 9; r++) for (let c = 0; c < 4; c++) leds.push([x - 0.39 + c * 0.26, 0.25 + r * (h - 0.4) / 8, z + face * 0.52]);
    };
    // decorative rows (gap in the middle so agents can reach the service racks from the lift)
    const rowX = [-10.6, -9.2, -7.8, -6.4, -5.0, -3.6, 3.6, 5.0, 6.4, 7.8, 9.2, 10.6];
    const rowI = new THREE.InstancedMesh(boxG(1.2, 2.1, 1.0), rackM, rowX.length * 2);
    const RM = new THREE.Matrix4(); let ri = 0;
    for (const [z, face] of [[-5.0, -1], [-8.2, 1]]) for (const x of rowX) {
      rowI.setMatrixAt(ri++, RM.makeTranslation(x, 1.05, z)); rackLeds(x, z, face, 2.1);
    }
    rowI.castShadow = rowI.receiveShadow = true; g.add(rowI);
    // cold aisle glow + overhead cable trays
    const aisle = put(g, new THREE.PlaneGeometry(rowX.length * 1.4 + 0.8, 2.2), new THREE.MeshBasicMaterial({ color: 0x2a6bd6, transparent: true, opacity: 0.18 }), 0, 0.02, -6.6);
    aisle.rotation.x = -Math.PI / 2; aisle.castShadow = false;
    for (const z of [-5.0, -8.2]) for (const s of [-1, 1]) put(g, boxG(7.6, 0.08, 0.5), mat(0xd8b24a, { metalness: 0.6, roughness: 0.4 }), s * 7.1, 2.45, z);

    // service racks: the existing pickable blocks get LED faceplates
    for (const L of svcLinks) { const m = L.from; rackLeds(m.position.x, m.position.z, 1, 1.9); }
    // services without links still count
    floors[1].children.filter(m => m.userData?.info?.tags?.includes("launchd agent") && !svcLinks.some(L => L.from === m))
      .forEach(m => rackLeds(m.position.x, m.position.z, 1, 1.9));

    const ledI = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.04, 0.02), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, toneMapped: false }), leds.length);
    const LC = new THREE.Color();
    leds.forEach(([x, y, z], k) => { ledI.setMatrixAt(k, RM.makeTranslation(x, y, z)); ledI.setColorAt(k, LC.setHex(Math.random() < 0.85 ? 0x3ddc84 : 0x4fa3ff)); });
    g.add(ledI); officeFx.leds.push(ledI);

    // NOC video wall on the east side
    put(g, boxG(0.2, 2.8, 9.4), mat(0x0a0f18, { roughness: 0.3 }), HS - 0.15, 1.6, 1.2);
    const hist = Array.from({ length: 60 }, () => 0.4 + Math.random() * 0.2);
    screen(g, 9.0, 2.6, 1536, 444, (c, w, h, t) => {
      hist.push(Math.max(0.08, Math.min(0.95, hist[hist.length - 1] + (Math.random() - 0.5) * 0.18))); hist.shift();
      c.fillStyle = "#070c16"; c.fillRect(0, 0, w, h);
      // 3 tiles
      const tw = w / 3;
      c.strokeStyle = "#1b2a44"; c.lineWidth = 6; for (let i = 1; i < 3; i++) { c.beginPath(); c.moveTo(i * tw, 0); c.lineTo(i * tw, h); c.stroke(); }
      c.textBaseline = "top"; c.textAlign = "left";
      // tile 1: service status
      c.fillStyle = "#8fa3c4"; c.font = font(30, 600); c.fillText("DỊCH VỤ NỀN", 30, 26);
      data.services.forEach((s, i) => {
        const y = 92 + i * 74;
        c.fillStyle = "#3ddc84"; c.beginPath(); c.arc(44, y + 18, 12, 0, 7); c.fill();
        c.fillStyle = "#e8f0ff"; c.font = font(32, 600); c.fillText(s.name, 70, y);
        c.fillStyle = "#6f86a8"; c.font = font(22, 500); c.fillText(s.target ? `→ ${s.target}` : "lịch", 70, y + 38);
      });
      // tile 2: load graph
      c.fillStyle = "#8fa3c4"; c.font = font(30, 600); c.fillText("TẢI HỆ THỐNG", tw + 30, 26);
      const gx = tw + 30, gy = 90, gw = tw - 60, gh = h - 130;
      c.strokeStyle = "rgba(143,192,255,.12)"; c.lineWidth = 2; for (let k = 0; k <= 4; k++) { c.beginPath(); c.moveTo(gx, gy + gh * k / 4); c.lineTo(gx + gw, gy + gh * k / 4); c.stroke(); }
      const grad = c.createLinearGradient(0, gy, 0, gy + gh); grad.addColorStop(0, "rgba(79,163,255,.45)"); grad.addColorStop(1, "rgba(79,163,255,0)");
      c.beginPath(); hist.forEach((v, i) => { const X = gx + gw * i / (hist.length - 1), Y = gy + gh * (1 - v); i ? c.lineTo(X, Y) : c.moveTo(X, Y); });
      c.lineTo(gx + gw, gy + gh); c.lineTo(gx, gy + gh); c.closePath(); c.fillStyle = grad; c.fill();
      c.beginPath(); hist.forEach((v, i) => { const X = gx + gw * i / (hist.length - 1), Y = gy + gh * (1 - v); i ? c.lineTo(X, Y) : c.moveTo(X, Y); });
      c.strokeStyle = "#4fa3ff"; c.lineWidth = 5; c.stroke();
      c.fillStyle = "#e8f0ff"; c.font = font(44, 700); c.textAlign = "right"; c.fillText(`${Math.round(hist[hist.length - 1] * 100)}%`, gx + gw, 20); c.textAlign = "left";
      // tile 3: backup + clock
      const L = data.backup.last, x3 = 2 * tw + 30;
      c.fillStyle = "#8fa3c4"; c.font = font(30, 600); c.fillText("SAO LƯU", x3, 26);
      c.fillStyle = L?.ok ? "#3ddc84" : "#ff6b6b"; c.font = font(64, 700); c.fillText(L ? (L.ok ? "ỔN" : "LỖI") : "—", x3, 84);
      c.fillStyle = "#cfe0ff"; c.font = font(28, 500); c.fillText(L ? `Lần cuối ${L.at.slice(5)}` : "Chưa có log", x3, 170);
      c.fillText(data.backup.schedule, x3, 212);
      c.fillStyle = "#ffd28a"; c.font = font(72, 700); c.fillText(fmtClock(), x3, h - 120);
    }, HS - 0.26, 1.6, 1.2, -Math.PI / 2);

    // operator desks facing the wall: dual monitors + chairs
    for (const z of [-1.6, 1.2, 4.0]) {
      const x = HS - 4.2;
      put(g, boxG(1.0, 0.06, 2.2), mat(0xe9e4da, { roughness: 0.4 }), x, 0.76, z);
      for (const dz of [-0.7, 0.7]) put(g, boxG(0.9, 0.74, 0.06), mat(0x2a3140), x, 0.37, z + dz * 1.5);
      for (const dz of [-0.45, 0.45]) {
        put(g, boxG(0.04, 0.42, 0.72), mat(0x0d1320), x + 0.3, 1.1, z + dz);
        put(g, new THREE.PlaneGeometry(0.68, 0.38), glow(dz < 0 ? 0x4fa3ff : 0x3ddc84), x + 0.275, 1.1, z + dz, -Math.PI / 2).castShadow = false;
      }
      chair(g, x - 0.85, z, Math.PI / 2, 0x2b3550);
    }

    // glass meeting room (south-west) with table, chairs and a whiteboard
    {
      const mx = -HS + 4.6, mz = HD - 4.4, w = 6.0, d = 4.6;
      const glass = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.14, roughness: 0.05, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false });
      for (const [px, pz, ww, ry] of [[mx, mz - d / 2, w, 0], [mx + w / 2, mz, d, Math.PI / 2]]) {
        const p = put(g, new THREE.PlaneGeometry(ww, 2.4), glass, px, 1.2, pz, ry); p.castShadow = false;
      }
      const frame = new THREE.LineSegments(new THREE.EdgesGeometry(boxG(w, 2.4, d)), new THREE.LineBasicMaterial({ color: 0x8fc0ff, transparent: true, opacity: 0.6 }));
      frame.position.set(mx, 1.2, mz); g.add(frame);
      put(g, new THREE.CylinderGeometry(1.2, 1.2, 0.06, 32), mat(0xf1ede6, { roughness: 0.3 }), mx, 0.74, mz);
      put(g, new THREE.CylinderGeometry(0.1, 0.3, 0.72, 12), mat(0x2a3140), mx, 0.36, mz);
      for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; chair(g, mx + Math.sin(a) * 1.6, mz + Math.cos(a) * 1.6, a + Math.PI, 0xe0705a); }
      put(g, boxG(2.6, 1.3, 0.05), mat(0xf6f8fb, { roughness: 0.2 }), mx - 0.6, 1.45, mz - d / 2 + 0.08);
      line(g, [0, 0.25, 0.5, 0.75, 1].map((u, i) => new THREE.Vector3(mx - 1.6 + u * 2, 1.2 + (i % 2) * 0.3 + u * 0.2, mz - d / 2 + 0.12)), 0x2c5b9b);
      plant(g, mx + w / 2 + 0.8, mz + d / 2 - 0.6, 1);
    }
    for (const [x, z] of [[-HS + 1.2, -HD + 1.4], [HS - 1.2, -HD + 1.4], [HS - 1.2, HD - 1.2]]) plant(g, x, z, 1.1);
  }
}
function updateOffice(t) {
  if (t - officeFx.lastLed > 0.12) {
    officeFx.lastLed = t;
    const C = new THREE.Color();
    for (const I of officeFx.leds) {
      for (let k = 0; k < 24; k++) {
        const i = Math.floor(Math.random() * I.count), r = Math.random();
        I.setColorAt(i, C.setHex(r < 0.7 ? 0x3ddc84 : r < 0.9 ? 0x4fa3ff : r < 0.97 ? 0x0b2a1a : 0xffb020));
      }
      I.instanceColor.needsUpdate = true;
    }
  }
  if (t - officeFx.lastScr > 1) {
    officeFx.lastScr = t;
    for (const s of officeFx.screens) { s.draw(s.g, s.cw, s.ch, t); s.tex.needsUpdate = true; }
  }
}

// ---------- Tầng 4: security floor + the owner's command office (T.owner) ----------
// Free space on this storey: the south-east quarter (office) and the east strip (key vault). Decor only, not pickable,
// except the owner. All materials transparent so floor-focus dimming works.
const sec = { cams: [], cores: [], lasers: [], sheet: null, vaultWheel: null, anh: null, anhLabel: null, beat: [] };
{
  const g = floors[4], HS = SW / 2, HD = SD / 2;
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, transparent: true, ...o });
  const glow = (color, o = {}) => new THREE.MeshBasicMaterial({ color, transparent: true, ...o });
  const put = (geo, m, x, y, z, ry = 0, parent = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const loop = (pts, y, color) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([...pts, pts[0]].map(([x, z]) => new THREE.Vector3(x, y, z))), new THREE.LineBasicMaterial({ color, transparent: true })); g.add(l); return l; };
  const liveScreen = (w, h, cw, ch, draw, x, y, z, ry = 0) => {
    const c = document.createElement("canvas"); c.width = cw; c.height = ch;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const s = { g: c.getContext("2d"), cw, ch, tex, draw }; draw(s.g, cw, ch, 0); tex.needsUpdate = true; officeFx.screens.push(s);
    return put(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }), x, y, z, ry);
  };
  const F = (px, w = 600) => `${w} ${px}px Inter, system-ui, sans-serif`;
  const gold = mat(0xe2bd78, { metalness: 1, roughness: 0.3, emissive: 0x3a2808, emissiveIntensity: 0.5 });

  // laser perimeter: three red beams round the storey edge
  const e = 0.25, edge = [[-HS + e, -HD + e], [HS - e, -HD + e], [HS - e, HD - e], [-HS + e, HD - e]];
  for (const y of [0.3, 0.65, 1.0]) sec.lasers.push(loop(edge, y, 0xff2a3a));
  for (const [x, z] of edge) { put(B(0.16, 1.2, 0.16), mat(0x1a1d24, { metalness: 0.7 }), x, 0.6, z); put(B(0.18, 0.06, 0.18), glow(0xff2a3a), x, 1.2, z); }

  // scanning light sheet sweeping front-to-back
  const sheetTex = (() => { const c = document.createElement("canvas"); c.width = 4; c.height = 64; const x = c.getContext("2d"), gr = x.createLinearGradient(0, 64, 0, 0);
    gr.addColorStop(0, "rgba(255,60,80,0.5)"); gr.addColorStop(0.25, "rgba(255,60,80,0.12)"); gr.addColorStop(1, "rgba(255,60,80,0)"); x.fillStyle = gr; x.fillRect(0, 0, 4, 64); return new THREE.CanvasTexture(c); })();
  const sheetM = new THREE.MeshBasicMaterial({ map: sheetTex, transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
  sec.sheet = new THREE.Group(); g.add(sec.sheet);
  sec.sheet.add(new THREE.Mesh(new THREE.PlaneGeometry(SW - 0.6, 1.0), sheetM)); sec.sheet.children[0].position.y = 0.5;   // low scan wave, no full-height red veil
  const scanLine = new THREE.Mesh(B(SW - 0.6, 0.03, 0.05), glow(0xff5566)); scanLine.position.y = 0.03; sec.sheet.add(scanLine);

  // CCTV cameras on the four corners, sweeping, with faint view cones
  for (const [x, z] of [[-HS + 0.6, -HD + 0.6], [HS - 0.6, -HD + 0.6], [HS - 0.6, HD - 0.6], [-HS + 0.6, HD - 0.6]]) {
    put(B(0.08, 3.4, 0.08), mat(0x2a2f38, { metalness: 0.7 }), x, 1.7, z);
    const pivot = new THREE.Group(); pivot.position.set(x, 3.3, z); pivot.rotation.y = Math.atan2(-x, -z); g.add(pivot);
    const head = new THREE.Group(); head.rotation.x = 0.45; pivot.add(head);
    put(B(0.24, 0.2, 0.46), mat(0xe9edf2, { roughness: 0.3 }), 0, 0, 0.1, 0, head);
    put(new THREE.CylinderGeometry(0.07, 0.07, 0.08, 12).rotateX(Math.PI / 2), mat(0x0b0c10), 0, 0, 0.36, 0, head);
    put(new THREE.SphereGeometry(0.03, 8, 6), glow(0xff2a3a), 0.08, 0.08, 0.32, 0, head).castShadow = false;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.1, 3.6, 24, 1, true).translate(0, -1.8, 0).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xff3348, transparent: true, opacity: 0.04, side: THREE.FrontSide, depthWrite: false, blending: THREE.AdditiveBlending }));   // front side only: no red veil when the camera is inside a cone
    cone.position.z = 0.4; head.add(cone);
    sec.cams.push({ pivot, base: pivot.rotation.y, ph: x * 0.3 + z * 0.1 });
  }

  // access-control gate at the lift
  for (const s of [-1, 1]) {
    put(B(0.22, 1.05, 0.9), mat(0x1a1d24, { metalness: 0.7, roughness: 0.3 }), s * 0.95, 0.525, -HD + 0.95);
    put(B(0.24, 0.05, 0.92), glow(0x3ddc84), s * 0.95, 1.06, -HD + 0.95);
    put(B(0.5, 0.7, 0.02), new THREE.MeshBasicMaterial({ color: 0x8fd8ff, transparent: true, opacity: 0.25, side: THREE.DoubleSide }), s * 0.6, 0.75, -HD + 0.95).castShadow = false;
  }
  const arch = put(B(2.6, 0.18, 0.22), mat(0x1a1d24, { metalness: 0.7 }), 0, 2.35, -HD + 0.95);
  put(B(2.4, 0.04, 0.03), glow(0xff2a3a), 0, 2.27, -HD + 1.07);
  sec.beat.push(arch);

  // KEY VAULT: three guarded cores in glass tubes along the east strip
  {
    const vx = HS - 2.2;
    const glassM = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.3, depthWrite: false });
    [[-10.4, 0x4fe3ff, "SSH"], [-6.6, 0xffd28a, "API"], [-2.8, 0xff4f6b, "BACKUP"]].forEach(([z, hex, tag]) => {
      put(new THREE.CylinderGeometry(0.75, 0.85, 0.3, 32), mat(0x14171d, { metalness: 0.8, roughness: 0.25 }), vx, 0.15, z);
      put(new THREE.CylinderGeometry(0.62, 0.62, 2.2, 32, 1, true), glassM, vx, 1.4, z).castShadow = false;
      put(new THREE.CylinderGeometry(0.7, 0.7, 0.12, 32), gold, vx, 2.55, z);
      const core = put(new THREE.OctahedronGeometry(0.32, 0), new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1.6, transparent: true }), vx, 1.35, z);
      const rings = [0, 1].map(k => { const r = put(new THREE.TorusGeometry(0.48 - k * 0.08, 0.015, 6, 40), glow(hex), vx, 1.35, z); r.castShadow = false; return r; });
      sec.cores.push({ core, rings, ph: z });
      groundText(tag, { x: vx, z: z + 1.25, h: 0.34, color: "#" + hex.toString(16).padStart(6, "0"), parent: g });
    });
    loop([[vx - 1.3, -12.2], [vx + 1.3, -12.2], [vx + 1.3, -1.4], [vx - 1.3, -1.4]], 0.5, 0xff2a3a);
    loop([[vx - 1.3, -12.2], [vx + 1.3, -12.2], [vx + 1.3, -1.4], [vx - 1.3, -1.4]], 0.9, 0xff2a3a);
    groundText("KEY VAULT · CHỈ CHỦ SỞ HỮU", { x: vx, z: -0.6, h: 0.3, maxW: 2.6, color: "#ff8a95", parent: g });
  }

  // ===== Owner's command office (south-east): smoked glass, gold frame, vault door, wall of screens =====
  const ox = 6.9, oz = 9.4, ow = 10, od = 6.8, x0 = ox - ow / 2, x1 = ox + ow / 2, z0 = oz - od / 2, z1 = oz + od / 2;
  {
    const fl = put(new THREE.PlaneGeometry(ow, od), mat(0x0c0e13, { roughness: 0.15, metalness: 0.5 }), ox, 0.012, oz); fl.rotation.x = -Math.PI / 2; fl.castShadow = false;
    const rug = put(new THREE.PlaneGeometry(4.6, 3.2), mat(0x2a1a14, { roughness: 0.95 }), ox, 0.02, oz + 0.5); rug.rotation.x = -Math.PI / 2; rug.castShadow = false;
    loop([[ox - 2.3, oz - 1.1], [ox + 2.3, oz - 1.1], [ox + 2.3, oz + 2.1], [ox - 2.3, oz + 2.1]], 0.03, 0xe2bd78);
    const smoke = new THREE.MeshStandardMaterial({ color: 0x1c2a40, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.4, side: THREE.DoubleSide, depthWrite: false });
    for (const [x, z, w, ry] of [[ox, z1, ow, 0], [x1, oz, od, Math.PI / 2], [x0, oz - 1.2, od - 2.4, Math.PI / 2]]) put(new THREE.PlaneGeometry(w, 2.7), smoke, x, 1.35, z, ry).castShadow = false;
    const frame = new THREE.LineSegments(new THREE.EdgesGeometry(B(ow, 2.7, od)), new THREE.LineBasicMaterial({ color: 0xe2bd78, transparent: true }));
    frame.position.set(ox, 1.35, oz); g.add(frame);
    loop([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], 2.62, 0xff2a3a);
    // biometric door on the west side
    put(B(0.08, 2.3, 0.06), gold, x0, 1.15, oz + 2.2); put(B(0.08, 2.3, 0.06), gold, x0, 1.15, z1 - 0.05);
    put(B(0.06, 0.32, 0.22), mat(0x0b0c10), x0 - 0.05, 1.25, oz + 1.9);
    const scan = put(new THREE.PlaneGeometry(0.16, 0.2), glow(0x3ddc84, { side: THREE.DoubleSide }), x0 - 0.09, 1.27, oz + 1.9, Math.PI / 2); scan.castShadow = false; sec.beat.push(scan);

    // wall of screens behind the desk
    put(B(8.6, 2.5, 0.12), mat(0x07090d, { roughness: 0.3 }), ox, 1.4, z0 + 0.08);
    liveScreen(8.4, 2.3, 1600, 438, (c, w, h) => {
      c.fillStyle = "#05080e"; c.fillRect(0, 0, w, h);
      c.strokeStyle = "rgba(226,189,120,.35)"; c.lineWidth = 3; c.strokeRect(6, 6, w - 12, h - 12);
      c.textBaseline = "top"; c.textAlign = "left";
      c.fillStyle = "#e2bd78"; c.font = F(30, 700); c.fillText("SYSTEM CORE · MAC TOWER", 36, 28);
      c.fillStyle = "#3ddc84"; c.font = F(64, 800); c.fillText("ALL SYSTEMS SECURE", 36, 70);
      const L = data.backup.last, now = new Date();
      const rows = [["Chủ sở hữu", OWNER_UP], ["Quyền truy cập", "ROOT · cấp cao nhất"], ["Sao lưu", L ? `${L.ok ? "ỔN" : "LỖI"} · ${L.at.slice(5)}` : "—"],
        ["Dịch vụ nền", `${data.services.length}/${data.services.length} đang chạy`], ["Agent đang làm", `${agents.filter(a => a.working).length}/${agents.length}`]];
      rows.forEach(([k, v], i) => { const y = 168 + i * 50; c.fillStyle = "#7f93b5"; c.font = F(26, 500); c.fillText(k, 40, y); c.fillStyle = "#e8f0ff"; c.font = F(28, 700); c.fillText(v, 330, y); });
      // threat radar
      const cx = w - 330, cy = h / 2 + 20, R = 165, a = (now.getTime() / 1000) % (Math.PI * 2);
      c.strokeStyle = "rgba(61,220,132,.35)"; c.lineWidth = 2;
      for (const k of [1, 0.66, 0.33]) { c.beginPath(); c.arc(cx, cy, R * k, 0, 7); c.stroke(); }
      c.beginPath(); c.moveTo(cx - R, cy); c.lineTo(cx + R, cy); c.moveTo(cx, cy - R); c.lineTo(cx, cy + R); c.stroke();
      const gr = c.createConicGradient ? c.createConicGradient(a - 0.8, cx, cy) : null;
      if (gr) { gr.addColorStop(0, "rgba(61,220,132,0)"); gr.addColorStop(0.12, "rgba(61,220,132,.45)"); gr.addColorStop(0.13, "rgba(61,220,132,0)"); c.fillStyle = gr; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill(); }
      c.fillStyle = "#3ddc84"; c.font = F(24, 700); c.textAlign = "center"; c.fillText("MỨC ĐE DOẠ: THẤP", cx, cy + R + 16);
      c.fillStyle = "#ffd28a"; c.font = F(40, 700); c.fillText(now.toLocaleTimeString("vi-VN"), cx, 24);
    }, ox, 1.4, z0 + 0.15);

    // executive desk: black glass top, walnut modesty panel, gold edge, holographic monitors, nameplate
    const dz = oz + 0.75;
    put(B(3.4, 0.07, 1.3), mat(0x0a0b0f, { roughness: 0.08, metalness: 0.6 }), ox, 0.8, dz);
    put(B(3.44, 0.025, 1.34), gold, ox, 0.765, dz);
    put(B(3.3, 0.74, 0.08), mat(0x3a2418, { roughness: 0.5 }), ox, 0.4, dz + 0.6);
    for (const s of [-1, 1]) put(B(0.08, 0.76, 1.2), mat(0x3a2418, { roughness: 0.5 }), ox + s * 1.6, 0.38, dz);
    // cockpit-style holo screens: low centre strip + two side wings, so his face stays in view from the front
    for (const [sx, sy, w, hh, sz, ry] of [[0, 0.98, 1.1, 0.26, dz - 0.15, 0], [-1.25, 1.2, 0.8, 0.5, dz - 0.45, 0.75], [1.25, 1.2, 0.8, 0.5, dz - 0.45, -0.75]]) {
      const holo = put(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ color: 0x4fe3ff, transparent: true, opacity: 0.28, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }), ox + sx, sy, sz, ry);
      holo.castShadow = false; holo.rotation.x = sx === 0 ? -0.5 : 0;
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(w, hh)), new THREE.LineBasicMaterial({ color: 0x8ff0ff, transparent: true })); holo.add(edge);
    }
    put(B(0.5, 0.02, 0.18), mat(0x1a1d24), ox, 0.845, dz + 0.15);                 // keyboard
    {
      const c = document.createElement("canvas"); c.width = 512; c.height = 128; const x = c.getContext("2d");
      x.fillStyle = "#14100a"; x.fillRect(0, 0, 512, 128); x.fillStyle = "#ffe3a8"; x.font = F(62, 800); x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(OWNER_UP, 256, 52);
      x.fillStyle = "rgba(255,227,168,.7)"; x.font = F(24, 600); x.fillText("CHIEF ARCHITECT · OWNER", 256, 104);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      const plate = put(B(0.9, 0.22, 0.08), [gold, gold, gold, gold, new THREE.MeshBasicMaterial({ map: t, transparent: true }), gold], ox, 0.96, dz + 0.5);
      plate.rotation.x = -0.25;
    }
    // executive chair (high back, black leather)
    const leather = mat(0x111215, { roughness: 0.35 });
    put(B(0.7, 0.12, 0.66), leather, ox, 0.52, oz - 0.05);
    put(B(0.72, 1.2, 0.14), leather, ox, 1.15, oz - 0.45);
    put(B(0.5, 0.25, 0.12), leather, ox, 1.85, oz - 0.47);
    for (const s of [-1, 1]) put(B(0.08, 0.08, 0.55), gold, ox + s * 0.4, 0.78, oz - 0.05);
    put(new THREE.CylinderGeometry(0.05, 0.05, 0.42, 8), gold, ox, 0.26, oz - 0.05);
    put(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 5), mat(0x1a1d24), ox, 0.03, oz - 0.05);

    // round vault door on the east wall, wheel turning slowly
    {
      const vx = x1 - 0.12, vz = oz - 1.2;
      put(new THREE.CylinderGeometry(1.0, 1.0, 0.22, 40).rotateZ(Math.PI / 2), mat(0x8a9099, { metalness: 0.95, roughness: 0.25 }), vx, 1.3, vz);
      put(new THREE.TorusGeometry(1.0, 0.06, 8, 48).rotateY(Math.PI / 2), gold, vx - 0.12, 1.3, vz);
      const wheel = new THREE.Group(); wheel.position.set(vx - 0.2, 1.3, vz); g.add(wheel);
      put(new THREE.TorusGeometry(0.42, 0.035, 8, 32).rotateY(Math.PI / 2), gold, 0, 0, 0, 0, wheel);
      for (let k = 0; k < 3; k++) { const sp = put(B(0.04, 0.84, 0.05), gold, 0, 0, 0, 0, wheel); sp.rotation.x = k * Math.PI / 3; }
      sec.vaultWheel = wheel;
    }
    // lounge corner: two armchairs, side table, plants
    for (const s of [-1, 1]) {
      const ax = x0 + 1.4, az = oz + 0.6 + s * 0.9;
      put(B(0.8, 0.35, 0.8), mat(0x6b4a33, { roughness: 0.6 }), ax, 0.3, az); put(B(0.2, 0.5, 0.8), mat(0x6b4a33, { roughness: 0.6 }), ax - 0.32, 0.6, az);
    }
    put(new THREE.CylinderGeometry(0.3, 0.3, 0.5, 16), gold, x0 + 1.4, 0.25, oz + 0.6);
    for (const [x, z] of [[x1 - 0.6, z1 - 0.6], [x0 + 0.6, z0 + 0.6]]) {
      put(new THREE.CylinderGeometry(0.3, 0.22, 0.5, 12), mat(0x1a1d24), x, 0.25, z);
      put(new THREE.IcosahedronGeometry(0.5, 0), mat(0x2f7a4c, { flatShading: true }), x, 0.95, z);
    }
    // ---- trophy cabinet (east wall, south of the vault): glass-fronted, lit shelves, gold cups and crystal awards ----
    {
      const tx = x1 - 0.32, tz = oz + 2.0;
      const wood = mat(0x14100c, { roughness: 0.4 });
      put(B(0.06, 2.3, 1.7), wood, tx + 0.22, 1.15, tz);                                        // back
      for (const s of [-1, 1]) put(B(0.5, 2.3, 0.06), wood, tx, 1.15, tz + s * 0.82);             // sides
      for (const y of [0.03, 2.28]) put(B(0.5, 0.06, 1.7), wood, tx, y, tz);                      // base + top
      for (const y of [0.55, 1.15, 1.75]) {
        put(B(0.46, 0.03, 1.62), mat(0xffe3b0, { emissive: 0xffc878, emissiveIntensity: 0.8 }), tx - 0.02, y, tz);
        for (const [k, dz] of [[0, -0.5], [1, 0], [2, 0.5]]) {
          const kind = (y * 10 + k) % 3 | 0;
          if (kind === 0) {                                     // gold cup: lathe profile
            const prof = [[0, 0], [0.09, 0], [0.09, 0.03], [0.03, 0.06], [0.03, 0.16], [0.11, 0.22], [0.13, 0.36], [0.12, 0.37], [0, 0.26]].map(([r, h]) => new THREE.Vector2(r, h));
            put(new THREE.LatheGeometry(prof, 18), gold, tx - 0.05, y + 0.015, tz + dz).castShadow = false;
          } else if (kind === 1) {                              // crystal obelisk
            put(new THREE.CylinderGeometry(0.02, 0.07, 0.38, 4), mat(0xbfe8ff, { opacity: 0.6, roughness: 0.05, metalness: 0.2, emissive: 0x1a4a6a }), tx - 0.05, y + 0.2, tz + dz).castShadow = false;
          } else {                                              // star on a plinth
            put(B(0.12, 0.08, 0.12), mat(0x1a1d24), tx - 0.05, y + 0.055, tz + dz);
            const star = put(new THREE.OctahedronGeometry(0.1, 0), gold, tx - 0.05, y + 0.2, tz + dz); star.castShadow = false; star.userData.dyn = true; sec.spin = (sec.spin ?? []).concat(star);
          }
        }
      }
      put(new THREE.PlaneGeometry(1.7, 2.3), mat(0x9fc8ff, { opacity: 0.12, roughness: 0.02, metalness: 0.6, depthWrite: false }), tx - 0.26, 1.15, tz, -Math.PI / 2).castShadow = false;
      const plaque = put(B(0.04, 0.16, 0.9), gold, tx - 0.27, 2.42, tz); plaque.castShadow = false;
    }
    // ---- mini bar (north-west corner): walnut counter, backlit bottle wall, two gold stools ----
    {
      const bx = x0 + 0.55, bz = z0 + 1.75;
      put(B(0.6, 0.95, 1.5), mat(0x3a2418, { roughness: 0.45 }), bx + 0.25, 0.47, bz);
      put(B(0.66, 0.05, 1.56), mat(0x0a0b0f, { roughness: 0.08, metalness: 0.6 }), bx + 0.25, 0.97, bz);
      put(B(0.04, 1.3, 1.5), mat(0x1c120c, { roughness: 0.5 }), x0 + 0.06, 1.6, bz);                         // walnut back panel
      for (const y of [1.2, 1.7]) put(B(0.02, 0.03, 1.46), mat(0xffb85a, { emissive: 0xff9b3a, emissiveIntensity: 0.7 }), x0 + 0.09, y + 0.27, bz);   // amber LED strips
      const bottleCols = [0x2f7a4c, 0x7a2f3a, 0xd9a868, 0x3a5f8a, 0xe8edf5, 0x5a3a22];
      for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) {
        const b = put(new THREE.CylinderGeometry(0.045, 0.05, 0.28, 8), mat(bottleCols[(k + r * 2) % 6], { opacity: 0.85, roughness: 0.1, metalness: 0.3 }), x0 + 0.16, 1.32 + r * 0.5, bz - 0.6 + k * 0.24);
        b.castShadow = false;
      }
      for (const r of [0, 1]) put(B(0.14, 0.025, 1.5), gold, x0 + 0.14, 1.17 + r * 0.5, bz);
      for (const dz of [-0.35, 0.35]) {
        put(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 16), mat(0x111215, { roughness: 0.35 }), bx + 0.95, 0.72, bz + dz);
        put(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 8), gold, bx + 0.95, 0.36, bz + dz);
        put(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 16), gold, bx + 0.95, 0.01, bz + dz);
      }
      const glassM = mat(0xdff3ff, { opacity: 0.5, roughness: 0.05 });
      for (const dz of [-0.2, 0.15]) put(new THREE.CylinderGeometry(0.035, 0.03, 0.09, 10), glassM, bx + 0.35, 1.045, bz + dz).castShadow = false;
    }
    // ---- motorised curtains on the south glass: two pleated panels drifting open and closed ----
    {
      const pleat = new THREE.PlaneGeometry(1, 2.5, 24, 1);
      const pp = pleat.attributes.position;
      for (let k = 0; k < pp.count; k++) pp.setZ(k, 0.06 * Math.sin(pp.getX(k) * Math.PI * 12));
      pleat.computeVertexNormals(); pleat.translate(0.5, 0, 0);
      const cm = mat(0x5a1f2a, { roughness: 0.85, side: THREE.DoubleSide, emissive: 0x1a0508, emissiveIntensity: 0.6 });
      sec.curtains = [[x0 + 0.05, 1], [x1 - 0.05, -1]].map(([x, s]) => {
        const c = put(pleat, cm, x, 1.32, z1 - 0.12); c.castShadow = false; c.userData.dyn = true;
        c.scale.x = s * 2.2; return c;
      });
      put(new THREE.CylinderGeometry(0.025, 0.025, ow - 0.1, 8).rotateZ(Math.PI / 2), gold, ox, 2.6, z1 - 0.12);
    }
    groundText(`PHÒNG ĐIỀU HÀNH · ${OWNER_UP}`, { x: ox, z: z1 + 0.45, h: 0.42, color: "#e2bd78", parent: g });
  }

  // Owner: black suit, white shirt, red tie, gold pin + gold headset, seated at the desk, typing
  {
    const w = makeWalker(0x16181d, { agent: true });
    w.g.traverse(o => { if (o.isMesh && o.material.isMeshBasicMaterial && o.material.color.getHex() !== 0x1a1410) o.material = new THREE.MeshBasicMaterial({ color: 0xe2bd78 }); });
    w.skin.emissiveIntensity = 0.12;
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.13, 0.012), new THREE.MeshStandardMaterial({ color: 0x9b1c2c, roughness: 0.4 })); tie.position.set(0, 0.61, 0.078); w.rig.add(tie);
    w.rig.position.y = -0.04;                                     // seated: hips on the chair
    for (const l of w.legs) l.rotation.x = -1.45;
    w.arms[0].rotation.x = w.arms[1].rotation.x = -1.1;
    const S = 1.7; w.g.scale.setScalar(S);
    w.g.position.set(ox, 0, oz - 0.02); g.add(w.g);
    w.body.userData.agent = true; w.body.userData.floor = 4;
    w.body.userData.info = { title: OWNER_CAP, lines: [`Quản lý toàn bộ hệ thống · ${T.ownerTitle}`, "Giữ quyền cao nhất: Key Vault, backup, dịch vụ nền"], tags: ["👑 chủ sở hữu", "Tầng 4", "vest đen"] };
    pickables.push(w.body);
    sec.anh = w;
    sec.anhLabel = cssLabel(`👑 <b>${OWNER_CAP}</b> · Quản lý hệ thống`, "lbl pill", w.g, new THREE.Vector3(0, 1.15, 0), [0.5, 1]);
    sec.anhLabel.element.style.setProperty("--c", "#e2bd78");
  }
}
function updateSecurity(t) {
  for (const c of sec.cams) c.pivot.rotation.y = c.base + Math.sin(t * 0.5 + c.ph) * 0.6;
  for (const k of sec.cores) { k.core.rotation.y = t * 1.2; k.core.position.y = 1.35 + Math.sin(t * 1.5 + k.ph) * 0.08; k.rings[0].rotation.set(t * 0.9, t * 0.4, 0); k.rings[1].rotation.set(-t * 0.6, 0, t * 0.8); }
  const pulse = 0.55 + 0.45 * Math.sin(t * 4);
  const dim4 = mode === "floor" && focus !== 4 ? 0.1 : 1;
  for (const l of sec.lasers) l.material.opacity = pulse * dim4;
  for (const b of sec.beat) if (b.material.isMeshBasicMaterial) b.material.color.setHSL(b.material.color.getHSL({}).h, 0.85, 0.35 + 0.2 * Math.sin(t * 3));
  const span = SD - 1;
  sec.sheet.position.z = -span / 2 + span * (0.5 - 0.5 * Math.cos(t * 0.35));
  if (sec.vaultWheel) sec.vaultWheel.rotation.x = t * 0.25;
  for (const st of sec.spin ?? []) st.rotation.y = t * 1.5;
  if (sec.curtains) { const k = 0.55 + 0.45 * Math.sin(t * 0.12); sec.curtains[0].scale.x = 2.2 * k + 0.4; sec.curtains[1].scale.x = -(2.2 * k + 0.4); }
  const a = sec.anh;
  if (a) {
    a.arms[0].rotation.x = -1.1 + Math.sin(t * 13) * 0.06; a.arms[1].rotation.x = -1.1 + Math.sin(t * 13 + 1.8) * 0.06;
    a.head.rotation.y = Math.sin(t * 0.4) * 0.35; a.head.rotation.x = 0.1 + Math.sin(t * 0.9) * 0.04;
    sec.anhLabel.visible = mode === "open" || (mode === "floor" && focus === 4) || selected === a.body;
  }
}

// ---------- Tầng 2 + 3: team workspaces in the free south-east quarter and the east strip ----------
// Tầng 2 (backup team): bench desks, a live kanban fed by the agents, a coffee corner.
// Tầng 3 (tidy / index team): brainstorm tables, a whiteboard mind-map of ~/Documents, filing cabinets.
const teams = { seated: [], done: { 2: [], 3: [] }, last: new Map() };
{
  const HS = SW / 2, HD = SD / 2;
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, transparent: true, ...o });
  const glow = color => new THREE.MeshBasicMaterial({ color, transparent: true });
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const F = (px, w = 600) => `${w} ${px}px Inter, system-ui, sans-serif`;
  const mk = g => (geo, m, x, y, z, ry = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.y = ry; o.receiveShadow = true; o.castShadow = geo.boundingSphere ? true : true; g.add(o); return o; };
  const screenOn = (g, w, h, cw, ch, draw, x, y, z, ry = 0) => {
    const c = document.createElement("canvas"); c.width = cw; c.height = ch;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const s = { g: c.getContext("2d"), cw, ch, tex, draw }; draw(s.g, cw, ch, 0); tex.needsUpdate = true; officeFx.screens.push(s);
    return mk(g)(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }), x, y, z, ry);
  };
  const chair = (g, x, z, ry, color) => {
    const put = mk(g), m = mat(color, { roughness: 0.5 });
    put(B(0.5, 0.08, 0.5), m, x, 0.45, z, ry);
    put(B(0.5, 0.55, 0.07), m, x - Math.sin(ry) * 0.24, 0.75, z - Math.cos(ry) * 0.24, ry);
    put(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 6), mat(0x9aa4b5, { metalness: 0.8, roughness: 0.3 }), x, 0.22, z);
    put(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 10), mat(0x2a3140), x, 0.02, z);
  };
  const plant = (g, x, z, s = 1) => {
    const put = mk(g);
    put(new THREE.CylinderGeometry(0.3 * s, 0.22 * s, 0.5 * s, 12), mat(0xe9e4da, { roughness: 0.4 }), x, 0.25 * s, z);
    put(new THREE.IcosahedronGeometry(0.5 * s, 0), mat(0x2f7a4c, { flatShading: true }), x, 0.9 * s, z);
  };
  // a seated colleague (merged walker) typing at a desk; faces +z by default
  const seat = (g, x, z, ry, hex) => {
    const w = makeWalker(hex, { agent: true });
    w.rig.position.y = -0.04; for (const l of w.legs) l.rotation.x = -1.45;
    w.g.scale.setScalar(1.6); w.g.position.set(x, 0, z); w.g.rotation.y = ry; g.add(w.g);
    teams.seated.push({ w, ph: Math.random() * 6 });
  };
  // bench of 4 desks (2 facing 2) with a frosted divider, monitors, chairs and two seated colleagues
  const bench = (g, cx, cz, hex, people) => {
    const put = mk(g);
    put(B(3.0, 0.06, 1.6), mat(0xf1ede6, { roughness: 0.35 }), cx, 0.76, cz);
    for (const sx of [-1.4, 1.4]) for (const sz of [-0.7, 0.7]) put(B(0.06, 0.74, 0.06), mat(0x9aa4b5, { metalness: 0.7 }), cx + sx, 0.37, cz + sz);
    put(B(3.0, 0.4, 0.04), new THREE.MeshStandardMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.35, roughness: 0.2 }), cx, 0.99, cz);
    for (const side of [-1, 1]) for (const dx of [-0.75, 0.75]) {
      const x = cx + dx, mz = cz + side * 0.3, ry = side < 0 ? 0 : Math.PI;
      put(B(0.62, 0.38, 0.03), mat(0x0d1320), x, 1.1, mz, ry);
      put(new THREE.PlaneGeometry(0.56, 0.32), glow(hex), x, 1.1, mz - side * 0.02, side < 0 ? Math.PI : 0).castShadow = false;
      put(B(0.42, 0.015, 0.14), mat(0x1a1d24), x, 0.8, cz + side * 0.55);
      const cz2 = cz + side * 1.15;
      if (people-- > 0) seat(g, x, cz + side * 0.98, side < 0 ? 0 : Math.PI, [0x4fd486, 0x5ad6c8, 0xff9b54, 0xff6fa8][(people + 4) % 4]);
      else chair(g, x, cz2, side < 0 ? 0 : Math.PI, 0x2b3550);
    }
  };

  // ===== Tầng 2: backup team =====
  {
    const g = floors[2], put = mk(g);
    bench(g, 1.4, 9.4, 0x4fd486, 2);
    bench(g, 6.6, 9.4, 0x5ad6c8, 2);
    // live kanban on two legs, facing the front
    for (const x of [1.2, 7.8]) put(B(0.08, 1.0, 0.08), mat(0x2a3140, { metalness: 0.6 }), x, 0.5, 6.0);
    put(B(6.9, 2.0, 0.1), mat(0x0b1220, { roughness: 0.3 }), 4.5, 1.9, 6.0);
    screenOn(g, 6.7, 1.85, 1340, 370, (c, w, h) => {
      const fl = 2, mine = agents.filter(a => a.floor === fl && a.w.g.visible);
      c.fillStyle = "#0b1220"; c.fillRect(0, 0, w, h);
      const cols = [["CẦN LÀM", "#8fa3c4", mine.filter(a => /^Đang tới/.test(a.task ?? "")).map(a => a.task.replace("Đang tới: ", ""))],
        ["ĐANG LÀM", "#ffd28a", mine.filter(a => a.working).map(a => a.task)], ["XONG", "#3ddc84", teams.done[fl].slice(-6).reverse()]];
      const cw = w / 3;
      cols.forEach(([title, color, items], i) => {
        const x = i * cw + 18;
        c.fillStyle = color; c.font = F(30, 800); c.textBaseline = "top"; c.fillText(`${title} · ${items.length}`, x, 16);
        items.slice(0, 5).forEach((t, k) => {
          const y = 66 + k * 58;
          c.fillStyle = "rgba(255,255,255,.06)"; c.fillRect(x, y, cw - 36, 50);
          c.fillStyle = color; c.fillRect(x, y, 6, 50);
          c.fillStyle = "#e8f0ff"; c.font = F(24, 600); c.fillText(String(t).slice(0, 30), x + 16, y + 12);
        });
      });
      c.strokeStyle = "rgba(143,192,255,.15)"; c.lineWidth = 3; for (let i = 1; i < 3; i++) { c.beginPath(); c.moveTo(i * cw, 10); c.lineTo(i * cw, h - 10); c.stroke(); }
    }, 4.5, 1.9, 6.06);
    groundText("NHÓM BACKUP · KHU LÀM VIỆC", { x: 4.0, z: 12.4, h: 0.38, color: "#9be8b5", parent: g });
    // coffee corner (east strip): counter, machine, high tables, beanbags
    const cx = HS - 2.0;
    put(B(1.0, 1.0, 3.2), mat(0x6b4a33, { roughness: 0.55 }), cx + 0.6, 0.5, -9.5);
    put(B(1.1, 0.06, 3.3), mat(0xf1ede6, { roughness: 0.25 }), cx + 0.6, 1.03, -9.5);
    put(B(0.5, 0.45, 0.45), mat(0xb8c2d0, { metalness: 0.9, roughness: 0.2 }), cx + 0.6, 1.28, -10.4);
    put(new THREE.SphereGeometry(0.05, 8, 6), glow(0xff5544), cx + 0.34, 1.4, -10.3).castShadow = false;
    for (const z of [-6.2, -3.4]) {
      put(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 20), mat(0xf1ede6), cx, 1.05, z);
      put(new THREE.CylinderGeometry(0.04, 0.04, 1.0, 8), mat(0x2a3140), cx, 0.52, z);
      for (const a of [0, 2.1, 4.2]) put(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 12), mat(0xe0705a), cx + Math.sin(a) * 0.65, 0.72, z + Math.cos(a) * 0.65);
    }
    for (const [x, z, col] of [[cx - 1.4, -1.6, 0x4fa3ff], [cx - 0.4, -1.0, 0xf0c24f]]) {
      const bb = put(new THREE.SphereGeometry(0.45, 16, 10), mat(col, { roughness: 0.9 }), x, 0.3, z); bb.scale.set(1, 0.65, 1);
    }
    plant(g, cx + 0.8, -12.3); plant(g, cx + 0.8, -0.4, 0.9);
    groundText("☕ GÓC CÀ PHÊ", { x: cx, z: -7.8, h: 0.34, color: "#ffd9a0", parent: g });
  }

  // ===== Tầng 3: tidy / index team =====
  {
    const g = floors[3], put = mk(g);
    // whiteboard mind-map of ~/Documents (group names as shown elsewhere in the UI)
    for (const x of [1.4, 7.6]) put(B(0.08, 1.0, 0.08), mat(0x9aa4b5, { metalness: 0.7 }), x, 0.5, 6.0);
    put(B(6.6, 2.0, 0.08), mat(0x9aa4b5, { roughness: 0.3, metalness: 0.5 }), 4.5, 1.9, 6.0);
    screenOn(g, 6.4, 1.85, 1280, 370, (c, w, h) => {
      c.fillStyle = "#f6f8fb"; c.fillRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2 + 10, gs = data.groups.filter(x => !x.hidden_children || true).slice(0, 14);
      c.strokeStyle = "#2c5b9b"; c.lineWidth = 3; c.fillStyle = "#1c2433"; c.textAlign = "center"; c.textBaseline = "middle";
      gs.forEach((gr, i) => {
        const a = -Math.PI + (i + 0.5) / gs.length * Math.PI * 2, rx = w * 0.4, ry = h * 0.38;
        const x = cx + Math.cos(a) * rx, y = cy + Math.sin(a) * ry;
        c.beginPath(); c.moveTo(cx, cy); c.quadraticCurveTo((cx + x) / 2, cy, x, y); c.stroke();
        c.fillStyle = ["#d81e2c", "#2c5b9b", "#2f7a4c", "#b8865a"][i % 4]; c.font = F(22, 700); c.fillText(gr.name, x, y);
      });
      c.fillStyle = "#ffd28a"; c.beginPath(); c.ellipse(cx, cy, 140, 44, 0, 0, 7); c.fill();
      c.strokeStyle = "#1c2433"; c.lineWidth = 3; c.stroke();
      c.fillStyle = "#1c2433"; c.font = F(32, 800); c.fillText(T.root, cx, cy);
      c.textAlign = "left"; c.fillStyle = "#6b7a90"; c.font = F(20, 600); c.fillText("Sơ đồ sắp xếp · nhóm dọn dẹp", 18, 18);
    }, 4.5, 1.9, 6.05).material.color.setHex(0x6f7883);             // a white board must not bloom like a lamp
    // two brainstorm tables with chairs + seated colleagues
    for (const [x, z, n] of [[1.6, 9.6, 2], [6.8, 9.6, 1]]) {
      put(new THREE.CylinderGeometry(0.95, 0.95, 0.06, 28), mat(0xf1ede6, { roughness: 0.3 }), x, 0.76, z);
      put(new THREE.CylinderGeometry(0.08, 0.25, 0.74, 12), mat(0x2a3140), x, 0.37, z);
      put(B(0.35, 0.02, 0.25), mat(0xffd21f), x - 0.2, 0.8, z + 0.1, 0.4);           // sticky notes / laptop
      put(B(0.36, 0.02, 0.26), mat(0x1a1d24), x + 0.25, 0.8, z - 0.15, -0.3);
      for (let k = 0; k < 4; k++) {
        const a = k / 4 * Math.PI * 2 + Math.PI / 4, px = x + Math.sin(a) * 1.25, pz = z + Math.cos(a) * 1.25, ry = a + Math.PI;
        if (k < n) seat(g, x + Math.sin(a) * 1.1, z + Math.cos(a) * 1.1, ry, [0xff9b54, 0xff6fa8][k % 2]);
        else chair(g, px, pz, ry, 0xff9b54);
      }
    }
    // sofa pod
    const fabric = mat(0x553c7b, { roughness: 0.9 });
    put(B(2.4, 0.42, 0.9), fabric, 10.6, 0.21, 11.4); put(B(2.4, 0.6, 0.22), fabric, 10.6, 0.62, 11.8);
    for (const ax of [-1.2, 1.2]) put(B(0.2, 0.62, 0.9), fabric, 10.6 + ax, 0.31, 11.4);
    plant(g, 12.0, 6.4); plant(g, -2.4, 12.4, 0.9);
    groundText("NHÓM SẮP XẾP · BRAINSTORM", { x: 4.2, z: 12.4, h: 0.38, color: "#ffc79e", parent: g });
    // filing cabinets (east strip)
    const cab = mat(0x9aa4b5, { metalness: 0.6, roughness: 0.35 }), handles = [];
    for (const z of [-10.6, -8.2, -5.8, -3.4]) {
      put(B(0.7, 1.5, 2.2), cab, HS - 1.4, 0.75, z);
      for (let r = 0; r < 4; r++) for (const dz of [-0.55, 0.55]) handles.push([HS - 1.77, 0.3 + r * 0.36, z + dz]);
    }
    const hI = new THREE.InstancedMesh(B(0.03, 0.04, 0.3), mat(0x2a3140), handles.length), HM = new THREE.Matrix4();
    handles.forEach(([x, y, z], k) => hI.setMatrixAt(k, HM.makeTranslation(x, y, z))); g.add(hI);
    groundText("LƯU TRỮ", { x: HS - 2.4, z: -1.8, h: 0.34, color: "#cfe0ff", parent: g });
  }
}
function updateTeams(t) {
  for (const s of teams.seated) {
    const a = s.w;
    a.arms[0].rotation.x = -1.1 + Math.sin(t * 12 + s.ph) * 0.07; a.arms[1].rotation.x = -1.1 + Math.sin(t * 12 + s.ph + 1.8) * 0.07;
    a.head.rotation.y = Math.sin(t * 0.3 + s.ph) * 0.3;
  }
  // feed the kanban "done" column: a work task that changes means it was finished
  for (const a of agents) {
    const prev = teams.last.get(a);
    if (prev && prev !== a.task && prev.startsWith(a.role.verb) && teams.done[a.floor]) teams.done[a.floor].push(prev.replace(a.role.verb + " ", "✓ "));
    teams.last.set(a, a.task);
  }
  for (const k of [2, 3]) if (teams.done[k].length > 20) teams.done[k].splice(0, 10);
}

// ---------- Hầm B1: supercar vault under the plaza ----------
// Original procedural hypercars (no real brands): extruded side profiles + glass canopy, wheels with calipers,
// LED head/tail lights, optional rear wing. Two parking rows, three LED turntables, an exit ramp, live wall screen.
const GW = SW + 5, GD = SD + 5, GY = Y0 - 6.0, GCEIL = Y0 - 0.12, GH = GCEIL - GY;   // floor / ceiling of the vault
const garage = new THREE.Group(); garage.position.y = GY; scene.add(garage);
const garageHits = [], garageCars = [], turntables = [], garageEntry = [], evChargers = [], garageLift = {};
let garageFreeBay = null;                                        // B04 is kept for the resident car
const carEnv = (() => { const pm = new THREE.PMREMGenerator(renderer); const t = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); return t; })();
const CAR_MODELS = [
  ["Aurora GT", 0xd81e2c, "Đỏ Rosso", 780], ["Nero Veloce", 0x0b0c10, "Đen nhám", 830, "matte"], ["Volt RS", 0x9be22d, "Xanh chanh", 760],
  ["Saetta", 0xff7a1a, "Cam Arancio", 740], ["Halcyon", 0xf3f4f6, "Trắng ngọc trai", 690], ["Kairo X", 0x1e5bff, "Xanh điện", 1020],
  ["Ignis", 0xffd21f, "Vàng Giallo", 710], ["Zephyr R", 0x6c2bd9, "Tím ánh kim", 900], ["Onyx", 0x2a2d33, "Xám than", 880, "matte"],
  ["Lumen", 0x18c3b8, "Xanh ngọc", 650], ["Strada S", 0xb31b4a, "Đỏ mận", 720], ["Fulgor", 0xc9a45c, "Vàng champagne", 950],
  ["Vortex", 0x0f6b3f, "Xanh rêu đua", 800], ["Solaris", 0xff4f8b, "Hồng neon", 680], ["Eclipse", 0x16233d, "Xanh đêm", 1100],
  ["Raptor", 0x8a9099, "Bạc titan", 860, "matte"], ["Inferno", 0xff3a1a, "Đỏ dung nham", 1200], ["Glacier", 0xbfe6ff, "Xanh băng", 770],
  ["Midas", 0xe2bd78, "Vàng hồng", 1500],
];
function makeSupercar({ paint, finish = "gloss", wing = false, roofK = 1, L = 4.55, W = 2.0, caliper = 0xffd21f, rim = 0x22252b, glow = null }) {
  const car = new THREE.Group();
  const paintM = new THREE.MeshPhysicalMaterial({ color: paint, metalness: finish === "matte" ? 0.35 : 0.55, roughness: finish === "matte" ? 0.55 : 0.22,
    clearcoat: finish === "matte" ? 0 : 1, clearcoatRoughness: 0.06, envMap: carEnv, envMapIntensity: 0.8 });
  const glassM = new THREE.MeshPhysicalMaterial({ color: 0x0a0f18, metalness: 0.9, roughness: 0.04, envMap: carEnv, envMapIntensity: 1.6 });
  const blackM = new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.45, metalness: 0.3, envMap: carEnv });
  const carbonM = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.3, metalness: 0.6, envMap: carEnv });
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // shape(x, y, z) → width factor: tumblehome toward the roof, pinched nose and tail in plan view
  const extrudeProfile = (pts, depth, bevel, mat, shape = null) => {
    const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]);
    sh.splineThru(pts.slice(1, -2).map(([x, y]) => new THREE.Vector2(x, y)));
    for (const [x, y] of pts.slice(-2)) sh.lineTo(x, y);
    const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.85, bevelSegments: 5, curveSegments: 40 });
    geo.translate(0, 0, -depth / 2); geo.rotateY(-Math.PI / 2);          // profile x → car length (+z = nose), extrusion → width
    if (shape) { const P = geo.attributes.position; for (let i = 0; i < P.count; i++) P.setX(i, P.getX(i) * shape(P.getY(i), P.getZ(i))); geo.computeVertexNormals(); }
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; car.add(m); return m;
  };
  const h = L / 2;
  // body: low nose, long hood, high haunches, chopped tail (top line spline, then the flat floor)
  extrudeProfile([[h - 0.02, 0.3], [h + 0.04, 0.44], [h - 0.5, 0.6], [h * 0.25, 0.76], [-h * 0.25, 0.83], [-h * 0.72, 0.88], [-h + 0.04, 0.84],
    [-h, 0.36], [-h + 0.3, 0.2], [h - 0.35, 0.2]], W - 0.3, 0.14, paintM,
    (y, z) => (1 - 0.2 * smooth(0.5, 0.9, y)) * (1 - 0.22 * Math.pow(Math.max(0, z / h - 0.35) / 0.7, 2)) * (1 - 0.1 * Math.pow(Math.max(0, -z / h - 0.6) / 0.45, 2)));
  // canopy: cab-forward teardrop glasshouse
  const rk = roofK;
  extrudeProfile([[h * 0.34, 0.72], [h * 0.05, 1.0 * rk], [-h * 0.18, 1.12 * rk], [-h * 0.42, 1.06 * rk], [-h * 0.78, 0.86],
    [-h * 0.78, 0.72], [h * 0.34, 0.72]], W * 0.62, 0.16, glassM,
    (y, z) => (1 - 0.42 * smooth(0.74, 1.15, y)) * (1 - 0.25 * smooth(0.1, 0.4, z / h)));
  // roof spine + engine louvres
    for (let k = 0; k < 5; k++) { const lv = new THREE.Mesh(new THREE.BoxGeometry(W * 0.5, 0.02, 0.06), blackM); lv.position.set(0, 0.95 + 0.012 * k, -h * 0.55 - k * 0.12); car.add(lv); }
  // side intakes, splitter, diffuser, mirrors
  for (const s of [-1, 1]) {
    const it = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.55), blackM); it.position.set(s * (W / 2 - 0.06), 0.5, -h * 0.3); car.add(it);
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.14), paintM); mir.position.set(s * (W * 0.33), 0.84, h * 0.24); car.add(mir);
  }
  const split = new THREE.Mesh(new THREE.BoxGeometry(W - 0.15, 0.04, 0.28), carbonM); split.position.set(0, 0.2, h - 0.05); car.add(split);
  const diff = new THREE.Mesh(new THREE.BoxGeometry(W - 0.4, 0.16, 0.3), carbonM); diff.position.set(0, 0.27, -h - 0.04); car.add(diff);
  for (const s of [-0.18, 0.18]) { const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.14, 14), new THREE.MeshStandardMaterial({ color: 0xc8ccd4, metalness: 1, roughness: 0.2, envMap: carEnv })); ex.rotation.x = Math.PI / 2; ex.position.set(s, 0.33, -h - 0.14); car.add(ex); }
  // lights: slim LED headlights, full-width tail bar
  const headM = new THREE.MeshBasicMaterial({ color: 0xe8f6ff }), tailM = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
  for (const s of [-1, 1]) { const hl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.045, 0.12), headM); hl.position.set(s * (W * 0.3), 0.5, h - 0.06); hl.rotation.set(-0.35, s * 0.25, 0); car.add(hl); }
  const tb = new THREE.Mesh(new THREE.BoxGeometry(W * 0.86, 0.045, 0.04), tailM); tb.position.set(0, 0.74, -h - 0.15); car.add(tb);
  for (const s of [-1, 1]) { const tv = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.04), tailM); tv.position.set(s * W * 0.42, 0.66, -h - 0.14); car.add(tv); }
  // rear wing
  if (wing) {
    for (const s of [-0.45, 0.45]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.3, 0.12), carbonM); p.position.set(s, 1.02, -h + 0.32); car.add(p); }
    const foil = new THREE.Mesh(new THREE.BoxGeometry(W * 0.95, 0.045, 0.36), carbonM); foil.position.set(0, 1.18, -h + 0.28); foil.rotation.x = 0.12; car.add(foil);
    for (const s of [-1, 1]) { const ep = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.42), carbonM); ep.position.set(s * W * 0.475, 1.15, -h + 0.28); car.add(ep); }
  }
  // wheels: tyre, multi-spoke rim, coloured caliper, dark arch
  const tyreM = new THREE.MeshStandardMaterial({ color: 0x111215, roughness: 0.85 });
  const rimM = new THREE.MeshStandardMaterial({ color: rim, metalness: 1, roughness: 0.3, envMap: carEnv, envMapIntensity: 1.4 });
  const calM = new THREE.MeshStandardMaterial({ color: caliper, roughness: 0.4 });
  for (const [z, r] of [[h * 0.62, 0.36], [-h * 0.6, 0.39]]) for (const s of [-1, 1]) {
    const wg = new THREE.Group(); wg.position.set(s * (W / 2 - 0.16), r, z); car.add(wg); (car.userData.wheels ??= []).push(wg);
    const tyre = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.32, 28), tyreM); tyre.rotation.z = Math.PI / 2; tyre.castShadow = true; wg.add(tyre);
    const face = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r * 0.72, 0.04, 28), rimM); face.rotation.z = Math.PI / 2; face.position.x = s * 0.15; wg.add(face);
    for (let k = 0; k < 10; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.03, r * 0.62, 0.035), rimM); sp.position.x = s * 0.175; sp.rotation.x = k * Math.PI / 5; sp.translateY(r * 0.3); wg.add(sp); }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 12), calM); hub.rotation.z = Math.PI / 2; hub.position.x = s * 0.18; wg.add(hub);
    const cal = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.12), calM); cal.position.set(s * 0.12, 0.12, -0.12); wg.add(cal);
    const arch = new THREE.Mesh(new THREE.RingGeometry(r + 0.02, r + 0.1, 20, 1, 0, Math.PI), blackM); arch.rotation.y = s * Math.PI / 2; arch.position.set(s * (W / 2 - 0.04), r, z); car.add(arch);
    arch.material = blackM.clone(); arch.material.side = THREE.DoubleSide;
  }
  if (glow) {                                                         // showroom underglow
    const ug = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.8, L + 0.8), new THREE.MeshBasicMaterial({ color: glow, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false,
      map: radialTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)") }));
    ug.rotation.x = -Math.PI / 2; ug.position.y = 0.02; car.add(ug);
  }
  return car;
}
{
  const g = garage, hw = GW / 2, hd = GD / 2;
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.receiveShadow = true; g.add(o); return o; };
  // polished epoxy floor, walls, ceiling (faces inward/down so it vanishes when seen from the plaza above)
  const fl = add(new THREE.PlaneGeometry(GW, GD), std(0x1a1d24, { roughness: 0.18, metalness: 0.35, envMap: carEnv, envMapIntensity: 0.5 }), 0, 0, 0); fl.rotation.x = -Math.PI / 2;
  const wallM = std(0x23262d, { roughness: 0.85 });
  for (const [x, z, w, ry] of [[0, -hd, GW, 0], [0, hd, GW, Math.PI], [-hw, 0, GD, Math.PI / 2], [hw, 0, GD, -Math.PI / 2]]) {
    const wl = add(new THREE.PlaneGeometry(w, GH), wallM, x, GH / 2, z); wl.rotation.y = ry;
  }
  const ceil = add(new THREE.PlaneGeometry(GW, GD), std(0x14161b, { roughness: 0.9 }), 0, GH, 0); ceil.rotation.x = Math.PI / 2;
  // wall LED lines: cyan at eye level, warm floor wash
  const ledLine = (y, color, inset) => { const pts = [[-hw + inset, -hd + inset], [hw - inset, -hd + inset], [hw - inset, hd - inset], [-hw + inset, hd - inset], [-hw + inset, -hd + inset]].map(([x, z]) => new THREE.Vector3(x, y, z));
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color }))); };
  ledLine(2.6, 0x4fe3ff, 0.03); ledLine(0.04, 0xffb45a, 0.05); ledLine(GH - 0.05, 0x4fe3ff, 0.03);
  // ceiling light tubes
  const tubeM = new THREE.MeshBasicMaterial({ color: 0x9fb0c8 });
  for (let z = -hd + 3; z <= hd - 3 + 0.01; z += 3.6) add(new THREE.BoxGeometry(GW - 4, 0.05, 0.12), tubeM, 0, GH - 0.06, z);

  // two parking rows, back-in so the noses face the aisle
  const nRow = 8, step = (GW - 4) / nRow;
  const bayLineM = new THREE.MeshBasicMaterial({ color: 0xdfe6f0, transparent: true, opacity: 0.8 });
  let ci = 0;
  for (const side of [-1, 1]) {
    const zc = side * (hd - 3.4);
    for (let k = 0; k <= nRow; k++) {
      const x = -hw + 2 + k * step;
      const ln = add(new THREE.PlaneGeometry(0.08, 5.6), bayLineM, x, 0.012, side * (hd - 3.2)); ln.rotation.x = -Math.PI / 2;
      if (k < nRow) {
        const bx = x + step / 2;
        groundText(`${side < 0 ? "A" : "B"}${String(k + 1).padStart(2, "0")}`, { x: bx, z: side * (hd - 6.4), h: 0.42, color: "#e2bd78", parent: g });
        if (side > 0 && k === 3) garageFreeBay = { x: bx, z: zc };
        else garageCars.push({ model: CAR_MODELS[ci++ % CAR_MODELS.length], x: bx, z: zc, ry: side < 0 ? 0 : Math.PI, bay: `${side < 0 ? "A" : "B"}${String(k + 1).padStart(2, "0")}` });
      }
    }
    // pillars with hazard bands at the bay mouths
    for (let k = 0; k <= nRow; k += 2) {
      const x = -hw + 2 + k * step, z = side * (hd - 6.1);
      add(new THREE.BoxGeometry(0.7, GH, 0.7), std(0x3a3f48, { roughness: 0.8 }), x, GH / 2, z).castShadow = true;
      for (let b = 0; b < 4; b++) add(new THREE.BoxGeometry(0.72, 0.12, 0.72), std(b % 2 ? 0x111111 : 0xffc21a), x, 0.12 + b * 0.12, z);
      add(new THREE.BoxGeometry(0.73, 0.06, 0.73), new THREE.MeshBasicMaterial({ color: 0x4fe3ff }), x, 2.6, z);
    }
  }
  // three LED turntables down the middle, hero car in the centre under a spotlight
  // west bay: a two-post service lift raising a car, a mechanic underneath, tool cart and hazard floor
  {
    const lx = -10.2, svc = new THREE.Group(); svc.position.set(lx, 0, 0); g.add(svc);
    const yellow = std(0xffc21a, { roughness: 0.5 }), steel = std(0x8a9099, { metalness: 0.9, roughness: 0.3 });
    const put = (geo, m, x, y, z, parent = svc) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
    const hz = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 6.4), new THREE.MeshBasicMaterial({ map: (() => {
      const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d");
      x.fillStyle = "#1a1d24"; x.fillRect(0, 0, 256, 256);
      for (let k = -256; k < 512; k += 32) { x.fillStyle = "#ffc21a"; x.beginPath(); x.moveTo(k, 0); x.lineTo(k + 16, 0); x.lineTo(k + 16 - 256, 256); x.lineTo(k - 256, 256); x.fill(); }
      x.fillStyle = "#1a1d24"; x.fillRect(14, 14, 228, 228);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })() }));
    hz.rotation.x = -Math.PI / 2; hz.position.y = 0.012; svc.add(hz);
    for (const sx of [-1.45, 1.45]) {
      put(new THREE.BoxGeometry(0.34, GH - 0.4, 0.34), yellow, sx, (GH - 0.4) / 2, 0);
      put(new THREE.BoxGeometry(0.6, 0.06, 0.6), steel, sx, 0.03, 0);
    }
    put(new THREE.BoxGeometry(3.24, 0.18, 0.3), yellow, 0, GH - 0.45, 0);
    const lift = new THREE.Group(); svc.add(lift);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const arm = put(new THREE.BoxGeometry(0.9, 0.08, 0.14), steel, sx * 0.95, 0.0, sz * 1.2, lift); arm.rotation.y = sz * sx * 0.35; }
    for (const sx of [-1.45, 1.45]) put(new THREE.BoxGeometry(0.42, 0.3, 0.42), yellow, sx, 0, 0, lift);
    const panel = put(new THREE.BoxGeometry(0.3, 0.5, 0.2), std(0x22252b), 1.9, 1.2, 0.3);
    const led = put(new THREE.PlaneGeometry(0.16, 0.08), new THREE.MeshBasicMaterial({ color: 0x3ddc84 }), 2.051, 1.32, 0.3); led.rotation.y = Math.PI / 2;
    // tool cart
    put(new THREE.BoxGeometry(0.9, 0.85, 0.5), std(0xd81e2c, { roughness: 0.4 }), -2.3, 0.55, 2.2);
    for (let k = 0; k < 4; k++) put(new THREE.BoxGeometry(0.86, 0.02, 0.02), steel, -2.3, 0.3 + k * 0.17, 2.46);
    for (const [x, z] of [[-2.65, 2.0], [-1.95, 2.0], [-2.65, 2.4], [-1.95, 2.4]]) put(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 8), std(0x111111), x, 0.05, z);
    put(new THREE.BoxGeometry(0.5, 0.06, 0.12), steel, -2.3, 1.01, 2.15).rotation.y = 0.4;           // a wrench on top
    // mechanic in overalls under the car, arms up
    const mech = makeWalker(0x2f6f8f, { agent: true }); mech.g.position.set(0.3, 0, 0.6); mech.g.rotation.y = Math.PI * 0.85; svc.add(mech.g);
    mech.body.userData.info = { title: "Thợ máy agent", lines: ["Bảo dưỡng định kỳ xe trên cầu nâng", "Thay lốp · kiểm tra phanh · cập nhật firmware"], tags: ["Hầm B1", "bảo dưỡng"] };
    garageLift.svc = svc; garageLift.lift = lift; garageLift.led = led; garageLift.mech = mech;
    garageCars.push({ model: CAR_MODELS[ci++ % CAR_MODELS.length], parent: lift, x: 0, z: 0, ry: 0, y: 0.06, bay: "Cầu nâng · bảo dưỡng" });
  }
  // EV chargers on the back wall behind row A: pedestal, live charge screen, glowing cable to each car
  {
    const steel = std(0xdfe4ea, { metalness: 0.5, roughness: 0.35 }), dark = std(0x15181f);
    for (let k = 0; k < nRow; k++) {
      const x = -hw + 2 + k * step + step / 2 + 0.9, z = -hd + 0.35;
      const ped = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.5, 0.3), steel); ped.position.set(x, 0.75, z); g.add(ped);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 0.34), dark); cap.position.set(x, 1.52, z); g.add(cap);
      const c = document.createElement("canvas"); c.width = 128; c.height = 96;
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.27), new THREE.MeshBasicMaterial({ map: tex })); scr.position.set(x, 1.15, z + 0.155); g.add(scr);
      const ringM = new THREE.MeshBasicMaterial({ color: 0x3ddc84 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.02, 8, 24), ringM); ring.position.set(x, 0.72, z + 0.16); g.add(ring);
      const carZ = -(hd - 3.4) - 2.0;
      const pts = [new THREE.Vector3(x, 0.72, z + 0.18), new THREE.Vector3(x, 0.15, z + 0.6), new THREE.Vector3(x - 0.5, 0.1, carZ - 0.4), new THREE.Vector3(x - 0.75, 0.62, carZ + 0.1)];
      const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.03, 6), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0x3ddc84, emissiveIntensity: 0.25 }));
      g.add(cable); ring.userData.dyn = cable.userData.dyn = true;
      evChargers.push({ c, tex, ringM, cable, pct: 20 + ((k * 37) % 70), rate: 0.6 + (k % 3) * 0.35, last: -9 });
    }
  }
  for (const [x, r, hero] of [[-2.6, 3.2, true], [5.0, 2.7, false]]) {
    const tg = new THREE.Group(); tg.position.set(x, 0, 0); g.add(tg);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.1, 0.16, 48), std(0x101216, { metalness: 0.8, roughness: 0.25, envMap: carEnv })); base.position.y = 0.08; base.receiveShadow = true; tg.add(base);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r + 0.02, 0.035, 8, 64), new THREE.MeshBasicMaterial({ color: hero ? 0xffd28a : 0x4fe3ff })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.16; tg.add(ring);
    const spin = new THREE.Group(); spin.position.y = 0.16; tg.add(spin);
    turntables.push({ spin, ring, speed: hero ? 0.25 : -0.18, hero });
    garageCars.push({ model: CAR_MODELS[ci++ % CAR_MODELS.length], parent: spin, x: 0, z: 0, ry: 0, bay: hero ? "Bàn xoay trung tâm" : "Bàn xoay", glow: hero ? 0xffd28a : 0x4fe3ff, wing: true });
  }
  const spot = new THREE.SpotLight(0xfff1dc, 22, 14, 0.5, 0.7, 1.6); spot.position.set(-2.6, GH - 0.2, 0); spot.target.position.set(-2.6, 0, 0); g.add(spot, spot.target);
  for (const x of [-9, 9]) { const pl = new THREE.PointLight(0xdfe9ff, 8, 20, 1.6); pl.position.set(x, GH - 0.6, 0); g.add(pl); }
  for (const x of [-9, 6]) for (const z of [-hd + 4, hd - 4]) { const pl = new THREE.PointLight(0xfff1dc, 6, 13, 1.6); pl.position.set(x, GH - 0.5, z); g.add(pl); }   // light the parking rows

  // exit ramp up the east side
  {
    const rx = hw - 2.6, len = 12.5, ang = Math.atan2(GH - 0.2, len);
    const ramp = add(new THREE.BoxGeometry(4.2, 0.2, len / Math.cos(ang)), std(0x2b2f37, { roughness: 0.8 }), rx, (GH - 0.2) / 2, 0.5);
    ramp.rotation.x = ang;
    for (const s of [-1, 1]) {
      const rail = add(new THREE.BoxGeometry(0.08, 0.08, len / Math.cos(ang)), new THREE.MeshBasicMaterial({ color: 0xffb45a }), rx + s * 2.1, (GH - 0.2) / 2 + 0.5, 0.5);
      rail.rotation.x = ang;
    }
    const exitGlow = add(new THREE.PlaneGeometry(4.2, 1.6), new THREE.MeshBasicMaterial({ color: 0xcfe6ff }), rx, GH - 0.02, 0.5 - len / 2 - 0.6); exitGlow.rotation.x = Math.PI / 2;
    for (let k = 0; k < 4; k++) groundText("▲", { x: rx, z: 4.5 - k * 2.8, h: 0.7, color: "#ffffff", parent: g }).position.y = 0.0;
  }
  groundText("B1 · SUPERCAR VAULT", { x: -2.6, z: 4.4, h: 0.8, color: "#e2bd78", parent: g });

  // brand screen on the north wall
  {
    const c = document.createElement("canvas"); c.width = 1400; c.height = 220; const x = c.getContext("2d");
    const gr = x.createLinearGradient(0, 0, 1400, 0); gr.addColorStop(0, "#c89b55"); gr.addColorStop(0.5, "#ffe3a8"); gr.addColorStop(1, "#c89b55");
    x.fillStyle = gr; x.font = "800 120px Inter, system-ui, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("SUPERCAR VAULT", 700, 92);
    x.fillStyle = "rgba(79,227,255,.85)"; x.font = "600 40px Inter, system-ui, sans-serif"; x.fillText(`B1 · ${CAR_MODELS.length} xe · Mac Tower Motor Club`, 700, 186);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    add(new THREE.PlaneGeometry(10, 1.57), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false }), 0, 3.55, -hd + 0.04);
  }

  // build the cars + an invisible hit box each for hover / click
  const hitM = new THREE.MeshStandardMaterial({ visible: false });
  const calipers = [0xffd21f, 0xd81e2c, 0x1e5bff, 0xe2bd78, 0x111111];
  garageCars.forEach((c, k) => {
    const [name, paint, colorName, hp, finish] = c.model;
    const car = makeSupercar({ paint, finish, wing: c.wing ?? k % 3 === 1, roofK: 0.95 + (k % 4) * 0.03, L: 4.4 + (hp > 900 ? 0.35 : 0), caliper: calipers[k % calipers.length],
      rim: k % 4 === 0 ? 0xd9dde3 : k % 4 === 2 ? 0xc9a45c : 0x22252b, glow: c.glow });
    car.position.set(c.x, c.y ?? 0, c.z); car.rotation.y = c.ry; (c.parent ?? g).add(car); c.car = car;
    const hit = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.3, 4.9), hitM); hit.position.set(0, 0.65, 0); car.add(hit);
    hit.userData.garage = true; hit.userData.car = c;
    hit.userData.info = { title: name, lines: [`${colorName} · ${hp} mã lực`, `0–100 km/h: ${(3.4 - (hp - 650) / 850 * 1.2).toFixed(1)} s`, `Vị trí: ${c.bay}`], tags: ["Hầm B1", finish === "matte" ? "sơn nhám" : "sơn bóng", c.wing ?? k % 3 === 1 ? "cánh gió" : ""] };
    garageHits.push(hit); c.hit = hit;
  });
}
// street-level entrance to the vault on the east side of the plaza
{
  const ex = (SW + 5) / 2 + 3.6, ez = 0;
  const portal = new THREE.Group(); portal.position.set(ex, Y0 + 0.26, ez); scene.add(portal);
  const mouth = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 6.5), new THREE.MeshBasicMaterial({ color: 0x05070b })); mouth.rotation.x = -Math.PI / 2; mouth.position.y = 0.012; portal.add(mouth);
  const frameM = new THREE.MeshStandardMaterial({ color: 0x1b2a42, metalness: 0.6, roughness: 0.3 });
  for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.9, 6.5), frameM); w.position.set(s * 2.3, 0.45, 0); portal.add(w); }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.5, 0.4), frameM); lintel.position.set(0, 2.7, 3.1); portal.add(lintel);
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.7, 0.2), frameM); p.position.set(s * 2.35, 1.35, 3.1); portal.add(p); }
  const strip = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.06, 0.06), new THREE.MeshBasicMaterial({ color: 0x4fe3ff })); strip.position.set(0, 2.42, 3.32); portal.add(strip);
  const sign = cssLabel("<b>B1</b> · SUPERCAR VAULT", "lbl pill lbl-link", lintel, new THREE.Vector3(0, 0.45, 0.2), [0.5, 1]).element;
  sign.style.setProperty("--c", "#e2bd78"); sign.title = "Xuống hầm B1";
  sign.addEventListener("click", e => { e.stopPropagation(); setMode("garage"); });
  // generous invisible hit box over the whole entrance: click it from any view to go down
  const hitBox = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.4, 7), new THREE.MeshBasicMaterial({ visible: false })); hitBox.position.y = 1.7; portal.add(hitBox);
  garageEntry.push(hitBox);
}
// ---------- a resident car that comes and goes: plaza driveway → portal → ramp → reverses into bay B04, later leaves ----------
const commuter = (() => {
  const PY = Y0 + 0.26, ex = GW / 2 + 3.6, rx = GW / 2 - 2.6, hd = GD / 2;
  const rampTopZ = 0.5 - 6.25, rampBotZ = 0.5 + 6.25, rampH = GH - 0.2;
  const rampY = z => GY + 0.1 + Math.max(0, Math.min(rampH, (rampBotZ - z) / (rampBotZ - rampTopZ) * rampH));
  const bay = garageFreeBay, aisle = hd - 7.0;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const curve = (pts, n = 60) => new THREE.CatmullRomCurve3(pts, false, "centripetal").getSpacedPoints(n);
  const rampPts = (from, to) => Array.from({ length: 13 }, (_, k) => { const z = from + (to - from) * k / 12; return V(rx, rampY(z), z); });
  // legs: { pts, rev, speed, where: "out" | "in", fade: "in" | "out" }
  const arriveLegs = [
    { pts: curve([V(ex, PY, LOT / 2 + 1.5), V(ex, PY, 10), V(ex, PY, 3.4), V(ex, PY - 1.4, -0.5), V(ex, PY - 3.2, -3.4)]), speed: 5, fadeIn: true, hideAtEnd: true },
    { pts: rampPts(rampTopZ + 0.2, rampBotZ - 0.2), speed: 3.2, pause: 1.2 },
    { pts: curve([V(rx, GY, rampBotZ - 0.2), V(rx - 0.8, GY, aisle - 0.3), V(rx - 3, GY, aisle), V(bay.x - 3.2, GY, aisle - 0.2)]), speed: 3.6 },
    { pts: curve([V(bay.x - 3.2, GY, aisle - 0.2), V(bay.x - 0.9, GY, aisle + 1.0), V(bay.x, GY, aisle + 2.8), V(bay.x, GY, bay.z)], 40), speed: 1.4, rev: true },
  ];
  const leaveLegs = [
    { pts: curve([V(bay.x, GY, bay.z), V(bay.x, GY, aisle + 1.6), V(bay.x + 1.6, GY, aisle), V(rx - 3, GY, aisle), V(rx - 0.4, GY, aisle - 1.2), V(rx, GY, rampBotZ - 0.2)]), speed: 3.2 },
    { pts: rampPts(rampBotZ - 0.2, rampTopZ + 0.2), speed: 3.2, hideAtEnd: true },
    { pts: curve([V(ex, PY - 3.2, -3.4), V(ex, PY - 1.4, -0.5), V(ex, PY, 3.4), V(ex, PY, 10), V(ex, PY, LOT / 2 + 1.5)]), speed: 5, fadeOut: true },
  ];
  const info = { title: T.car, lines: [`Xe riêng của ${OWNER_CAP} · 1250 mã lực`, "Đang đỗ ở B04"], tags: ["Hầm B1", "xe chủ", "cánh gió"] };
  const car = makeSupercar({ paint: 0x0d0f14, finish: "gloss", wing: true, L: 4.8, caliper: 0xe2bd78, rim: 0xc9a45c, roofK: 0.98 });
  scene.add(car); car.rotation.order = "YXZ";
  // headlight beams while moving
  const beamM = new THREE.MeshBasicMaterial({ color: 0xdff3ff, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const beams = [-0.6, 0.6].map(x => { const b = new THREE.Mesh(new THREE.ConeGeometry(0.9, 6, 16, 1, true).translate(0, -3, 0).rotateX(-Math.PI / 2), beamM); b.position.set(x, 0.5, 2.3); car.add(b); return b; });
  const hit = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.3, 5.1), new THREE.MeshStandardMaterial({ visible: false })); hit.position.y = 0.65; car.add(hit);
  const entry = { model: [T.car, 0x0d0f14, "Đen piano · mâm vàng", 1250], car, bay: "B04", hit };
  hit.userData = { garage: true, car: entry, info };
  garageHits.push(hit); garageCars.push(entry);
  const st = { legs: null, leg: 0, i: 0, wait: 40, parked: true, yaw: Math.PI, pitch: 0, fade: 1 };
  car.position.set(bay.x, GY, bay.z); car.rotation.y = Math.PI;
  const setStatus = s => { info.lines[1] = s; entry.bay = s.replace(/^Đang đỗ ở /, ""); };
  function start(legs) { st.legs = legs; st.leg = 0; st.i = 0; st.parked = false; const L = legs[0]; car.position.copy(L.pts[0]); car.visible = true; if (L.fadeIn) { st.fade = 0.01; car.scale.setScalar(0.01); } }
  const tmp = new THREE.Vector3();
  function update(t, dt) {
    for (const w of car.userData.wheels ?? []) w.rotation.x += (st.parked ? 0 : dt * 9) * (st.legs?.[st.leg]?.rev ? -1 : 1);
    beams.forEach(b => (b.visible = !st.parked && car.visible));
    if (st.parked) {
      st.wait -= dt;
      if (st.wait <= 0) {
        if (st.legs === arriveLegs || st.legs === null) { setStatus("Đang chạy ra ngoài"); start(leaveLegs); }
        else { setStatus("Đang về hầm"); start(arriveLegs); }
      }
      return;
    }
    const L = st.legs[st.leg];
    if (L.pauseLeft > 0) { L.pauseLeft -= dt; return; }
    let step = L.speed * dt;
    while (step > 0 && st.i < L.pts.length - 1) {
      const a = car.position, b = L.pts[st.i + 1], d = a.distanceTo(b);
      if (d <= step) { a.copy(b); st.i++; step -= d; } else { a.addScaledVector(tmp.subVectors(b, a).normalize(), step); step = 0; }
    }
    // heading + pitch from the local tangent
    const j = Math.min(st.i + 1, L.pts.length - 1), k = Math.max(0, j - 1);
    tmp.subVectors(L.pts[j], L.pts[k]);
    const hz = Math.hypot(tmp.x, tmp.z);
    if (hz > 1e-4) {
      let yaw = Math.atan2(tmp.x, tmp.z) + (L.rev ? Math.PI : 0);
      let dy = yaw - st.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      st.yaw += dy * Math.min(1, dt * 7);
      const pitch = L.rev ? Math.atan2(tmp.y, hz) : -Math.atan2(tmp.y, hz);
      st.pitch += (pitch - st.pitch) * Math.min(1, dt * 8);
    }
    car.rotation.set(st.pitch, st.yaw, 0);
    // fades at the street ends
    const total = L.pts.length - 1;
    if (L.fadeIn) car.scale.setScalar(Math.min(1, 0.05 + st.i / 6));
    else if (L.fadeOut) car.scale.setScalar(Math.max(0.01, Math.min(1, (total - st.i) / 6)));
    else car.scale.setScalar(1);
    if (st.i >= total) {
      if (L.hideAtEnd) car.visible = false;
      st.leg++; st.i = 0;
      if (st.leg >= st.legs.length) {
        if (st.legs === arriveLegs) { st.parked = true; st.wait = 45 + Math.random() * 30; setStatus("Đang đỗ ở B04"); car.rotation.set(0, Math.PI, 0); st.pitch = 0; }
        else { st.parked = true; st.wait = 12 + Math.random() * 10; car.visible = false; setStatus("Đang chạy ngoài phố"); }
        return;
      }
      const N = st.legs[st.leg];
      car.position.copy(N.pts[0]); car.visible = true;
      if (L.hideAtEnd) {                              // teleported while hidden: face the new road at once, no spin-in-place
        tmp.subVectors(N.pts[1], N.pts[0]); st.yaw = Math.atan2(tmp.x, tmp.z) + (N.rev ? Math.PI : 0);
        st.pitch = -Math.atan2(tmp.y, Math.hypot(tmp.x, tmp.z)) * (N.rev ? -1 : 1);
      }
      if (N.pause) N.pauseLeft = N.pause;
    }
  }
  setStatus("Đang đỗ ở B04");
  return { update, car, st };
})();
// driveway paving from the plaza edge to the portal
{
  const ex = GW / 2 + 3.6, len = LOT / 2 - 3.6;
  const dw = new THREE.Mesh(new THREE.PlaneGeometry(4.2, len), new THREE.MeshStandardMaterial({ color: 0x141a26, roughness: 0.6 }));
  dw.rotation.x = -Math.PI / 2; dw.position.set(ex, Y0 + 0.268, 3.4 + len / 2); scene.add(dw);
  for (let z = 4.4; z < 3.4 + len - 0.5; z += 1.6) {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.8), new THREE.MeshBasicMaterial({ color: 0xffd28a }));
    d.rotation.x = -Math.PI / 2; d.position.set(ex, Y0 + 0.272, z); scene.add(d);
  }
}
// the vault only renders while you are in it; while you are in it, only the vault renders (camera layer 1)
garage.traverse(o => o.layers.enable(1));
commuter.car.traverse(o => o.layers.enable(1));
for (const o of [hemi, moon, city.sky]) o.layers.enable(1);
function updateGarage(t, dt) {
  const inG = mode === "garage";
  if (garage.visible !== inG) { garage.visible = inG; camera.layers.set(inG ? 1 : 0); }
  commuter.update(t, dt);
  if (inG) {
    // service lift: up 9 s, hold 14 s, down 9 s, rest 8 s; the mechanic works only while it is up
    const L = garageLift, cyc = t % 40, up = cyc < 9 ? cyc / 9 : cyc < 23 ? 1 : cyc < 32 ? 1 - (cyc - 23) / 9 : 0;
    L.lift.position.y = 0.25 + up * 1.55;
    L.led.material.color.setHex(up > 0 && up < 1 ? 0xffb020 : up === 1 ? 0x3ddc84 : 0x4fe3ff);
    const work = up === 1;
    L.mech.g.visible = up > 0.6;
    L.mech.arms[0].rotation.x = work ? -2.7 + Math.sin(t * 6) * 0.15 : 0; L.mech.arms[1].rotation.x = work ? -2.6 + Math.sin(t * 6 + 1.5) * 0.15 : 0;
    L.mech.head.rotation.x = work ? -0.5 : 0;
    // chargers: percent climbs, screen redrawn once a second, ring breathes; full cars rest at 100 %
    for (const ch of evChargers) {
      const full = ch.pct >= 100;
      if (!full) ch.pct = Math.min(100, ch.pct + ch.rate * dt);
      ch.ringM.color.setHex(full ? 0x4fe3ff : 0x3ddc84).multiplyScalar(full ? 1 : 0.55 + 0.45 * Math.sin(t * 3));
      ch.cable.material.emissiveIntensity = full ? 0.08 : 0.2 + 0.2 * Math.sin(t * 4 - ch.pct * 0.2);
      if (t - ch.last > 1) {
        ch.last = t; const x = ch.c.getContext("2d");
        x.fillStyle = "#07120d"; x.fillRect(0, 0, 128, 96);
        x.fillStyle = full ? "#4fe3ff" : "#3ddc84"; x.font = "800 34px Inter, system-ui, sans-serif"; x.textAlign = "center"; x.fillText(`${Math.floor(ch.pct)}%`, 64, 44);
        x.fillStyle = "#1c2a22"; x.fillRect(14, 58, 100, 12); x.fillStyle = full ? "#4fe3ff" : "#3ddc84"; x.fillRect(14, 58, ch.pct, 12);
        x.fillStyle = "#9fb2cc"; x.font = "600 14px Inter, system-ui, sans-serif"; x.fillText(full ? "ĐẦY" : `${(ch.rate * 180).toFixed(0)} kW`, 64, 90);
        ch.tex.needsUpdate = true;
      }
      if (full && Math.random() < dt * 0.01) ch.pct = 15 + Math.random() * 30;      // someone unplugs and replugs later
    }
  }
  for (const tt of turntables) {
    tt.spin.rotation.y += tt.speed * dt;
    tt.ring.material.color.setHSL(tt.hero ? 0.11 : 0.53, 0.9, 0.55 + 0.12 * Math.sin(t * 2 + (tt.hero ? 0 : 1)));
  }
  if (mode === "garage" && !camGoal.active) {   // keep the camera inside the vault
    const p = camera.position, m = 0.6;
    p.y = Math.min(GCEIL - 0.35, Math.max(GY + 0.6, p.y));
    p.x = Math.min(GW / 2 - m, Math.max(-GW / 2 + m, p.x));
    p.z = Math.min(GD / 2 - m, Math.max(-GD / 2 + m, p.z));
  }
}
function flyToCar(c) {
  const p = new THREE.Vector3(); c.car.getWorldPosition(p);
  if (!c.car.visible || p.y > GCEIL) return;                       // the resident car is out on the street
  const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(c.car.getWorldQuaternion(new THREE.Quaternion()));
  const cam = p.clone().addScaledVector(dir, 5.2).add(new THREE.Vector3(2.6, 0, 0)).setY(GY + 2.1);
  fly(cam, p.clone().setY(GY + 0.6));
}
function renderGarage() {
  H_.innerHTML = head("Hầm B1", "Supercar Vault", `${garageCars.length} siêu xe (mẫu tự thiết kế) · 2 dãy đỗ có trạm sạc, 2 bàn xoay, 1 cầu nâng bảo dưỡng. Bấm vào xe để lại gần.`);
  B_.innerHTML = `<div class="list fade-in">${garageCars.map((c, k) => item({ dot: "#" + c.model[1].toString(16).padStart(6, "0"), name: c.model[0],
    sub: `${c.model[2]} · ${c.bay}`, right: `${c.model[3]} hp`, attrs: `data-car="${k}"` })).join("")}</div>`;
  B_.querySelectorAll("[data-car]").forEach(b => (b.onclick = () => { const c = garageCars[+b.dataset.car]; select(c.hit); flyToCar(c); }));
}

// ---------- freeze static decor: merge plain meshes that share a look into one mesh per group ----------
// Skips anything pickable, animated (userData.dyn / listed), textured, instanced, or with children.
function freezeStatic(group, skip = new Set()) {
  const buckets = new Map();
  for (const o of [...group.children]) {
    if (!o.isMesh || o.isInstancedMesh || o.children.length || skip.has(o) || o.userData.dyn || o.userData.info || o.userData.openOnly || o.userData.slab
      || pickables.includes(o) || facadePanes.includes(o) || slabsForPick.includes(o)) continue;
    const m = o.material;
    if (Array.isArray(m) || m.map || m.envMap || m.vertexColors || !(m.isMeshStandardMaterial || m.isMeshBasicMaterial) || m.isMeshPhysicalMaterial) continue;
    const key = [m.type, m.color.getHex(), m.emissive?.getHex(), m.emissiveIntensity, m.roughness, m.metalness, m.opacity, m.transparent, m.side,
      m.flatShading, m.depthWrite, m.blending, m.toneMapped].join("|");
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(o);
  }
  let merged = 0, removed = 0;
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const geos = list.map(o => { o.updateMatrix(); const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()); g.applyMatrix4(o.matrix);
      for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) return null; return g; });
    if (geos.some(g => !g)) continue;
    const geo = mergeGeometries(geos, false); if (!geo) continue;
    const mesh = new THREE.Mesh(geo, list[0].material);
    mesh.castShadow = list.some(o => o.castShadow); mesh.receiveShadow = true;
    group.add(mesh); merged++;
    for (const o of list) { group.remove(o); removed++; }
  }
  return { merged, removed };
}


// ---------- left panel: collapse / expand (button or I), remembered per browser ----------
function setPanel(on) {
  document.body.classList.toggle("panel-off", !on);
  $("insp-toggle").setAttribute("aria-expanded", String(on));
  $("insp-toggle").setAttribute("aria-label", on ? "Thu gọn bảng thông tin" : "Mở bảng thông tin");
  $("insp-toggle-tt").textContent = on ? "Thu gọn bảng (I)" : "Mở bảng (I)";
  try { localStorage.setItem("tower.panel", on ? "on" : "off"); } catch {}
}
{ let on = true; try { on = localStorage.getItem("tower.panel") !== "off"; } catch {} setPanel(on); }
$("insp-toggle").onclick = () => setPanel(document.body.classList.contains("panel-off"));
addEventListener("keydown", e => {
  if (e.target.tagName === "INPUT" || e.metaKey || e.ctrlKey || document.querySelector(".scrim.on")) return;
  if (e.key === "i" || e.key === "I") setPanel(document.body.classList.contains("panel-off"));
});

// ---------- header ----------
$("gen").textContent = `Cập nhật ${data.generated} · ${data.groups.length} nhóm`;
$("anon").textContent = data.anonymised ? "ẩn danh" : "đầy đủ";
$("anon").className = "badge " + (data.anonymised ? "anon" : "full");
$("anon").title = data.anonymised ? "Bản công khai: một số tên được ẩn" : "Bản đầy đủ, chỉ dùng trên máy";

// ---------- pointer ----------
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), tip = $("tip");
let hovered = null, hoverFloor = null, downAt = null;
const facadePanes = facades.flatMap(f => f.children.filter(o => o.userData.facade));
function unhover() {
  if (hovered) { hovered.material.emissive.copy(hovered.userData.em0); hovered.material.emissiveIntensity = hovered.userData.ei0; hovered = null; }
}
function setHoverFloor(i) {
  if (hoverFloor === i) return;
  if (hoverFloor !== null) facades[hoverFloor].userData.mats.glass.emissiveIntensity = 0.12;
  hoverFloor = i;
  if (i !== null) facades[i].userData.mats.glass.emissiveIntensity = 0.9;
}
function pick(e) {
  const r = pick0(e);
  if (mode === "garage") return r;
  const ge = ray.intersectObjects(garageEntry, false)[0];          // the B1 entrance on the plaza
  return ge && (!r || ge.distance < r.dist) ? { garage: true } : r;
}
function pick0(e) {
  mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  if (mode === "garage") { const h = ray.intersectObjects(garageHits, false)[0]; return h ? { obj: h.object } : null; }
  if (mode === "closed") {
    const h = ray.intersectObjects(facadePanes, false)[0];
    return h ? { floor: h.object.userData.floor, dist: h.distance } : null;
  }
  const h = ray.intersectObjects(pickables.concat(slabsForPick), false)
    .find(x => x.object.material.opacity > 0.2 || x.object.userData.slab);
  return h ? { obj: h.object, floor: h.object.userData.floor, dist: h.distance } : null;
}
function showTip(html, e) {
  tip.innerHTML = html; tip.style.display = "block";
  tip.style.left = Math.min(e.clientX + 16, innerWidth - 300) + "px";
  tip.style.top = Math.min(e.clientY + 16, innerHeight - 140) + "px";
}
renderer.domElement.addEventListener("pointermove", e => {
  if (e.buttons) { tip.style.display = "none"; return; }
  const p = pick(e);
  renderer.domElement.classList.toggle("pointing", !!p);
  if (p?.garage) { setHoverFloor(null); unhover(); showTip(`<b>Hầm B1 · Supercar Vault</b><div class="k">${garageCars.length} siêu xe</div><div class="foot">Bấm để xuống hầm</div>`, e); return; }
  if (mode === "closed") {
    setHoverFloor(p ? p.floor : null); unhover();
    if (p) showTip(`<b>${FLOORS[p.floor].name} · ${esc(FLOORS[p.floor].sub)}</b><div class="foot">Bấm để mở tòa nhà</div>`, e);
    else tip.style.display = "none";
    return;
  }
  setHoverFloor(null);
  const o = p?.obj;
  if (!o || !o.userData.info) { unhover(); tip.style.display = "none"; return; }
  if (hovered !== o && o !== selected) {
    unhover(); hovered = o;
    o.userData.em0 = o.material.emissive.clone(); o.userData.ei0 = o.material.emissiveIntensity;
    o.material.emissive.set(0x8fb4ff); o.material.emissiveIntensity = 0.35;
  }
  const i = o.userData.info;
  showTip(`<b>${esc(i.title)}</b>${i.lines.filter(Boolean).map(l => `<div class="k">${esc(l)}</div>`).join("")}` +
    `<div class="tags">${i.tags.filter(Boolean).map(t => `<span class="tag">${esc(t)}</span>`).join("")}</div>` +
    `<div class="foot">Bấm để xem chi tiết</div>`, e);
});
renderer.domElement.addEventListener("pointerdown", e => (downAt = [e.clientX, e.clientY]));
renderer.domElement.addEventListener("pointerup", e => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;  // was a drag
  const p = pick(e);
  if (p?.garage) { setMode("garage"); return; }
  if (mode === "closed") { if (p) setMode("open"); return; }
  if (!p) { if (mode === "garage") { if (selected) select(null); return; } back(); return; }
  if (p.obj?.userData.info) { goTo(p.obj); return; }
  if (p.floor !== undefined && !(mode === "floor" && focus === p.floor)) setMode("floor", p.floor);
});
renderer.domElement.addEventListener("pointerleave", () => { unhover(); setHoverFloor(null); tip.style.display = "none"; });

// ---------- skyline extras: LED facade fins, patrol helicopter, elevated monorail, night fireworks ----------
const extras = { fins: [], fw: null };
{
  // LED fins on every storey's corners + a light ribbon under the spandrel: a slow gold ↔ cyan wave up the tower
  const glassH = STORY - 0.45;
  facades.forEach((fac, i) => {
    const m = new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, depthWrite: false });
    const finG = new THREE.BoxGeometry(0.16, glassH + 0.45, 0.16);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const f = new THREE.Mesh(finG, m); f.position.set(x * (SW / 2 + 0.07), (glassH + 0.45) / 2, z * (SD / 2 + 0.07));
      f.userData.dyn = true; fac.add(f);
    }
    for (const [w, x, z, ry] of [[SW, 0, SD / 2 + 0.08, 0], [SW, 0, -SD / 2 - 0.08, 0], [SD, SW / 2 + 0.08, 0, Math.PI / 2], [SD, -SW / 2 - 0.08, 0, Math.PI / 2]]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, 0.05), m); r.position.set(x, glassH + 0.02, z); r.rotation.y = ry;
      r.userData.dyn = true; fac.add(r);
    }
    extras.fins.push({ m, i });
  });

  // patrol helicopter: orbits the tower with blinking nav lights and a searchlight sweeping the plaza
  const heli = new THREE.Group(); scene.add(heli);
  const hb = new THREE.MeshStandardMaterial({ color: 0x1b2433, metalness: 0.6, roughness: 0.35 });
  const hy = new THREE.MeshStandardMaterial({ color: 0xffb020, metalness: 0.4, roughness: 0.4 });
  const glassM = new THREE.MeshStandardMaterial({ color: 0x9fd4ff, metalness: 0.9, roughness: 0.05, emissive: 0x16324f, emissiveIntensity: 0.6 });
  const add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); heli.add(o); return o; };
  add(new THREE.SphereGeometry(0.9, 20, 14), hb, 0, 0, 0).scale.set(1, 0.85, 1.6);
  add(new THREE.SphereGeometry(0.62, 18, 12), glassM, 0, 0.12, 0.9).scale.set(1, 0.8, 1.05);
  add(new THREE.CylinderGeometry(0.12, 0.24, 3.2, 10), hb, 0, 0.15, -2.4).rotation.x = Math.PI / 2;
  add(new THREE.BoxGeometry(0.08, 0.9, 0.5), hy, 0, 0.55, -3.9);
  add(new THREE.BoxGeometry(1.9, 0.06, 0.08), hy, 0, -0.1, 0);
  for (const x of [-0.6, 0.6]) add(new THREE.BoxGeometry(0.06, 0.06, 2.4), hb, x, -0.95, 0.1);
  add(new THREE.CylinderGeometry(0.08, 0.08, 0.35, 8), hb, 0, 0.85, 0);
  const rotor = new THREE.Group(); rotor.position.set(0, 1.03, 0); heli.add(rotor);
  for (const r of [0, Math.PI / 2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.04, 0.22), hb); b.rotation.y = r; rotor.add(b); }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(3.2, 32), new THREE.MeshBasicMaterial({ color: 0x9fb2cc, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide }));
  disc.rotation.x = -Math.PI / 2; rotor.add(disc);
  const tail = new THREE.Group(); tail.position.set(0.1, 0.3, -3.9); heli.add(tail);
  const tb = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.1, 0.1), hb); tail.add(tb);
  const navR = add(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3344 }), -0.95, -0.1, 0);
  const navG = add(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0x3ddc84 }), 0.95, -0.1, 0);
  const strobe = add(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), 0, 1.0, -3.9);
  const slTex = (() => {
    const c = document.createElement("canvas"); c.width = 4; c.height = 128;
    const g = c.getContext("2d"), gr = g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, "rgba(220,240,255,0.22)"); gr.addColorStop(0.6, "rgba(220,240,255,0.06)"); gr.addColorStop(1, "rgba(220,240,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 4, 128); return new THREE.CanvasTexture(c);
  })();
  const slGeo = new THREE.CylinderGeometry(0.12, 2.2, 26, 18, 1, true); slGeo.translate(0, -13, 0);
  const slM = new THREE.MeshBasicMaterial({ map: slTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const search = new THREE.Group(); search.position.set(0, -0.6, 0.9); heli.add(search);
  search.add(new THREE.Mesh(slGeo, slM));
  const spot = new THREE.Mesh(new THREE.CircleGeometry(3.4, 32), new THREE.MeshBasicMaterial({ map: radialTexture("rgba(220,240,255,0.3)", "rgba(220,240,255,0)"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  spot.rotation.x = -Math.PI / 2; scene.add(spot);
  heli.scale.setScalar(0.9);
  extras.heli = { heli, rotor, tail, navR, navG, strobe, search, slM, spot, a: 0.4 };

  // elevated monorail: a rounded loop over the streets north-west of the tower, a 4-car train with lit windows
  const P = PITCH, MY = Y0 + 12.5, r = 9;
  const x0 = -1.5 * P, x1 = 0.5 * P, z0 = -1.5 * P, z1 = -0.5 * P;
  const loop = [];
  const corner = (cx, cz, a0) => { for (let k = 0; k <= 8; k++) { const a = a0 + (k / 8) * Math.PI / 2; loop.push(new THREE.Vector3(cx + r * Math.cos(a), MY, cz + r * Math.sin(a))); } };
  corner(x1 - r, z1 - r, 0); corner(x0 + r, z1 - r, Math.PI / 2); corner(x0 + r, z0 + r, Math.PI); corner(x1 - r, z0 + r, -Math.PI / 2);
  // corners above emit points counter-clockwise starting at +x side: reorder so the loop is continuous
  const curve = new THREE.CatmullRomCurve3([...loop.slice(0, 9), ...loop.slice(9, 18), ...loop.slice(18, 27), ...loop.slice(27, 36)], true, "centripetal");
  const pts = curve.getSpacedPoints(400);
  const I = new THREE.Quaternion(), M = new THREE.Matrix4(), LM = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), mid = new THREE.Vector3();
  const beam = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x2a3446, roughness: 0.6, metalness: 0.3 }), pts.length - 1);
  for (let s = 0; s < pts.length - 1; s++) {
    const a = pts[s], b = pts[s + 1];
    Q.setFromRotationMatrix(LM.lookAt(a, b, UP));
    beam.setMatrixAt(s, M.compose(mid.lerpVectors(a, b, 0.5).setY(MY - 0.55), Q, new THREE.Vector3(1.1, 0.7, a.distanceTo(b) * 1.05)));
  }
  scene.add(beam);
  const railLine = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts.map(p => p.clone().setY(MY - 0.18))), new THREE.LineBasicMaterial({ color: 0x6fd3ff }));
  scene.add(railLine);
  const cols = pts.filter((_, k) => k % 14 === 0);
  const colI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.5, 1, 8), new THREE.MeshStandardMaterial({ color: 0x2c3850, roughness: 0.8 }), cols.length);
  cols.forEach((p, k) => { const h = MY - 0.9 - Y0; colI.setMatrixAt(k, M.compose(new THREE.Vector3(p.x, Y0 + h / 2, p.z), I, new THREE.Vector3(1, h, 1))); });
  scene.add(colI);
  // a station platform on the west straight
  const st = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.3, 16), new THREE.MeshStandardMaterial({ color: 0x223048, roughness: 0.7 }));
  st.position.set(x0 + 2.6, MY - 0.7, (z0 + z1) / 2); scene.add(st);
  const stRoof = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.15, 16.5), new THREE.MeshStandardMaterial({ color: 0x1b2a42, metalness: 0.6, roughness: 0.3 }));
  stRoof.position.set(x0 + 2.4, MY + 2.4, (z0 + z1) / 2); scene.add(stRoof);
  const stLight = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 16), new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true }));
  stLight.rotation.x = Math.PI / 2; stLight.position.set(x0 + 2.4, MY + 2.32, (z0 + z1) / 2); scene.add(stLight); city.lampMats.push(stLight.material);
  const train = [];
  const shell = new THREE.MeshStandardMaterial({ color: 0xe8edf5, metalness: 0.5, roughness: 0.25 });
  const stripe = new THREE.MeshBasicMaterial({ color: 0x3fa9ff });
  // window strip: 7 warm windows with passengers' silhouettes, dark pillars between them
  const winTex = (() => {
    const c = document.createElement("canvas"); c.width = 512; c.height = 64; const g = c.getContext("2d");
    g.fillStyle = "#0c1320"; g.fillRect(0, 0, 512, 64);
    for (let k = 0; k < 7; k++) {
      const x = 10 + k * 72;
      const gr = g.createLinearGradient(0, 6, 0, 58); gr.addColorStop(0, "#ffe9c4"); gr.addColorStop(1, "#d9a868");
      g.fillStyle = gr; g.beginPath(); g.roundRect(x, 6, 60, 52, 8); g.fill();
      g.fillStyle = "rgba(30,24,20,.55)";                       // a head and shoulders or two
      for (let q = 0; q < 1 + (k * 7 % 3 === 0 ? 1 : 0); q++) { const px = x + 16 + q * 26; g.beginPath(); g.arc(px, 34, 7, 0, 7); g.fill(); g.fillRect(px - 10, 42, 20, 16); }
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const winM = new THREE.MeshBasicMaterial({ map: winTex, color: 0xcccccc, transparent: true });
  city.lampMats.push(winM);
  const under = new THREE.MeshStandardMaterial({ color: 0x1a2130, roughness: 0.6, metalness: 0.4 });
  for (let k = 0; k < 4; k++) {
    const car = new THREE.Group(); scene.add(car);
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.2, 4.6), shell); body.position.y = 0.75; car.add(body);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 4.6, 16, 1, false, -Math.PI / 2, Math.PI), shell);
    top.rotation.x = Math.PI / 2; top.rotation.y = 0; top.scale.set(1, 1, 0.35); top.position.y = 1.35; car.add(top);
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 4.3), under); skirt.position.y = 0.0; car.add(skirt);
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 0.55), winM); w.position.set(s * 0.755, 0.95, 0); w.rotation.y = s * Math.PI / 2; car.add(w);
      const sp = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 0.09), stripe); sp.position.set(s * 0.756, 0.42, 0); sp.rotation.y = s * Math.PI / 2; car.add(sp);
    }
    if (k === 0) {
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), shell);
      nose.rotation.x = Math.PI / 2; nose.scale.set(1, 1.5, 0.95); nose.position.set(0, 0.8, 2.3); car.add(nose);
      const wind = new THREE.Mesh(new THREE.SphereGeometry(0.6, 16, 8, -Math.PI * 0.35, Math.PI * 0.7, Math.PI * 0.18, Math.PI * 0.3), new THREE.MeshStandardMaterial({ color: 0x0b1626, metalness: 0.9, roughness: 0.1 }));
      wind.scale.set(1.15, 1, 1.75); wind.position.set(0, 0.85, 2.35); car.add(wind);
      for (const x of [-0.42, 0.42]) { const hl = new THREE.Mesh(new THREE.CircleGeometry(0.1, 12), new THREE.MeshBasicMaterial({ color: 0xffffff })); hl.position.set(x, 0.45, 3.35); car.add(hl); }
    }
    if (k === 3) for (const x of [-0.42, 0.42]) { const tl = new THREE.Mesh(new THREE.CircleGeometry(0.09, 12), new THREE.MeshBasicMaterial({ color: 0xff3344 })); tl.position.set(x, 0.45, -2.31); tl.rotation.y = Math.PI; car.add(tl); }
    train.push(car);
  }
  extras.train = { curve, train, u: 0, len: curve.getLength(), dwell: 0, stU: null };
  // u of the station: nearest spaced point to the platform
  let best = 1e9; pts.forEach((p, k) => { const d = Math.hypot(p.x - (x0 + 1), p.z - (z0 + z1) / 2); if (d < best) { best = d; extras.train.stU = k / pts.length; } });

  // fireworks: shells burst behind the tower at night (auto every ~20–40 s, or press P)
  const NP = 900;
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(NP * 3), col = new Float32Array(NP * 3);
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const fwM = new THREE.PointsMaterial({ size: 1.3, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, map: radialTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)") });
  const fw = new THREE.Points(g, fwM); fw.frustumCulled = false; scene.add(fw);
  extras.fw = { g, pos, col, vel: new Float32Array(NP * 3), life: new Float32Array(NP), base: new Float32Array(NP * 3), next: 6, cursor: 0, NP };
}
// ---------- plaza life: musical fountain, food trucks with a bistro corner, gold sculpture; helipad next door ----------
{
  const fz = (SD + 5) / 2 + 6.4, FY = Y0 + 0.72;
  // musical fountain: 12 ring jets + a tall centre jet, coloured LED ring under the water, choreographed in updateExtras
  city.water.jet.visible = false;
  const jetGeo = new THREE.CylinderGeometry(0.09, 0.05, 1, 10, 1, true); jetGeo.translate(0, 0.5, 0);
  const foamTex = radialTexture("rgba(230,245,255,0.9)", "rgba(230,245,255,0)");
  const jets = [];
  for (let k = 0; k < 13; k++) {
    const m = new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending });
    const j = new THREE.Mesh(jetGeo, m);
    const a = k / 12 * Math.PI * 2, r = k === 12 ? 0 : 1.7;
    j.position.set(Math.cos(a) * r, FY, fz + Math.sin(a) * r);
    if (k < 12) { j.rotation.z = -Math.cos(a) * 0.18; j.rotation.x = Math.sin(a) * 0.18; }   // lean outwards a touch
    const foam = new THREE.Sprite(new THREE.SpriteMaterial({ map: foamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    foam.scale.set(0.7, 0.5, 1); scene.add(foam);
    scene.add(j); jets.push({ j, m, a, k, foam });
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.06, 8, 48), new THREE.MeshBasicMaterial({ color: 0x6fd3ff }));
  ring.rotation.x = Math.PI / 2; ring.position.set(0, FY - 0.04, fz); scene.add(ring);
  const mist = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture("rgba(200,235,255,0.35)", "rgba(200,235,255,0)"), transparent: true, depthWrite: false }));
  mist.position.set(0, FY + 1.2, fz); mist.scale.set(6, 3.5, 1); scene.add(mist);
  extras.fountain = { jets, ring, mist };

  // food trucks on the south-west of the plaza, facing the fountain, with string lights and bistro tables
  const sign = (title, sub, bg, fg) => {
    const c = document.createElement("canvas"); c.width = 512; c.height = 160; const g = c.getContext("2d");
    g.fillStyle = bg; g.fillRect(0, 0, 512, 160); g.fillStyle = fg; g.textAlign = "center"; g.textBaseline = "middle";
    g.font = "800 66px Inter, system-ui, sans-serif"; g.fillText(title, 256, 62); g.font = "600 30px Inter, system-ui, sans-serif"; g.fillText(sub, 256, 126);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const truck = (x, z, ry, paint, title, sub, bg, fg) => {
    const g = new THREE.Group(); g.position.set(x, Y0 + 0.26, z); g.rotation.y = ry; scene.add(g);
    const P = new THREE.MeshStandardMaterial({ color: paint, roughness: 0.45, metalness: 0.2 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x15181f, roughness: 0.6 });
    const add = (geo, m, px, py, pz) => { const o = new THREE.Mesh(geo, m); o.position.set(px, py, pz); o.castShadow = true; g.add(o); return o; };
    add(new THREE.BoxGeometry(4.2, 2.1, 2.1), P, -0.3, 1.45, 0);
    add(new THREE.BoxGeometry(1.3, 1.5, 2.0), P, 2.45, 1.15, 0);
    add(new THREE.BoxGeometry(0.05, 0.7, 1.7), new THREE.MeshStandardMaterial({ color: 0x0b1626, metalness: 0.9, roughness: 0.1 }), 3.11, 1.5, 0);
    for (const [wx, wz] of [[-1.6, 1.02], [-1.6, -1.02], [2.3, 1.0], [2.3, -1.0]]) add(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 16).rotateX(Math.PI / 2), dark, wx, 0.38, wz);
    // serving hatch on the +z side, warm interior, awning, menu sign on the roof
    add(new THREE.PlaneGeometry(2.6, 0.95), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), -0.3, 1.65, 1.06);
    add(new THREE.BoxGeometry(2.8, 0.08, 0.45), new THREE.MeshStandardMaterial({ color: 0xd9d2c4, roughness: 0.6 }), -0.3, 1.16, 1.25);
    const awn = add(new THREE.BoxGeometry(3.0, 0.05, 0.9), new THREE.MeshStandardMaterial({ color: fg === "#ffffff" ? 0xd94b3a : 0xf2c14e, roughness: 0.7 }), -0.3, 2.35, 1.45); awn.rotation.x = 0.3;
    const sg = add(new THREE.BoxGeometry(2.6, 0.8, 0.08), [dark, dark, dark, dark, new THREE.MeshBasicMaterial({ map: sign(title, sub, bg, fg) }), dark], -0.3, 2.95, 0.6);
    sg.rotation.x = -0.12;
    return g;
  };
  // parked along the west edge of the plaza (inside the kerb), serving hatches facing the tower
  const tx = -LOT / 2 + 2.1;
  truck(tx, 4.6, Math.PI / 2, 0xf3efe6, "BÁNH MÌ", "Agent Kitchen · 24/7", "#d94b3a", "#ffffff");
  truck(tx, 12.4, Math.PI / 2, 0x2f6f8f, "CÀ PHÊ", "cold brew · bạc xỉu", "#f2c14e", "#1b2433");
  // bistro tables with parasols between the trucks and the fountain
  const tableM = new THREE.MeshStandardMaterial({ color: 0xd9d2c4, roughness: 0.5 }), poleM = new THREE.MeshStandardMaterial({ color: 0x9fb2cc, metalness: 0.8 });
  for (const [x, z, c] of [[tx + 4.3, 7.6, 0xd94b3a], [tx + 4.3, 15.4, 0xf2c14e], [tx + 4.3, 0.2, 0xd94b3a]]) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.05, 20), tableM); t.position.set(x, Y0 + 1.0, z); scene.add(t);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.75, 8), poleM); leg.position.set(x, Y0 + 0.62, z); scene.add(leg);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 8), poleM); pole.position.set(x, Y0 + 1.36, z); scene.add(pole);
    const para = new THREE.Mesh(new THREE.ConeGeometry(1.25, 0.45, 8, 1, true), new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, side: THREE.DoubleSide })); para.position.set(x, Y0 + 2.45, z); scene.add(para);
    for (const a of [0, 2.1, 4.2]) { const ch = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.5, 0.36), new THREE.MeshStandardMaterial({ color: 0x3a4a62 })); ch.position.set(x + Math.cos(a) * 0.75, Y0 + 0.5, z + Math.sin(a) * 0.75); scene.add(ch); }
  }
  // festoon string lights zig-zagging over the bistro corner
  const bulbs = [], A = new THREE.Vector3(tx + 1.4, Y0 + 3.6, -1.6), Bp = new THREE.Vector3(tx + 1.4, Y0 + 3.6, 17.2), Cp = new THREE.Vector3(tx + 5.2, Y0 + 3.2, 7.8);
  const sag = (p, q, n) => { const pts = []; for (let k = 0; k <= n; k++) { const v = p.clone().lerp(q, k / n); v.y -= Math.sin(Math.PI * k / n) * 0.6; pts.push(v); } return pts; };
  const strands = [sag(A, Cp, 14), sag(Cp, Bp, 14)];
  for (const pts of strands) { scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x3a3226 }))); bulbs.push(...pts); }
  const bulbM = new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true });
  const bulbI = new THREE.InstancedMesh(new THREE.SphereGeometry(0.08, 8, 6), bulbM, bulbs.length);
  const M = new THREE.Matrix4(); bulbs.forEach((p, k) => bulbI.setMatrixAt(k, M.makeTranslation(p.x, p.y - 0.06, p.z))); scene.add(bulbI);
  city.lampMats.push(bulbM);
  // gold sculpture: a slowly turning knot on a lit plinth, south-east of the fountain
  const sx = 8.2, sz = fz + 1.5;
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.15, 0.8, 24), new THREE.MeshStandardMaterial({ color: 0x1a2232, roughness: 0.5 })); plinth.position.set(sx, Y0 + 0.66, sz); scene.add(plinth);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.03, 8, 48), new THREE.MeshBasicMaterial({ color: 0xffd28a })); halo.rotation.x = Math.PI / 2; halo.position.set(sx, Y0 + 1.07, sz); scene.add(halo);
  const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.62, 0.13, 160, 16, 2, 3), new THREE.MeshStandardMaterial({ color: 0xe2bd78, metalness: 1, roughness: 0.22, emissive: 0x3a2808, emissiveIntensity: 0.5 }));
  knot.position.set(sx, Y0 + 2.0, sz); scene.add(knot);
  extras.knot = knot;

  // helipad on the nearest rooftop of the west neighbour block; the helicopter visits it now and then
  let host = null, best = 1e9;
  scene.traverse(o => {
    if (!o.isMesh || !city.winMats.includes(o.material)) return;
    const p = o.position; if (p.x > -PITCH * 0.55 || p.x < -PITCH * 1.45 || Math.abs(p.z) > PITCH * 0.45) return;
    const d = Math.hypot(p.x, p.z); if (d < best) { best = d; host = o; }
  });
  if (host) {
    const prm = host.geometry.parameters, top = host.position.y + prm.height / 2 + 1.2;
    const pad = new THREE.Group(); pad.position.set(host.position.x, top + 0.35, host.position.z); scene.add(pad);
    for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.7, 6), new THREE.MeshStandardMaterial({ color: 0x3a4a62 })); leg.position.set(x, -0.35, z); pad.add(leg);
    }
    const hc = document.createElement("canvas"); hc.width = hc.height = 256; const g = hc.getContext("2d");
    g.fillStyle = "#1e2633"; g.beginPath(); g.arc(128, 128, 128, 0, 7); g.fill();
    g.strokeStyle = "#f2c14e"; g.lineWidth = 10; g.beginPath(); g.arc(128, 128, 96, 0, 7); g.stroke();
    g.fillStyle = "#ffffff"; g.font = "900 120px Inter, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("H", 128, 136);
    const ht = new THREE.CanvasTexture(hc); ht.colorSpace = THREE.SRGBColorSpace;
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.0, 0.16, 40), [new THREE.MeshStandardMaterial({ color: 0x2a3446 }), new THREE.MeshStandardMaterial({ map: ht, roughness: 0.7 }), new THREE.MeshStandardMaterial({ color: 0x2a3446 })]);
    pad.add(deck);
    const edgeM = new THREE.MeshBasicMaterial({ color: 0x3ddc84, transparent: true });
    const edge = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 8, 6), edgeM, 16);
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; edge.setMatrixAt(k, M.makeTranslation(Math.cos(a) * 2.9, 0.12, Math.sin(a) * 2.9)); }
    pad.add(edge);
    const sockM = new THREE.MeshStandardMaterial({ color: 0xff7a2a, roughness: 0.7 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 6), new THREE.MeshStandardMaterial({ color: 0x9fb2cc })); pole.position.set(2.6, 0.7, -2.6); pad.add(pole);
    const sock = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.7, 10, 1, true), sockM); sock.rotation.z = Math.PI / 2; sock.position.set(2.95, 1.3, -2.6); pad.add(sock);
    extras.pad = { pad, edgeM, sock, land: new THREE.Vector3(pad.position.x, pad.position.y + 0.08 + 0.95 * 0.9, pad.position.z) };
  }
}
// ---------- glass panoramic lift on the east face, shooting stars, rainbow after rain ----------
{
  // lift: two gold rails up the front (south) facade right of the entrance, a glass capsule stopping at every storey
  const lx = 9.0, lz = SD / 2 + 1.05, top = FLOORS.length * STORY + 0.4;
  const lift = new THREE.Group(); scene.add(lift);
  const gold = new THREE.MeshStandardMaterial({ color: 0xe2bd78, metalness: 1, roughness: 0.3, emissive: 0x3a2808, emissiveIntensity: 0.5 });
  for (const dx of [-1.05, 1.05]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.12, top, 0.12), gold); r.position.set(lx + dx, top / 2, lz - 0.75); lift.add(r); }
  const backM = new THREE.MeshStandardMaterial({ color: 0x1b2a42, metalness: 0.6, roughness: 0.3 });
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.28, top, 0.08), backM); back.position.set(lx, top / 2, lz - 0.95); lift.add(back);
  const ledM = new THREE.MeshBasicMaterial({ color: 0x6fd3ff });
  for (const dx of [-0.98, 0.98]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.03, top, 0.03), ledM); l.position.set(lx + dx, top / 2, lz - 0.88); lift.add(l); }
  const cab = new THREE.Group(); lift.add(cab);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 2.0, 28, 1, true), new THREE.MeshStandardMaterial({ color: 0x9fd4ff, metalness: 0.4, roughness: 0.05, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, emissive: 0x1d3f6a, emissiveIntensity: 0.4 }));
  glass.position.y = 1.1; cab.add(glass);
  for (const y of [0.08, 2.12]) { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.16, 28), gold); d.position.y = y; cab.add(d); }
  const glowRing = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.03, 8, 40), new THREE.MeshBasicMaterial({ color: 0xffd28a })); glowRing.rotation.x = Math.PI / 2; glowRing.position.y = 2.0; cab.add(glowRing);
  const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.7, 24), new THREE.MeshBasicMaterial({ color: 0xffe9c4 })); lamp.rotation.x = Math.PI / 2; lamp.position.y = 1.99; cab.add(lamp);
  const rider = makeWalker(0x3a5f8a); rider.g.scale.setScalar(1.25); rider.g.position.set(0, 0.16, 0); rider.g.rotation.y = 0.3; cab.add(rider.g);
  cab.position.set(lx, 0, lz);
  extras.lift = { lift, cab, stop: 0, dir: 1, wait: 2, y: 0, glowRing };

  // shooting stars: a bright head with a fading tail, every 5–12 s on clear nights
  const trailTex = (() => {
    const c = document.createElement("canvas"); c.width = 256; c.height = 8; const g = c.getContext("2d");
    const gr = g.createLinearGradient(0, 0, 256, 0); gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.85, "rgba(220,235,255,0.7)"); gr.addColorStop(1, "rgba(255,255,255,1)");
    g.fillStyle = gr; g.fillRect(0, 0, 256, 8); return new THREE.CanvasTexture(c);
  })();
  const shoot = new THREE.Mesh(new THREE.PlaneGeometry(46, 1.3), new THREE.MeshBasicMaterial({ map: trailTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide }));
  shoot.visible = false; scene.add(shoot);
  extras.shoot = { m: shoot, next: 4, life: 0, from: new THREE.Vector3(), dir: new THREE.Vector3() };

  // rainbow: a big arc behind the city, shown for a minute when rain clears in daylight
  const rb = new THREE.Mesh(new THREE.RingGeometry(150, 170, 96, 1, 0, Math.PI), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    uniforms: { amount: { value: 0 } },
    vertexShader: "varying float r; void main(){ r = (length(position.xy) - 150.0) / 20.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float amount; varying float r;
      vec3 hsv(float h){ vec3 k = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); return k; }
      void main(){ float edge = smoothstep(0.0, 0.12, r) * smoothstep(1.0, 0.88, r); gl_FragColor = vec4(hsv(0.78 * (1.0 - r)), amount * 0.32 * edge); }`,
  }));
  rb.position.set(-150, -25, -220); rb.lookAt(0, -25, 0); scene.add(rb); rb.visible = false;
  extras.rainbow = { m: rb, until: -1, wasRain: 0 };
}
// ---------- robots: lobby receptionist + robot vacuum, rooftop SKY BAR with a bartender and a DJ ----------
function makeRobot({ body = 0xf2f5fa, accent = 0x4fe3ff, trim = 0xe2bd78 } = {}) {
  const T = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.25, metalness: 0.3, transparent: true, ...o });
  const shell = T(body), dark = T(0x0b0f17, { roughness: 0.08, metalness: 0.8 }), gold = T(trim, { metalness: 1, roughness: 0.3, emissive: 0x3a2808, emissiveIntensity: 0.4 });
  const glowM = new THREE.MeshBasicMaterial({ color: accent, transparent: true });
  const g = new THREE.Group(), add = (geo, m, x, y, z, p = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o; };
  const ring = add(new THREE.TorusGeometry(0.22, 0.03, 8, 32), glowM, 0, 0.06, 0); ring.rotation.x = Math.PI / 2;
  add(new THREE.CylinderGeometry(0.16, 0.22, 0.12, 24), dark, 0, 0.12, 0);
  add(new THREE.SphereGeometry(0.3, 24, 16), shell, 0, 0.52, 0).scale.set(1, 1.25, 0.9);
  add(new THREE.TorusGeometry(0.3, 0.018, 8, 32), gold, 0, 0.74, 0).rotation.x = Math.PI / 2;
  const chest = add(new THREE.PlaneGeometry(0.2, 0.12), glowM, 0, 0.56, 0.275);
  add(new THREE.CylinderGeometry(0.06, 0.08, 0.12, 12), dark, 0, 0.88, 0);
  const head = new THREE.Group(); head.position.set(0, 1.07, 0); g.add(head);
  add(new THREE.SphereGeometry(0.24, 24, 16), shell, 0, 0, 0, head).scale.set(1.15, 0.9, 1);
  add(new THREE.SphereGeometry(0.205, 24, 12, -1.0, 2.0, 0.85, 1.25), dark, 0, 0, 0.04, head).scale.set(1.15, 0.95, 1);
  const eyes = [-0.075, 0.075].map(x => add(new THREE.CapsuleGeometry(0.022, 0.03, 4, 8), glowM, x, 0.01, 0.235, head));
  add(new THREE.CylinderGeometry(0.008, 0.008, 0.18, 6), gold, 0, 0.27, 0, head);
  const tip = add(new THREE.SphereGeometry(0.035, 10, 8), glowM, 0, 0.37, 0, head);
  const arms = [-1, 1].map(s => {
    const a = new THREE.Group(); a.position.set(s * 0.33, 0.72, 0); g.add(a);
    add(new THREE.SphereGeometry(0.07, 12, 10), gold, 0, 0, 0, a);
    add(new THREE.CapsuleGeometry(0.05, 0.28, 4, 10), shell, 0, -0.2, 0, a);
    add(new THREE.SphereGeometry(0.06, 12, 10), dark, 0, -0.4, 0, a);
    return a;
  });
  g.traverse(o => { if (o.isMesh) o.userData.dyn = true; });
  return { g, head, arms, eyes, ring, tip, chest, glowM };
}
function bubbleTex(title, sub, bg = "rgba(14,22,38,.92)", fg = "#ffe3a8") {
  const c = document.createElement("canvas"); c.width = 512; c.height = 200; const x = c.getContext("2d");
  x.fillStyle = bg; x.beginPath(); x.roundRect(8, 8, 496, 150, 40); x.fill();
  x.beginPath(); x.moveTo(230, 156); x.lineTo(256, 192); x.lineTo(282, 156); x.fill();
  x.strokeStyle = "rgba(226,189,120,.8)"; x.lineWidth = 4; x.beginPath(); x.roundRect(8, 8, 496, 150, 40); x.stroke();
  x.fillStyle = fg; x.textAlign = "center"; x.font = "800 58px Inter, system-ui, sans-serif"; x.fillText(title, 256, 76);
  x.fillStyle = "#9fc8ff"; x.font = "600 30px Inter, system-ui, sans-serif"; x.fillText(sub, 256, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const robots = {};
{
  // lobby: receptionist robot behind the curved desk, greeting visitors with a wave and a speech bubble
  const g = floors[0], HD = SD / 2, cz = HD - 8.2;
  const rc = makeRobot({ accent: 0x4fe3ff }); rc.g.position.set(0, 0.32, cz + 1.0); rc.g.scale.setScalar(1.25); g.add(rc.g);
  const step = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.3, 28), new THREE.MeshStandardMaterial({ color: 0x1a1d24, metalness: 0.6, roughness: 0.3, transparent: true })); step.position.set(0, 0.15, cz + 1.0); step.userData.dyn = true; g.add(step);
  const bub = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.59), new THREE.MeshBasicMaterial({ map: bubbleTex("Xin chào!", "Mac Tower xin phục vụ"), transparent: true, depthWrite: false }));
  bub.position.set(0, 1.8, 0.15); bub.userData.dyn = true; rc.g.add(bub);
  // robot vacuum circling the entrance carpet
  const vac = new THREE.Group(); g.add(vac);
  const vm = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.3, metalness: 0.4, transparent: true, ...o });
  const vb = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 28), vm(0x1a1d24)); vb.position.y = 0.05; vac.add(vb);
  const vt = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.03, 28), vm(0xe8edf5)); vt.position.y = 0.1; vac.add(vt);
  const vl = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 10), new THREE.MeshBasicMaterial({ color: 0x3ddc84, transparent: true })); vl.position.set(0, 0.12, 0.1); vac.add(vl);
  vac.traverse(o => { if (o.isMesh) o.userData.dyn = true; });
  robots.lobby = { rc, bub, vac, vl, HD };

  // rooftop SKY BAR between the loungers and the pool: counter, bottle shelf, neon sign, robot bartender, stools,
  // a DJ booth with moving stage lights on the west side, floats drifting in the pool, festoon lights overhead
  const pz = -SD * 0.17, pd = SD * 0.56, tz0 = pz + pd / 2 + 0.4, tz1 = SD / 2 - 0.35, tw = SW * 0.84;
  const poolD = (tz1 - tz0) * 0.55, poolZ = tz1 - poolD / 2 - 0.15, Y = 0.68;
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, ...o });
  const put = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, Y + y, z); o.castShadow = true; roof.add(o); return o; };
  const gold = M(0xe2bd78, { metalness: 1, roughness: 0.3, emissive: 0x3a2808, emissiveIntensity: 0.5 });
  const bx0 = tw / 2 - 4.6, bx1 = tw / 2 - 0.8, bxc = (bx0 + bx1) / 2, cz2 = tz0 + 3.0;
  put(new THREE.BoxGeometry(bx1 - bx0, 1.0, 0.55), M(0x1c120c), bxc, 0.5, cz2);
  put(new THREE.BoxGeometry(bx1 - bx0 + 0.1, 0.05, 0.65), M(0x0a0b0f, { roughness: 0.08, metalness: 0.6 }), bxc, 1.02, cz2);
  put(new THREE.BoxGeometry(bx1 - bx0, 0.03, 0.03), new THREE.MeshBasicMaterial({ color: 0xff4fa3 }), bxc, 0.08, cz2 + 0.29);
  put(new THREE.BoxGeometry(bx1 - bx0, 0.03, 0.03), gold, bxc, 0.95, cz2 + 0.29);
  // back shelf with bottles
  const sz = tz0 + 1.55;
  put(new THREE.BoxGeometry(bx1 - bx0, 1.5, 0.3), M(0x1c120c), bxc, 0.75, sz);
  const cols = [0x2f7a4c, 0x7a2f3a, 0xd9a868, 0x3a5f8a, 0xe8edf5, 0xff8a3a, 0x5a3a22];
  for (let r = 0; r < 2; r++) {
    put(new THREE.BoxGeometry(bx1 - bx0 - 0.1, 0.03, 0.1), new THREE.MeshBasicMaterial({ color: 0xffb85a }), bxc, 0.9 + r * 0.45, sz + 0.16);
    for (let k = 0; k < 11; k++) put(new THREE.CylinderGeometry(0.05, 0.055, 0.3, 8), M(cols[(k + r * 3) % 7], { roughness: 0.1, transparent: true, opacity: 0.85 }), bx0 + 0.3 + k * (bx1 - bx0 - 0.6) / 10, 1.08 + r * 0.45, sz + 0.2).castShadow = false;
  }
  // neon sign
  const neon = (() => {
    const c = document.createElement("canvas"); c.width = 512; c.height = 160; const x = c.getContext("2d");
    x.shadowColor = "#ff4fa3"; x.shadowBlur = 24; x.strokeStyle = "#ffd1ea"; x.lineWidth = 6; x.font = "italic 800 104px Inter, system-ui, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
    x.strokeText("SKY BAR", 256, 84); x.fillStyle = "#ff6fb8"; x.fillText("SKY BAR", 256, 84);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const sign = put(new THREE.PlaneGeometry(2.4, 0.75), new THREE.MeshBasicMaterial({ map: neon, transparent: true, depthWrite: false }), bxc, 2.0, sz + 0.17);
  sign.castShadow = false; sign.userData.dyn = true;
  // stools on the pool side
  for (let k = 0; k < 4; k++) {
    const x = bx0 + 0.6 + k * (bx1 - bx0 - 1.2) / 3;
    put(new THREE.CylinderGeometry(0.2, 0.2, 0.07, 16), M(0xff4fa3, { roughness: 0.4 }), x, 0.75, cz2 + 0.75);
    put(new THREE.CylinderGeometry(0.03, 0.03, 0.72, 8), gold, x, 0.36, cz2 + 0.75);
    put(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 16), gold, x, 0.01, cz2 + 0.75);
  }
  // cocktails on the counter
  for (const [x, c] of [[bx0 + 0.9, 0xff8a3a], [bxc + 0.4, 0x4fe3ff], [bx1 - 0.7, 0xff4fa3]]) {
    put(new THREE.CylinderGeometry(0.06, 0.02, 0.12, 12), M(0xdff3ff, { transparent: true, opacity: 0.45, roughness: 0.05 }), x, 1.12, cz2 + 0.05).castShadow = false;
    put(new THREE.CylinderGeometry(0.05, 0.02, 0.08, 12), new THREE.MeshBasicMaterial({ color: c }), x, 1.12, cz2 + 0.05).castShadow = false;
  }
  const bar = makeRobot({ accent: 0xff4fa3, body: 0xf2f5fa, trim: 0xe2bd78 }); bar.g.position.set(bxc - 0.6, Y + 0.38, cz2 - 0.55); bar.g.scale.setScalar(1.05); roof.add(bar.g);
  put(new THREE.BoxGeometry(bx1 - bx0 - 0.2, 0.38, 0.6), M(0x2a1c14), bxc, 0.19, cz2 - 0.55);   // raised floor behind the counter
  const shaker = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.22, 12), M(0xdfe4ea, { metalness: 0.9, roughness: 0.2 })); shaker.position.set(0, -0.48, 0.02); bar.arms[1].add(shaker);
  // DJ booth on the west side
  const dx = -tw / 2 + 2.4, dz = tz0 + 2.4;
  put(new THREE.BoxGeometry(2.0, 1.0, 0.8), M(0x101318, { metalness: 0.4 }), dx, 0.5, dz);
  const deckFace = put(new THREE.PlaneGeometry(1.9, 0.5), new THREE.MeshBasicMaterial({ color: 0x6f5bff, transparent: true }), dx, 0.55, dz + 0.41); deckFace.castShadow = false; deckFace.userData.dyn = true;
  for (const s of [-0.5, 0.5]) { const t = put(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 24), M(0x1a1d24, { metalness: 0.6 }), dx + s, 1.03, dz); t.userData.dyn = true; }
  for (const s of [-1, 1]) {
    put(new THREE.BoxGeometry(0.7, 1.6, 0.6), M(0x0b0d12), dx + s * 1.5, 0.8, dz);
    for (const [y, r] of [[1.15, 0.2], [0.55, 0.26]]) put(new THREE.CircleGeometry(r, 24), M(0x22252b, { metalness: 0.6, roughness: 0.4 }), dx + s * 1.5, y, dz + 0.305).castShadow = false;
  }
  const dj = makeRobot({ accent: 0xa294ff, body: 0xc9d1de }); dj.g.position.set(dx, Y + 0.38, dz - 0.7); dj.g.scale.setScalar(1.05); roof.add(dj.g);
  put(new THREE.BoxGeometry(2.0, 0.38, 0.7), M(0x101318, { metalness: 0.4 }), dx, 0.19, dz - 0.75);
  const phones = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.035, 8, 24, Math.PI), M(0x111215)); phones.position.set(0, 0.06, 0); phones.rotation.z = 0; dj.head.add(phones);
  // moving stage lights
  const beamTex = (() => { const c = document.createElement("canvas"); c.width = 4; c.height = 128; const x = c.getContext("2d"); const gr = x.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, "rgba(255,255,255,0.55)"); gr.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = gr; x.fillRect(0, 0, 4, 128); return new THREE.CanvasTexture(c); })();
  const stage = [-1, 1].map(s => {
    const p = new THREE.Group(); p.position.set(dx + s * 1.5, Y + 1.65, dz); roof.add(p);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.9, 7, 16, 1, true).translate(0, 3.5, 0), new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
    p.add(cone); cone.userData.dyn = true; return { p, cone, s };
  });
  // pool floats
  const floats = [[0xff6fa8, -3.5, 0], [0xf2c14e, 2.6, 1.2], [0x4fe3ff, 6.0, -0.8]].map(([c, x, z], k) => {
    const f = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.15, 12, 28), M(c, { roughness: 0.35 })); f.rotation.x = Math.PI / 2;
    f.position.set(x, Y + 0.06, poolZ + z); roof.add(f); f.userData.dyn = true; return { f, x, z, k };
  });
  // festoon lights over the terrace
  const bulbs = [];
  for (const z of [tz0 + 1.4, poolZ - 0.5, poolZ + 2.2]) for (let k = 0; k <= 24; k++) { const u = k / 24; bulbs.push(new THREE.Vector3(-tw / 2 + 0.4 + u * (tw - 0.8), Y + 2.9 - Math.sin(u * Math.PI * 3) ** 2 * 0.5, z)); }
  const bm = new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true });
  const bi = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 8, 6), bm, bulbs.length);
  const MM = new THREE.Matrix4(); bulbs.forEach((p, k) => bi.setMatrixAt(k, MM.makeTranslation(p.x, p.y, p.z))); roof.add(bi); city.lampMats.push(bm);
  robots.roof = { bar, dj, stage, floats, sign, deckFace, poolZ, Y };
}
function updateRobots(t, dt) {
  const L = robots.lobby, R = robots.roof;
  const bob = (r, ph) => { r.g.children[0].position.y = 0.06; r.ring.scale.setScalar(1 + 0.1 * Math.sin(t * 3 + ph)); r.head.rotation.y = Math.sin(t * 0.6 + ph) * 0.35;
    const blink = (t + ph) % 4 < 0.12; for (const e of r.eyes) e.scale.y = blink ? 0.15 : 1; r.tip.visible = Math.sin(t * 4 + ph) > -0.4; };
  // receptionist: waves + speech bubble 3 s out of every 9
  const rc = L.rc; bob(rc, 0);
  const greet = t % 9 < 3; L.bub.visible = greet && (mode === "closed" || mode === "open" || (mode === "floor" && focus === 0));
  rc.arms[1].rotation.z = greet ? 2.4 + Math.sin(t * 9) * 0.35 : 0.1; rc.arms[0].rotation.z = -0.1;
  rc.g.position.y = 0.32 + 0.03 * Math.sin(t * 2);
  // vacuum: a slow figure-eight over the entrance carpet
  const a = t * 0.25, vx = 1.6 * Math.sin(a), vz = L.HD - 3.0 + 1.6 * Math.sin(a * 2) * 0.8;
  const nx = 1.6 * Math.cos(a), nz = 1.6 * 0.8 * 2 * Math.cos(a * 2);
  L.vac.position.set(vx, 0.01, vz); L.vac.rotation.y = Math.atan2(nx, nz); L.vl.visible = Math.sin(t * 5) > 0;
  // bartender shakes for 2.5 s, then rests; DJ bobs to the beat
  const bar = R.bar; bob(bar, 1.3);
  const shake = t % 6 < 2.5;
  bar.arms[1].rotation.x = shake ? -1.6 + Math.sin(t * 22) * 0.35 : -0.6; bar.arms[0].rotation.x = shake ? -1.2 + Math.sin(t * 22 + 1) * 0.2 : 0;
  const dj = R.dj; bob(dj, 2.1);
  const beat = Math.abs(Math.sin(t * Math.PI * 2.1));
  dj.g.position.y = R.Y + 0.38 + 0.04 * beat; dj.head.rotation.x = 0.15 * beat;
  dj.arms[0].rotation.x = -1.0 + 0.15 * Math.sin(t * 6); dj.arms[1].rotation.x = -1.0 + 0.2 * Math.sin(t * 4.2 + 1);
  R.deckFace.material.color.setHSL((t * 0.15) % 1, 0.9, 0.06 + 0.1 * beat);
  const lamps = env.lamps ?? 1;
  for (const s of R.stage) {
    s.p.rotation.set(0.6 * Math.sin(t * 0.9 + s.s), 0, 0.5 * Math.cos(t * 0.7 + s.s * 2));
    s.cone.material.color.setHSL((t * 0.1 + (s.s > 0 ? 0.5 : 0)) % 1, 0.9, 0.6); s.cone.material.opacity = 0.55 * lamps;
  }
  R.sign.material.opacity = 0.85 + 0.15 * (Math.sin(t * 13) > -0.9 ? 1 : 0);
  for (const f of R.floats) {
    f.f.position.x = f.x + Math.sin(t * 0.13 + f.k * 2) * 1.2; f.f.position.z = R.poolZ + f.z + Math.sin(t * 0.17 + f.k) * 0.6;
    f.f.position.y = R.Y + 0.06 + Math.sin(t * 1.4 + f.k) * 0.02; f.f.rotation.z = t * 0.1 + f.k;
  }
}

const FW_HUES = [0xffd28a, 0x6fd3ff, 0xff6fa8, 0x3ddc84, 0xa294ff, 0xffffff];
function fireworkBurst(cx, cy, cz, hex) {
  const f = extras.fw, c = new THREE.Color(hex), n = 150;
  for (let k = 0; k < n; k++) {
    const i = f.cursor; f.cursor = (f.cursor + 1) % f.NP;
    const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u), sp = 9 + Math.random() * 3;
    f.pos.set([cx, cy, cz], i * 3); f.vel.set([s * Math.cos(a) * sp, u * sp, s * Math.sin(a) * sp], i * 3);
    f.base.set([c.r, c.g, c.b], i * 3); f.life[i] = 1.6 + Math.random() * 0.8;
  }
}
function launchFireworks() {
  for (let k = 0; k < 3; k++) setTimeout(() => fireworkBurst(-35 + Math.random() * 30, 30 + Math.random() * 12, -55 - Math.random() * 20, FW_HUES[(Math.random() * FW_HUES.length) | 0]), k * 450);
}
addEventListener("keydown", e => {
  if (e.target.tagName === "INPUT" || e.metaKey || e.ctrlKey || document.querySelector(".scrim.on")) return;
  if (e.key === "p" || e.key === "P") launchFireworks();
});
function updateExtras(t, dt) {
  const lamps = env.lamps ?? 1, k = 1 - open;
  {                                                              // fountain show: 4 patterns, 8 s each
    const F = extras.fountain, pat = Math.floor(t / 8) % 4, hue = (t * 0.04) % 1;
    for (const { j, m, a, k, foam } of F.jets) {
      let h;
      if (k === 12) h = pat === 3 ? 4.5 + 1.2 * Math.sin(t * 3) : 2.2 + 0.5 * Math.sin(t * 2);
      else if (pat === 0) h = 1.4 + 1.0 * Math.sin(t * 3 - a * 2);                 // travelling wave
      else if (pat === 1) h = (k % 2 ? 2.4 : 0.8) + 0.5 * Math.sin(t * 4);         // alternating
      else if (pat === 2) h = 0.6 + 2.2 * Math.max(0, Math.sin(t * 2.5 - k * 0.5)); // chase
      else h = 0.9 + 0.3 * Math.sin(t * 6 + k);                                     // low shimmer under a tall centre
      j.scale.y = Math.max(0.15, h);
      foam.position.set(j.position.x - Math.sin(j.rotation.z) * j.scale.y, j.position.y + j.scale.y * Math.cos(j.rotation.z) * Math.cos(j.rotation.x), j.position.z + Math.sin(j.rotation.x) * j.scale.y);
      foam.material.color.copy(m.color);
      m.color.setHSL((hue + k / 26) % 1, 0.75, 0.55 + 0.25 * (1 - lamps)).lerp(new THREE.Color(0xdff3ff), 1 - lamps * 0.85);
    }
    F.ring.material.color.setHSL(hue, 0.8, 0.5).multiplyScalar(0.4 + 0.8 * lamps);
    F.mist.material.opacity = 0.5 + 0.2 * Math.sin(t * 1.7);
    extras.knot.rotation.y = t * 0.35; extras.knot.rotation.x = Math.sin(t * 0.2) * 0.2;
  }
  for (const { m, i } of extras.fins) {                        // wave rises floor by floor
    const w = 0.5 + 0.5 * Math.sin(t * 1.4 - i * 0.9);
    m.color.setRGB(1, 0.82, 0.54).lerp(new THREE.Color(0.44, 0.83, 1), w).multiplyScalar(0.25 + 0.95 * lamps);
    m.opacity = k;
  }
  // glass lift: up and down the east face, 3 s at each storey; hidden while the tower is opened
  {
    const L = extras.lift; L.lift.visible = open < 0.02;
    const target = L.stop * STORY + 0.02;
    if (L.wait > 0) { L.wait -= dt; L.glowRing.material.color.setHex(0x3ddc84); }
    else {
      L.glowRing.material.color.setHex(0xffd28a);
      const d = target - L.y, step = Math.sign(d) * Math.min(Math.abs(d), dt * 1.6);
      L.y += step;
      if (Math.abs(target - L.y) < 1e-3) {
        L.wait = 3;
        if (L.stop + L.dir < 0 || L.stop + L.dir > FLOORS.length - 1) L.dir *= -1;
        L.stop += L.dir;
      }
    }
    L.cab.position.y = L.y;
  }
  // shooting stars on clear nights
  {
    const S = extras.shoot, clearNight = lamps > 0.7 && wxAmt.rain < 0.1 && wxAmt.snow < 0.1 && wxAmt.mist < 0.3 && mode !== "garage";
    if (S.life > 0) {
      S.life -= dt; const k = 1 - S.life / 1.1;
      S.m.position.copy(S.from).addScaledVector(S.dir, k * 120);
      S.m.material.opacity = Math.sin(Math.PI * Math.min(1, k * 1.15));
      if (S.life <= 0) S.m.visible = false;
    } else if (clearNight && (S.next -= dt) <= 0) {
      S.next = 5 + Math.random() * 7; S.life = 1.1; S.m.visible = true;
      const az = Math.random() * Math.PI * 2;
      S.from.set(Math.cos(az) * 200, 140 + Math.random() * 60, Math.sin(az) * 200 - 60);
      S.dir.set(-Math.cos(az) * 0.6 + (Math.random() - 0.5) * 0.5, -0.35, -Math.sin(az) * 0.6 + (Math.random() - 0.5) * 0.5).normalize();
      const zx = camera.position.clone().sub(S.from).normalize(), xx = S.dir.clone();          // face the camera, long axis along the flight
      zx.addScaledVector(xx, -zx.dot(xx)).normalize();
      S.m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xx, zx.clone().cross(xx), zx));
    }
  }
  // rainbow once heavy rain clears in daylight
  {
    const RB = extras.rainbow;
    if (wxAmt.rain > 0.6) RB.wasRain = 1;
    if (RB.wasRain && wxAmt.rain < 0.15) { RB.wasRain = 0; RB.until = t + 60; }
    const a = RB.until > t ? Math.min(1, (RB.until - t) / 8, (60 - (RB.until - t)) / 4) * Math.max(0, 1 - lamps * 1.4) : 0;
    RB.m.material.uniforms.amount.value = a; RB.m.visible = a > 0.01 && mode !== "garage";
  }
  // helicopter: orbits the tower; every ~70 s it flies to the helipad next door, lands, idles, and takes off again
  const H = extras.heli, PAD = extras.pad;
  H.a += dt * 0.11;
  const orbitAt = a => new THREE.Vector3(52 * Math.cos(a), Y0 + FLOORS.length * STORY + 7 + 2 * Math.sin(a * 2), 52 * 0.8 * Math.sin(a));
  H.phase ??= "orbit"; H.tp = (H.tp ?? 0) + dt; H.spd ??= 38;
  const ease = x => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  const go = (ph, from) => { H.phase = ph; H.tp = 0; H.from = from.clone(); };
  let pos, yaw = null, bank = 0, pitch = 0.08, lightOn = true;
  if (H.phase === "orbit") {
    pos = orbitAt(H.a); const n = orbitAt(H.a + 0.01); yaw = Math.atan2(n.x - pos.x, n.z - pos.z); bank = -0.18;
    if (PAD && H.tp > 70) go("approach", pos);
  } else {
    const above = PAD.land.clone().add(new THREE.Vector3(0, 9, 0));
    const seg = { approach: [9, H.from, above], descend: [6, above, PAD.land], landed: [14, PAD.land, PAD.land], ascend: [5, PAD.land, above], depart: [9, above, orbitAt(H.a)] }[H.phase];
    const k = Math.min(1, H.tp / seg[0]);
    pos = seg[1].clone().lerp(seg[2], ease(k));
    if (H.phase === "approach" || H.phase === "depart") { yaw = Math.atan2(seg[2].x - seg[1].x, seg[2].z - seg[1].z); pitch = 0.18 * Math.sin(Math.PI * k); }
    if (H.phase === "descend" || H.phase === "ascend") pitch = 0.02;
    if (H.phase === "landed") { pitch = 0; lightOn = false; }
    if (k >= 1) go({ approach: "descend", descend: "landed", landed: "ascend", ascend: "depart", depart: "orbit" }[H.phase], pos);
  }
  H.heli.position.copy(pos);
  if (yaw !== null) { let d = yaw - (H.yaw ?? yaw); d = Math.atan2(Math.sin(d), Math.cos(d)); H.yaw = (H.yaw ?? yaw) + d * Math.min(1, dt * 2.5); }
  H.bank = (H.bank ?? 0) + (bank - (H.bank ?? 0)) * Math.min(1, dt * 2);
  H.heli.rotation.set(pitch, H.yaw ?? 0, H.bank, "YXZ");
  H.spd += ((H.phase === "landed" && H.tp > 3 && H.tp < 11 ? 7 : 38) - H.spd) * Math.min(1, dt * 0.8);
  if (PAD) { PAD.edgeM.opacity = 0.35 + 0.65 * (Math.sin(t * 5) > 0 ? 1 : 0.2); PAD.sock.rotation.y = Math.sin(t * 0.7) * 0.4; }
  H.rotor.rotation.y += dt * H.spd; H.tail.rotation.x += dt * H.spd * 1.3;
  H.navR.visible = H.navG.visible = Math.sin(t * 4) > -0.3;
  H.strobe.visible = (t * 1.3) % 1 < 0.08;
  // searchlight aims at a point drifting around the plaza
  const tx = H.heli.position.x * 0.8 + 4 * Math.sin(t * 0.5), tz = H.heli.position.z * 0.8 + 4 * Math.cos(t * 0.43);   // the street just inside its orbit
  const from = H.heli.localToWorld(new THREE.Vector3(0, -0.6, 0.9));
  const dir = new THREE.Vector3(tx - from.x, Y0 + 0.3 - from.y, tz - from.z);
  const len = dir.length(); dir.normalize();
  H.search.quaternion.copy(H.heli.quaternion).invert().multiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir));
  H.search.scale.set(1, len / 26 / 0.9, 1);
  H.slM.opacity = 0.7 * lamps; H.spot.material.opacity = lamps;
  H.spot.position.set(tx, Y0 + 0.3, tz); H.spot.visible = lamps > 0.05 && mode !== "garage";
  H.search.visible = lamps > 0.05 && lightOn; H.spot.visible &&= lightOn;
  // train: glides round the loop, pauses 4 s at the station
  const T = extras.train;
  if (T.dwell > 0) T.dwell -= dt;
  else {
    const before = T.u; T.u = (T.u + dt * 7 / T.len) % 1;
    const crossed = (before < T.stU && T.u >= T.stU);
    if (crossed) { T.u = T.stU; T.dwell = 4; }
  }
  T.train.forEach((car, n) => {
    const u = ((T.u - n * 4.9 / T.len) % 1 + 1) % 1;
    const p = T.curve.getPointAt(u), tg = T.curve.getTangentAt(u);
    car.position.set(p.x, p.y, p.z); car.rotation.set(0, Math.atan2(tg.x, tg.z), 0);
  });
  // fireworks: only after dark, gravity + drag + fade
  const F = extras.fw;
  if (lamps > 0.6 && mode !== "garage") { F.next -= dt; if (F.next <= 0) { launchFireworks(); F.next = 20 + Math.random() * 20; } }
  for (let i = 0; i < F.NP; i++) {
    if (F.life[i] <= 0) { F.col[i * 3] = F.col[i * 3 + 1] = F.col[i * 3 + 2] = 0; continue; }
    F.life[i] -= dt;
    const j = i * 3;
    F.vel[j] *= 0.985; F.vel[j + 1] = F.vel[j + 1] * 0.985 - 6 * dt; F.vel[j + 2] *= 0.985;
    F.pos[j] += F.vel[j] * dt; F.pos[j + 1] += F.vel[j + 1] * dt; F.pos[j + 2] += F.vel[j + 2] * dt;
    const fade = Math.min(1, F.life[i] / 0.9) * (0.7 + 0.3 * Math.sin(t * 30 + i));
    F.col[j] = F.base[j] * fade; F.col[j + 1] = F.base[j + 1] * fade; F.col[j + 2] = F.base[j + 2] * fade;
  }
  F.g.attributes.position.needsUpdate = F.g.attributes.color.needsUpdate = true;
}

// ---------- guided tour (T): the camera flies a scripted route with a caption per stop ----------
// Any drag, click on the scene or other key ends it; ← → step, T / Esc stop.
const tour = (() => {
  const el = $("tour"), bar = $("tour-bar");
  const fountainZ = (SD + 5) / 2 + 6.4;
  const at = (x, y, z) => new THREE.Vector3(x, y, z);
  const roofAt = () => { const p = new THREE.Vector3(); roof.getWorldPosition(p); return p; };
  const FLOOR_TXT = [
    "Robot lễ tân vẫy chào khách, robot hút bụi chạy hình số 8, quán café và màn hình thông tin sống.",
    "Tủ server nhấp nháy, video wall NOC và phòng họp: mỗi khối là một dịch vụ nền đang chạy.",
    "Các thư mục cấp 1: bàn làm việc, bảng kanban nhận việc từ agent, góc cà phê.",
    "Thư mục con trên bảng mind-map, bàn brainstorm và tủ hồ sơ.",
    "Tầng an ninh: hàng rào laser, CCTV, kho khoá, phòng điều hành với tủ cúp, mini bar và rèm tự động.",
  ];
  const stops = [
    { title: "Mac Tower", sub: "Ổ đĩa của bạn thành một toà tháp kính. Mỗi tầng là một lớp thư mục, agent là nhân viên.", dur: 7,
      go: () => setMode("closed"), orbit: true },
    { title: "Quảng trường", sub: "Đài phun nước nhạc với 4 điệu, xe đồ ăn, góc bistro dưới dây đèn và tượng nút vàng xoay.", dur: 8,
      go: () => { setMode("closed"); fly(at(LOT * 0.12, Y0 + 13, fountainZ + 21), at(-LOT * 0.14, Y0 + 0.5, fountainZ - 4)); } },
    { title: "Sân thượng · SKY BAR", sub: "Bể vô cực, robot pha chế, DJ booth với đèn sân khấu. Vòng sáng trên đỉnh báo sức khoẻ backup.", dur: 8,
      go: () => { setMode("closed"); const r = roofAt(); fly(r.clone().add(at(SW * 0.75, 9, SD * 0.95)), r.clone().add(at(0, 1.5, 0))); }, orbit: true },
    { title: "Mở toà nhà", sub: "Mặt kính mờ dần, các tầng tách ra để nhìn vào bên trong.", dur: 6, go: () => setMode("open"), orbit: true },
    ...FLOORS.map((f, i) => ({ title: `${f.name} · ${f.sub}`, sub: FLOOR_TXT[i] ?? "", dur: 7, go: () => setMode("floor", i), orbit: true })),
    { title: "Hầm B1 · Supercar Vault", sub: "Bàn xoay, trạm sạc có màn hình sống, cầu nâng bảo dưỡng và chiếc xe tự chạy ra vào.", dur: 8,
      go: () => setMode("garage") },
    { title: "Đường chân trời", sub: "Trực thăng tuần tra hạ cánh xuống sân bay bên cạnh, monorail dừng ga. Bấm P để bắn pháo hoa.", dur: 9,
      go: () => { setMode("closed"); fly(at(-LOT * 0.9, closedH * 1.25, LOT * 1.35), at(-LOT * 0.55, Y0 + 12, -LOT * 0.7)); } },
    { title: "Hết chuyến tham quan", sub: "Bấm vào bất kỳ khối nào để xem chi tiết, hoặc ⌘K để tìm thư mục.", dur: 5,
      go: () => { home(); } },
  ];
  const st = { on: false, i: 0, t: 0, ignore: 0 };
  function show(i) {
    st.i = (i + stops.length) % stops.length; st.t = 0; st.ignore = 2;
    const s = stops[st.i];
    s.go(); controls.autoRotate = false;
    $("tour-step").textContent = `Tham quan · ${st.i + 1}/${stops.length}`;
    $("tour-title").textContent = s.title; $("tour-sub").textContent = s.sub;
  }
  function start() { st.on = true; document.body.classList.add("touring"); el.classList.add("on"); press("t-tour", true); show(0); }
  function stop() {
    if (!st.on) return;
    st.on = false; document.body.classList.remove("touring"); el.classList.remove("on"); press("t-tour", false);
    controls.autoRotate = mode === "closed" && spin;
  }
  function update(dt) {
    if (!st.on) return;
    const s = stops[st.i];
    st.t += dt; bar.style.width = `${Math.min(100, (st.t / s.dur) * 100)}%`;
    if (s.orbit && !camGoal.active) controls.autoRotate = true;   // slow orbit once the camera has arrived
    if (st.t >= s.dur) { if (st.i === stops.length - 1) stop(); else show(st.i + 1); }
  }
  $("t-tour").onclick = () => (st.on ? stop() : start());
  // capture phase on window runs before the other key handlers, so T / Esc / arrows don't leak into them
  addEventListener("keydown", e => {
    if (e.target.tagName === "INPUT" || e.metaKey || e.ctrlKey || document.querySelector(".scrim.on")) return;
    const k = e.key;
    if (k === "t" || k === "T") { e.stopImmediatePropagation(); st.on ? stop() : start(); return; }
    if (!st.on) return;
    if (k === "Escape") { e.stopImmediatePropagation(); stop(); }
    else if (k === "ArrowRight" || k === "ArrowLeft") { e.preventDefault(); e.stopImmediatePropagation(); show(st.i + (k === "ArrowRight" ? 1 : -1)); }
    else stop();                                                  // any other shortcut takes over
  }, true);
  controls.addEventListener("start", () => stop());               // user grabbed the camera
  renderer.domElement.addEventListener("pointerdown", () => stop());
  return { start, stop, show, update, st, stops };
})();

// ---------- eco mode (L): fewer pixels, no bloom, cached shadows, capped frame rate ----------
// Full quality renders up to 2x pixels + bloom + soft shadows at the display's refresh rate, which keeps a laptop GPU
// busy even when nobody is touching the page. Eco trades the glow for a cool, quiet machine. It turns on by itself on
// battery (Chrome/Edge expose navigator.getBattery) until the user picks a side with L; ?eco forces it on.
const eco = (() => {
  const FULL_DPR = Math.min(devicePixelRatio, 2), IDLE_MS = 15000, SHADOW_MS = 1000;
  const st = { on: false, last: 0, active: performance.now(), shadowAt: 0 };
  function apply(on) {
    st.on = on;
    const dpr = on ? 1 : FULL_DPR;
    renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight);
    composer.setPixelRatio(dpr); composer.setSize(innerWidth, innerHeight);
    renderer.shadowMap.autoUpdate = !on; renderer.shadowMap.needsUpdate = true;
    press("t-eco", on); document.body.classList.toggle("eco", on);
    $("t-eco-tt").textContent = on ? "Tiết kiệm pin: bật (L)" : "Tiết kiệm pin (L)";
  }
  const toggle = () => { store.set("tower.eco", st.on ? "0" : "1"); apply(!st.on); };
  $("t-eco").onclick = toggle;
  addEventListener("keydown", e => {
    if (e.target.tagName === "INPUT" || e.metaKey || e.ctrlKey || document.querySelector(".scrim.on")) return;
    if (e.key === "l" || e.key === "L") toggle();
  });
  for (const ev of ["pointerdown", "pointermove", "wheel", "keydown", "touchstart"])
    addEventListener(ev, () => (st.active = performance.now()), { passive: true, capture: true });
  const saved = store.get("tower.eco");
  if (qs.has("eco") || saved === "1") apply(true);
  else if (saved === null && navigator.getBattery)
    navigator.getBattery().then(b => {
      const follow = () => { if (store.get("tower.eco") === null && st.on === b.charging) apply(!b.charging); };
      follow(); b.addEventListener("chargingchange", follow);
    }).catch(() => {});
  // called once per display frame: false = skip this frame
  function frame(now, busy) {
    if (!st.on) return true;
    const idle = !busy && now - st.active > IDLE_MS, gap = 1000 / (idle ? 20 : 30);
    if (now - st.last < gap - 2) return false;
    st.last = now;
    if (now - st.shadowAt > SHADOW_MS) { renderer.shadowMap.needsUpdate = true; st.shadowAt = now; }
    return true;
  }
  return { st, apply, frame };
})();

// ---------- go ----------
function frame() {
  const wide = innerWidth > 760;
  camera.aspect = innerWidth / innerHeight;
  camera.setViewOffset(innerWidth, innerHeight, wide ? -135 : 0, wide ? 0 : innerHeight * 0.16, innerWidth, innerHeight);
  camera.updateProjectionMatrix();
}
addEventListener("resize", () => {
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  css.setSize(innerWidth, innerHeight);
  frame();
});
frame();
place();
{
  const [p, t] = view("closed");
  camera.position.copy(p).multiplyScalar(1.35); controls.target.copy(t);
}
setMode("closed");
requestAnimationFrame(() => setTimeout(() => $("loader").classList.add("done"), 250));

if (qs.has("debug")) window.__tower = { camera, controls, setMode, agents, peds, SW, SD, floors, districts, bgm, commuter, renderer, scene, extras, tour, eco };
const clock = new THREE.Clock();
// merge static decor now that every list it consults exists
try {
  const skip = new Set([...sec.cores.flatMap(k => [k.core, ...k.rings]), ...sec.beat]);
  const stats = floors.map(f => freezeStatic(f, skip));
  const ru = roof.userData;
  stats.push(freezeStatic(roof, new Set([ru.core, ru.tip, ru.warm, ru.pool, ru.crownRing, ru.healthBeam].filter(Boolean))));
  for (const c of garageCars) if (c.car !== commuter.car) freezeStatic(c.car);
  stats.push(freezeStatic(garage));
  garage.traverse(o => o.layers.enable(1));                         // merged meshes are new objects: put them on the vault layer too
  window.__freezeStats = stats;
} catch (err) { console.error("freezeStatic failed", err); window.__freezeErr = String(err.stack || err); }
renderer.setAnimationLoop(() => {
  if (!eco.frame(performance.now(), tour.st.on)) return;                    // camera moves follow input, which resets the idle clock
  const t = clock.getElapsedTime();
  if (Math.abs(open - openGoal) > 0.001) { open += (openGoal - open) * 0.06; if (Math.abs(open - openGoal) < 0.002) open = openGoal; place(); }
  if (camGoal.active) {
    camera.position.lerp(camGoal.pos, 0.055);
    controls.target.lerp(camGoal.target, 0.055);
    if (camera.position.distanceTo(camGoal.pos) < 0.05) camGoal.active = false;
  }
  for (const b of [github, drive]) {
    const h = b.userData.halo;
    h.scale.setScalar(1 + 0.35 * ((t * 0.8) % 1)); h.material.opacity = 0.6 * (1 - ((t * 0.8) % 1));
    b.material.emissiveIntensity = 1.1 + 0.5 * Math.sin(t * 3 + (b === drive ? 1.5 : 0));
  }
  if (selected) selected.material.emissiveIntensity = 0.45 + 0.2 * Math.sin(t * 4);
  roof.userData.tip.visible = Math.sin(t * 3) > 0;
  updateCity(t, Math.min(0.05, t - (updateCity.last ?? t))); updateCity.last = t;
  updateEnv(t);
  updateAgents(t);
  updateOffice(t);
  updateSecurity(t);
  updateTeams(t);
  updateExtras(t, Math.min(0.05, t - (updateExtras.last ?? t))); updateExtras.last = t;
  updateRobots(t, Math.min(0.05, t - (updateRobots.last ?? t))); updateRobots.last = t;
  tour.update(Math.min(0.05, t - (tour.last ?? t))); tour.last = t;
  updateLinks();
  controls.update();
  updateGarage(t, Math.min(0.05, t - (updateGarage.last ?? t))); updateGarage.last = t;
  if (eco.st.on) renderer.render(scene, camera); else composer.render();   // eco: skip the bloom passes
  css.render(scene, camera);
});
