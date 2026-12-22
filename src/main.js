// Turbo Archipelago GP — 3D kart racer (Three.js, bundled, offline file://).
// Flow: logo -> loading -> lobby (racer + kart + route) -> countdown -> 3-lap
// race vs 7 rubber-band AI -> podium. No cutscene (kart exception).
// Systems: spline tracks x3, drift mini-turbo 2 tiers, rocket start, items
// BOOST/SHIELD/PEEL/STAR with position-weighted roulette, coins, boost pads,
// checkpoint sectors anti-shortcut, Piper commentary + subtitles, minimap,
// best lap per route, touch controls, fullscreen landscape, auto-lite.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RACERS, KARTS, DIFFS, ROUTES, ITEMS, TIPS } from './data.js';
import { KART_GLB } from './kart-data.js';
import { ENV_IMG } from './env-data.js';
import * as AU from './audio.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const wrapS = (s, len) => ((s % len) + len) % len;
const fmtTime = (t) => {
  if (!isFinite(t) || t == null) return '--:--.-';
  const m = (t / 60) | 0, s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
};
let seed = 1234567;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const rr = (a, b) => a + rnd() * (b - a);

// ---------------------------------------------------------------- state
const S = {
  mode: 'logo', // logo | loading | lobby | countdown | race | pause | finish
  racer: +(localStorage.getItem('tagp-racer') || 0),
  kart: +(localStorage.getItem('tagp-kart') || 0),
  route: 0, diff: 1,
  time: 0, raceTime: 0, countT: 0, countStep: 9,
  racers: [], player: null, peels: [], particles: null,
  camPos: new THREE.Vector3(0, 40, 90), camLook: new THREE.Vector3(),
  shake: 0, toastT: 0, bannerT: 0, fpsAcc: 0, fpsN: 0, lite: 0,
  input: { gas: false, brake: false, left: false, right: false, drift: false },
  gasPressedAt: -99, finished: false,
};
if (!(S.racer >= 0 && S.racer < 8)) S.racer = 0;
if (!(S.kart >= 0 && S.kart < 4)) S.kart = 0;

// ---------------------------------------------------------------- renderer
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.35, 1600);
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 60));
resize();
if ('ontouchstart' in window) document.body.classList.add('touch');

// ---------------------------------------------------------------- textures
const texCache = {};
function envTex(name, repeat) {
  if (!texCache[name]) {
    const img = new Image();
    img.src = ENV_IMG[name];
    const t = new THREE.Texture(img);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    img.onload = () => { t.needsUpdate = true; };
    texCache[name] = t;
  }
  const t = texCache[name].clone();
  t.needsUpdate = true;
  if (repeat) t.repeat.set(repeat, repeat);
  return t;
}
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const checkerTex = () => canvasTex(256, 64, (g, w, h) => {
  for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) {
    g.fillStyle = (x + y) % 2 ? '#111' : '#fff';
    g.fillRect(x * w / 16, y * h / 4, w / 16, h / 4);
  }
});
const signTex = (text, bg, fg) => canvasTex(1024, 192, (g, w, h) => {
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = fg; g.lineWidth = 10; g.strokeRect(10, 10, w - 20, h - 20);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  let size = 118;
  g.font = `900 italic ${size}px "Trebuchet MS",sans-serif`;
  while (g.measureText(text).width > w - 90 && size > 30) { size -= 6; g.font = `900 italic ${size}px "Trebuchet MS",sans-serif`; }
  g.fillText(text, w / 2, h / 2 + 4);
});
const chevronTex = () => canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#0b2a3f'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#22d3ee';
  for (let i = 0; i < 3; i++) {
    const y = 18 + i * 36;
    g.beginPath(); g.moveTo(18, y + 22); g.lineTo(64, y); g.lineTo(110, y + 22); g.lineTo(110, y + 36); g.lineTo(64, y + 14); g.lineTo(18, y + 36); g.fill();
  }
});
const facadeTex = () => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#1b2436'; g.fillRect(0, 0, w, h);
  const cols = ['#ffd98a', '#9fe8ff', '#ffb3d9', '#c4b5fd', '#33415c'];
  for (let y = 0; y < 12; y++) for (let x = 0; x < 8; x++) {
    g.fillStyle = cols[(Math.random() * cols.length) | 0];
    g.globalAlpha = 0.55 + Math.random() * 0.45;
    g.fillRect(10 + x * 30, 10 + y * 20, 20, 12);
  }
  g.globalAlpha = 1;
});
const frondTex = () => canvasTex(128, 256, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.strokeStyle = '#2e7d32'; g.lineWidth = 7;
  g.beginPath(); g.moveTo(w / 2, h); g.quadraticCurveTo(w / 2, h * 0.4, w / 2, 8); g.stroke();
  g.lineWidth = 4;
  for (let i = 0; i < 22; i++) {
    const t = i / 22, y = h - t * (h - 16), len = 52 * (1 - t * 0.55);
    g.strokeStyle = i % 2 ? '#43a047' : '#388e3c';
    g.beginPath(); g.moveTo(w / 2, y); g.quadraticCurveTo(w / 2 - len * 0.6, y - 8, w / 2 - len, y + 16); g.stroke();
    g.beginPath(); g.moveTo(w / 2, y); g.quadraticCurveTo(w / 2 + len * 0.6, y - 8, w / 2 + len, y + 16); g.stroke();
  }
});
const glowTex = () => canvasTex(128, 128, (g, w, h) => {
  const gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,.45)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
});
let GLOW = null, FROND = null, FACADE = null, CHEVRON = null;

// ---------------------------------------------------------------- track
let track = null; // {route, frames, len, group, items, coins, pads, gatePos}
function buildFrames(route) {
  const pts = [];
  const N = 72;
  for (let i = 0; i < N; i++) {
    const t = i / N * Math.PI * 2;
    let rad = route.R;
    for (const [amp, freq, ph] of route.mods) rad *= 1 + amp * Math.cos(freq * t + ph);
    let y = 0;
    for (const [amp, freq, ph] of route.elev) y += amp * (0.5 + 0.5 * Math.cos(freq * t + ph));
    pts.push(new THREE.Vector3(Math.cos(t) * rad, y, Math.sin(t) * rad));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  const len = curve.getLength();
  const M = 720, frames = [];
  for (let i = 0; i < M; i++) {
    const u = i / M;
    const pos = curve.getPointAt(u);
    const tan = curve.getTangentAt(u); tan.y *= 0.85; tan.normalize();
    const nor = new THREE.Vector3(-tan.z, 0, tan.x).normalize(); // left of travel
    frames.push({ pos, tan, nor, curv: 0 });
  }
  for (let i = 0; i < M; i++) {
    const a = frames[(i - 4 + M) % M].tan, b = frames[(i + 4) % M].tan;
    frames[i].curv = (a.x * b.z - a.z * b.x); // signed turn
  }
  return { frames, len, M };
}
function frameAt(s) {
  const { frames, len, M } = track;
  const f = wrapS(s, len) / len * M;
  const i = Math.floor(f) % M, j = (i + 1) % M, t = f - Math.floor(f);
  const A = frames[i], B = frames[j];
  return {
    pos: A.pos.clone().lerp(B.pos, t),
    tan: A.tan.clone().lerp(B.tan, t).normalize(),
    nor: A.nor.clone().lerp(B.nor, t).normalize(),
    curv: lerp(A.curv, B.curv, t),
  };
}
function posAt(s, lat, lift) {
  const fr = frameAt(s);
  return fr.pos.clone().addScaledVector(fr.nor, lat).add(new THREE.Vector3(0, lift || 0, 0));
}
function ribbon(halfIn, halfOut, yOff, mat, vScale, colorFn) {
  const { frames, len, M } = track;
  const pos = [], uv = [], col = [], idx = [];
  for (let i = 0; i <= M; i++) {
    const fr = frames[i % M];
    for (const lat of [halfIn, halfOut]) {
      const p = fr.pos.clone().addScaledVector(fr.nor, lat);
      pos.push(p.x, p.y + yOff, p.z);
      uv.push(lat === halfIn ? 0 : 1, i / M * len / (vScale || 10));
      if (colorFn) { const c = colorFn(i); col.push(c.r, c.g, c.b); }
    }
    if (i < M) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (colorFn) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true;
  return mesh;
}

// ---------------------------------------------------------------- world
let worldGroup = null, sunLight = null, itemMeshes = [], coinMeshes = [], padMeshes = [];
function clearWorld() {
  if (worldGroup) {
    scene.remove(worldGroup);
    worldGroup.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material.map && o.material.map.isCanvasTexture) o.material.map.dispose();
    });
  }
  worldGroup = new THREE.Group();
  scene.add(worldGroup);
  itemMeshes = []; coinMeshes = []; padMeshes = [];
}
function distToTrack(p) {
  let d = 1e9;
  const { frames, M } = track;
  for (let i = 0; i < M; i += 6) {
    const dx = p.x - frames[i].pos.x, dz = p.z - frames[i].pos.z;
    const dd = dx * dx + dz * dz;
    if (dd < d) d = dd;
  }
  return Math.sqrt(d);
}
function scatter(minClear, count, rMin, rMax) {
  const out = [];
  let guard = count * 40;
  while (out.length < count && guard-- > 0) {
    const a = rnd() * Math.PI * 2, r = rr(rMin, rMax);
    const p = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
    if (distToTrack(p) < minClear) continue;
    out.push(p);
  }
  return out;
}
function buildWorld(routeIdx) {
  const route = ROUTES[routeIdx];
  seed = 9871 + routeIdx * 31337;
  const built = buildFrames(route);
  track = { route, frames: built.frames, len: built.len, M: built.M };
  clearWorld();
  scene.fog = new THREE.Fog(route.fog, route.fogNear, route.fogFar);
  scene.background = new THREE.Color(route.fog);
  if (!GLOW) { GLOW = glowTex(); FROND = frondTex(); FACADE = facadeTex(); CHEVRON = chevronTex(); }

  // sky panorama (generated art) + lights
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(760, 32, 18),
    new THREE.MeshBasicMaterial({ map: envTex(route.sky), side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.rotation.y = routeIdx * 1.7;
  worldGroup.add(sky);
  worldGroup.add(new THREE.HemisphereLight(route.hemiSky, route.hemiGround, route.hemiI));
  sunLight = new THREE.DirectionalLight(route.sun, route.sunI);
  sunLight.castShadow = S.lite === 0;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.left = -46; sunLight.shadow.camera.right = 46;
  sunLight.shadow.camera.top = 46; sunLight.shadow.camera.bottom = -46;
  sunLight.shadow.camera.far = 260;
  sunLight.shadow.bias = -0.0006;
  worldGroup.add(sunLight); worldGroup.add(sunLight.target);

  // ground + water
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(752, 48),
    new THREE.MeshStandardMaterial({ map: envTex(route.ground, 84), roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.22;
  ground.receiveShadow = true;
  worldGroup.add(ground);
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(760, 40),
    new THREE.MeshStandardMaterial({ color: route.water, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.92 }));
  water.rotation.x = -Math.PI / 2; water.position.y = -1.1;
  worldGroup.add(water);

  // road, curbs, shoulders
  const half = route.roadHalf;
  const roadMat = new THREE.MeshStandardMaterial({
    color: route.road, roughness: 0.94, side: THREE.DoubleSide,
    map: envTex('tex-asphalt', 1),
  });
  roadMat.map.repeat.set(1, 1);
  worldGroup.add(ribbon(-half, half, 0.02, roadMat, 9));
  const curbMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  const red = new THREE.Color(0xd63a2e), white = new THREE.Color(0xf5f5f5);
  const curbCol = (i) => ((i >> 3) % 2 ? red : white);
  worldGroup.add(ribbon(half, half + 1.15, 0.05, curbMat, 9, curbCol));
  worldGroup.add(ribbon(-half - 1.15, -half, 0.05, curbMat, 9, curbCol));
  const shoulderMat = new THREE.MeshStandardMaterial({ color: routeIdx === 0 ? 0xe8d9a8 : 0x5b4a3a, roughness: 1, side: THREE.DoubleSide });
  worldGroup.add(ribbon(half + 1.15, half + 4.4, -0.06, shoulderMat, 9));
  worldGroup.add(ribbon(-half - 4.4, -half - 1.15, -0.06, shoulderMat, 9));
  // centre dashes
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
  worldGroup.add(ribbon(-0.14, 0.14, 0.045, dashMat, 9));

  // elevated pillars (volcano / neon bridges)
  const pillarPts = [];
  for (let i = 0; i < track.M; i += 10) {
    const fr = track.frames[i];
    if (fr.pos.y > 2.2) pillarPts.push(fr);
  }
  if (pillarPts.length) {
    const geo = new THREE.CylinderGeometry(0.9, 1.25, 1, 8);
    const mat = new THREE.MeshStandardMaterial({ map: envTex('tex-basalt', 2), roughness: 1 });
    const inst = new THREE.InstancedMesh(geo, mat, pillarPts.length * 2);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    let k = 0;
    for (const fr of pillarPts) {
      for (const side of [-1, 1]) {
        const p = fr.pos.clone().addScaledVector(fr.nor, side * (half - 1.2));
        sc.set(1, fr.pos.y + 1, 1);
        m4.compose(new THREE.Vector3(p.x, (fr.pos.y - 1) / 2, p.z), q, sc);
        inst.setMatrixAt(k++, m4);
      }
    }
    worldGroup.add(inst);
  }

  buildGate(route);
  buildDecor(route, routeIdx);
  buildPickups(route);
  buildGrandstand(route);
}
function buildGate(route) {
  // Start/finish gantry: beam ACROSS the track, posts outside the road,
  // sign facing the grid. Beam is local +X; yaw puts +X perpendicular to
  // the track tangent and local +Z facing back toward the grid.
  const fr = frameAt(0);
  const half = route.roadHalf;
  const gate = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0x27364a, roughness: 0.5, metalness: 0.55 });
  const postGeo = new THREE.CylinderGeometry(0.42, 0.55, 9.4, 10);
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(side * (half + 1.9), 4.7, 0);
    post.castShadow = true;
    gate.add(post);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.7, 1.7),
      new THREE.MeshStandardMaterial({ color: 0xd63a2e, roughness: 0.8 }));
    foot.position.set(side * (half + 1.9), 0.35, 0);
    gate.add(foot);
    const lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xffd23e, transparent: true, opacity: 0.85, depthWrite: false }));
    lamp.scale.set(3.2, 3.2, 1);
    lamp.position.set(side * (half + 1.9), 9.6, 0);
    gate.add(lamp);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry((half + 1.9) * 2, 0.65, 0.65), postMat);
  beam.position.y = 9.15;
  gate.add(beam);
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(Math.min(half * 1.85, 17), 2.5, 0.35),
    new THREE.MeshStandardMaterial({ roughness: 0.6 }));
  const signFace = signTex('TURBO GP', '#0b2a3f', '#ffd23e');
  const signBack = signTex(route.name, '#0b2a3f', '#7dd3fc');
  sign.material = [
    postMat, postMat, postMat, postMat,
    new THREE.MeshBasicMaterial({ map: signFace }),
    new THREE.MeshBasicMaterial({ map: signBack }),
  ];
  sign.position.y = 7.55;
  gate.add(sign);
  // start lights row
  for (let i = 0; i < 5; i++) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0x331111 }));
    bulb.position.set((i - 2) * 1.5, 6.0, 0.45);
    bulb.name = 'startlight' + i;
    gate.add(bulb);
  }
  gate.position.copy(fr.pos);
  gate.rotation.y = Math.atan2(-fr.tan.x, -fr.tan.z);
  worldGroup.add(gate);
  track.gate = gate;
  // checker start line across the road
  const line = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, 2.6),
    new THREE.MeshBasicMaterial({ map: checkerTex() }));
  line.rotation.x = -Math.PI / 2;
  const lp = posAt(0, 0, 0.06);
  line.position.copy(lp);
  line.rotation.z = Math.atan2(fr.tan.x, fr.tan.z) + Math.PI;
  worldGroup.add(line);
}
function setStartLights(n, go) {
  if (!track || !track.gate) return;
  for (let i = 0; i < 5; i++) {
    const b = track.gate.getObjectByName('startlight' + i);
    if (b) b.material.color.set(go ? 0x22ff66 : (i < n ? 0xff2222 : 0x331111));
  }
}
function buildDecor(route, idx) {
  const half = route.roadHalf;
  const dummy = new THREE.Object3D();
  if (idx === 0) {
    // palms: instanced trunks + feather fronds, beach umbrellas, island peaks
    const palms = scatter(half + 5, 85, 26, 330);
    const trunk = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.22, 0.42, 6.4, 6),
      new THREE.MeshStandardMaterial({ map: envTex('tex-basalt', 1), color: 0xb08968, roughness: 1 }), palms.length);
    const fronds = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(4.7, 3.4),
      new THREE.MeshStandardMaterial({ map: FROND, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 1 }),
      palms.length * 6);
    let fi = 0;
    palms.forEach((p, i) => {
      const h = rr(0.85, 1.3), lean = rr(-0.1, 0.1);
      dummy.position.set(p.x, 3.2 * h, p.z);
      dummy.rotation.set(lean, rnd() * 6.28, lean);
      dummy.scale.set(1, h, 1);
      dummy.updateMatrix();
      trunk.setMatrixAt(i, dummy.matrix);
      for (let k = 0; k < 6; k++) {
        dummy.position.set(p.x + lean * 6, 6.4 * h + 0.5, p.z);
        dummy.rotation.set(-0.52, k / 6 * Math.PI * 2 + rnd() * 0.4, 0, 'YXZ');
        dummy.scale.setScalar(rr(0.85, 1.2));
        dummy.updateMatrix();
        fronds.setMatrixAt(fi++, dummy.matrix);
      }
    });
    trunk.castShadow = true;
    worldGroup.add(trunk, fronds);
    const umb = scatter(half + 6, 22, 40, 300);
    const canopy = new THREE.InstancedMesh(
      new THREE.ConeGeometry(2.5, 1.1, 9),
      new THREE.MeshStandardMaterial({ roughness: 0.85 }), umb.length);
    const cols = [0xe63b2e, 0xffb020, 0x0ea5e9, 0xec4899, 0x22c55e];
    umb.forEach((p, i) => {
      dummy.position.set(p.x, 2.6, p.z);
      dummy.rotation.set(rr(-0.15, 0.15), rnd() * 6.28, 0);
      dummy.scale.setScalar(rr(0.8, 1.25));
      dummy.updateMatrix();
      canopy.setMatrixAt(i, dummy.matrix);
      canopy.setColorAt(i, new THREE.Color(cols[i % cols.length]));
    });
    worldGroup.add(canopy);
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2 + 0.5;
      const peak = new THREE.Mesh(new THREE.ConeGeometry(rr(46, 74), rr(52, 86), 7),
        new THREE.MeshStandardMaterial({ map: envTex('tex-grass', 6), color: 0x9db98a, roughness: 1, flatShading: true }));
      peak.position.set(Math.cos(a) * rr(360, 470), 16, Math.sin(a) * rr(360, 470));
      worldGroup.add(peak);
    }
  } else if (idx === 1) {
    // volcano cone + lava lake + basalt rocks + ember rocks
    const volc = new THREE.Mesh(new THREE.ConeGeometry(96, 88, 9),
      new THREE.MeshStandardMaterial({ map: envTex('tex-basalt', 7), color: 0x8a6a58, roughness: 1, flatShading: true }));
    volc.position.set(-30, 34, -40);
    worldGroup.add(volc);
    const lava = new THREE.Mesh(new THREE.CircleGeometry(21, 24),
      new THREE.MeshBasicMaterial({ color: 0xff6a00 }));
    lava.rotation.x = -Math.PI / 2;
    lava.position.set(-30, 76.5, -40);
    worldGroup.add(lava);
    const lavaGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xff7a1a, transparent: true, opacity: 0.55, depthWrite: false }));
    lavaGlow.scale.set(130, 70, 1);
    lavaGlow.position.set(-30, 82, -40);
    worldGroup.add(lavaGlow);
    for (const [lx, lz, lr] of [[150, 90, 26], [-190, 130, 20], [60, -220, 30]]) {
      const pool = new THREE.Mesh(new THREE.CircleGeometry(lr, 22),
        new THREE.MeshBasicMaterial({ color: 0xf45d0c }));
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(lx, 0.02, lz);
      if (distToTrack(pool.position) > half + lr * 0.4) worldGroup.add(pool);
    }
    const rocks = scatter(half + 4.5, 90, 24, 320);
    const rock = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1.6, 0),
      new THREE.MeshStandardMaterial({ map: envTex('tex-basalt', 1), roughness: 1, flatShading: true }), rocks.length);
    rocks.forEach((p, i) => {
      dummy.position.set(p.x, rr(0.2, 0.9), p.z);
      dummy.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
      dummy.scale.set(rr(0.6, 2.4), rr(0.5, 1.6), rr(0.6, 2.4));
      dummy.updateMatrix();
      rock.setMatrixAt(i, dummy.matrix);
    });
    rock.castShadow = true;
    worldGroup.add(rock);
  } else {
    // neon harbor: lit towers, containers, street lamps, neon ring tower
    const towers = scatter(half + 15, 64, 60, 380);
    const tower = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ map: FACADE, emissive: 0xffffff, emissiveMap: FACADE, emissiveIntensity: 0.55, roughness: 0.9 }),
      towers.length);
    towers.forEach((p, i) => {
      const h = rr(20, 62);
      dummy.position.set(p.x, h / 2 - 0.2, p.z);
      dummy.rotation.set(0, rnd() * Math.PI, 0);
      dummy.scale.set(rr(11, 19), h, rr(11, 19));
      dummy.updateMatrix();
      tower.setMatrixAt(i, dummy.matrix);
    });
    worldGroup.add(tower);
    const conts = scatter(half + 7, 46, 34, 300);
    const cont = new THREE.InstancedMesh(
      new THREE.BoxGeometry(6.2, 2.7, 2.6),
      new THREE.MeshStandardMaterial({ map: envTex('tex-container', 1), roughness: 0.75 }), conts.length);
    const ccols = [0x2e7fc2, 0xc23b2e, 0x2ea36b, 0xd98a1f, 0x6b5ce7, 0x9aa5b1];
    conts.forEach((p, i) => {
      dummy.position.set(p.x, 1.35 + (i % 5 === 0 ? 2.7 : 0), p.z);
      dummy.rotation.set(0, Math.round(rnd() * 4) * Math.PI / 2 + rr(-0.06, 0.06), 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      cont.setMatrixAt(i, dummy.matrix);
      cont.setColorAt(i, new THREE.Color(ccols[i % ccols.length]));
    });
    cont.castShadow = true;
    worldGroup.add(cont);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(15, 0.8, 10, 42),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
    ring.position.set(0, 44, 0);
    ring.rotation.x = Math.PI / 2.6;
    ring.name = 'neonring';
    worldGroup.add(ring);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.6, 44, 8),
      new THREE.MeshStandardMaterial({ color: 0x27364a, roughness: 0.5, metalness: 0.6 }));
    spire.position.set(0, 22, 0);
    worldGroup.add(spire);
  }
  // tire stacks on corner outsides + billboards + clouds (all routes)
  const tires = [];
  for (let i = 0; i < track.M; i += 14) {
    const fr = track.frames[i];
    if (Math.abs(fr.curv) > 0.045) {
      const side = fr.curv > 0 ? 1 : -1;
      const p = fr.pos.clone().addScaledVector(fr.nor, side * (half + 2.6));
      p.y = fr.pos.y;
      tires.push(p);
    }
  }
  if (tires.length) {
    const tire = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.85, 0.85, 1.5, 12),
      new THREE.MeshStandardMaterial({ roughness: 0.95 }), tires.length);
    tires.forEach((p, i) => {
      dummy.position.set(p.x, p.y + 0.75, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      tire.setMatrixAt(i, dummy.matrix);
      tire.setColorAt(i, new THREE.Color(i % 2 ? 0xf5f5f5 : 0xd63a2e));
    });
    worldGroup.add(tire);
  }
  const boards = [[0.08, 'TURBO GP', '#7c2d12', '#ffd23e'], [0.34, route.name, '#0b2a3f', '#7dd3fc'],
    [0.58, 'DRIFT!', '#14532d', '#bef264'], [0.82, 'TENGUU GP', '#3b0764', '#f0abfc']];
  for (const [frac, text, bg, fg] of boards) {
    const s = frac * track.len;
    const fr = frameAt(s);
    const side = frac * 10 % 2 < 1 ? 1 : -1;
    const p = fr.pos.clone().addScaledVector(fr.nor, side * (half + 6.5));
    const grp = new THREE.Group();
    const panel = new THREE.Mesh(new THREE.BoxGeometry(11, 2.6, 0.3),
      [new THREE.MeshStandardMaterial({ color: 0x27364a }), new THREE.MeshStandardMaterial({ color: 0x27364a }),
       new THREE.MeshStandardMaterial({ color: 0x27364a }), new THREE.MeshStandardMaterial({ color: 0x27364a }),
       new THREE.MeshBasicMaterial({ map: signTex(text, bg, fg) }),
       new THREE.MeshBasicMaterial({ map: signTex(text, bg, fg) })]);
    panel.position.y = 4.6;
    grp.add(panel);
    for (const sx of [-4, 4]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 3.6, 7),
        new THREE.MeshStandardMaterial({ color: 0x3a4757, roughness: 0.6, metalness: 0.5 }));
      leg.position.set(sx, 1.8, 0);
      grp.add(leg);
    }
    grp.position.set(p.x, fr.pos.y, p.z);
    grp.rotation.y = Math.atan2(-fr.tan.x, -fr.tan.z) + (side > 0 ? 0.35 : -0.35);
    worldGroup.add(grp);
  }
  const cloudMat = new THREE.SpriteMaterial({ map: GLOW, color: idx === 2 ? 0x44597a : 0xffffff, transparent: true, opacity: idx === 2 ? 0.3 : 0.75, depthWrite: false });
  for (let i = 0; i < (idx === 2 ? 5 : 16); i++) {
    const cl = new THREE.Sprite(cloudMat);
    const a = rnd() * Math.PI * 2, r = rr(180, 520);
    cl.position.set(Math.cos(a) * r, rr(85, 150), Math.sin(a) * r);
    cl.scale.set(rr(90, 170), rr(22, 40), 1);
    worldGroup.add(cl);
  }
  // street lamps on neon, torches elsewhere: glow sprites along track
  const lampColor = idx === 2 ? 0x67e8f9 : idx === 1 ? 0xffa040 : 0xfff2c8;
  const lampCount = Math.floor(track.len / 55);
  const poles = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.14, 0.2, 6.4, 6),
    new THREE.MeshStandardMaterial({ color: 0x2b3648, roughness: 0.5, metalness: 0.6 }), lampCount);
  for (let i = 0; i < lampCount; i++) {
    const s = i / lampCount * track.len;
    const fr = frameAt(s);
    const side = i % 2 ? 1 : -1;
    const p = fr.pos.clone().addScaledVector(fr.nor, side * (half + 2.2));
    dummy.position.set(p.x, fr.pos.y + 3.2, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: lampColor, transparent: true, opacity: 0.8, depthWrite: false }));
    glow.scale.set(4.4, 4.4, 1);
    glow.position.set(p.x, fr.pos.y + 6.6, p.z);
    worldGroup.add(glow);
  }
  worldGroup.add(poles);
}
function buildGrandstand(route) {
  const fr = frameAt(track.len - 26);
  const p = fr.pos.clone().addScaledVector(fr.nor, route.roadHalf + 17);
  const grp = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(34, 7, 9),
    new THREE.MeshStandardMaterial({ map: envTex('tex-container', 3), color: 0xe2ecf7, roughness: 0.9 }));
  base.position.y = 3.5;
  grp.add(base);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(36, 0.6, 11),
    new THREE.MeshStandardMaterial({ color: 0xd63a2e, roughness: 0.7 }));
  roof.position.set(0, 10.6, -0.6);
  roof.rotation.x = 0.16;
  grp.add(roof);
  for (const sx of [-16, 16]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 10.6, 8),
      new THREE.MeshStandardMaterial({ color: 0x3a4757, metalness: 0.6, roughness: 0.45 }));
    leg.position.set(sx, 5.3, 3.6);
    grp.add(leg);
  }
  const crowd = new THREE.InstancedMesh(
    new THREE.CapsuleGeometry(0.42, 0.75, 3, 8),
    new THREE.MeshStandardMaterial({ roughness: 0.9 }), 180);
  const dummy = new THREE.Object3D();
  const cols = [0xe63b2e, 0xffb020, 0x0ea5e9, 0xec4899, 0x22c55e, 0xf5f5f5, 0x8b5cf6];
  let k = 0;
  for (let row = 0; row < 5; row++) for (let i = 0; i < 36; i++) {
    dummy.position.set(-15.5 + i * 0.89, 5.6 + row * 1.05, 3.4 - row * 1.25);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(rr(0.85, 1.1));
    dummy.updateMatrix();
    crowd.setMatrixAt(k, dummy.matrix);
    crowd.setColorAt(k, new THREE.Color(cols[(rnd() * cols.length) | 0]));
    k++;
  }
  grp.add(crowd);
  grp.position.set(p.x, fr.pos.y, p.z);
  grp.rotation.y = Math.atan2(fr.tan.x, fr.tan.z) - Math.PI / 2;
  worldGroup.add(grp);
  track.grandstand = grp;
}
function buildPickups(route) {
  const half = route.roadHalf;
  const boxGeo = new THREE.OctahedronGeometry(0.95);
  const boxMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.85,
    roughness: 0.25, metalness: 0.2, transparent: true, opacity: 0.94 });
  const rows = 6;
  for (let r = 0; r < rows; r++) {
    const s = (r + 0.55) / rows * track.len;
    for (const lat of [-half * 0.48, 0, half * 0.48]) {
      const m = new THREE.Mesh(boxGeo, boxMat);
      m.position.copy(posAt(s, lat, 1.15));
      m.userData = { s, lat, active: true, respawn: 0, baseY: m.position.y };
      worldGroup.add(m);
      itemMeshes.push(m);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0x38bdf8, transparent: true, opacity: 0.55, depthWrite: false }));
      glow.scale.set(3.6, 3.6, 1);
      glow.position.copy(m.position);
      worldGroup.add(glow);
      m.userData.glow = glow;
    }
  }
  const coinGeo = new THREE.TorusGeometry(0.62, 0.2, 10, 20);
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xffc21f, emissive: 0xb45309, emissiveIntensity: 0.55, metalness: 0.75, roughness: 0.3 });
  for (let i = 0; i < 24; i++) {
    const s = (i + 1.15) / 24 * track.len + rr(-4, 4);
    const lat = Math.sin(i * 2.4) * half * 0.55;
    const m = new THREE.Mesh(coinGeo, coinMat);
    m.position.copy(posAt(s, lat, 0.95));
    m.userData = { s, lat, active: true, baseY: m.position.y };
    worldGroup.add(m);
    coinMeshes.push(m);
  }
  const padGeo = new THREE.PlaneGeometry(4.6, 6.4);
  const padMat = new THREE.MeshBasicMaterial({ map: CHEVRON, transparent: true, opacity: 0.95, side: THREE.DoubleSide });
  for (let i = 0; i < 10; i++) {
    const s = (i + 0.72) / 10 * track.len;
    const fr = frameAt(s);
    const lat = (i % 2 ? -1 : 1) * half * 0.34;
    const m = new THREE.Mesh(padGeo, padMat);
    m.rotation.order = 'YXZ';
    m.rotation.y = Math.atan2(fr.tan.x, fr.tan.z) + Math.PI; // chevrons point along travel
    m.rotation.x = -Math.PI / 2;
    m.position.copy(posAt(s, lat, 0.09));
    m.userData = { s, lat };
    worldGroup.add(m);
    padMeshes.push(m);
  }
}

// ---------------------------------------------------------------- karts
const kartTemplates = {}; // id -> THREE.Group (Blender GLB)
function b64ToBuffer(b64) {
  const bin = atob(b64);
  const buf = new ArrayBuffer(bin.length);
  const view = new Uint8Array(buf);
  for (let i = 0; i < bin.length; i++) view[i] = bin.charCodeAt(i);
  return buf;
}

// Merge a Blender kart (~35 meshes) into ~10 meshes grouped by material;
// wheels stay separate pivots so they can spin. Keeps draw calls phone-safe.
function mergeKartTemplate(sceneRoot) {
  sceneRoot.updateMatrixWorld(true);
  const out = new THREE.Group();
  const statics = new Map(); // material name -> {mat, geos}
  const wheels = new Map(); // WheelFL -> {center, parts: Map}
  sceneRoot.traverse((o) => {
    if (!o.isMesh) return;
    const wheelMatch = o.name.match(/^(Wheel[FR][LR])/);
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    if (wheelMatch) {
      const key = wheelMatch[1];
      if (!wheels.has(key)) wheels.set(key, { center: o.position.clone(), parts: new Map() });
      const w = wheels.get(key);
      geo.translate(-w.center.x, -w.center.y, -w.center.z);
      const mn = o.material.name || 'mat';
      if (!w.parts.has(mn)) w.parts.set(mn, { mat: o.material, geos: [] });
      w.parts.get(mn).geos.push(geo);
    } else {
      const mn = o.material.name || 'mat';
      if (!statics.has(mn)) statics.set(mn, { mat: o.material, geos: [] });
      statics.get(mn).geos.push(geo);
    }
  });
  const addMerged = (parent, parts) => {
    for (const { mat, geos } of parts.values()) {
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      if (!merged) { for (const g of geos) parent.add(new THREE.Mesh(g, mat)); continue; }
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = true;
      parent.add(mesh);
    }
  };
  addMerged(out, statics);
  for (const [name, w] of wheels) {
    const pivot = new THREE.Group();
    pivot.name = name;
    pivot.position.copy(w.center);
    addMerged(pivot, w.parts);
    out.add(pivot);
  }
  return out;
}

function loadKartTemplates(onProgress) {
  const loader = new GLTFLoader();
  const ids = KARTS.map((k) => k.id);
  let done = 0;
  return Promise.all(ids.map((id) => new Promise((resolve) => {
    loader.parse(b64ToBuffer(KART_GLB[id]), '', (gltf) => {
      kartTemplates[id] = mergeKartTemplate(gltf.scene);
      onProgress(++done / ids.length);
      resolve();
    }, () => { onProgress(++done / ids.length); resolve(); });
  })));
}
function makeKartMesh(kartIdx, racerIdx) {
  const kart = KARTS[kartIdx], racer = RACERS[racerIdx];
  const tpl = kartTemplates[kart.id];
  const grp = new THREE.Group();
  if (tpl) {
    const body = tpl.clone(true);
    body.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.material = o.material.clone();
      const n = (o.material.name || '').toLowerCase();
      if (n.includes('body')) o.material.color.set(racer.color);
      else if (n.includes('accent')) o.material.color.set(racer.accent);
      else if (n.includes('helmet')) o.material.color.set(racer.color);
      else if (n.includes('suit')) o.material.color.set(racer.accent);
    });
    body.rotation.y = Math.PI; // GLB nose is -Z; face travel direction
    grp.add(body);
    grp.userData.wheels = [];
    body.traverse((o) => {
      if (/^Wheel[FR][LR]$/.test(o.name)) grp.userData.wheels.push(o);
    });
  } else {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.6, 2.7),
      new THREE.MeshStandardMaterial({ color: racer.color }));
    box.position.y = 0.55; box.castShadow = true;
    grp.add(box);
    grp.userData.wheels = [];
  }
  // blob shadow + number flag + shield bubble + star glow
  const blob = new THREE.Mesh(new THREE.CircleGeometry(1.55, 20),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.07;
  blob.renderOrder = 2;
  grp.add(blob);
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(2.05, 18, 14),
    new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
  bubble.position.y = 0.95;
  bubble.visible = false;
  bubble.name = 'bubble';
  grp.add(bubble);
  const star = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xffd23e, transparent: true, opacity: 0.9, depthWrite: false }));
  star.scale.set(5.4, 5.4, 1);
  star.position.y = 1.1;
  star.visible = false;
  star.name = 'starglow';
  grp.add(star);
  return grp;
}
function kartPerf(kartIdx) {
  const st = KARTS[kartIdx].stats;
  return {
    top: 39.5 + st.SPD * 1.15,
    accel: 10.5 + st.ACC * 2.3,
    handling: 8.5 + st.HND * 1.7,
    driftRate: 0.5 + st.DRF * 0.17,
    turboDur: 0.65 + st.DRF * 0.24,
    offroadCap: 13 + st.OFF * 1.9,
  };
}

// ---------------------------------------------------------------- particles
function initParticles() {
  const N = 420;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.42, map: GLOW, vertexColors: true, transparent: true,
    opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  S.particles = { points, pos, col, vel: new Float32Array(N * 3), life: new Float32Array(N), head: 0, N };
}
function spawnP(p, v, color, life) {
  const P = S.particles;
  if (!P) return;
  const i = P.head; P.head = (P.head + 1) % P.N;
  P.pos.set([p.x, p.y, p.z], i * 3);
  P.vel.set([v.x, v.y, v.z], i * 3);
  const c = new THREE.Color(color);
  P.col.set([c.r, c.g, c.b], i * 3);
  P.life[i] = life;
}
function burst(p, color, n, speed, up) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    spawnP(p, new THREE.Vector3(Math.cos(a) * speed * Math.random(), (up || 3) * Math.random(), Math.sin(a) * speed * Math.random()),
      color, 0.5 + Math.random() * 0.7);
  }
}
function updateParticles(dt) {
  const P = S.particles;
  if (!P) return;
  for (let i = 0; i < P.N; i++) {
    if (P.life[i] <= 0) { P.pos[i * 3 + 1] = -100; continue; }
    P.life[i] -= dt;
    P.vel[i * 3 + 1] -= 5.5 * dt;
    P.pos[i * 3] += P.vel[i * 3] * dt;
    P.pos[i * 3 + 1] += P.vel[i * 3 + 1] * dt;
    P.pos[i * 3 + 2] += P.vel[i * 3 + 2] * dt;
  }
  P.points.geometry.attributes.position.needsUpdate = true;
  P.points.geometry.attributes.color.needsUpdate = true;
}

// ---------------------------------------------------------------- racers
function setupGrid() {
  for (const r of S.racers) if (r.mesh) scene.remove(r.mesh);
  S.racers = [];
  for (const p of S.peels) scene.remove(p.mesh);
  S.peels = [];
  const order = RACERS.map((_, i) => i).filter((i) => i !== S.racer);
  // shuffle AI deterministically per route
  seed = 555 + S.route * 97 + S.diff * 13;
  order.sort(() => rnd() - 0.5);
  const gridOrder = [...order.slice(0, 4), S.racer, ...order.slice(4)]; // player P5
  gridOrder.forEach((racerIdx, gridPos) => {
    const isPlayer = racerIdx === S.racer;
    const kartIdx = isPlayer ? S.kart : (gridPos + S.route) % 4;
    const row = (gridPos / 2) | 0, col = gridPos % 2;
    const r = {
      racerIdx, kartIdx, isPlayer,
      name: RACERS[racerIdx].name, kartName: KARTS[kartIdx].name,
      s: -6 - row * 8.6, lat: col === 0 ? -3.4 : 3.4, latVel: 0,
      speed: 0, lap: 1, cp: 0, prevS: 0, progress: 0, position: gridPos + 1,
      coins: 0, item: null, roulette: 0, boostT: 0, shieldT: 0, starT: 0, spinT: 0,
      driftCharge: 0, drifting: false, driftDir: 0, steerVis: 0, wheelSpin: 0,
      aiLat: rr(-2, 2), aiItemT: rr(4, 12), finishTime: null, lapStart: 0,
      bestLap: null, offroad: false, perf: kartPerf(kartIdx),
      mesh: makeKartMesh(kartIdx, racerIdx),
    };
    r.prevS = wrapS(r.s, track.len);
    r.progress = r.s + 6; // front row (s=-6) starts at progress 0
    scene.add(r.mesh);
    S.racers.push(r);
    if (isPlayer) S.player = r;
  });
  placeRacers(0);
  updatePositions();
  if (S.mode === 'lobby') snapLobbyCam();
}
function placeRacers(dt) {
  if (S.finished) return; // podium placement owns the top-3 meshes
  for (const r of S.racers) {
    const fr = frameAt(r.s);
    const p = fr.pos.clone().addScaledVector(fr.nor, r.lat);
    r.mesh.position.set(p.x, fr.pos.y + 0.02, p.z);
    const yaw = Math.atan2(fr.tan.x, fr.tan.z);
    const driftYaw = r.drifting ? r.driftDir * 0.42 : 0;
    const spinYaw = r.spinT > 0 ? (1.25 - r.spinT) * Math.PI * 2 : 0;
    r.mesh.rotation.set(0, yaw + driftYaw + r.steerVis * 0.14 + spinYaw, clamp(-r.latVel * 0.012, -0.14, 0.14));
    r.wheelSpin += r.speed * dt * 2.1;
    for (const w of r.mesh.userData.wheels || []) w.rotation.x = r.wheelSpin;
    const bubble = r.mesh.getObjectByName('bubble');
    if (bubble) bubble.visible = r.shieldT > 0;
    const star = r.mesh.getObjectByName('starglow');
    if (star) { star.visible = r.starT > 0; if (star.visible) star.material.rotation += dt * 3; }
    r.worldPos = r.mesh.position;
    r.heading = fr.tan;
  }
}
function updatePositions() {
  const sorted = [...S.racers].sort((a, b) => b.progress - a.progress);
  sorted.forEach((r, i) => { r.position = i + 1; });
  return sorted;
}

// ---------------------------------------------------------------- items
function drawItem(position) {
  // position-weighted: leaders get defence, trailers get speed
  const w = position <= 2 ? [0.16, 0.34, 0.42, 0.08]
    : position <= 5 ? [0.38, 0.24, 0.26, 0.12]
    : [0.46, 0.12, 0.10, 0.32];
  let x = Math.random();
  const keys = ['BOOST', 'SHIELD', 'PEEL', 'STAR'];
  for (let i = 0; i < 4; i++) { if (x < w[i]) return keys[i]; x -= w[i]; }
  return 'BOOST';
}
function dropPeel(r) {
  const mesh = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xf7d117, roughness: 0.6 }));
  body.scale.y = 0.75; body.position.y = 0.42;
  mesh.add(body);
  for (let i = 0; i < 4; i++) {
    const peel = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.85, 6),
      new THREE.MeshStandardMaterial({ color: 0xffe95e, roughness: 0.6 }));
    const a = i / 4 * Math.PI * 2;
    peel.position.set(Math.cos(a) * 0.4, 0.55, Math.sin(a) * 0.4);
    peel.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
    mesh.add(peel);
  }
  const s = r.s - 3.2;
  mesh.position.copy(posAt(s, r.lat, 0.05));
  scene.add(mesh);
  S.peels.push({ s: wrapS(s, track.len), lat: r.lat, mesh, owner: r, armT: 1.2 });
}
function useItem(r) {
  if (!r.item || r.spinT > 0) return;
  const item = r.item;
  r.item = null;
  if (item === 'BOOST') {
    r.boostT = Math.max(r.boostT, 1.7);
    if (r.isPlayer) { AU.sfx('boost'); AU.ogg('whoosh', 0.5); say('boost'); }
  } else if (item === 'SHIELD') {
    r.shieldT = 9;
    if (r.isPlayer) { AU.sfx('shield'); say('shield', true); }
  } else if (item === 'PEEL') {
    dropPeel(r);
    if (r.isPlayer) AU.sfx('peel');
  } else if (item === 'STAR') {
    r.starT = 6.5;
    r.boostT = Math.max(r.boostT, 2.2);
    if (r.isPlayer) { AU.sfx('star'); say('star', true); }
  }
  if (r.isPlayer) refreshItemHud();
}
function hitPeel(r) {
  if (r.starT > 0) return false;
  if (r.shieldT > 0) {
    r.shieldT = 0;
    if (r.isPlayer) { AU.sfx('shield'); say('shield', true); toast('SHIELD BLOCK!'); }
    return true;
  }
  r.spinT = 1.25;
  r.speed *= 0.25;
  r.coins = Math.max(0, r.coins - 2);
  burst(r.worldPos.clone().add(new THREE.Vector3(0, 1, 0)), 0xf7d117, 16, 4, 4);
  if (r.isPlayer) { AU.sfx('spin'); say('peel', true); toast('PEEL SPIN-OUT!'); S.shake = 0.5; }
  return true;
}

// ---------------------------------------------------------------- commentary / toast
function say(key, force) {
  const text = AU.commentary(key, force);
  if (!text) return;
  const b = $('banner');
  b.querySelector('.txt').textContent = text;
  b.style.opacity = 1;
  S.bannerT = 2.6;
}
function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.style.opacity = 1;
  S.toastT = 1.5;
}

// ---------------------------------------------------------------- race sim
function stepRacerCommon(r, dt) {
  const half = track.route.roadHalf;
  r.offroad = Math.abs(r.lat) > half;
  r.boostT = Math.max(0, r.boostT - dt);
  r.shieldT = Math.max(0, r.shieldT - dt);
  r.starT = Math.max(0, r.starT - dt);
  r.spinT = Math.max(0, r.spinT - dt);
  if (r.roulette > 0) {
    r.roulette -= dt;
    if (r.isPlayer && Math.random() < 0.5) AU.sfx('roulette');
    if (r.roulette <= 0) {
      r.item = drawItem(r.position);
      if (r.isPlayer) { AU.sfx('item'); refreshItemHud(); }
    } else if (r.isPlayer) refreshItemHud();
  }
  // advance along spline, lap + checkpoint sectors
  const prev = wrapS(r.s, track.len);
  r.s += r.speed * dt;
  const cur = wrapS(r.s, track.len);
  const frac = cur / track.len;
  if (frac > 0.32 && frac < 0.5) r.cp = Math.max(r.cp, 1);
  if (frac > 0.64 && frac < 0.82) r.cp = Math.max(r.cp, 2);
  if (prev > track.len * 0.85 && cur < track.len * 0.15 && r.speed > 0) {
    if (r.cp >= 2) {
      r.lap++;
      r.cp = 0;
      const lapTime = S.raceTime - r.lapStart;
      if (r.lap > 1 && lapTime > 20 && (r.bestLap == null || lapTime < r.bestLap)) r.bestLap = lapTime;
      r.lapStart = S.raceTime;
      if (r.isPlayer && !S.finished) {
        AU.sfx('lap');
        if (r.lap === 2) { toast('LAP 2'); say('lap2', true); }
        if (r.lap === 3) { toast('FINAL LAP!'); say('finallap', true); }
        if (r.lap > 3) finishRace();
      }
      if (r.lap > 3 && r.finishTime == null) r.finishTime = S.raceTime;
    }
  }
  // r.s already accumulates across laps (it is never wrapped), so progress
  // is simply total distance from the front-row grid slot. Adding
  // (lap-1)*len on top double-counted every lap: progress jumped a whole
  // track length at each line crossing, saturating the rubber-band gap and
  // inflating podium gaps until every racer had crossed.
  r.progress = r.s + 6;
  r.lat = clamp(r.lat, -(half + 3.6), half + 3.6);
}
function topSpeedOf(r) {
  let top = r.perf.top + r.coins * 0.16;
  if (r.boostT > 0) top += 9.5;
  if (r.starT > 0) top += 4;
  if (r.offroad && r.boostT <= 0) top = Math.min(top, r.perf.offroadCap);
  return top;
}
function stepPlayer(dt) {
  const r = S.player, inp = S.input;
  const steer = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
  const top = topSpeedOf(r);
  if (r.spinT > 0) {
    r.speed = Math.max(0, r.speed - 26 * dt);
  } else if (inp.gas) {
    const rate = r.perf.accel * (1 - clamp(r.speed / (top + 6), 0, 1) * 0.72);
    r.speed += rate * dt;
  } else if (inp.brake) {
    r.speed -= (r.speed > 1 ? 30 : 9) * dt;
    r.speed = Math.max(r.speed, -9);
  } else {
    r.speed -= (4.5 + Math.abs(r.speed) * 0.05) * dt;
    if (r.speed < 0) r.speed = Math.min(0, r.speed + 12 * dt);
  }
  if (r.speed > top) r.speed = Math.max(top, r.speed - 14 * dt);
  // steering: lateral velocity toward steer direction, drift widens it
  const wantDrift = inp.drift && steer !== 0 && r.speed > 17 && r.spinT <= 0;
  if (wantDrift && !r.drifting) { r.drifting = true; r.driftDir = steer; r.driftCharge = 0; AU.sfx('drift'); }
  if (r.drifting) {
    if (!inp.drift || r.speed < 12) {
      const tier = r.driftCharge >= 1.55 ? 2 : r.driftCharge >= 0.75 ? 1 : 0;
      if (tier > 0) {
        r.boostT = Math.max(r.boostT, r.perf.turboDur * (tier === 2 ? 1.55 : 1));
        AU.sfx('turbo');
        toast(tier === 2 ? 'SUPER MINI-TURBO!' : 'MINI-TURBO!');
        if (tier === 2) say('drift');
        burst(r.worldPos.clone().add(new THREE.Vector3(0, 0.6, 0)), tier === 2 ? 0xff8a1e : 0x38bdf8, 22, 5, 3);
      }
      r.drifting = false; r.driftCharge = 0;
    } else {
      r.driftCharge += r.perf.driftRate * dt * 1.65;
      const col = r.driftCharge >= 1.55 ? 0xff8a1e : r.driftCharge >= 0.75 ? 0x38bdf8 : 0xffffff;
      if (Math.random() < 0.85) {
        const back = r.worldPos.clone().addScaledVector(r.heading, -1.6).add(new THREE.Vector3(0, 0.35, 0));
        spawnP(back, new THREE.Vector3(rr(-2, 2), rr(1, 3), rr(-2, 2)), col, 0.45);
      }
    }
  }
  const latTarget = steer * r.perf.handling * (r.drifting ? 1.45 : 1) * clamp(Math.abs(r.speed) / 26, 0.25, 1);
  const latRate = r.drifting ? 5.2 : 7.5;
  r.latVel += (latTarget - r.latVel) * (1 - Math.exp(-latRate * dt));
  if (r.spinT > 0) r.latVel *= Math.exp(-3 * dt);
  r.lat += r.latVel * dt;
  r.steerVis += (steer - r.steerVis) * (1 - Math.exp(-9 * dt));
  if (r.offroad && r.speed > 16 && Math.random() < 0.4) {
    spawnP(r.worldPos.clone().add(new THREE.Vector3(0, 0.3, 0)),
      new THREE.Vector3(rr(-2, 2), rr(2, 4), rr(-2, 2)), 0xcbb27a, 0.6);
  }
  if (r.boostT > 0 && Math.random() < 0.9) {
    const back = r.worldPos.clone().addScaledVector(r.heading, -1.9).add(new THREE.Vector3(0, 0.55, 0));
    spawnP(back, r.heading.clone().multiplyScalar(-9).add(new THREE.Vector3(0, 1.2, 0)),
      Math.random() < 0.5 ? 0xff8a1e : 0x38bdf8, 0.4);
  }
  stepRacerCommon(r, dt);
}
function stepAI(r, dt) {
  const half = track.route.roadHalf;
  const diff = DIFFS[S.diff];
  const gap = S.player.progress - r.progress;
  const rubber = clamp(gap * 0.0045, -1.15, 2.3);
  let top = (diff.aiTop + (KARTS[r.kartIdx].stats.SPD - 3) * 0.75) * RACERS[r.racerIdx].skill + rubber;
  // corner braking from curvature ahead
  const ahead = frameAt(r.s + 26 + r.speed * 0.55);
  top = Math.min(top, 46 - Math.abs(ahead.curv) * 150 - (5 - KARTS[r.kartIdx].stats.HND) * 0.7);
  if (r.boostT > 0) top += 9;
  if (r.starT > 0) top += 4;
  if (r.offroad) top = Math.min(top, r.perf.offroadCap + 2);
  if (r.spinT > 0) r.speed = Math.max(0, r.speed - 26 * dt);
  else if (r.speed < top) r.speed += r.perf.accel * 0.92 * (1 - clamp(r.speed / (top + 6), 0, 1) * 0.7) * dt;
  else r.speed = Math.max(top, r.speed - 16 * dt);
  // racing line + peel avoidance + overtake swing
  let latTarget = clamp(-ahead.curv * 165, -(half - 2.1), half - 2.1) + r.aiLat * 0.55;
  for (const p of S.peels) {
    let ds = wrapS(p.s - wrapS(r.s, track.len), track.len);
    if (ds > 0 && ds < 17 && Math.abs(p.lat - r.lat) < 2.4) latTarget = p.lat + (r.lat >= p.lat ? 3.4 : -3.4);
  }
  for (const o of S.racers) {
    if (o === r) continue;
    const ds = o.progress - r.progress;
    if (ds > 1 && ds < 9 && Math.abs(o.lat - r.lat) < 2.1) latTarget = o.lat + (r.lat >= o.lat ? 3.2 : -3.2);
  }
  latTarget = clamp(latTarget, -(half - 1.2), half - 1.2);
  const latSpeed = r.perf.handling * 0.82;
  r.latVel = clamp((latTarget - r.lat) * 1.5, -latSpeed, latSpeed);
  r.lat += r.latVel * dt;
  r.steerVis = clamp(r.latVel / 12, -1, 1);
  r.drifting = Math.abs(ahead.curv) > 0.075 && r.speed > 30 && S.diff > 0;
  if (r.drifting) {
    r.driftDir = ahead.curv > 0 ? -1 : 1;
    if (Math.random() < 0.3) {
      const back = r.worldPos.clone().addScaledVector(r.heading, -1.6).add(new THREE.Vector3(0, 0.35, 0));
      spawnP(back, new THREE.Vector3(rr(-1.5, 1.5), rr(1, 2.4), rr(-1.5, 1.5)), 0x38bdf8, 0.4);
    }
    if (Math.random() < dt * 0.22) r.boostT = Math.max(r.boostT, r.perf.turboDur);
  }
  // items: pick up on rows, use with simple brains
  r.aiItemT -= dt;
  if (!r.item && r.roulette <= 0) {
    for (const m of itemMeshes) {
      if (!m.userData.active) continue;
      const ds = Math.abs(wrapS(m.userData.s - wrapS(r.s, track.len) + track.len / 2, track.len) - track.len / 2);
      if (ds < 2.4 && Math.abs(m.userData.lat - r.lat) < 2.2) { takeItemBox(r, m); break; }
    }
  }
  if (r.item && r.aiItemT <= 0) {
    const playerBehind = S.player.progress < r.progress && r.progress - S.player.progress < 26;
    if (r.item === 'PEEL' && !playerBehind) r.aiItemT = 1.2;
    else { useItem(r); r.aiItemT = rr(5, 13); }
  }
  stepRacerCommon(r, dt);
}
function takeItemBox(r, m) {
  m.userData.active = false;
  m.userData.respawn = 6;
  m.visible = false;
  if (m.userData.glow) m.userData.glow.visible = false;
  if (!r.item && r.roulette <= 0) {
    r.roulette = 0.75;
    if (r.isPlayer) AU.ogg('pop', 0.55);
  }
}
function stepPickups(dt) {
  const p = S.player;
  const ps = wrapS(p.s, track.len);
  for (const m of itemMeshes) {
    if (!m.userData.active) {
      m.userData.respawn -= dt;
      if (m.userData.respawn <= 0) {
        m.userData.active = true; m.visible = true;
        if (m.userData.glow) m.userData.glow.visible = true;
      }
      continue;
    }
    m.rotation.y += dt * 2.4;
    m.rotation.x += dt * 1.1;
    m.position.y = m.userData.baseY + Math.sin(S.time * 3 + m.userData.s) * 0.16;
    const ds = Math.abs(wrapS(m.userData.s - ps + track.len / 2, track.len) - track.len / 2);
    if (ds < 2.5 && Math.abs(m.userData.lat - p.lat) < 2.3 && p.speed > 2) takeItemBox(p, m);
  }
  for (const m of coinMeshes) {
    if (!m.userData.active) continue;
    m.rotation.y += dt * 3.2;
    const ds = Math.abs(wrapS(m.userData.s - ps + track.len / 2, track.len) - track.len / 2);
    if (ds < 2.3 && Math.abs(m.userData.lat - p.lat) < 2.1) {
      m.userData.active = false; m.visible = false;
      p.coins = Math.min(10, p.coins + 1);
      AU.sfx('coin');
      burst(m.position, 0xffd23e, 10, 3, 3.5);
      if (p.coins === 5 || p.coins === 10) say('coin');
    }
    // AI coin pickup keeps their top speed honest
    for (const r of S.racers) {
      if (r.isPlayer || !m.userData.active) continue;
      const d2 = Math.abs(wrapS(m.userData.s - wrapS(r.s, track.len) + track.len / 2, track.len) - track.len / 2);
      if (d2 < 2.2 && Math.abs(m.userData.lat - r.lat) < 2) {
        m.userData.active = false; m.visible = false;
        r.coins = Math.min(10, r.coins + 1);
      }
    }
  }
  for (const m of padMeshes) {
    const ds = Math.abs(wrapS(m.userData.s - ps + track.len / 2, track.len) - track.len / 2);
    if (ds < 3.4 && Math.abs(m.userData.lat - p.lat) < 2.6 && p.boostT < 0.55) {
      p.boostT = 0.95;
      AU.sfx('pad');
      toast('BOOST PAD!');
    }
    for (const r of S.racers) {
      if (r.isPlayer) continue;
      const d2 = Math.abs(wrapS(m.userData.s - wrapS(r.s, track.len) + track.len / 2, track.len) - track.len / 2);
      if (d2 < 3.2 && Math.abs(m.userData.lat - r.lat) < 2.4) r.boostT = Math.max(r.boostT, 0.9);
    }
  }
  for (let i = S.peels.length - 1; i >= 0; i--) {
    const peel = S.peels[i];
    peel.armT -= dt;
    if (peel.armT > 0) continue;
    for (const r of S.racers) {
      if (r.spinT > 0) continue;
      const ds = Math.abs(wrapS(peel.s - wrapS(r.s, track.len) + track.len / 2, track.len) - track.len / 2);
      if (ds < 2.1 && Math.abs(peel.lat - r.lat) < 1.9) {
        if (hitPeel(r)) {
          scene.remove(peel.mesh);
          S.peels.splice(i, 1);
          break;
        }
      }
    }
  }
}
function stepCollisions(dt) {
  for (let i = 0; i < S.racers.length; i++) for (let j = i + 1; j < S.racers.length; j++) {
    const a = S.racers[i], b = S.racers[j];
    const ds = a.progress - b.progress;
    const dl = a.lat - b.lat;
    if (Math.abs(ds) < 2.9 && Math.abs(dl) < 1.9) {
      const push = (1.9 - Math.abs(dl)) * 0.5 * Math.sign(dl || (i % 2 ? 1 : -1));
      a.lat += push * Math.min(1, dt * 7);
      b.lat -= push * Math.min(1, dt * 7);
      const behind = ds < 0 ? a : b, ahead = ds < 0 ? b : a;
      if (behind.starT > 0 && ahead.spinT <= 0) {
        ahead.spinT = 1.1; ahead.speed *= 0.35;
        burst(ahead.worldPos.clone().add(new THREE.Vector3(0, 1, 0)), 0xffd23e, 18, 5, 4);
        if (behind.isPlayer) { AU.sfx('bump'); toast('STAR HIT!'); }
        if (ahead.isPlayer) { AU.sfx('spin'); S.shake = 0.5; }
      } else if (Math.abs(behind.speed - ahead.speed) > 7) {
        behind.speed = Math.min(behind.speed, ahead.speed + 3.5);
        if (behind.isPlayer || ahead.isPlayer) {
          AU.sfx('bump');
          S.shake = Math.max(S.shake, 0.22);
          burst(behind.worldPos.clone().add(new THREE.Vector3(0, 0.8, 0)), 0xffffff, 8, 3, 2.5);
        }
      }
    }
  }
}

// ---------------------------------------------------------------- camera
let fovCur = 68;
function snapChaseCam() {
  const p = S.player;
  if (!p) return;
  const fr = frameAt(p.s);
  const back = p.boostT > 0 ? 11.4 : 9.8;
  S.camPos.copy(p.worldPos).addScaledVector(fr.tan, -back).add(new THREE.Vector3(0, 4.4, 0));
  S.camLook.copy(p.worldPos).addScaledVector(fr.tan, 11);
  camera.position.copy(S.camPos);
  camera.lookAt(S.camLook);
}

function snapLobbyCam() {
  const p = S.player;
  if (!p) return;
  const fr = frameAt(p.s - 4);
  S.camPos.copy(p.worldPos).addScaledVector(fr.tan, -11.5)
    .addScaledVector(fr.nor, 1.8).add(new THREE.Vector3(0, 4.3, 0));
  S.camLook.copy(p.worldPos).addScaledVector(fr.tan, 3.5)
    .addScaledVector(fr.nor, -2.6).add(new THREE.Vector3(0, 1.1, 0));
  camera.position.copy(S.camPos);
  camera.lookAt(S.camLook);
}

function updateCamera(dt) {
  const t = S.time;
  if (S.mode === 'logo') {
    const a = t * 0.07;
    camera.position.set(Math.cos(a) * 175, 62 + Math.sin(t * 0.23) * 9, Math.sin(a) * 175);
    camera.lookAt(0, 4, 0);
    camera.fov = 58; camera.updateProjectionMatrix();
    return;
  }
  if (S.mode === 'lobby' || S.mode === 'loading') {
    const p = S.player;
    if (p) {
      const fr = frameAt(p.s - 4);
      const sway = Math.sin(t * 0.35) * 2.4;
      const target = p.worldPos.clone().addScaledVector(fr.tan, -11.5)
        .addScaledVector(fr.nor, 1.8 + sway).add(new THREE.Vector3(0, 4.3, 0));
      S.camPos.lerp(target, 1 - Math.exp(-3.2 * dt));
      const lookT = p.worldPos.clone().addScaledVector(fr.tan, 3.5)
        .addScaledVector(fr.nor, -2.6).add(new THREE.Vector3(0, 1.1, 0));
      S.camLook.lerp(lookT, 1 - Math.exp(-4 * dt));
      camera.position.copy(S.camPos);
      camera.lookAt(S.camLook);
    }
    camera.fov = 60; camera.updateProjectionMatrix();
    return;
  }
  if (S.mode === 'finish') {
    const c = track.podiumCenter || new THREE.Vector3();
    const a = t * 0.32;
    camera.position.set(c.x + Math.cos(a) * 17, c.y + 6.4, c.z + Math.sin(a) * 17);
    camera.lookAt(c.x, c.y + 2.2, c.z);
    camera.fov = 56; camera.updateProjectionMatrix();
    return;
  }
  // countdown / race / pause: chase cam, frame-rate independent smoothing
  const p = S.player;
  if (!p) return;
  const fr = frameAt(p.s);
  const back = p.boostT > 0 ? 11.6 : 9.8;
  const desired = p.worldPos.clone().addScaledVector(fr.tan, -back)
    .addScaledVector(fr.nor, p.lat * 0.12).add(new THREE.Vector3(0, 4.35, 0));
  const k = 1 - Math.exp(-5.2 * dt);
  S.camPos.lerp(desired, k);
  const lookTarget = p.worldPos.clone().addScaledVector(fr.tan, 11.5)
    .addScaledVector(fr.nor, p.latVel * 0.16).add(new THREE.Vector3(0, 1.35, 0));
  S.camLook.lerp(lookTarget, 1 - Math.exp(-7 * dt));
  camera.position.copy(S.camPos);
  if (S.shake > 0) {
    camera.position.x += rr(-1, 1) * S.shake * 0.35;
    camera.position.y += rr(-1, 1) * S.shake * 0.28;
    S.shake = Math.max(0, S.shake - dt * 1.7);
  }
  camera.lookAt(S.camLook);
  const fovTarget = p.boostT > 0 ? 76 : 68 + clamp(p.speed / 60, 0, 1) * 4;
  fovCur += (fovTarget - fovCur) * (1 - Math.exp(-2.4 * dt));
  camera.fov = fovCur;
  camera.updateProjectionMatrix();
  if (sunLight) {
    sunLight.position.copy(p.worldPos).add(new THREE.Vector3(55, 85, 30));
    sunLight.target.position.copy(p.worldPos);
  }
}

// ---------------------------------------------------------------- HUD
function refreshItemHud() {
  const p = S.player;
  const icon = $('itemicon'), name = $('itemname');
  if (!p) return;
  if (p.roulette > 0) {
    const keys = Object.keys(ITEMS);
    const k = keys[(Math.random() * keys.length) | 0];
    icon.textContent = ITEMS[k].icon;
    name.textContent = '···';
  } else if (p.item) {
    icon.textContent = ITEMS[p.item].icon;
    name.textContent = ITEMS[p.item].label;
  } else {
    icon.textContent = '?';
    name.textContent = 'ITEM';
  }
}
let hudAcc = 0, lastPos = 5;
function updateHud(dt) {
  hudAcc += dt;
  const p = S.player;
  if (!p) return;
  if (S.bannerT > 0) { S.bannerT -= dt; if (S.bannerT <= 0) $('banner').style.opacity = 0; }
  if (S.toastT > 0) { S.toastT -= dt; if (S.toastT <= 0) $('toast').style.opacity = 0; }
  $('speedlines').style.opacity = p.boostT > 0 ? 0.75 : clamp((p.speed - 44) / 30, 0, 0.4);
  const driftPct = p.drifting ? clamp(p.driftCharge / 1.55, 0, 1) : 0;
  $('driftfill').style.width = (driftPct * 100) + '%';
  $('driftfill').style.background = p.driftCharge >= 1.55 ? '#ff8a1e' : p.driftCharge >= 0.75 ? '#38bdf8' : '#e2e8f0';
  if (hudAcc < 0.08) return;
  hudAcc = 0;
  $('posbox').innerHTML = p.position + '<small>POSITION / 8</small>';
  const best = bestLapFor(S.route);
  $('lapbox').innerHTML = 'LAP ' + clamp(p.lap, 1, 3) + '/3<small>BEST ' + fmtTime(best) + '</small>';
  $('timebox').innerHTML = fmtTime(S.raceTime) + '<small>RACE TIME</small>';
  $('speedbox').innerHTML = Math.round(Math.abs(p.speed) * 2.35) + '<small> km/h</small>';
  $('coinbox').textContent = '● ' + p.coins + ' / 10';
  $('ticker').textContent = p.position === 1 ? '★ LEADER ★' : p.position <= 3 ? 'PODIUM ZONE' : 'P' + p.position + ' CHASE';
  if (p.position < lastPos && S.mode === 'race' && S.raceTime > 4) {
    if (p.position === 1) say('p1', true); else say('overtake');
  } else if (p.position > lastPos && S.mode === 'race' && S.raceTime > 4) say('lostpos');
  lastPos = p.position;
  drawMinimap();
}
function drawMinimap() {
  const c = $('minimap'), g = c.getContext('2d');
  const W = c.width, H = c.height;
  g.clearRect(0, 0, W, H);
  if (!track) return;
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const fr of track.frames) {
    minX = Math.min(minX, fr.pos.x); maxX = Math.max(maxX, fr.pos.x);
    minZ = Math.min(minZ, fr.pos.z); maxZ = Math.max(maxZ, fr.pos.z);
  }
  const sc = Math.min(W / (maxX - minX), H / (maxZ - minZ)) * 0.88;
  const px = (x) => W / 2 + (x - (minX + maxX) / 2) * sc;
  const pz = (z) => H / 2 + (z - (minZ + maxZ) / 2) * sc;
  g.beginPath();
  track.frames.forEach((fr, i) => {
    if (i % 6) return;
    if (i === 0) g.moveTo(px(fr.pos.x), pz(fr.pos.z));
    else g.lineTo(px(fr.pos.x), pz(fr.pos.z));
  });
  g.closePath();
  g.strokeStyle = 'rgba(255,255,255,.9)';
  g.lineWidth = 7; g.lineJoin = 'round';
  g.stroke();
  g.strokeStyle = 'rgba(20,40,60,.9)';
  g.lineWidth = 3.4;
  g.stroke();
  for (const r of S.racers) {
    g.beginPath();
    g.arc(px(r.worldPos.x), pz(r.worldPos.z), r.isPlayer ? 8 : 5.5, 0, 7);
    g.fillStyle = '#' + new THREE.Color(RACERS[r.racerIdx].color).getHexString();
    g.fill();
    g.strokeStyle = r.isPlayer ? '#ffd23e' : '#fff';
    g.lineWidth = r.isPlayer ? 3.4 : 1.8;
    g.stroke();
  }
}
function bestLapFor(routeIdx) {
  const v = parseFloat(localStorage.getItem('tagp-bestlap-' + routeIdx));
  return isFinite(v) ? v : null;
}

// ---------------------------------------------------------------- lobby UI
function buildLobby() {
  const racersEl = $('racers');
  racersEl.innerHTML = '';
  RACERS.forEach((r, i) => {
    const b = document.createElement('button');
    b.className = 'chip' + (i === S.racer ? ' on' : '');
    b.innerHTML = '<span class="dot" style="background:#' + new THREE.Color(r.color).getHexString() + '"></span>' +
      r.name + '<small>' + r.blurb + '</small>';
    b.onclick = () => { AU.audioInit(); AU.sfx('click'); S.racer = i; localStorage.setItem('tagp-racer', i); buildLobby(); setupGrid(); snapLobbyCam(); };
    racersEl.appendChild(b);
  });
  const kartsEl = $('karts');
  kartsEl.innerHTML = '';
  KARTS.forEach((k, i) => {
    const b = document.createElement('button');
    b.className = 'chip' + (i === S.kart ? ' on' : '');
    b.innerHTML = k.name + '<small>SPD ' + k.stats.SPD + ' · HND ' + k.stats.HND + ' · OFF ' + k.stats.OFF + '</small>';
    b.onclick = () => { AU.audioInit(); AU.sfx('click'); S.kart = i; localStorage.setItem('tagp-kart', i); buildLobby(); setupGrid(); snapLobbyCam(); };
    kartsEl.appendChild(b);
  });
  const kart = KARTS[S.kart];
  $('stats').innerHTML = '<div class="nm">' + RACERS[S.racer].name + ' · ' + kart.name + '</div>' +
    '<div class="ds">' + kart.desc + '</div>' +
    Object.entries(kart.stats).map(([k, v]) =>
      '<div class="stat"><b>' + k + '</b><div class="bar"><i style="width:' + v * 20 + '%"></i></div><span>' + v + '/5</span></div>').join('');
  const routesEl = $('routes');
  routesEl.innerHTML = '';
  ROUTES.forEach((r, i) => {
    const b = document.createElement('button');
    b.className = 'chip routechip' + (i === S.route ? ' on' : '');
    b.innerHTML = r.name + '<small>' + r.tag + '</small>';
    b.onclick = () => {
      AU.audioInit(); AU.sfx('click');
      if (S.route !== i) { S.route = i; buildWorld(i); setupGrid(); AU.setMood(ROUTES[i].mood, false); }
      buildLobby();
    };
    routesEl.appendChild(b);
  });
  $('lobbyroute').textContent = ROUTES[S.route].name;
  const best = bestLapFor(S.route);
  $('bestlap').textContent = best ? 'Best lap on ' + ROUTES[S.route].name + ': ' + fmtTime(best) : 'No best lap yet on ' + ROUTES[S.route].name + ' — set one!';
  const diffsEl = $('diffs');
  diffsEl.innerHTML = '';
  DIFFS.forEach((d, i) => {
    const b = document.createElement('button');
    b.className = 'chip' + (i === S.diff ? ' on' : '');
    b.textContent = d.name;
    b.onclick = () => { AU.audioInit(); AU.sfx('click'); S.diff = i; buildLobby(); };
    diffsEl.appendChild(b);
  });
}

// ---------------------------------------------------------------- flow
function show(id) {
  for (const el of ['logo', 'loading', 'lobby', 'hud', 'pause', 'finish']) $(el).classList.add('hidden');
  if (id) $(id).classList.remove('hidden');
  document.body.classList.toggle('racing', id === 'hud');
}
async function boot() {
  show('logo');
  buildWorld(0);
  initParticles();
  setupGrid();
  buildLobby();
  const tip = TIPS[(Math.random() * TIPS.length) | 0];
  $('loadtip').textContent = tip;
  let loaded = 0;
  await loadKartTemplates((p) => { loaded = p; });
  setupGrid(); // rebuild grid with real Blender karts
  S.assetsReady = true;
  S.loadPct = 1;
}
function toLoadingThenLobby() {
  AU.audioInit();
  S.mode = 'loading';
  show('loading');
  let pct = 0;
  const iv = setInterval(() => {
    pct = Math.min(1, pct + 0.09 + Math.random() * 0.08);
    if (!S.assetsReady) pct = Math.min(pct, 0.82);
    $('loadfill').style.width = (pct * 100) + '%';
    $('loadtxt').textContent = 'LOADING ' + Math.round(pct * 100) + '%';
    if (pct >= 1) {
      clearInterval(iv);
      S.mode = 'lobby';
      show('lobby');
      buildLobby();
      snapLobbyCam();
      AU.setMood(ROUTES[S.route].mood, false);
    }
  }, 90);
}
function startRace() {
  document.body.classList.remove('finished');
  AU.audioInit();
  buildWorld(S.route);
  setupGrid();
  S.mode = 'countdown';
  S.countT = 3.6;
  S.countStep = 9;
  S.raceTime = 0;
  S.finished = false;
  S.gasPressedAt = -99;
  lastPos = 5;
  show('hud');
  $('count').classList.remove('hidden');
  $('count').textContent = '3';
  refreshItemHud();
  placeRacers(0);
  snapChaseCam(); // no camera sweep into countdown: snap behind grid
  setStartLights(0, false);
  AU.setMood(ROUTES[S.route].mood, true);
  say('track' + S.route, true);
}
function goRace() {
  S.mode = 'race';
  $('count').textContent = 'GO!';
  setStartLights(5, true);
  AU.sfx('go');
  AU.ogg('count', 0.4);
  const heldFor = S.time - S.gasPressedAt;
  const p = S.player;
  if (S.input.gas && heldFor < 0.42) {
    p.boostT = 1.35;
    p.speed = 16;
    toast('ROCKET START!');
    say('rocket', true);
    burst(p.worldPos.clone().add(new THREE.Vector3(0, 0.7, 0)), 0xff8a1e, 26, 6, 3);
  } else if (S.input.gas && heldFor > 1.25) {
    p.spinT = 1.0;
    toast('TOO EARLY!');
    say('early', true);
  } else {
    say(Math.random() < 0.5 ? 'go1' : 'go2', true);
  }
  setTimeout(() => { $('count').classList.add('hidden'); setStartLights(0, false); }, 750);
}
function finishRace() {
  if (S.finished) return;
  S.finished = true;
  S.mode = 'finish';
  const p = S.player;
  if (p.finishTime == null) p.finishTime = S.raceTime;
  if (p.bestLap != null) {
    const prev = bestLapFor(S.route);
    if (prev == null || p.bestLap < prev) localStorage.setItem('tagp-bestlap-' + S.route, p.bestLap);
  }
  const sorted = updatePositions();
  // podium: top 3 karts on blocks beside the start straight, clear of the
  // grandstand; panel sits right so the podium stays visible.
  const fr = frameAt(14);
  const center = fr.pos.clone().addScaledVector(fr.nor, ROUTES[S.route].roadHalf + 10);
  center.y = fr.pos.y;
  track.podiumCenter = center;
  const heights = [2.2, 1.45, 1.0];
  const offsets = [0, -4.6, 4.6];
  const blockCols = [0xf5c518, 0xc0c8d4, 0xcd7f32];
  sorted.slice(0, 3).forEach((r, i) => {
    const block = new THREE.Mesh(new THREE.BoxGeometry(3.6, heights[i], 3.6),
      new THREE.MeshStandardMaterial({ color: blockCols[i], roughness: 0.45, metalness: 0.35, emissive: blockCols[i], emissiveIntensity: 0.16 }));
    const bp = center.clone().addScaledVector(fr.tan, offsets[i]);
    block.position.set(bp.x, center.y + heights[i] / 2, bp.z);
    block.rotation.y = Math.atan2(fr.tan.x, fr.tan.z);
    worldGroup.add(block);
    r.mesh.position.set(bp.x, center.y + heights[i] + 0.02, bp.z);
    r.mesh.rotation.set(0, Math.atan2(fr.nor.x, fr.nor.z) + Math.PI, 0);
    r.speed = 0;
  });
  for (let i = 0; i < 90; i++) {
    setTimeout(() => burst(center.clone().add(new THREE.Vector3(rr(-7, 7), rr(5, 10), rr(-7, 7))),
      [0xffd23e, 0x38bdf8, 0xec4899, 0x22c55e][i % 4], 12, 5, 2), i * 55);
  }
  $('finishtitle').textContent = p.position === 1 ? 'YOU WIN!' : p.position <= 3 ? 'PODIUM P' + p.position + '!' : 'FINISH P' + p.position;
  $('finishsub').textContent = ROUTES[S.route].name + ' · ' + DIFFS[S.diff].name + ' · best lap ' + fmtTime(p.bestLap);
  // One comparable column: the winner's total time, then every other racer's
  // gap to the winner. Each racer gets a finish time — real if they have
  // crossed the line, otherwise projected from their remaining distance at
  // that kart's own cruising pace (top speed less a cornering allowance),
  // not one fixed speed for all — and gaps are differences of those times.
  const winner = sorted[0];
  const finishProgress = 3 * track.len + 6; // progress is total distance s + 6
  const finishAt = (r) => {
    if (r.finishTime != null) return r.finishTime;
    const pace = clamp((r.perf ? r.perf.top : 42) * 0.88, 24, 46);
    return S.raceTime + Math.max(0, finishProgress - r.progress) / pace;
  };
  const winnerTime = finishAt(winner);
  let prevGap = 0; // projected gaps stay monotonic down the standings
  const gapOf = (r) => {
    if (r === winner) return fmtTime(winnerTime);
    prevGap = Math.max(prevGap, finishAt(r) - winnerTime);
    return '+' + prevGap.toFixed(1) + 's';
  };
  $('standings').innerHTML = sorted.map((r) =>
    '<div class="r' + (r.isPlayer ? ' me' : '') + '"><span class="p">P' + r.position + '</span>' +
    '<span class="dot" style="background:#' + new THREE.Color(RACERS[r.racerIdx].color).getHexString() + '"></span>' +
    '<span>' + r.name + (r.isPlayer ? ' (YOU)' : '') + '</span><span class="k">' + r.kartName + '</span>' +
    '<span class="t">' + gapOf(r) + '</span></div>').join('');
  show('finish');
  $('hud').classList.remove('hidden');
  document.body.classList.add('finished');
  AU.setMood(ROUTES[S.route].mood, false);
  AU.sfx('fanfare');
  AU.ogg('finish', 0.65);
  say(p.position === 1 ? 'win' : p.position <= 3 ? 'podium' : 'finish', true);
}
function toLobby() {
  document.body.classList.remove('finished');
  S.mode = 'lobby';
  buildWorld(S.route);
  setupGrid();
  show('lobby');
  buildLobby();
  snapLobbyCam();
  AU.setMood(ROUTES[S.route].mood, false);
  AU.engine(0, false);
}

// ---------------------------------------------------------------- input
const KEYMAP = {
  ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ShiftLeft: 'drift', ShiftRight: 'drift',
};
addEventListener('keydown', (e) => {
  if (KEYMAP[e.code]) {
    if (KEYMAP[e.code] === 'gas' && !S.input.gas) S.gasPressedAt = S.time;
    S.input[KEYMAP[e.code]] = true;
    e.preventDefault();
  }
  if (e.code === 'Space' || e.code === 'KeyX') {
    e.preventDefault();
    if (S.mode === 'race') useItem(S.player);
  }
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'KeyV') toggleVox();
  if (e.code === 'Enter' && S.mode === 'lobby') startRace();
});
addEventListener('keyup', (e) => { if (KEYMAP[e.code]) S.input[KEYMAP[e.code]] = false; });
function bindTouch(id, key) {
  const el = $(id);
  const on = (e) => {
    e.preventDefault();
    AU.audioInit();
    if (key === 'gas' && !S.input.gas) S.gasPressedAt = S.time;
    S.input[key] = true;
  };
  const off = (e) => { e.preventDefault(); S.input[key] = false; };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off);
  el.addEventListener('pointerleave', off);
}
bindTouch('tgas', 'gas'); bindTouch('tbrake', 'brake');
bindTouch('tleft', 'left'); bindTouch('tright', 'right');
bindTouch('tdrift', 'drift');
$('titem').addEventListener('pointerdown', (e) => { e.preventDefault(); if (S.mode === 'race') useItem(S.player); });
function togglePause() {
  if (S.mode === 'race' || S.mode === 'countdown') {
    S.modeBeforePause = S.mode;
    S.mode = 'pause';
    $('pause').classList.remove('hidden');
    AU.engine(0, false);
  } else if (S.mode === 'pause') {
    S.mode = S.modeBeforePause || 'race';
    $('pause').classList.add('hidden');
  }
}
function toggleMute() {
  AU.audioInit();
  const m = AU.setMuted(!AU.isMuted());
  $('btnmute').classList.toggle('off', m);
}
function toggleVox() {
  const v = AU.setVoiceOn(!AU.isVoiceOn());
  $('btnvox').classList.toggle('off', !v);
}
$('logo').addEventListener('pointerdown', () => { if (S.mode === 'logo') toLoadingThenLobby(); });
$('startbtn').onclick = () => { AU.sfx('click'); startRace(); };
$('btnpause').onclick = togglePause;
$('btnmute').onclick = toggleMute;
$('btnvox').onclick = toggleVox;
$('resumebtn').onclick = togglePause;
$('restartbtn').onclick = () => { $('pause').classList.add('hidden'); startRace(); };
$('quitbtn').onclick = () => { $('pause').classList.add('hidden'); toLobby(); };
$('againbtn').onclick = () => startRace();
$('lobbybtn').onclick = () => toLobby();
$('fsbtn').onclick = () => {
  AU.audioInit();
  const el = document.documentElement;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else if (el.requestFullscreen) {
    el.requestFullscreen().then(() => {
      if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
    }).catch(() => {});
  }
};

// ---------------------------------------------------------------- main loop
let lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  step(dt, true);
}
function step(dt, real, render) {
  S.time += dt;
  // auto-lite: drop pixel ratio / shadows if the device struggles
  if (real && dt > 0) {
    S.fpsAcc += dt; S.fpsN++;
    if (S.fpsN >= 90) {
      const avg = S.fpsAcc / S.fpsN;
      S.fpsAcc = 0; S.fpsN = 0;
      if (avg > 0.034 && S.lite === 0) {
        S.lite = 1;
        renderer.setPixelRatio(1);
        renderer.shadowMap.enabled = false;
        if (sunLight) sunLight.castShadow = false;
        scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
      } else if (avg > 0.05 && S.lite === 1) {
        S.lite = 2;
        renderer.setPixelRatio(0.8);
      }
    }
  }
  if (S.mode === 'countdown') {
    S.countT -= dt;
    const stepN = Math.ceil(S.countT - 0.6);
    if (stepN !== S.countStep && stepN >= 1 && stepN <= 3) {
      S.countStep = stepN;
      $('count').textContent = stepN;
      setStartLights(4 - stepN, false);
      AU.sfx('beep');
    }
    // grid held still: steer decays to zero, no yaw oscillation (no jitter)
    for (const r of S.racers) {
      r.steerVis *= Math.exp(-8 * dt);
      r.latVel = 0;
      r.speed = 0;
    }
    placeRacers(dt);
    updateHud(dt);
    if (S.countT <= 0.6) goRace();
  } else if (S.mode === 'race') {
    S.raceTime += dt;
    stepPlayer(dt);
    for (const r of S.racers) if (!r.isPlayer) stepAI(r, dt);
    stepCollisions(dt);
    stepPickups(dt);
    updatePositions();
    placeRacers(dt);
    updateHud(dt);
    AU.engine(clamp(Math.abs(S.player.speed) / 52, 0, 1) + (S.player.boostT > 0 ? 0.12 : 0), true);
  } else if (S.mode === 'lobby' || S.mode === 'logo' || S.mode === 'loading') {
    placeRacers(dt);
    AU.engine(0, false);
  } else if (S.mode === 'finish') {
    updateHud(dt);
    AU.engine(0, false);
  }
  updateParticles(dt);
  const ring = worldGroup && worldGroup.getObjectByName('neonring');
  if (ring) ring.rotation.z += dt * 0.25;
  updateCamera(dt);
  if (render !== false) renderer.render(scene, camera);
}

// QC / preview hooks (also handy for automated playtests)
window.__TAGP = {
  get state() {
    const p = S.player;
    return {
      mode: S.mode, route: S.route, kart: S.kart, racer: S.racer, diff: S.diff,
      trackLen: track ? Math.round(track.len) : 0,
      roadHalf: track ? track.route.roadHalf : 0,
      position: p ? p.position : 0, lap: p ? p.lap : 0,
      speed: p ? +p.speed.toFixed(1) : 0, lat: p ? +p.lat.toFixed(2) : 0,
      y: p ? +p.worldPos.y.toFixed(1) : 0, coins: p ? p.coins : 0,
      item: p ? p.item : null, boostT: p ? +p.boostT.toFixed(2) : 0,
      driftCharge: p ? +p.driftCharge.toFixed(2) : 0, drifting: p ? p.drifting : false,
      steerVis: p ? +p.steerVis.toFixed(3) : 0,
      raceTime: +S.raceTime.toFixed(1), lite: S.lite, assetsReady: !!S.assetsReady,
      drawCalls: renderer.info.render.calls, tris: renderer.info.render.triangles,
      standings: updatePositions().map((r) => r.name + '/' + r.kartName),
    };
  },
  start: () => startRace(),
  lobby: () => toLobby(),
  setRoute: (i) => { S.route = i; buildWorld(i); setupGrid(); buildLobby(); },
  setKart: (i) => { S.kart = i; buildLobby(); setupGrid(); },
  setRacer: (i) => { S.racer = i; buildLobby(); setupGrid(); },
  setDiff: (i) => { S.diff = i; buildLobby(); },
  giveItem: (item) => { S.player.item = item || 'BOOST'; S.player.roulette = 0; refreshItemHud(); },
  useItem: () => useItem(S.player),
  setInput: (patch) => {
    if (patch.gas && !S.input.gas) S.gasPressedAt = S.time;
    Object.assign(S.input, patch);
  },
  teleport: (frac, lap) => {
    const p = S.player;
    if (lap) { p.lap = lap; p.cp = 3; p.lapStart = S.raceTime - 55; }
    p.s = (p.lap - 1) * track.len + frac * track.len; // s accumulates across laps
    p.progress = p.s + 6;
    placeRacers(0);
    updatePositions();
  },
  finishNow: () => {
    const p = S.player;
    p.lap = 4; p.cp = 3;
    if (p.bestLap == null) p.bestLap = 58.4;
    updatePositions();
    finishRace();
  },
  step: (dt) => step(dt, false),
  stepFast: (n, dt) => { for (let i = 0; i < n; i++) step(dt || 1 / 30, false, i === n - 1); },
  say: (k) => say(k, true),
  lite: (pr) => { renderer.setPixelRatio(pr || 0.6); renderer.shadowMap.enabled = false;
    if (sunLight) sunLight.castShadow = false;
    scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); },
};
boot();
requestAnimationFrame(frame);
