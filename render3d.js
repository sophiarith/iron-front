/* Iron Front — 3D renderer (Three.js): terrain, models, effects, fog of war.
   World coordinates: sim x -> X, sim y -> Z, height -> Y (1 unit = 1 sim pixel). */
(function () {
'use strict';
const { TILE, MAP_W, MAP_H, MAP_N, GRASS, WATER, ROCK, SAND, HARV_CAP, BUILDINGS, UNITS, mulberry32 } = window.IF;
const THREE = window.THREE;
const WW = MAP_W * TILE, WH = MAP_H * TILE;
const FOV = 40, PITCH = 57 * Math.PI / 180, TANF = Math.tan(FOV * Math.PI / 360);
const LOW = matchMedia('(pointer: coarse)').matches;
const WATER_Y = -3, HR = 4, HN = MAP_W * HR + 1;
const TEAM = [0x2f6fd8, 0xc8362a], TEAM_DK = [0x1d3f7a, 0x6e1f18];
const C = { conc: 0x8d8f8a, concD: 0x62645f, steel: 0x7c838a, dark: 0x2a2d30, track: 0x1d1f21, glass: 0x1a2633, olive: 0x4f5a2e,
  skin: 0xc79a74, yellow: 0xd6a21e, black: 0x141414, sand: 0x9e8b60, white: 0xe6e6e0, wheel: 0x2c2e30, gold: 0xe0aa2a };
const BH = { hq: 34, power: 30, barracks: 18, refinery: 26, factory: 28, pillbox: 10, turret: 13, sam: 14, airfield: 22, navalyard: 26, silo: 10 };
const UH = { rifle: 15, rocket: 15, jeep: 11, tank: 13, heavy: 15, harvester: 15, mlauncher: 14, heli: 9, jet: 6, gunboat: 12, destroyer: 22 };
const MH = { rifle: 9.2, rocket: 12.7, jeep: 11.3, tank: 12.3, heavy: 14.5, harvester: 8, pillbox: 5, turret: 10.6, sam: 10, mlauncher: 12,
  heli: -2, jet: 0, gunboat: 7, destroyer: 12 };
const ALT = { heli: 54, jet: 80 };
const UNIT_VIS = 1.2; // units are drawn a bit larger than their collision size so they read well
for (const k in UH) UH[k] *= UNIT_VIS;
const THEMES = {
  temperate: { grassA: [.25, .37, .14], grassB: [.37, .46, .19], dry: [.45, .43, .25], sandA: [.62, .54, .38], sandB: [.73, .65, .48], rockA: [.37, .35, .32], rockB: [.53, .51, .47],
    bed: [.36, .33, .23], dirt: [.44, .34, .2], water: 0x1a5470, sky: [.55, .68, .9], horizon: [.9, .92, .95], ground: [.32, .3, .25], haze: 0xa9bccf,
    sun: 0xfff0d8, sunI: 3.2, hemiS: 0xcfe0ff, hemiG: 0x4a4030, tree: 'pine', bush: 0x3d5b23, boulder: 0x8f8a80, vegA: [.22, .33, .11], vegB: [.47, .6, .23], veg: 1, outer: 0.5 },
  tropical: { grassA: [.2, .42, .12], grassB: [.33, .55, .18], dry: [.5, .5, .25], sandA: [.86, .8, .62], sandB: [.93, .88, .72], rockA: [.4, .38, .33], rockB: [.56, .53, .46],
    bed: [.72, .68, .52], dirt: [.5, .4, .24], water: 0x0f8a9c, sky: [.45, .7, .95], horizon: [.85, .93, .97], ground: [.3, .3, .22], haze: 0x9fd0de,
    sun: 0xfff4dc, sunI: 3.5, hemiS: 0xd0f0ff, hemiG: 0x40502a, tree: 'palm', bush: 0x2f6a22, boulder: 0x8d867a, vegA: [.18, .38, .1], vegB: [.44, .7, .23], veg: 1, outer: 0.45 },
  desert: { grassA: [.74, .58, .38], grassB: [.82, .67, .45], dry: [.68, .5, .3], sandA: [.86, .74, .52], sandB: [.92, .82, .6], rockA: [.55, .33, .22], rockB: [.7, .46, .32],
    bed: [.62, .52, .36], dirt: [.55, .4, .25], water: 0x1f7f86, sky: [.6, .72, .88], horizon: [.96, .9, .8], ground: [.45, .36, .25], haze: 0xe0c9a2,
    sun: 0xffe6c0, sunI: 3.8, hemiS: 0xffeedd, hemiG: 0x806040, tree: 'palm', bush: 0x6b6a3a, boulder: 0x9a6a4e, vegA: [.52, .43, .26], vegB: [.7, .62, .38], veg: 0.22, outer: 0.05 },
  snow: { grassA: [.86, .89, .93], grassB: [.95, .97, 1], dry: [.78, .82, .88], sandA: [.52, .52, .52], sandB: [.62, .62, .62], rockA: [.38, .41, .46], rockB: [.55, .58, .63],
    bed: [.3, .32, .35], dirt: [.42, .4, .38], water: 0x1e3f55, sky: [.62, .72, .85], horizon: [.9, .93, .97], ground: [.5, .52, .55], haze: 0xd2dce6,
    sun: 0xf2f6ff, sunI: 2.7, hemiS: 0xe0ecff, hemiG: 0x8090a0, tree: 'snowpine', bush: 0x5f6d70, boulder: 0x9aa2ab, vegA: [.55, .52, .42], vegB: [.72, .68, .52], veg: 0.12, outer: 0.55 },
  autumn: { grassA: [.33, .36, .15], grassB: [.47, .44, .2], dry: [.58, .44, .2], sandA: [.62, .54, .38], sandB: [.72, .63, .46], rockA: [.38, .35, .32], rockB: [.54, .5, .45],
    bed: [.36, .32, .22], dirt: [.45, .33, .2], water: 0x24506a, sky: [.55, .66, .86], horizon: [.95, .88, .78], ground: [.36, .3, .22], haze: 0xcdb79a,
    sun: 0xffdcae, sunI: 3.1, hemiS: 0xffe8cc, hemiG: 0x5a4030, tree: 'broad', bush: 0x7a4a1c, boulder: 0x8f8a80, vegA: [.38, .35, .15], vegB: [.74, .6, .27], veg: 0.9, outer: 0.6 },
};
let baseSunI = 3, baseHemiI = 0.35;
let TH = THEMES.temperate, QUAL = LOW ? 'high' : 'high';
const PAL = {};
for (const k of ['grassA', 'grassB', 'dry', 'sandA', 'sandB', 'rockA', 'rockB', 'bed', 'dirt']) PAL[k] = { value: new THREE.Vector3() };
const timeU = { value: 0 }, MARGIN = 16, wetU = { value: 0 };
// Ground layers per theme: G = main ground, S = sand/gravel, R = rock, D = dirt (ore fields, river bed)
const LAYERS = {
  temperate: { G: 'aerial_grass_rock', S: 'coast_sand_01', R: 'aerial_rocks_02', D: 'dirt_aerial_02' },
  tropical: { G: 'aerial_grass_rock', S: 'coast_sand_01', R: 'aerial_rocks_02', D: 'dirt_aerial_02' },
  desert: { G: 'aerial_sand', S: 'coast_sand_01', R: 'aerial_rocks_02', D: 'dirt_aerial_02' },
  snow: { G: 'snow_field_aerial', S: 'dirt_aerial_02', R: 'aerial_rocks_02', D: 'dirt_aerial_02' },
  autumn: { G: 'forest_leaves_02', S: 'coast_sand_01', R: 'aerial_rocks_02', D: 'dirt_aerial_02' },
};
const TEXU = {}; // sampler uniforms + tints
for (const L of 'GSRD') { TEXU['t' + L] = { value: null }; TEXU['n' + L] = { value: null }; TEXU['k' + L] = { value: new THREE.Vector3(1, 1, 1) }; }
TEXU.uTexOn = { value: 0 };
const texCache = {};
function loadTex(name, kind) {
  const key = name + kind;
  if (texCache[key]) return texCache[key];
  const t = new THREE.TextureLoader().load('tex/' + name + '_' + kind + '.jpg', tt => { if (kind === 'diff') tt.userData.avg = avgColor(tt.image); refreshTints(); });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 1;
  if (kind === 'diff') t.colorSpace = THREE.SRGBColorSpace;
  texCache[key] = t;
  return t;
}
function avgColor(img) {
  try {
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, 16, 16);
    const d = g.getImageData(0, 0, 16, 16).data; let r = 0, gg = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += (d[i] / 255) ** 2.2; gg += (d[i + 1] / 255) ** 2.2; b += (d[i + 2] / 255) ** 2.2; }
    const n = d.length / 4; return [r / n, gg / n, b / n];
  } catch (e) { return [0.2, 0.2, 0.2]; }
}
// tint each photo so its average colour matches the theme palette (keeps the map's look, adds real detail)
function refreshTints() {
  const want = { G: [TH.grassA, TH.grassB], S: [TH.sandA, TH.sandB], R: [TH.rockA, TH.rockB], D: [TH.dirt, TH.dirt] };
  let all = true;
  for (const L of 'GSRD') {
    const t = TEXU['t' + L].value, avg = t && t.userData.avg;
    if (!avg) { all = false; continue; }
    const p = want[L][0].map((v, i) => ((v + want[L][1][i]) / 2) ** 2.2);
    TEXU['k' + L].value.set(Math.min(4, p[0] / Math.max(0.01, avg[0])), Math.min(4, p[1] / Math.max(0.01, avg[1])), Math.min(4, p[2] / Math.max(0.01, avg[2])));
  }
  TEXU.uTexOn.value = all ? 1 : 0;
}
function useLayers(theme) {
  const L = LAYERS[theme] || LAYERS.temperate;
  for (const k of 'GSRD') { TEXU['t' + k].value = loadTex(L[k], 'diff'); TEXU['n' + k].value = loadTex(L[k], 'nor'); }
  refreshTints();
}
function baseY(e) {
  const d = e.kind === 'u' && UNITS[e.type];
  if (d && d.move === 'air') return Math.max(0, heightAt(e.x, e.y)) + ALT[e.type];
  if (d && d.move === 'sea') return WATER_Y + 0.3;
  return heightAt(e.x, e.y);
}
const groundY = (x, y) => Math.max(WATER_Y, heightAt(x, y));

let renderer, scene, camera, sun, hemi, H, envTex = null, skirt = null;
let VW = 1, VH = 1, PR = 1, time = 0, world = null;
const fogU = { value: null }, fogOn = { value: 1 }, maskU = { value: null };
const NOISE = `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y); }`;
// fog of war; outside the playable map the land is shown dimmed (scenery only)
const FOG_APPLY = `{ float fv = texture2D(uFog, clamp(vFogUv, 0.0, 1.0)).r; vec2 fo = max(-vFogUv, vFogUv - 1.0);
  fv = mix(fv, 0.62, clamp(max(fo.x, fo.y) * 30.0, 0.0, 1.0)); gl_FragColor.rgb *= mix(1.0, fv, uFogOn); }
#include <dithering_fragment>`;

/* ------------------------------------------------------------ materials */
function fogify(m) {
  m.onBeforeCompile = sh => {
    sh.uniforms.uFog = fogU; sh.uniforms.uFogOn = fogOn;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFogUv;')
      .replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 fw = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        fw = instanceMatrix * fw;
      #endif
        fw = modelMatrix * fw; vFogUv = fw.xz / vec2(${WW}.0, ${WH}.0); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uFog; uniform float uFogOn; varying vec2 vFogUv;')
      .replace('#include <dithering_fragment>', FOG_APPLY);
  };
  return m;
}
const MAT = {};
function makeMaterials() {
  MAT.std = fogify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0.25 }));
  MAT.glow = fogify(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  MAT.wreck = fogify(new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x2b2826, roughness: 1, metalness: 0.1 }));
  MAT.wreckFlat = fogify(new THREE.MeshStandardMaterial({ color: 0x2b2826, roughness: 1, metalness: 0.1 }));
  MAT.ghost = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, transparent: true, opacity: 0.55 });
  MAT.ghostFlat = new THREE.MeshStandardMaterial({ color: 0xb8c4cc, roughness: 0.7, transparent: true, opacity: 0.5 });
  MAT.ore = fogify(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.45, emissive: 0x4a2c00, emissiveIntensity: 0.6, flatShading: true }));
  MAT.boulder = fogify(new THREE.MeshStandardMaterial({ color: 0x8f8a80, roughness: 0.95, metalness: 0, flatShading: true }));
  MAT.tree = fogify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
  MAT.selG = new THREE.MeshBasicMaterial({ color: 0x6dff8a, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false });
  MAT.selR = new THREE.MeshBasicMaterial({ color: 0xff6a5a, transparent: true, opacity: 0.9, depthWrite: false });
  MAT.ok = new THREE.MeshBasicMaterial({ color: 0x50ff78, transparent: true, opacity: 0.3, depthWrite: false });
  MAT.bad = new THREE.MeshBasicMaterial({ color: 0xff4636, transparent: true, opacity: 0.4, depthWrite: false });
}

/* ------------------------------------------------------------ geometry builder (merges parts, bakes colours) */
const UBOX = new THREE.BoxGeometry(1, 1, 1);
const _q = new THREE.Quaternion(), _e = new THREE.Euler();
class MB {
  constructor() { this.parts = []; }
  add(geo, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    _e.set(rx, ry, rz); _q.setFromEuler(_e);
    this.parts.push({ geo, col, m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.clone(), new THREE.Vector3(sx, sy, sz)) });
    return this;
  }
  box(w, h, d, col, x, y, z, rx = 0, ry = 0, rz = 0) { return this.add(UBOX, col, x, y + h / 2, z, rx, ry, rz, w, h, d); }
  cyl(rt, rb, h, col, x, y, z, seg = 12) { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), col, x, y + h / 2, z); }
  cylX(r, len, col, x0, y, z, seg = 10) { return this.add(new THREE.CylinderGeometry(r, r, len, seg), col, x0 + len / 2, y, z, 0, 0, Math.PI / 2); }
  cylZ(r, len, col, x, y, z, seg = 10) { return this.add(new THREE.CylinderGeometry(r, r, len, seg), col, x, y, z, Math.PI / 2, 0, 0); }
  sph(r, col, x, y, z, sx = 1, sy = 1, sz = 1, seg = 10) { return this.add(new THREE.SphereGeometry(1, seg, Math.max(5, seg * 0.7 | 0)), col, x, y, z, 0, 0, 0, r * sx, r * sy, r * sz); }
  build() {
    let nv = 0, ni = 0;
    for (const p of this.parts) { nv += p.geo.attributes.position.count; ni += p.geo.index.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3);
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    const v = new THREE.Vector3(), nm = new THREE.Matrix3(), c = new THREE.Color();
    let vo = 0, io = 0;
    for (const p of this.parts) {
      const P = p.geo.attributes.position, N = p.geo.attributes.normal, I = p.geo.index;
      nm.getNormalMatrix(p.m); c.set(p.col);
      for (let k = 0; k < P.count; k++) {
        const o = (vo + k) * 3;
        v.fromBufferAttribute(P, k).applyMatrix4(p.m); pos[o] = v.x; pos[o + 1] = v.y; pos[o + 2] = v.z;
        v.fromBufferAttribute(N, k).applyMatrix3(nm).normalize(); nor[o] = v.x; nor[o + 1] = v.y; nor[o + 2] = v.z;
        col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b;
      }
      for (let k = 0; k < I.count; k++) idx[io + k] = I.getX(k) + vo;
      vo += P.count; io += I.count;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    return g;
  }
}
const geoCache = new Map();
function G(key, fn) { let g = geoCache.get(key); if (!g) { g = fn().build(); geoCache.set(key, g); } return g; }
function mesh(geo, mat = MAT.std, shadow = true) { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; return m; }
function grp(x = 0, y = 0, z = 0) { const g = new THREE.Group(); g.position.set(x, y, z); return g; }

/* ------------------------------------------------------------ unit models (forward = +X) */
function mInfantry(type, team) {
  const tc = TEAM[team];
  const body = G(type + 'b' + team, () => {
    const b = new MB()
      .box(3, 4.4, 4.2, tc, 0, 5, 0).box(3.2, 0.9, 4.4, C.dark, 0, 5, 0)
      .box(1.6, 3.2, 3.4, C.olive, -2.2, 5.6, 0)
      .sph(1.35, C.skin, 0.25, 10.4, 0).sph(1.7, C.olive, 0.05, 10.9, 0, 1, 0.7, 1)
      .box(4.2, 1.2, 1.2, tc, 1.6, 7.2, 1.9).box(4.2, 1.2, 1.2, tc, 1.6, 7.2, -1.9);
    if (type === 'rocket') b.cylX(1.0, 10, C.olive, -3.5, 10.2, 1.4).cylX(1.25, 1, C.dark, 6.3, 10.2, 1.4);
    else b.box(7.5, 0.9, 0.8, C.black, 3.8, 7.0, 0.2).box(2, 1.6, 0.7, C.black, 1.5, 6.2, 0.2);
    return b;
  });
  const leg = G('leg', () => new MB().box(1.5, 5, 1.6, C.olive, 0, -5, 0).box(2.4, 1.1, 1.8, C.black, 0.4, -5.2, 0));
  const g = new THREE.Group(), bm = mesh(body);
  g.add(bm);
  const legs = [-1.1, 1.1].map(z => { const p = grp(0, 5.2, z); p.add(mesh(leg)); g.add(p); return p; });
  g.scale.setScalar(1.25);
  return { obj: g, legs, body: bm };
}
function mJeep(team) {
  const tc = TEAM[team], td = TEAM_DK[team];
  const g = new THREE.Group();
  g.add(mesh(G('jeep' + team, () => new MB()
    .box(20, 3, 10, C.dark, 0, 2.2, 0).box(19, 3.2, 11, tc, -0.5, 4.6, 0).box(7, 1, 10, td, 6, 7.8, 0)
    .box(0.8, 3.4, 9.4, C.glass, 2.6, 7.6, 0, 0, 0, 0.35)
    .box(1, 4, 1, C.dark, -4, 7.8, 4.5).box(1, 4, 1, C.dark, -4, 7.8, -4.5).box(1, 1, 10, C.dark, -4, 11.3, 0)
    .box(1.2, 1.6, 11, C.dark, 10, 3.2, 0).box(2.6, 2.6, 2, C.olive, -8.2, 7.8, 3))));
  g.add(mesh(G('jeepL', () => new MB().box(0.4, 1, 1.6, 0xfff3c0, 10.5, 5.4, 3.4).box(0.4, 1, 1.6, 0xfff3c0, 10.5, 5.4, -3.4)), MAT.glow, false));
  const wg = G('wheel', () => new MB().cylZ(2.9, 2.4, C.wheel, 0, 0, 0, 14).cylZ(1.4, 2.6, C.steel, 0, 0, 0, 8));
  const wheels = [];
  for (const x of [-6.5, 6.5]) for (const z of [-5.7, 5.7]) { const w = mesh(wg); w.position.set(x, 2.9, z); g.add(w); wheels.push(w); }
  const turret = grp(-3.5, 8.8, 0);
  turret.add(mesh(G('jeepT', () => new MB().cyl(1.5, 1.8, 2, C.dark, 0, 0, 0, 10).box(4, 1.8, 1.6, C.dark, 1.5, 1.6, 0).cylX(0.45, 7, C.black, 3, 2.5, 0, 6))));
  g.add(turret);
  return { obj: g, wheels, turret };
}
function mTank(team, heavy) {
  const tc = TEAM[team], td = TEAM_DK[team];
  const g = new THREE.Group();
  g.add(mesh(G('hull' + team, () => {
    const b = new MB().box(26, 5.5, 4.8, C.track, 0, 0.5, 6.8).box(26, 5.5, 4.8, C.track, 0, 0.5, -6.8);
    for (let i = 0; i < 5; i++) { const x = -9.6 + i * 4.8; b.cylZ(2.1, 0.7, C.wheel, x, 2.9, 9.3, 10).cylZ(2.1, 0.7, C.wheel, x, 2.9, -9.3, 10); }
    return b.box(22, 5, 9, td, 0, 2.5, 0).box(27, 0.8, 18.4, td, 0, 6.6, 0).box(20, 3, 13.4, tc, -1, 7.2, 0)
      .box(5, 2.8, 13, tc, 10.2, 5.2, 0, 0, 0, -0.55).box(4, 0.6, 9, C.dark, -9, 10.1, 0)
      .box(3, 1.6, 2.4, C.olive, -10.5, 7.3, 8.2).box(3, 1.6, 2.4, C.olive, -10.5, 7.3, -8.2);
  })));
  const turret = grp(-1, 10.2, 0), barrel = grp(5.8, 2.1, 0);
  turret.add(mesh(G('tur' + team + heavy, () => new MB().cyl(heavy ? 5.8 : 5.2, heavy ? 7 : 6.4, 4.2, tc, 0, 0, 0, 8)
    .box(3, 3, heavy ? 6.5 : 5, td, 5.4, 0.6, 0).cyl(1.6, 1.6, 1, C.dark, -1.8, 4.2, 2, 8).box(3, 1.6, 4.4, td, -5.8, 0.8, 0))));
  barrel.add(mesh(G('bar' + heavy, () => heavy
    ? new MB().cylX(0.8, 13, C.dark, 0, 0, 1.5, 8).cylX(0.8, 13, C.dark, 0, 0, -1.5, 8).cylX(1.1, 2, C.dark, 12, 0, 1.5, 8).cylX(1.1, 2, C.dark, 12, 0, -1.5, 8)
    : new MB().cylX(0.85, 13, C.dark, 0, 0, 0, 8).cylX(1.2, 2, C.dark, 12, 0, 0, 8))));
  turret.add(barrel); g.add(turret);
  if (heavy) g.scale.setScalar(1.18);
  return { obj: g, turret, barrel };
}
function mHarv(team) {
  const tc = TEAM[team];
  const g = new THREE.Group();
  g.add(mesh(G('harv' + team, () => {
    const b = new MB().box(30, 6, 5, C.track, 0, 0.4, 7.8).box(30, 6, 5, C.track, 0, 0.4, -7.8);
    for (let i = 0; i < 6; i++) { const x = -12 + i * 4.8; b.cylZ(2.1, 0.7, C.wheel, x, 2.9, 10.5, 10).cylZ(2.1, 0.7, C.wheel, x, 2.9, -10.5, 10); }
    return b.box(26, 5, 11, C.dark, -1, 2.5, 0).box(16, 1, 14, C.dark, -6, 6.5, 0)
      .box(16, 7, 1.2, C.yellow, -6, 6.5, 6.6).box(16, 7, 1.2, C.yellow, -6, 6.5, -6.6)
      .box(1.2, 7, 14.4, C.yellow, -13.6, 6.5, 0).box(1.2, 7, 14.4, C.yellow, 1.6, 6.5, 0)
      .box(16.4, 1.2, 14.6, tc, -6, 11.5, 0)
      .box(9, 8, 9, tc, 8.5, 6, -2.5).box(9.2, 1, 9.2, C.dark, 8.5, 14, -2.5)
      .box(0.6, 3.2, 7.4, C.glass, 13.1, 9.8, -2.5).box(6, 3, 0.4, C.glass, 8.5, 9.8, -7.1)
      .cyl(0.7, 0.7, 9, C.dark, 6, 11, 4.5, 8).box(3, 3, 6, C.yellow, 13, 3.5, 4);
  })));
  const cargo = mesh(G('cargo', () => new MB().box(14, 1, 12, C.gold, 0, 0, 0).sph(4, C.gold, -3, 1, 1, 1, 0.5, 1, 6).sph(3.5, C.gold, 3, 1, -2, 1, 0.5, 1, 6)), MAT.std, false);
  cargo.position.set(-6, 7.2, 0); g.add(cargo);
  const drill = grp(16, 3.6, 0);
  drill.add(mesh(G('drill', () => {
    const b = new MB().cylZ(3.2, 14, C.steel, 0, 0, 0, 10);
    for (let i = 0; i < 6; i++) b.box(8.4, 1, 1.2, C.dark, 0, -0.5, -5.5 + i * 2.2, 0, 0, i * 1.05);
    return b;
  })));
  g.add(drill);
  return { obj: g, cargo, drill };
}

function mML(team) {
  const tc = TEAM[team], td = TEAM_DK[team];
  const g = new THREE.Group();
  g.add(mesh(G('mlb' + team, () => {
    const b = new MB().box(26, 3, 11, C.dark, 0, 2.2, 0).box(8, 7, 11, tc, 9, 4.6, 0).box(0.6, 3, 9, C.glass, 13.2, 7.4, 0)
      .box(18, 2.4, 11, td, -4, 5, 0).box(1.2, 1.6, 11.4, C.dark, 13.4, 3, 0);
    for (const x of [-9, -3, 9]) b.cylZ(2.8, 2.4, C.wheel, x, 2.8, 5.8, 12).cylZ(2.8, 2.4, C.wheel, x, 2.8, -5.8, 12);
    return b;
  })));
  const turret = grp(-4, 7.4, 0), rack = grp(0, 2, 0);
  turret.add(mesh(G('mlt', () => new MB().cyl(3, 3.6, 2.2, C.dark, 0, 0, 0, 10))));
  rack.add(mesh(G('mlr' + team, () => {
    const b = new MB().box(15, 5.6, 9, C.olive, 1, -1, 0).box(15.2, 1, 9.2, tc, 1, 3.4, 0);
    for (const y of [0.2, 2.6]) for (const z of [-2.8, 0, 2.8]) b.add(new THREE.ConeGeometry(1.05, 2.6, 8), 0xe8e8e0, 9.6, y, z, 0, 0, -Math.PI / 2);
    return b;
  })));
  rack.rotation.z = 0.42; turret.add(rack); g.add(turret);
  return { obj: g, turret };
}
function mHeli(team) {
  const tc = TEAM[team], td = TEAM_DK[team];
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  g.add(mesh(G('heli' + team, () => new MB()
    .sph(5, tc, 0, 0, 0, 1.7, 1, 1, 14).sph(3.3, C.glass, 5.6, 1.2, 0, 1.15, 0.8, 0.95, 12)
    .cylX(1.2, 17, td, -23, 1, 0, 8).box(5, 7, 0.8, td, -22, 0, 0).box(5, 0.6, 9, td, -21, 1.5, 0)
    .box(3.4, 0.7, 15, td, -1, -1.6, 0).cylX(1.3, 6, C.dark, -4, -2.6, 6.6, 8).cylX(1.3, 6, C.dark, -4, -2.6, -6.6, 8)
    .box(16, 0.7, 0.9, C.dark, 0, -6.2, 3.6).box(16, 0.7, 0.9, C.dark, 0, -6.2, -3.6)
    .box(0.7, 2.8, 0.7, C.dark, 4, -5.5, 3.6).box(0.7, 2.8, 0.7, C.dark, -4, -5.5, 3.6).box(0.7, 2.8, 0.7, C.dark, 4, -5.5, -3.6).box(0.7, 2.8, 0.7, C.dark, -4, -5.5, -3.6)
    .cyl(1.2, 1.6, 2.4, C.dark, 0, 4.4, 0, 8))));
  const rotor = grp(0, 7, 0);
  rotor.add(mesh(G('rotor', () => new MB().box(38, 0.35, 2.2, 0x222426, 0, 0, 0).box(2.2, 0.35, 38, 0x222426, 0, 0, 0).cyl(1.5, 1.5, 1, C.steel, 0, -0.5, 0, 8))));
  const tail = grp(-23, 2.5, 1.2);
  tail.add(mesh(G('trotor', () => new MB().box(0.6, 9, 1.2, 0x222426, 0, -4.5, 0).box(0.6, 1.2, 9, 0x222426, 0, 0, 0))));
  g.add(rotor); g.add(tail);
  return { obj: g, rotor, tail };
}
function mJet(team) {
  const tc = TEAM[team], td = TEAM_DK[team];
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  g.add(mesh(G('jet' + team, () => new MB()
    .cylX(2.6, 26, tc, -13, 0, 0, 12).add(new THREE.ConeGeometry(2.6, 9, 12), tc, 17.5, 0, 0, 0, 0, -Math.PI / 2)
    .sph(2.2, C.glass, 6, 2, 0, 2.2, 0.8, 0.9, 12)
    .box(13, 0.7, 15, td, -4, -0.6, 7.5, 0, 0.5, 0).box(13, 0.7, 15, td, -4, -0.6, -7.5, 0, -0.5, 0)
    .box(7, 7, 0.7, td, -11.5, 1.6, 0, 0, 0, 0.3).box(5, 0.6, 12, td, -12, -0.2, 0)
    .cylX(2.2, 2.4, C.dark, -15.4, 0, 0, 10)
    .cylX(0.6, 6, 0xe8e8e0, -5, -1.6, 7.5, 6).cylX(0.6, 6, 0xe8e8e0, -5, -1.6, -7.5, 6))));
  g.add(mesh(G('jetfl', () => new MB().add(new THREE.ConeGeometry(1.8, 6, 10), 0xffa040, -19.5, 0, 0, 0, 0, Math.PI / 2)), MAT.glow, false));
  return { obj: g, jet: true };
}
function mGunboat(team) {
  const tc = TEAM[team];
  const g = new THREE.Group();
  g.add(mesh(G('gboat' + team, () => new MB()
    .box(24, 5.6, 10, 0x59606a, -2, -3.5, 0).box(7.4, 5.6, 7.4, 0x59606a, 10, -3.5, 0, 0, Math.PI / 4, 0)
    .box(25, 1, 10.4, tc, -1.5, 1.2, 0).box(23, 0.5, 9.2, 0x7a6a50, -2, 2.1, 0)
    .box(8, 5, 7, 0x8b939a, -4, 2.6, 0).box(0.5, 2, 6, C.glass, 0.1, 5, 0).box(8.2, 0.8, 7.2, tc, -4, 7.6, 0)
    .cyl(0.4, 0.4, 7, C.dark, -6, 8.4, 0, 6).box(1, 1, 4, C.dark, -6, 13, 0))));
  const turret = grp(7, 2.6, 0);
  turret.add(mesh(G('gbt', () => new MB().cyl(2.2, 2.6, 2, C.dark, 0, 0, 0, 10).box(4, 2, 3, C.steel, 1.2, 1.4, 0)
    .cylX(0.4, 7, C.black, 3, 2.6, 0.8, 6).cylX(0.4, 7, C.black, 3, 2.6, -0.8, 6))));
  g.add(turret);
  return { obj: g, turret, ship: true };
}
function mDestroyer(team) {
  const tc = TEAM[team], td = TEAM_DK[team];
  const g = new THREE.Group();
  g.add(mesh(G('dstr' + team, () => {
    const b = new MB().box(38, 7.6, 13, 0x58606a, -3, -5, 0).box(10.4, 7.6, 10.4, 0x58606a, 15.5, -5, 0, 0, Math.PI / 4, 0)
      .box(39, 1, 13.4, tc, -2.5, 1.4, 0).box(40, 0.6, 12.4, 0x6b737a, -2, 2.4, 0)
      .box(13, 7, 9.4, 0x8a9299, -5, 3, 0).box(7, 3.6, 9.8, 0x7b838a, -3, 10, 0).box(0.5, 2, 8.4, C.glass, 0.6, 11, 0)
      .cyl(2.4, 2.9, 7, C.dark, -14, 3, 0, 10).box(5, 1.2, 5, td, -14, 10, 0)
      .cyl(0.5, 0.7, 12, C.dark, -6, 13.6, 0, 6)
      .box(8, 1, 7, C.dark, 8, 3, 0).box(10, 0.6, 9, 0x55606a, -20, 3, 0);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) b.box(1.8, 0.4, 2.4, 0x111111, 5.5 + i * 2.6, 4, -1.6 + j * 3.2);
    return b;
  })));
  const radar = grp(-6, 26, 0);
  radar.add(mesh(G('dradar', () => new MB().box(1.2, 2, 9, C.steel, 0, 0, 0))));
  const turret = grp(15, 3, 0);
  turret.add(mesh(G('dtur' + team, () => new MB().cyl(3, 3.6, 2.4, C.steel, 0, 0, 0, 10).box(7, 3, 6, 0x6b737a, 0, 2.2, 0, 0, 0, 0.35)
    .add(new THREE.ConeGeometry(0.9, 2.2, 8), 0xe8e8e0, 4.2, 5, 1.4, 0, 0, -Math.PI / 2 + 0.35).add(new THREE.ConeGeometry(0.9, 2.2, 8), 0xe8e8e0, 4.2, 5, -1.4, 0, 0, -Math.PI / 2 + 0.35))));
  g.add(radar); g.add(turret);
  return { obj: g, turret, radar, ship: true };
}

/* ------------------------------------------------------------ building models (centered on footprint, door = +Z) */
function mBuilding(type, team) {
  const tc = TEAM[team], td = TEAM_DK[team];
  const g = new THREE.Group(), r = { obj: g };
  const add = (key, fn, mat) => { const m = mesh(G(type + key + team, fn), mat || MAT.std, mat !== MAT.glow); g.add(m); return m; };
  switch (type) {
    case 'hq':
      add('', () => new MB().box(94, 2, 94, C.concD, 0, 0, 0)
        .box(64, 20, 46, 0x9aa0a2, 4, 2, -14).box(64.6, 2.2, 46.6, C.glass, 4, 9, -14).box(64.4, 2.4, 46.4, tc, 4, 15, -14)
        .box(34, 10, 26, 0x8b9194, 12, 22, -20).box(34.6, 1.4, 26.6, td, 12, 31, -20)
        .box(12, 8, 1.2, C.dark, 4, 2, 9.2).box(18, 1, 6, C.concD, 4, 10, 12)
        .cyl(14, 14, 0.4, 0x4c4e4b, -26, 2, 26, 24)
        .box(2, 0.3, 12, C.white, -30, 2.3, 26).box(2, 0.3, 12, C.white, -22, 2.3, 26).box(8, 0.3, 2, C.white, -26, 2.3, 26)
        .box(5, 3, 5, C.steel, 22, 32.4, -27).box(5, 3, 5, C.steel, 22, 32.4, -14)
        .cyl(0.6, 0.6, 20, C.dark, 32, 22, -33, 6)
        .cyl(1.6, 2.2, 9, C.steel, -16, 22, -28, 8)
        .box(8, 6, 6, C.olive, 32, 2, 26).box(6, 4, 6, C.olive, 32, 8, 26).box(6, 6, 8, C.olive, 40, 2, 34));
      r.dish = grp(-16, 32, -28);
      r.dish.add(mesh(G('dish', () => new MB().add(new THREE.CylinderGeometry(9, 2, 3, 16), 0xd8dde2, 2, 0, 0, 0, 0, -Math.PI / 2 + 0.55)
        .cylX(0.4, 9, C.dark, 0, 0, 0, 5))));
      g.add(r.dish);
      r.blink = add('bl', () => new MB().sph(1.1, 0xff3a2a, 32, 42.6, -33), MAT.glow);
      break;
    case 'power': {
      const prof = [[11.5, 0], [9.5, 8], [7.9, 17], [7.7, 21], [8.7, 27.5]].map(p => new THREE.Vector2(p[0], p[1]));
      const lathe = new THREE.LatheGeometry(prof, 22);
      add('', () => new MB().box(62, 2, 62, C.concD, 0, 0, 0)
        .box(22, 14, 54, 0x8e918a, -18, 2, 0).box(22.4, 2, 54.4, tc, -18, 12, 0).box(6, 2, 10, C.steel, -18, 16, -12).box(6, 2, 10, C.steel, -18, 16, 12)
        .add(lathe, 0xbfc2ba, 12, 2, -14).add(lathe, 0xbfc2ba, 12, 2, 14)
        .cyl(7.6, 7.6, 0.4, 0x3a3a38, 12, 27.2, -14, 22).cyl(7.6, 7.6, 0.4, 0x3a3a38, 12, 27.2, 14, 22)
        .cylX(1.4, 12, C.steel, -7, 8, -14).cylX(1.4, 12, C.steel, -7, 8, 14)
        .box(6, 7, 8, C.dark, -2, 2, 26).box(4, 9, 4, C.steel, 6, 2, 27));
      add('gl', () => new MB().box(0.4, 1.6, 4, 0xffd84a, 1.2, 6, 26), MAT.glow);
      r.steam = [[12, 30, -14], [12, 30, 14]];
      break;
    }
    case 'barracks': {
      const hut = new THREE.CylinderGeometry(11, 11, 44, 16, 1, false, 0, Math.PI);
      const band = new THREE.CylinderGeometry(11.4, 11.4, 3, 16, 1, false, 0, Math.PI);
      add('', () => new MB().box(62, 2, 62, C.concD, 0, 0, 0)
        .add(hut, 0x5a6338, -4, 2, -13, 0, 0, Math.PI / 2).add(hut, 0x5a6338, -4, 2, 13, 0, 0, Math.PI / 2)
        .add(band, tc, -4, 2, -13, 0, 0, Math.PI / 2).add(band, tc, -4, 2, 13, 0, 0, Math.PI / 2)
        .box(1, 7, 6, C.dark, 18.2, 2, -13).box(1, 7, 6, C.dark, 18.2, 2, 13)
        .box(3, 2.4, 10, C.sand, 25, 2, -14).box(3, 2.4, 10, C.sand, 25, 4.4, -14).box(3, 2.4, 10, C.sand, 25, 2, 2)
        .cyl(0.5, 0.5, 24, C.steel, 26, 2, 26, 6));
      r.flag = grp(26, 25, 26);
      r.flag.add(mesh(G('flag' + team, () => new MB().box(10, 6, 0.4, tc, 5, -6, 0))));
      g.add(r.flag);
      break;
    }
    case 'refinery':
      add('', () => new MB().box(94, 2, 62, C.concD, 0, 0, 0)
        .box(40, 18, 34, 0x8f9182, -24, 2, -10).box(40.6, 2.2, 34.6, C.glass, -24, 10, -10).box(40.4, 2.2, 34.4, tc, -24, 15, -10)
        .box(8, 3, 8, C.steel, -30, 20, -18).cyl(2.4, 3, 30, C.concD, -40, 2, -24, 10).cyl(2.7, 2.7, 1.5, C.dark, -40, 31.5, -24, 10)
        .cyl(8, 8, 20, 0xc7b27a, 10, 2, -17, 16).sph(8, 0xc7b27a, 10, 22, -17, 1, 0.5, 1, 14).cyl(8.3, 8.3, 1.4, td, 10, 14, -17, 16)
        .cyl(8, 8, 20, 0xc7b27a, 30, 2, -17, 16).sph(8, 0xc7b27a, 30, 22, -17, 1, 0.5, 1, 14).cyl(8.3, 8.3, 1.4, td, 30, 14, -17, 16)
        .cylX(1.2, 16, C.steel, -4, 16, -17).cylX(1.2, 12, C.steel, 14, 18, -17)
        .box(36, 0.5, 22, C.yellow, 22, 2, 16)
        .box(2.4, 0.55, 22.2, C.black, 8, 2, 16).box(2.4, 0.55, 22.2, C.black, 16, 2, 16).box(2.4, 0.55, 22.2, C.black, 24, 2, 16)
        .box(2.4, 0.55, 22.2, C.black, 32, 2, 16)
        .box(4, 5, 20, C.dark, -2, 2, 16, -0.15, 0, 0).sph(6, C.gold, -20, 2, 18, 1.3, 0.55, 1, 8));
      add('gl', () => new MB().box(1, 1, 1, 0xffc040, -4, 18.5, 7.4).box(1, 1, 1, 0xffc040, -44, 18.5, 7.4), MAT.glow);
      r.chimney = [-40, 34, -24];
      break;
    case 'factory':
      add('', () => {
        const b = new MB().box(94, 2, 94, C.concD, 0, 0, 0)
          .box(84, 22, 54, 0x7b8288, 0, 2, -18).box(84.4, 3, 54.4, tc, 0, 18, -18)
          .box(44, 17, 1, C.dark, 0, 2, 9.3)
          .box(3, 20, 3, td, -23.5, 2, 9.6).box(3, 20, 3, td, 23.5, 2, 9.6).box(50, 3, 3, td, 0, 19, 9.6)
          .box(50, 0.3, 34, 0x777a7c, 0, 2, 28).box(1, 0.35, 34, C.yellow, -22, 2, 28).box(1, 0.35, 34, C.yellow, 22, 2, 28)
          .cyl(1.4, 1.4, 22, C.yellow, -32, 2, 40, 8).cyl(1.4, 1.4, 22, C.yellow, 32, 2, 40, 8).box(66, 2.4, 2.4, C.yellow, 0, 24, 40)
          .box(3, 5, 3, C.dark, 8, 19, 40)
          .cyl(2.2, 2.6, 14, C.concD, 36, 24, -38, 10).cyl(2.2, 2.6, 10, C.concD, 28, 24, -38, 10);
        for (let k = 0; k < 4; k++) b.box(18, 1.2, 50, C.glass, -30 + k * 20, 24.5, -18, 0, 0, 0.42).box(1.4, 6, 50, C.steel, -21 + k * 20, 24, -18);
        for (let k = 0; k < 5; k++) b.box(44.2, 0.6, 1.4, 0x3b4045, 0, 4 + k * 3, 9.6);
        return b;
      });
      r.blink = add('bl', () => new MB().box(1.4, 1.4, 1, 0xffb020, -23.5, 22.5, 11.4).box(1.4, 1.4, 1, 0xffb020, 23.5, 22.5, 11.4), MAT.glow);
      r.chimney = [36, 38, -38];
      break;
    case 'pillbox':
      add('', () => new MB().add(new THREE.TorusGeometry(12.5, 2.6, 6, 16), C.sand, 0, 2, 0, Math.PI / 2, 0, 0, 1, 1, 0.8)
        .cyl(10, 11, 7, 0x8a8a80, 0, 0, 0, 8).cyl(11.5, 11.5, 1.6, 0x76766e, 0, 7, 0, 8).cyl(4, 4, 0.5, tc, 0, 8.6, 0, 8));
      r.head = grp(0, 4, 0);
      r.head.add(mesh(G('pbh', () => new MB().box(2.4, 2, 7, C.black, 9.6, -0.6, 0).cylX(0.5, 7, C.black, 10, 1, 0, 6))));
      g.add(r.head);
      break;
    case 'sam':
      add('', () => new MB().cyl(12, 13.5, 4, C.concD, 0, 0, 0, 8).cyl(12.2, 12.2, 1, tc, 0, 3.4, 0, 8));
      r.head = grp(0, 4, 0);
      r.head.add(mesh(G('samh' + team, () => {
        const b = new MB().cyl(4, 5, 3, C.steel, 0, 0, 0, 10).box(3, 6, 3, C.dark, 0, 2.5, 0);
        const pitch = 0.6;
        for (const z of [-3.2, 3.2]) for (const y of [7.4, 10.6]) {
          b.add(new THREE.CylinderGeometry(1.4, 1.4, 13, 10), 0x6f7a5a, 0, y, z, 0, 0, -Math.PI / 2 + pitch);
          b.add(new THREE.ConeGeometry(1.4, 2.6, 10), 0xe8e8e0, 6.3 * Math.cos(pitch) + 0.6, y + 6.3 * Math.sin(pitch), z, 0, 0, -Math.PI / 2 + pitch);
        }
        return b;
      })));
      g.add(r.head);
      break;
    case 'airfield': {
      const hang = new THREE.CylinderGeometry(17, 17, 40, 18, 1, false, 0, Math.PI);
      add('', () => {
        const b = new MB().box(94, 2, 94, C.concD, 0, 0, 0)
          .box(92, 0.4, 26, 0x34373a, 0, 2, 22).box(92, 0.45, 1.2, C.white, 0, 2, 9.6).box(92, 0.45, 1.2, C.white, 0, 2, 34.4)
          .add(hang, 0x7d858c, -18, 2, -22, 0, 0, Math.PI / 2).box(1, 15, 30, C.dark, 2.2, 2, -22)
          .add(new THREE.CylinderGeometry(17.4, 17.4, 4, 18, 1, false, 0, Math.PI), tc, -18, 2, -22, 0, 0, Math.PI / 2)
          .cyl(3, 3.6, 24, 0x9aa0a2, 30, 2, -30, 10).box(12, 6, 12, C.glass, 30, 26, -30).box(13, 1.4, 13, td, 30, 32, -30)
          .box(5, 4, 5, C.steel, 22, 2, -14);
        for (let k = 0; k < 7; k++) b.box(7, 0.45, 1.6, C.white, -40 + k * 13, 2, 22);
        return b;
      });
      r.blink = add('bl', () => new MB().sph(0.9, 0x40ff60, -45, 3, 9).sph(0.9, 0x40ff60, -45, 3, 35).sph(0.9, 0xff4030, 45, 3, 9).sph(0.9, 0xff4030, 45, 3, 35), MAT.glow);
      break;
    }
    case 'navalyard': {
      const inner = grp(), sub = r;
      g.add(inner);
      inner.add(mesh(G('nvy' + team, () => new MB().box(94, 2, 94, C.concD, 0, 0, 0)
        .box(60, 16, 34, 0x7f878d, -6, 2, -24).box(60.4, 2.6, 34.4, tc, -6, 13, -24).box(30, 1, 4, C.glass, -6, 9, -6.9)
        .box(30, 1.6, 50, 0x6a5a44, 0, 1, 30).box(30.2, 0.6, 1.2, C.yellow, 0, 2.6, 54.4)
        .cyl(1.2, 1.2, 6, C.dark, -13, 2, 40, 8).cyl(1.2, 1.2, 6, C.dark, 13, 2, 40, 8).cyl(1.2, 1.2, 6, C.dark, -13, 2, 52, 8).cyl(1.2, 1.2, 6, C.dark, 13, 2, 52, 8)
        .box(4, 26, 4, C.yellow, 34, 2, -10).box(10, 6, 10, C.yellow, 34, 0, -10))));
      sub.crane = grp(34, 28, -10);
      sub.crane.add(mesh(G('crane', () => new MB().box(6, 5, 6, C.yellow, 0, 0, 0).box(44, 2.4, 2.4, C.yellow, 12, 3.5, 0).cyl(0.3, 0.3, 14, C.dark, 30, -10, 0, 4).box(3, 2, 3, C.dark, 30, -11, 0))));
      inner.add(sub.crane);
      r.inner = inner;
      break;
    }
    case 'silo':
      add('', () => new MB().box(62, 2, 62, C.concD, 0, 0, 0).box(48, 3, 48, 0x7a7c78, 0, 2, 0)
        .box(48.4, 0.5, 3, C.yellow, 0, 4.6, -22.6).box(48.4, 0.5, 3, C.yellow, 0, 4.6, 22.6)
        .box(34, 0.4, 34, 0x111111, 0, 4.9, 0)
        .box(10, 7, 10, C.dark, 24, 2, 24).box(10.4, 1, 10.4, td, 24, 9, 24));
      r.doors = [grp(-8.6, 5.2, 0), grp(8.6, 5.2, 0)];
      for (const [i, d] of r.doors.entries()) { d.add(mesh(G('door', () => new MB().box(17, 1.6, 34, 0x8a8c86, 0, 0, 0).box(17.2, 0.3, 4, C.yellow, 0, 1.6, 0)))); d.userData.x0 = i ? 8.6 : -8.6; g.add(d); }
      r.missile = mesh(G('silom' + team, () => new MB().cyl(5, 5, 30, 0xdcdcd4, 0, 0, 0, 14).add(new THREE.ConeGeometry(5, 10, 14), tc, 0, 35, 0).box(14, 6, 1, 0xdcdcd4, 0, 2, 0).box(1, 6, 14, 0xdcdcd4, 0, 2, 0)));
      r.missile.position.y = -44; r.missile.visible = false; g.add(r.missile);
      r.openT = 0;
      break;
    case 'radar':
      add('', () => new MB().box(62, 2, 62, C.concD, 0, 0, 0).box(16, 10, 16, 0x8a9094, -14, 2, 14).cyl(3, 4, 14, C.steel, 6, 2, -6, 10));
      r.dish = grp(6, 18, -6);
      r.dish.add(mesh(G('bigdish', () => new MB().add(new THREE.CylinderGeometry(16, 3, 6, 20), 0xd8dde2, 3, 0, 0, 0, 0, -Math.PI / 2 + 0.6).cylX(0.5, 14, C.dark, 0, 0, 0, 5))));
      g.add(r.dish);
      break;
    case 'turret':
      add('', () => new MB().cyl(12, 13.5, 5, C.concD, 0, 0, 0, 12).cyl(12.2, 12.2, 1, tc, 0, 4, 0, 12));
      r.head = grp(0, 5, 0);
      r.head.add(mesh(G('tth' + team, () => new MB().cyl(7, 8, 3, C.steel, 0, 0, 0, 10).box(13, 5.5, 11, 0x6f767c, 0, 3, 0)
        .box(4, 4, 9, td, 7, 3.6, 0).box(13.2, 1.2, 11.2, tc, 0, 7.2, 0)
        .cylX(1.3, 20, C.dark, 8, 5.6, 0, 8).cylX(1.8, 2.6, C.dark, 27, 5.6, 0, 8))));
      g.add(r.head);
      break;
  }
  return r;
}
/* ------------------------------------------------------------ real 3D models (glTF, see models/credits.json) */
// len = longest horizontal size in world units, yaw turns the file's "forward" to +X, sink lowers ships into the water
const MODEL_DEF = {
  tank: { file: 'tank', len: 30, yaw: Math.PI / 2 },
  heavy: { file: 'heavy', len: 40, yaw: Math.PI },
  jeep: { file: 'jeep', len: 24, yaw: Math.PI },
  harvester: { file: 'harvester', len: 32, yaw: Math.PI / 2 },
  mlauncher: { file: 'mlauncher', len: 28, yaw: Math.PI / 2, rack: true },
  heli: { file: 'heli', len: 46, yaw: -Math.PI / 2, rotor: 21 },
  jet: { file: 'jet', len: 40, yaw: -Math.PI / 2 },
  gunboat: { file: 'gunboat', len: 36, yaw: -Math.PI / 2, sink: 0.35 },
  destroyer: { file: 'destroyer', len: 56, yaw: Math.PI, sink: 0.3 },
  rifle: { file: 'soldier2', height: 15.5, yaw: Math.PI / 2, anim: true },
  rocket: { file: 'soldier2', height: 15.5, yaw: Math.PI / 2, anim: true, tube: true },
  spy: { file: 'soldier2', height: 15.5, yaw: Math.PI / 2, anim: true, paint: [0.66, 0.56, 0.4], hat: true },
  thief: { file: 'soldier2', height: 15, yaw: Math.PI / 2, anim: true, paint: [0.2, 0.2, 0.24], bag: true },
  pillbox: { file: 'pillbox', len: 30, yaw: Math.PI / 2, head: true, recolor: [0.42, 0.44, 0.36] },
  turret: { file: 'turret', len: 30, yaw: Math.PI / 2, head: true, recolor: [0.44, 0.47, 0.5] },
  sam: { file: 'sam', len: 28, yaw: Math.PI / 2, head: true, recolor: [0.42, 0.44, 0.32] },
  wolf: { file: 'a_wolf', len: 19, yaw: Math.PI / 2, animal: true, skinned: true, bright: [1.9, 1.85, 1.75] },
  bear: { file: 'a_bear', len: 28, yaw: Math.PI / 2, animal: true },
  awolf: { file: 'a_wolf', len: 19, yaw: Math.PI / 2, animal: true, skinned: true, paint: [0.86, 0.88, 0.9] },
  pbear: { file: 'a_bear', len: 31, yaw: Math.PI / 2, animal: true, paint: [0.93, 0.92, 0.86] },
  scorpion: { file: 'a_scorpion', len: 18, yaw: Math.PI / 2, animal: true, bright: [2.6, 1.9, 1.15] },
  croc: { file: 'a_croc', len: 36, yaw: Math.PI / 2, animal: true, gait: 'crawl' },
  tiger: { file: 'a_tiger', len: 29, yaw: Math.PI / 2, animal: true, gait: 'run' },
  hyena: { file: 'a_hyena', len: 20, yaw: Math.PI / 2, animal: true, gait: 'run' },
  boar: { file: 'a_boar', len: 20, yaw: Math.PI / 2, animal: true, gait: 'run' },
};
// Buildings: a concrete pad drawn in code + real models placed on it (x/z in px from the centre, front = +z).
// len = longest horizontal size, h = height; along = rotate so the long side runs east-west; top = stand on part #n.
const BUILD_DEF = {
  hq: [{ f: 'b_office', len: 66, x: 6, z: -12, along: true }, { f: 'b_radar', h: 13, x: -12, z: -16, top: 0, spin: 0.9 }, { f: 'b_container', len: 16, x: 34, z: 30, yaw: 1.57 }],
  power: [{ f: 'b_plant', len: 52, x: -2, z: -4, steam: true }, { f: 'b_pylon', h: 30, x: 24, z: 22 }],
  barracks: [{ f: 'b_tent', len: 46, x: -2, z: -13, along: true }, { f: 'b_tent', len: 46, x: -2, z: 13, along: true }],
  refinery: [{ f: 'b_silos', len: 46, x: 20, z: -6 }, { f: 'b_watertank', h: 34, x: -30, z: -12, smoke: true }, { f: 'b_gastank', h: 11, x: -10, z: 20 }, { f: 'b_gastank', h: 11, x: -24, z: 22 }],
  factory: [{ f: 'b_factory', len: 84, x: 0, z: -14, along: true }, { f: 'b_container', len: 18, x: -36, z: 34, yaw: 1.57 }, { f: 'b_container', len: 18, x: 36, z: 34, yaw: 1.57 }],
  airfield: 'proc', airfieldParts: [{ f: 'b_tower', h: 26, x: 38, z: -12 }, { f: 'b_container', len: 16, x: 28, z: 0 }],
  navalyard: [{ f: 'b_port', len: 60, x: 0, z: 26, water: true }, { f: 'b_container', len: 18, x: -26, z: -22 }, { f: 'b_container', len: 18, x: -26, z: -8 }, { f: 'b_container', len: 18, x: 22, z: -26, yaw: 1.57 }],
  silo: 'proc', siloParts: [{ f: 'b_gastank', h: 12, x: -22, z: 24 }, { f: 'b_container', len: 16, x: 22, z: -24 }],
  radar: [{ f: 'b_dish', len: 50, x: 0, z: 0, spin: 0.5 }],
};
const GLTF = {};
let modelsReady = false;
const TINT = [new THREE.Color(0.55, 0.72, 1.35), new THREE.Color(1.35, 0.62, 0.5)];
function loadModels() {
  const go = () => {
    const L = new window.GLTFLoader(), files = Object.values(MODEL_DEF).map(d => d.file);
    for (const k in BUILD_DEF) { const p = Array.isArray(BUILD_DEF[k]) ? BUILD_DEF[k] : BUILD_DEF[k + 'Parts']; if (p) for (const q of p) files.push(q.f); }
  Promise.all([...new Set(files)].map(f => L.loadAsync('models/' + f + '.glb').then(g => { GLTF[f] = g; })))
      .then(() => {
        modelsReady = true;
        for (const r of ents3.values()) scene.remove(r.obj);
        ents3.clear();
        for (const k in iconCache) delete iconCache[k];
        if (H && H.onModels) H.onModels();
      })
      .catch(e => { console.warn('3D models unavailable, using built-in shapes', e); });
  };
  if (window.GLTFLoader) go(); else window.addEventListener('gltf-ready', go, { once: true });
}
const teamMats = new Map();
function teamMat(orig, team, d) {
  const key = orig.uuid + ':' + team + ':' + [d.paint, d.bright, d.recolor, d.bld ? 'b' : '', d.anim ? 'a' : ''].join('|');
  let m = teamMats.get(key);
  if (m) return m;
  m = orig.clone();
  if (d.recolor) { const l = m.color.r * 0.3 + m.color.g * 0.59 + m.color.b * 0.11; m.color.lerp(new THREE.Color(d.recolor[0] * l * 2.2, d.recolor[1] * l * 2.2, d.recolor[2] * l * 2.2), 0.8); }
  if (d.paint) { const l = Math.max(0.35, Math.min(1, (m.color.r + m.color.g + m.color.b) / 1.2 + 0.45)); m.color.setRGB(d.paint[0] * l, d.paint[1] * l, d.paint[2] * l); m.map = null; m.vertexColors = false; }
  if (d.bright) { m.color.r = Math.max(m.color.r, 0.12) * d.bright[0]; m.color.g = Math.max(m.color.g, 0.12) * d.bright[1]; m.color.b = Math.max(m.color.b, 0.12) * d.bright[2]; }
  if (d.bld) m.side = THREE.DoubleSide; // some Poly models have one-sided walls
  if (TINT[team]) m.color.lerp(m.color.clone().multiply(TINT[team]), d.bld ? 0.18 : d.anim ? 0.6 : 0.55);
  if (m.metalness !== undefined) { m.metalness = Math.min(m.metalness, 0.35); m.roughness = Math.max(m.roughness, 0.5); }
  fogify(m);
  teamMats.set(key, m);
  return m;
}
function realModel(type, team) {
  const d = MODEL_DEF[type], t = GLTF[d.file], unit = !BUILDINGS[type];
  const root = new THREE.Group(), piv = new THREE.Group();
  const o = d.skinned && window.SkeletonUtils ? window.SkeletonUtils.clone(t.scene) : t.scene.clone(true);
  o.traverse(m => { if (m.isMesh) { m.material = teamMat(m.material, team, d); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = !d.skinned; } });
  o.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(o), sz = box.getSize(new THREE.Vector3()), ct = box.getCenter(new THREE.Vector3());
  if (d.skinned) { sz.y = Math.min(sz.y, Math.max(sz.x, sz.z) * 0.8); }
  let k = d.height ? d.height / sz.y : d.len / Math.max(sz.x, sz.z);
  if (unit) k /= UNIT_VIS;
  o.position.sub(ct); o.position.y += sz.y / 2;
  piv.add(o); piv.scale.setScalar(k); piv.rotation.y = d.yaw;
  piv.position.y = -sz.y * k * (d.sink || 0);
  root.add(piv);
  const r = { obj: root, real: true, piv, h: sz.y * k };
  if (d.animal && !t.animations.length) { r.inf = true; r.animal = true; r.gait = d.gait || 'run'; r.phase = Math.random() * 6; return r; }
  if (d.animal) {
    r.mixer = new THREE.AnimationMixer(o);
    const clip = n => t.animations.find(a => a.name.toLowerCase().indexOf(n) >= 0);
    const run = clip('run') || clip('gallop') || t.animations[0];
    r.acts = { run: run && r.mixer.clipAction(run), aim: r.mixer.clipAction(clip('idle') || run), shoot: r.mixer.clipAction(clip('headbutt') || clip('attack') || run) };
    if (!clip('idle')) r.acts.aim.timeScale = 0.15;
    r.cur = r.acts.aim; r.cur.play(); r.mixer.update(Math.random());
    r.inf = true; r.animal = true;
    return r;
  }
  if (unit && !d.anim) {
    // small team-coloured marker light so friend and foe are easy to tell apart
    const mk = mesh(G('mark' + team, () => new MB().sph(1.5, team ? 0xff3a28 : 0x3a8cff, 0, 0, 0, 1, 1, 1, 8)), MAT.glow, false);
    mk.position.set(0, r.h + (d.sink ? -sz.y * k * d.sink : 0) + 2.2, 0);
    root.add(mk); r.mark = mk;
  }
  if (d.head) {
    // gather the turret's moving parts into one group that turns around the centre
    root.updateMatrixWorld(true);
    const head = new THREE.Group(); piv.add(head); head.updateMatrixWorld(true);
    const parts = [];
    o.traverse(n => { if (n !== o && n.name && !/base|root/i.test(n.name) && n.parent && (n.parent === o || /root/i.test(n.parent.name || ''))) parts.push(n); });
    for (const n of parts) head.attach(n);
    r.head = head;
  }
  if (d.anim) {
    r.mixer = new THREE.AnimationMixer(o);
    const clip = n => t.animations.find(a => a.name.indexOf(n) >= 0);
    r.acts = { run: r.mixer.clipAction(clip('Run')), aim: r.mixer.clipAction(clip('@Aim') || clip('Aim')), shoot: r.mixer.clipAction(clip('@Shoot') || clip('Shoot')) };
    r.cur = r.acts.aim; r.cur.play();
    r.mixer.update(Math.random());
    r.legs = null; r.inf = true;
  }
  if (d.hat) {
    // investigator's fedora
    const hat = mesh(G('fedora', () => new MB().cyl(3.4, 3.4, 0.5, 0x3a2a1c, 0, 0, 0, 14).cyl(1.9, 2.2, 2.4, 0x3a2a1c, 0, 0.4, 0, 12).cyl(2.25, 2.25, 0.6, 0x1a1a1a, 0, 0.9, 0, 12)));
    hat.position.set(0, 15.2 / UNIT_VIS, 0); root.add(hat);
  }
  if (d.bag) {
    // thief's loot sack
    const bag = mesh(G('lootbag', () => new MB().sph(3, 0x8a7a55, 0, 0, 0, 1, 1.1, 1, 8).cyl(0.8, 1.2, 1.4, 0x6a5a40, 0, 2.8, 0, 8)));
    bag.position.set(-3.4 / UNIT_VIS, 9.5 / UNIT_VIS, 0); root.add(bag);
  }
  if (d.tube) {
    const tube = mesh(G('rtube', () => new MB().cylX(0.9, 10, C.olive, -4, 0, 0).cylX(1.15, 1, C.dark, 5.6, 0, 0)));
    tube.position.set(0, 10.2 / UNIT_VIS, 1.6); root.add(tube);
  }
  if (d.rack) {
    const turret = grp(-3 / UNIT_VIS, r.h - 0.6, 0), rack = grp(0, 2, 0);
    turret.add(mesh(G('mlt', () => new MB().cyl(3, 3.6, 2.2, C.dark, 0, 0, 0, 10))));
    rack.add(mesh(G('mlr' + team, () => {
      const b = new MB().box(15, 5.6, 9, C.olive, 1, -1, 0).box(15.2, 1, 9.2, TEAM[team], 1, 3.4, 0);
      for (const y of [0.2, 2.6]) for (const z of [-2.8, 0, 2.8]) b.add(new THREE.ConeGeometry(1.05, 2.6, 8), 0xe8e8e0, 9.6, y, z, 0, 0, -Math.PI / 2);
      return b;
    })));
    rack.rotation.z = 0.42; turret.add(rack); turret.scale.setScalar(0.8); root.add(turret);
    r.turret = turret;
  }
  if (d.rotor) {
    // motion-blurred main rotor + tail rotor
    if (!rotorMat) {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 63);
      gr.addColorStop(0, 'rgba(40,40,40,.55)'); gr.addColorStop(0.8, 'rgba(40,40,40,.22)'); gr.addColorStop(0.97, 'rgba(30,30,30,.35)'); gr.addColorStop(1, 'rgba(30,30,30,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      g.strokeStyle = 'rgba(20,20,20,.5)'; g.lineWidth = 5;
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.3; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * 62, 64 + Math.sin(a) * 62); g.stroke(); }
      rotorMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, side: THREE.DoubleSide });
    }
    const rotor = grp(0, r.h * 0.92, 0);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(d.rotor / UNIT_VIS, 32).rotateX(-Math.PI / 2), rotorMat);
    rotor.add(disc); root.add(rotor);
    r.rotor = rotor; r.tail = grp();
  }
  if (type === 'jet') { root.rotation.order = 'YXZ'; r.jet = true; }
  if (type === 'heli') root.rotation.order = 'YXZ';
  if (type === 'gunboat' || type === 'destroyer') r.ship = true;
  if (type === 'harvester') r.harv = true;
  return r;
}
let rotorMat = null;
function partModel(p, team) {
  const t = GLTF[p.f];
  const o = t.scene.clone(true), dd = { bld: true };
  o.traverse(m => { if (m.isMesh) { m.material = teamMat(m.material, team, dd); m.castShadow = true; m.receiveShadow = true; } });
  o.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(o), sz = box.getSize(new THREE.Vector3()), ct = box.getCenter(new THREE.Vector3());
  const k = p.h ? p.h / sz.y : p.len / Math.max(sz.x, sz.z);
  o.position.sub(ct); o.position.y += sz.y / 2;
  const g = new THREE.Group(); g.add(o); o.scale.setScalar(1);
  g.scale.setScalar(k);
  let yaw = p.yaw || 0;
  if (p.along && sz.z > sz.x) yaw += Math.PI / 2;
  g.rotation.y = yaw;
  return { g, h: sz.y * k };
}
function padGeo(type, team) {
  const d = BUILDINGS[type], w = d.w * TILE, h = d.h * TILE, tc = TEAM[team];
  return G('pad' + type + team, () => {
    const b = new MB().box(w - 2, 2, h - 2, C.concD, 0, 0, 0).box(w - 2.2, 0.3, 3, tc, 0, 2, h / 2 - 3).box(3, 0.3, h - 8, tc, -w / 2 + 3, 2, 0);
    if (type === 'hq') b.cyl(13, 13, 0.4, 0x4c4e4b, -28, 2, 26, 24).box(2, 0.3, 11, C.white, -32, 2.3, 26).box(2, 0.3, 11, C.white, -24, 2.3, 26).box(8, 0.3, 2, C.white, -28, 2.3, 26);
    if (type === 'refinery') { b.box(36, 0.5, 18, C.yellow, 20, 2, 18); for (let k = 0; k < 4; k++) b.box(2.4, 0.55, 18.2, C.black, 8 + k * 8, 2, 18); }
    if (type === 'factory') b.box(50, 0.3, 30, 0x777a7c, 0, 2, 30).box(1, 0.35, 30, C.yellow, -22, 2, 30).box(1, 0.35, 30, C.yellow, 22, 2, 30);
    if (type === 'radar') b.box(56, 0.3, 56, 0x6f716e, 0, 2, 0);
    return b;
  });
}
function realBuilding(type, team) {
  const def = BUILD_DEF[type];
  let r, parts;
  if (def === 'proc') { r = mBuilding(type, team); parts = BUILD_DEF[type + 'Parts'] || []; }
  else { r = { obj: new THREE.Group() }; r.obj.add(mesh(padGeo(type, team))); parts = def; }
  const placed = [];
  let holder = r.obj;
  if (parts.some(p => p.water)) { r.inner = new THREE.Group(); r.obj.add(r.inner); holder = r.inner; }
  for (const p of parts) {
    const m = partModel(p, team);
    const y = 2 + (p.top !== undefined ? placed[p.top].h : 0);
    m.g.position.set(p.x, y, p.z);
    (p.water || p.top !== undefined ? holder : (r.inner || r.obj)).add(m.g);
    placed.push(m);
    if (p.spin) { r.spinners = r.spinners || []; r.spinners.push({ g: m.g, v: p.spin }); }
    if (p.steam) r.steam = [[p.x + 8, y + m.h * 0.98, p.z - 10], [p.x + 16, y + m.h * 0.98, p.z - 10]];
    if (p.smoke) r.chimney = [p.x, y + m.h, p.z];
  }
  r.real = true;
  return r;
}

function makeModel(type, team) {
  if (modelsReady && MODEL_DEF[type]) { try { return realModel(type, team); } catch (e) { console.warn('model failed', type, e); } }
  if (modelsReady && BUILD_DEF[type]) { try { return realBuilding(type, team); } catch (e) { console.warn('building model failed', type, e); } }
  switch (type) {
    case 'rifle': case 'rocket': return mInfantry(type, team);
    case 'jeep': return mJeep(team);
    case 'tank': return mTank(team, false);
    case 'heavy': return mTank(team, true);
    case 'harvester': return mHarv(team);
    case 'wolf': case 'bear': case 'awolf': case 'pbear': case 'scorpion': case 'croc': case 'tiger': case 'hyena': case 'boar': {
      const big = /bear|croc/.test(type), c0 = { bear: 0x5a3e28, pbear: 0xe8e8e0, awolf: 0xd8dade, scorpion: 0x4a3a24, croc: 0x3e4a2a, tiger: 0xd07a28, hyena: 0x8a7050, boar: 0x4a3e34 }[type] || 0x7a7a74;
      const g = new THREE.Group();
      g.add(mesh(G('ani' + type, () => new MB().box(12, 5, 5, c0, 0, 4, 0).box(5, 4, 4, c0, 7, 6, 0).box(2, 4, 1.5, c0, 4, 0, 1.6).box(2, 4, 1.5, c0, 4, 0, -1.6)
        .box(2, 4, 1.5, c0, -4, 0, 1.6).box(2, 4, 1.5, c0, -4, 0, -1.6))));
      if (big) g.scale.setScalar(1.6);
      return { obj: g, inf: true, animal: true };
    }
    case 'mlauncher': return mML(team);
    case 'heli': return mHeli(team);
    case 'jet': return mJet(team);
    case 'gunboat': return mGunboat(team);
    case 'destroyer': return mDestroyer(team);
    default: return mBuilding(type, team);
  }
}

/* ------------------------------------------------------------ terrain */
const hash2 = (x, y, s) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 982451653)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
const fbm = (x, y, s) => vnoise(x, y, s) * 0.6 + vnoise(x * 2.1, y * 2.1, s + 1) * 0.3 + vnoise(x * 4.3, y * 4.3, s + 2) * 0.1;
let HGT = new Float32Array(HN * HN);
function heightAt(x, y) {
  let fx = x / TILE * HR, fy = y / TILE * HR;
  fx = fx < 0 ? 0 : fx > HN - 1.001 ? HN - 1.001 : fx; fy = fy < 0 ? 0 : fy > HN - 1.001 ? HN - 1.001 : fy;
  const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, k = j * HN + i;
  return (HGT[k] * (1 - u) + HGT[k + 1] * u) * (1 - v) + (HGT[k + HN] * (1 - u) + HGT[k + HN + 1] * u) * v;
}
function blur(src) {
  const out = new Float32Array(MAP_N), K = [1, 2, 1];
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    let s = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = Math.min(MAP_W - 1, Math.max(0, x + dx)), yy = Math.min(MAP_H - 1, Math.max(0, y + dy));
      s += src[yy * MAP_W + xx] * K[dx + 1] * K[dy + 1];
    }
    out[y * MAP_W + x] = s / 16;
  }
  return out;
}
function samp(a, fx, fy) {
  let x = fx - 0.5, y = fy - 0.5;
  x = Math.max(0, Math.min(MAP_W - 1.001, x)); y = Math.max(0, Math.min(MAP_H - 1.001, y));
  const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * MAP_W + i;
  return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + MAP_W] * (1 - u) + a[k + MAP_W + 1] * u) * v;
}
function buildHeights(map) {
  const T = map.terrain, s = map.seed & 0xffff;
  const wm = new Float32Array(MAP_N), rm = new Float32Array(MAP_N);
  for (let i = 0; i < MAP_N; i++) { wm[i] = T[i] === WATER ? 1 : 0; rm[i] = T[i] === ROCK ? 1 : 0; }
  const wb = blur(blur(wm)), rb = blur(rm);
  HGT = new Float32Array(HN * HN);
  for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) {
    const fx = i / HR, fy = j / HR;
    const wf = samp(wb, fx, fy), rf = samp(rb, fx, fy);
    let h = 0;
    const wn = wf + (vnoise(fx * 1.7, fy * 1.7, s + 3) - 0.5) * 0.1;
    if (wn > 0.4) h -= Math.pow(Math.min(1, (wn - 0.4) / 0.42), 0.75) * 18;
    if (rf > 0.16) h += Math.pow(Math.min(1, (rf - 0.16) / 0.6), 0.75) * (16 + 30 * fbm(fx * 0.35, fy * 0.35, s));
    const x0 = Math.max(0, i % HR === 0 ? i / HR - 1 : Math.floor(i / HR)), x1 = Math.min(MAP_W - 1, Math.floor(i / HR));
    const y0 = Math.max(0, j % HR === 0 ? j / HR - 1 : Math.floor(j / HR)), y1 = Math.min(MAP_H - 1, Math.floor(j / HR));
    let pass = false;
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) { const t = T[ty * MAP_W + tx]; if (t === GRASS || t === SAND) pass = true; }
    if (pass) h = Math.max(-1.6, Math.min(1.0, h)) + (vnoise(fx * 1.3, fy * 1.3, s + 7) - 0.5) * 1.1;
    HGT[j * HN + i] = h;
  }
}
const TERRAIN_TEX = `
  vec2 tp1 = wp / 150.0, tp2 = mat2(0.8, -0.6, 0.6, 0.8) * wp / 410.0 + 0.37;
  float tb = smoothstep(0.3, 0.7, vnoise(wp * 0.004));
  #define TS(t) mix(texture2D(t, tp1), texture2D(t, tp2), tb * 0.55)
  vec3 xG = TS(tG).rgb * kG, xS = TS(tS).rgb * kS, xR = texture2D(tR, wp / 120.0).rgb * kR, xD = TS(tD).rgb * kD;
`;
const TERRAIN_FRAG = `
  vec2 wp = vW.xz;
  vec2 uv = wp / vec2(${WW}.0, ${WH}.0);
  vec2 wq = vec2(vnoise(wp * 0.035), vnoise(wp * 0.035 + 31.7)) - 0.5;
  vec4 m = texture2D(uMask, uv + wq * ${(14 / WW).toFixed(6)});
  float n1 = vnoise(wp * 0.006), n2 = vnoise(wp * 0.03), n3 = vnoise(wp * 0.17), n4 = vnoise(wp * 0.7);
  vec3 grass = mix(uGrassA, uGrassB, n1);
  grass = mix(grass, uDry, smoothstep(0.55, 0.8, n1 * 0.55 + n2 * 0.45) * 0.6);
  grass *= 0.84 + 0.22 * n3 + 0.12 * n4;
  vec3 sandc = mix(uSandA, uSandB, n2) * (0.88 + 0.14 * n3 + 0.06 * n4);
  vec3 rockc = mix(uRockA, uRockB, n2) * (0.76 + 0.32 * n3 + 0.12 * n4);
  rockc *= 0.9 + 0.2 * smoothstep(0.3, 0.7, vnoise(vec2(wp.x * 0.02, vW.y * 0.25)));
  vec3 bed = mix(uBed, uBed * 0.6, smoothstep(-4.0, -14.0, vW.y));
  vec3 dirt = uDirt * (0.82 + 0.22 * n3 + 0.1 * n4);
  float slope = 1.0 - normalize(vTN).y;
  vec3 c = grass;
  c = mix(c, sandc, smoothstep(0.3, 0.65, m.b));
  c = mix(c, dirt, smoothstep(0.02, 0.35, m.a) * 0.85);
  c = mix(c, bed, smoothstep(-1.4, -3.5, vW.y));
  c = mix(c, rockc, clamp(smoothstep(0.35, 0.7, m.g) * smoothstep(1.0, 4.0, vW.y) + smoothstep(0.15, 0.45, slope) * step(1.5, vW.y), 0.0, 1.0));
  float foam = smoothstep(1.2, 0.0, abs(vW.y - (${(WATER_Y + 0.3).toFixed(2)}))) * smoothstep(0.3, 0.7, vnoise(wp * 0.15 + uTime * 0.6));
  c = mix(c, vec3(0.86, 0.88, 0.85), foam * 0.45);
  float cl = smoothstep(0.52, 0.8, vnoise(wp * 0.0017 + uTime * vec2(0.016, 0.007)) * 0.7 + vnoise(wp * 0.005 + uTime * vec2(0.02, 0.012)) * 0.3);
  c *= 1.0 - cl * 0.24;
  diffuseColor.rgb = pow(c, vec3(2.2));
  if (uTexOn > 0.5) {
    ${TERRAIN_TEX}
    float wS = smoothstep(0.3, 0.65, m.b), wD = smoothstep(0.02, 0.35, m.a) * 0.85, wB = smoothstep(-1.4, -3.5, vW.y);
    float wR = clamp(smoothstep(0.35, 0.7, m.g) * smoothstep(1.0, 4.0, vW.y) + smoothstep(0.15, 0.45, slope) * step(1.5, vW.y), 0.0, 1.0);
    vec3 t = xG * (0.85 + 0.3 * n1);
    t = mix(t, xS, wS); t = mix(t, xD, wD); t = mix(t, xS * 0.55 + xD * 0.2, wB); t = mix(t, xR, wR);
    t = mix(t, pow(vec3(0.86, 0.88, 0.85), vec3(2.2)), foam * 0.45);
    t *= 1.0 - cl * 0.24;
    diffuseColor.rgb = t;
    ifRough = mix(0.95, 0.88, wR); ifRough = mix(ifRough, 0.45, wB);
#ifndef IF_LOW
    vec3 q1 = texture2D(nG, tp1).xyz * 2.0 - 1.0;
    q1 = mix(q1, texture2D(nS, tp1).xyz * 2.0 - 1.0, wS); q1 = mix(q1, texture2D(nD, tp1).xyz * 2.0 - 1.0, max(wD, wB));
    q1 = mix(q1, texture2D(nR, wp / 120.0).xyz * 2.0 - 1.0, wR);
    ifN = normalize(vec3(q1.xy * 1.15, q1.z));
#endif
  }`;
function terrainMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.94, metalness: 0 });
  m.onBeforeCompile = sh => {
    sh.uniforms.uFog = fogU; sh.uniforms.uFogOn = fogOn; sh.uniforms.uMask = maskU; sh.uniforms.uTime = timeU;
    sh.uniforms.uGrassA = PAL.grassA; sh.uniforms.uGrassB = PAL.grassB; sh.uniforms.uDry = PAL.dry; sh.uniforms.uSandA = PAL.sandA; sh.uniforms.uSandB = PAL.sandB;
    sh.uniforms.uRockA = PAL.rockA; sh.uniforms.uRockB = PAL.rockB; sh.uniforms.uBed = PAL.bed; sh.uniforms.uDirt = PAL.dirt;
    Object.assign(sh.uniforms, TEXU); sh.uniforms.uWet = wetU;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vTN; varying vec2 vFogUv;')
      .replace('#include <project_vertex>', `#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz; vTN = normal; vFogUv = vW.xz / vec2(${WW}.0, ${WH}.0);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uFog; uniform sampler2D uMask; uniform float uFogOn; uniform float uTime; varying vec3 vW; varying vec3 vTN; varying vec2 vFogUv;\n' +
        'uniform vec3 uGrassA, uGrassB, uDry, uSandA, uSandB, uRockA, uRockB, uBed, uDirt;\n' +
        'uniform sampler2D tG, tS, tR, tD, nG, nS, nR, nD; uniform vec3 kG, kS, kR, kD; uniform float uTexOn; uniform float uWet;\n' + NOISE)
      .replace('#include <map_fragment>', 'vec3 ifN = vec3(0.0, 0.0, 1.0); float ifRough = 0.94;\n' + TERRAIN_FRAG)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(ifRough, 0.38, uWet * 0.8); diffuseColor.rgb *= 1.0 - uWet * 0.28;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 Nw = normalize(vTN); vec3 Tw = normalize(vec3(1.0, 0.0, 0.0) - Nw * Nw.x); vec3 Bw = normalize(vec3(0.0, 0.0, 1.0) - Nw * Nw.z);
          vec3 nw = normalize(Tw * ifN.x + Bw * ifN.y + Nw * ifN.z); normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz); }`)
      .replace('#include <dithering_fragment>', FOG_APPLY);
  };
  m.defines = m.defines || {};
  return m;
}
function dataTex(data, w, h, wrap) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
  if (wrap) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; }
  t.needsUpdate = true;
  return t;
}
function waterNormals() {
  const N = 128, d = new Uint8Array(N * N * 4), TAU = Math.PI * 2;
  const W = [[3, 1, 0.9, 0], [-2, 5, 0.6, 1.3], [7, -4, 0.35, 2.1], [11, 9, 0.2, 0.4], [-13, 6, 0.15, 3]];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let dx = 0, dy = 0;
    for (const [a, b, amp, ph] of W) { const c = Math.cos(TAU * (a * x + b * y) / N + ph) * amp * TAU / N; dx += c * a; dy += c * b; }
    const nx = -dx * 3, ny = -dy * 3, l = Math.hypot(nx, ny, 1), i = (y * N + x) * 4;
    d[i] = (nx / l * 0.5 + 0.5) * 255; d[i + 1] = (ny / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  return dataTex(d, N, N, true);
}

/* ------------------------------------------------------------ particles */
const PVS = `attribute float size; attribute vec4 rgba; attribute float rot; uniform float uScale; varying vec4 vC; varying float vR;
void main(){ vC = rgba; vR = rot; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`;
const PFS = `uniform float uGamma; uniform sampler2D tex; varying vec4 vC; varying float vR;
void main(){ vec2 p = gl_PointCoord - 0.5; float c = cos(vR), s = sin(vR); p = mat2(c, -s, s, c) * p + 0.5;
  vec4 t = texture2D(tex, p); if (t.a < 0.01) discard;
  gl_FragColor = vec4(pow(vC.rgb, vec3(uGamma)) * (uGamma > 1.5 ? 1.6 : 1.0) * t.rgb, vC.a * t.a); }`;
function particleTex(kind) {
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), R = mulberry32(kind === 'smoke' ? 7 : 11);
  if (kind === 'smoke') {
    for (let i = 0; i < 26; i++) {
      const a = R() * 6.283, d = R() * 26, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, r = 14 + R() * 22, v = Math.round(200 + R() * 55);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(' + v + ',' + v + ',' + v + ',0.32)'); gr.addColorStop(1, 'rgba(' + v + ',' + v + ',' + v + ',0)');
      g.fillStyle = gr; g.fillRect(0, 0, N, N);
    }
  } else {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 62);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,240,210,0.85)'); gr.addColorStop(0.6, 'rgba(255,200,140,0.3)'); gr.addColorStop(1, 'rgba(255,160,80,0)');
    g.fillStyle = gr; g.fillRect(0, 0, N, N);
    for (let i = 0; i < 10; i++) {
      const a = R() * 6.283, x = 64 + Math.cos(a) * 18, y = 64 + Math.sin(a) * 18, r = 10 + R() * 18;
      const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(255,230,180,0.35)'); q.addColorStop(1, 'rgba(255,200,120,0)');
      g.fillStyle = q; g.fillRect(0, 0, N, N);
    }
  }
  const im = g.getImageData(0, 0, N, N), d = im.data;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const r = Math.hypot(x - 63.5, y - 63.5) / 64, k = Math.max(0, 1 - r * r); d[(y * N + x) * 4 + 3] *= k; }
  g.putImageData(im, 0, 0);
  return new THREE.CanvasTexture(c);
}
const pScale = { value: 1 }, pGamma = { value: 1 };
class PSys {
  constructor(max, additive) {
    this.max = max; this.list = [];
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.size = new Float32Array(max); this.rot = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    this.aP = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aC = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.aS = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aR = new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aP); g.setAttribute('rgba', this.aC); g.setAttribute('size', this.aS); g.setAttribute('rot', this.aR);
    g.setDrawRange(0, 0);
    const m = new THREE.ShaderMaterial({ uniforms: { uScale: pScale, uGamma: pGamma, tex: { value: particleTex(additive ? 'fire' : 'smoke') } }, vertexShader: PVS, fragmentShader: PFS, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = additive ? 3 : 2;
    this.geo = g;
  }
  add(x, y, z, vx, vy, vz, life, s, grow, c0, c1, a, drag = 1, grav = 0) {
    if (this.list.length >= this.max) return;
    this.list.push({ x, y, z, vx, vy, vz, life, t: 0, s, grow, c0, c1, a, drag, g: grav, floor: grav > 0 ? heightAt(x, z) + 0.5 : -1e9, r: Math.random() * 6.283, rs: (Math.random() - 0.5) * 1.6 });
  }
  update(dt) {
    const L = this.list, P = this.pos, Cc = this.col, Sz = this.size;
    let n = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      p.t += dt;
      if (p.t >= p.life) continue;
      const dr = Math.max(0, 1 - p.drag * dt);
      p.vx *= dr; p.vy *= dr; p.vz *= dr; p.vy -= p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < p.floor) { p.y = p.floor; p.vy *= -0.3; p.vx *= 0.5; p.vz *= 0.5; }
      p.s += p.grow * dt;
      const k = p.t / p.life, a = p.a * Math.min(1, k * 10) * (1 - k);
      P[n * 3] = p.x; P[n * 3 + 1] = p.y; P[n * 3 + 2] = p.z; Sz[n] = p.s; p.r += p.rs * dt; this.rot[n] = p.r;
      Cc[n * 4] = p.c0[0] + (p.c1[0] - p.c0[0]) * k; Cc[n * 4 + 1] = p.c0[1] + (p.c1[1] - p.c0[1]) * k; Cc[n * 4 + 2] = p.c0[2] + (p.c1[2] - p.c0[2]) * k; Cc[n * 4 + 3] = a;
      L[n++] = p;
    }
    L.length = n;
    this.geo.setDrawRange(0, n);
    this.aP.needsUpdate = this.aC.needsUpdate = this.aS.needsUpdate = this.aR.needsUpdate = true;
  }
}
let FIRE, SMOKE;
const COL = {
  flash: [1, 0.95, 0.8], fire0: [1, 0.78, 0.38], fire1: [0.75, 0.18, 0.03], smoke0: [0.16, 0.15, 0.14], smoke1: [0.42, 0.4, 0.38],
  debris: [0.1, 0.09, 0.08], spark0: [1, 0.9, 0.55], spark1: [1, 0.4, 0.1], steam: [0.86, 0.86, 0.86], dust0: [0.5, 0.44, 0.33], dust1: [0.6, 0.55, 0.45],
  white: [0.92, 0.92, 0.9], gold: [1, 0.8, 0.3],
};
const rnd = (a, b) => a + Math.random() * (b - a);

/* ------------------------------------------------------------ post-processing */
const QV = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
let post = null;
function postMat(fs, uniforms) { return new THREE.ShaderMaterial({ vertexShader: QV, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false }); }
function makePost() {
  const gl2 = renderer.capabilities.isWebGL2;
  const hf = gl2 && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
  const type = hf ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const main = new THREE.WebGLRenderTarget(4, 4, { type, samples: gl2 ? 4 : 0 });
  main.depthTexture = new THREE.DepthTexture(4, 4);
  main.depthTexture.type = THREE.UnsignedIntType;
  const aoA = new THREE.WebGLRenderTarget(4, 4), aoB = new THREE.WebGLRenderTarget(4, 4);
  const K = [], KR = mulberry32(99);
  for (let i = 0; i < 12; i++) {
    const a = KR() * Math.PI * 2, z = 0.15 + KR() * 0.85, r = Math.sqrt(1 - z * z), sc = 0.25 + 0.75 * ((i + 1) / 12) ** 2;
    K.push(new THREE.Vector3(Math.cos(a) * r * sc, Math.sin(a) * r * sc, z * sc));
  }
  const ssao = postMat(`uniform sampler2D tD; uniform mat4 uP; uniform mat4 uI; uniform vec3 uK[12]; uniform vec2 uT; uniform float uR; varying vec2 vUv;
    vec3 vp(vec2 uv){ float d = texture2D(tD, uv).x; vec4 c = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); vec4 v = uI * c; return v.xyz / v.w; }
    float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      float d0 = texture2D(tD, vUv).x;
      if (d0 >= 0.9999) { gl_FragColor = vec4(1.0); return; }
      vec3 P = vp(vUv), Px = vp(vUv + vec2(uT.x, 0.0)), Py = vp(vUv + vec2(0.0, uT.y));
      vec3 N = normalize(cross(Px - P, Py - P)); if (dot(N, -P) < 0.0) N = -N;
      float a = hh(gl_FragCoord.xy) * 6.2831; vec3 rr = vec3(cos(a), sin(a), 0.3);
      vec3 T = normalize(rr - N * dot(rr, N)), B = cross(N, T);
      float occ = 0.0;
      for (int i = 0; i < 12; i++) {
        vec3 S = P + (T * uK[i].x + B * uK[i].y + N * uK[i].z) * uR;
        vec4 q = uP * vec4(S, 1.0); vec2 su = q.xy / q.w * 0.5 + 0.5;
        float sz = vp(su).z;
        occ += (sz >= S.z + 0.8 ? 1.0 : 0.0) * smoothstep(0.0, 1.0, uR / max(0.001, abs(P.z - sz)));
      }
      gl_FragColor = vec4(vec3(clamp(1.0 - occ / 12.0 * 1.25, 0.0, 1.0)), 1.0); }`,
    { tD: { value: main.depthTexture }, uP: { value: new THREE.Matrix4() }, uI: { value: new THREE.Matrix4() }, uK: { value: K }, uT: { value: new THREE.Vector2() }, uR: { value: 16 } });
  const a = new THREE.WebGLRenderTarget(4, 4, { type }), b = new THREE.WebGLRenderTarget(4, 4, { type });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false; qs.add(quad);
  const bright = postMat('uniform sampler2D t; varying vec2 vUv; void main(){ vec3 c = texture2D(t, vUv).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(0.75, 1.6, l), 1.0); }', { t: { value: null } });
  const blur = postMat(`uniform sampler2D t; uniform vec2 d; varying vec2 vUv;
    void main(){ vec3 c = texture2D(t, vUv).rgb * 0.227;
      c += (texture2D(t, vUv + d * 1.385).rgb + texture2D(t, vUv - d * 1.385).rgb) * 0.316;
      c += (texture2D(t, vUv + d * 3.231).rgb + texture2D(t, vUv - d * 3.231).rgb) * 0.07;
      gl_FragColor = vec4(c, 1.0); }`, { t: { value: null }, d: { value: new THREE.Vector2() } });
  const final = postMat(`uniform sampler2D tS; uniform sampler2D tB; uniform sampler2D tA; uniform float uExp; varying vec2 vUv;
    vec3 ifRrtFit(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
    vec3 ifAces(vec3 c){
      const mat3 I = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
      const mat3 O = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
      c *= uExp / 0.6; c = I * c; c = ifRrtFit(c); c = O * c; return clamp(c, 0.0, 1.0); }
    vec3 ifSrgb(vec3 c){ return mix(pow(c, vec3(0.41666)) * 1.055 - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308)))); }
    void main(){
      float ao = texture2D(tA, vUv).r;
      vec3 c = texture2D(tS, vUv).rgb * mix(1.0, ao, 0.9) + texture2D(tB, vUv).rgb * 0.9;
      c = ifSrgb(ifAces(c));
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, 1.14);
      c = (c - 0.5) * 1.07 + 0.5;
      c *= vec3(1.02, 1.0, 0.97);
      vec2 v = vUv - 0.5; c *= 1.0 - dot(v, v) * 0.55;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0); }`, { tS: { value: null }, tB: { value: null }, tA: { value: null }, uExp: { value: 1.05 } });
  post = { main, a, b, quad, qs, qc, bright, blur, final, ssao, aoA, aoB };
}
function sizePost() {
  if (!post) return;
  const w = Math.max(4, Math.round(VW * PR)), h = Math.max(4, Math.round(VH * PR));
  post.main.setSize(w, h); post.a.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2)); post.b.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2));
  post.aoA.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1)); post.aoB.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1));
  post.ssao.uniforms.uT.value.set(2 / w, 2 / h);
}
function pass(mat, target) { post.quad.material = mat; renderer.setRenderTarget(target); renderer.render(post.qs, post.qc); }
function renderPost() {
  const P = post;
  renderer.setRenderTarget(P.main); renderer.render(scene, camera);
  P.bright.uniforms.t.value = P.main.texture; pass(P.bright, P.a);
  const bw = P.a.width, bh = P.a.height;
  for (let i = 0; i < 2; i++) {
    P.blur.uniforms.t.value = P.a.texture; P.blur.uniforms.d.value.set((i + 1) / bw, 0); pass(P.blur, P.b);
    P.blur.uniforms.t.value = P.b.texture; P.blur.uniforms.d.value.set(0, (i + 1) / bh); pass(P.blur, P.a);
  }
  // ambient occlusion (half resolution, blurred)
  P.ssao.uniforms.uP.value.copy(camera.projectionMatrix); P.ssao.uniforms.uI.value.copy(camera.projectionMatrixInverse);
  pass(P.ssao, P.aoA);
  P.blur.uniforms.t.value = P.aoA.texture; P.blur.uniforms.d.value.set(1.2 / P.aoA.width, 0); pass(P.blur, P.aoB);
  P.blur.uniforms.t.value = P.aoB.texture; P.blur.uniforms.d.value.set(0, 1.2 / P.aoA.height); pass(P.blur, P.aoA);
  P.final.uniforms.tS.value = P.main.texture; P.final.uniforms.tB.value = P.a.texture; P.final.uniforms.tA.value = P.aoA.texture;
  pass(P.final, null);
}
function setQuality(q) {
  QUAL = q === 'low' ? 'low' : 'high';
  if (!renderer) return;
  if (QUAL === 'high' && !post) { try { makePost(); } catch (e) { post = null; } }
  pGamma.value = QUAL === 'high' && post ? 2.2 : 1;
  if (terrainMesh) { const m = terrainMesh.material; if (QUAL === 'low') m.defines.IF_LOW = 1; else delete m.defines.IF_LOW; m.needsUpdate = true; }
  const sm = QUAL === 'high' ? (LOW ? 2048 : 4096) : 1024;
  if (sun.shadow.mapSize.x !== sm) { sun.shadow.mapSize.set(sm, sm); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  resize(VW, VH);
}

/* ------------------------------------------------------------ scene state */
let terrainMesh = null, waterMesh = null, waterNrm = null, decor = [], oreMesh = null, oreSnap = null, oreT = 0, maskData = null;
let fogData = null, fogCur = new Float32Array(MAP_N), fogTgt = new Float32Array(MAP_N), fogFresh = true;
const ents3 = new Map(), wrecks = [], shots = [], markers = [], lights = [];
let decalMesh = null, decalN = 0, tracer = null, frameNo = 0, ghost = null, rocketGeo = null;
const tmpV = new THREE.Vector3(), tmpM = new THREE.Matrix4(), ray = new THREE.Raycaster(), v2 = new THREE.Vector2();

// sky light for reflections (water, metal), tinted per map theme
function makeEnv(th) {
  try {
    const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene();
    const sg = new THREE.SphereGeometry(100, 32, 16), cols = [], p = sg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 100, c = new THREE.Color(), k = Math.max(0, y);
      if (y > 0) c.setRGB(th.horizon[0] + (th.sky[0] - th.horizon[0]) * k, th.horizon[1] + (th.sky[1] - th.horizon[1]) * k, th.horizon[2] + (th.sky[2] - th.horizon[2]) * k, THREE.SRGBColorSpace);
      else c.setRGB(th.ground[0], th.ground[1], th.ground[2], THREE.SRGBColorSpace);
      c.multiplyScalar(0.38);
      cols.push(c.r, c.g, c.b);
    }
    sg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    es.add(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const sunBall = new THREE.Mesh(new THREE.SphereGeometry(6, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(12, 11, 9) }));
    sunBall.position.set(-50, 80, 40); es.add(sunBall);
    const old = envTex;
    envTex = pm.fromScene(es, 0.02).texture;
    scene.environment = envTex;
    if (iconScene) iconScene.environment = envTex;
    if (old) old.dispose();
    pm.dispose();
  } catch (e) { envTex = null; }
}
function applyTheme(th) {
  TH = th;
  for (const k in PAL) PAL[k].value.set(th[k][0], th[k][1], th[k][2]); // shader converts to linear
  makeEnv(th);
  useLayers(Object.keys(THEMES).find(k => THEMES[k].grassA === th.grassA) || 'temperate');
  sun.color.setHex(th.sun); sun.intensity = th.sunI; baseSunI = th.sunI; baseHemiI = hemi.intensity = (envTex ? 0.35 : 1.1) * ((TOD[WX.tod] || TOD.day).hemi);
  hemi.color.setHex(th.hemiS); hemi.groundColor.setHex(th.hemiG);
  scene.fog.color.setHex(th.haze);
  renderer.setClearColor(th.haze);
  if (skirt) skirt.setHex(th.haze).multiplyScalar(0.55);
  MAT.boulder.color.setHex(th.boulder);
}

function init(canvas, hooks) {
  H = hooks;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !LOW || (window.devicePixelRatio || 1) < 2, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x07090c);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(FOV, 1, 5, 9000);
  makeMaterials();
  const fd = new Uint8Array(MAP_N * 4); fogData = fd;
  fogU.value = dataTex(fd, MAP_W, MAP_H);
  maskData = new Uint8Array(MAP_N * 4); maskU.value = dataTex(maskData, MAP_W, MAP_H);
  makeEnv(TH);
  hemi = new THREE.HemisphereLight(0xcfe0ff, 0x4a4030, envTex ? 0.35 : 1.1);
  scene.add(hemi);
  scene.fog = new THREE.Fog(0xa9bccf, 2000, 6000);
  sun = new THREE.DirectionalLight(0xfff0d8, 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.5;
  sun.shadow.camera.near = 10; sun.shadow.camera.far = 4000;
  scene.add(sun); scene.add(sun.target);
  for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xffa050, 0, 220, 1); scene.add(l); lights.push({ l, t: 1, life: 1, I: 0 }); }
  FIRE = new PSys(LOW ? 700 : 1400, true); SMOKE = new PSys(LOW ? 900 : 1800, false);
  scene.add(SMOKE.points); scene.add(FIRE.points);
  // decals (scorch marks)
  const dc = document.createElement('canvas'); dc.width = dc.height = 64;
  const dg = dc.getContext('2d'), gr = dg.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, 'rgba(12,10,8,.9)'); gr.addColorStop(0.55, 'rgba(25,20,14,.55)'); gr.addColorStop(1, 'rgba(30,25,18,0)');
  dg.fillStyle = gr; dg.fillRect(0, 0, 64, 64);
  const dtex = new THREE.CanvasTexture(dc); dtex.colorSpace = THREE.SRGBColorSpace;
  decalMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    fogify(new THREE.MeshBasicMaterial({ map: dtex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })), 160);
  decalMesh.count = 0; decalMesh.frustumCulled = false; decalMesh.renderOrder = 1;
  scene.add(decalMesh);
  // tracers
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(600 * 3), 3).setUsage(THREE.DynamicDrawUsage));
  tg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(600 * 3), 3).setUsage(THREE.DynamicDrawUsage));
  tracer = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  tracer.frustumCulled = false; tracer.renderOrder = 4;
  scene.add(tracer);
  rocketGeo = new MB().cylX(0.9, 5, 0xd8d8d0, -2.5, 0, 0, 6).cylX(0.6, 1.5, 0xffb040, -3.6, 0, 0, 6).build();
  // far ground beyond the scenery ring
  const sk = new THREE.MeshBasicMaterial({ color: 0x5a6a70 }); skirt = sk.color;
  const M = MARGIN * TILE;
  for (const [x, z, w, d] of [[WW / 2, -M - 3000, WW + 2 * M + 12000, 6000], [WW / 2, WH + M + 3000, WW + 2 * M + 12000, 6000], [-M - 3000, WH / 2, 6000, WH + 2 * M], [WW + M + 3000, WH / 2, 6000, WH + 2 * M]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), sk); m.position.set(x, 60, z); scene.add(m);
  }
  setQuality(QUAL);
  loadModels();
}

function setWorld(w) {
  world = w;
  for (const r of ents3.values()) scene.remove(r.obj);
  ents3.clear();
  for (const wr of wrecks) scene.remove(wr.o);
  wrecks.length = 0; shots.length = 0;
  for (const m of markers) scene.remove(m.m);
  markers.length = 0;
  FIRE.list.length = 0; SMOKE.list.length = 0; decalMesh.count = 0; decalN = 0;
  if (!trackMesh) makeTracks();
  trackN = 0; trackMesh.count = 0; trackBorn.fill(-1e9);
  if (ghost) { scene.remove(ghost.g); ghost = null; }
  for (const o of [terrainMesh, waterMesh, oreMesh, outerMesh, grassMesh, ...decor]) if (o) { scene.remove(o); if (o !== oreMesh) o.geometry.dispose(); }
  decor = []; grassMesh = null; grassTiles = null;
  const map = w.map, T = map.terrain;
  applyTheme(todTheme(THEMES[map.theme] || THEMES.temperate));
  setupWeather(map.theme);
  TH = THEMES[map.theme] || THEMES.temperate;
  buildHeights(map);
  const geo = new THREE.PlaneGeometry(WW, WH, HN - 1, HN - 1);
  geo.rotateX(-Math.PI / 2); geo.translate(WW / 2, 0, WH / 2);
  const pos = geo.attributes.position;
  for (let k = 0; k < pos.count; k++) {
    const i = Math.round(pos.getX(k) / TILE * HR), j = Math.round(pos.getZ(k) / TILE * HR);
    pos.setY(k, HGT[j * HN + i]);
  }
  geo.computeVertexNormals();
  terrainMesh = new THREE.Mesh(geo, terrainMesh ? terrainMesh.material : terrainMaterial());
  if (QUAL === 'low') terrainMesh.material.defines.IF_LOW = 1;
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);
  buildOuter(map);
  for (let i = 0; i < MAP_N; i++) {
    maskData[i * 4] = T[i] === WATER ? 255 : 0; maskData[i * 4 + 1] = T[i] === ROCK ? 255 : 0;
    maskData[i * 4 + 2] = T[i] === SAND ? 255 : 0; maskData[i * 4 + 3] = Math.min(255, map.ore[i] / 1000 * 255 * 2);
  }
  maskU.value.needsUpdate = true;
  // water
  if (!waterNrm) waterNrm = waterNormals();
  waterNrm.repeat.set(28, 28);
  const wg = new THREE.PlaneGeometry(WW + MARGIN * TILE * 2, WH + MARGIN * TILE * 2).rotateX(-Math.PI / 2).translate(WW / 2, WATER_Y, WH / 2);
  buildHeightTex();
  waterMesh = new THREE.Mesh(wg, waterMesh ? waterMesh.material : waterMaterial());
  waterMesh.renderOrder = 1; waterMesh.receiveShadow = true;
  waterMesh.material.color.setHex(TH.water);
  scene.add(waterMesh);
  buildDecor(map);
  buildGrass(map);
  buildOre(map);
  fogFresh = true;
}

// Hills and forest around the playable area so the world doesn't end in a void.
let outerMesh = null, hgtTex = null, trackFadeT = 0;
const hgtU = { value: null };
// terrain height as a texture so the water shader knows how deep it is
function buildHeightTex() {
  const d = new Uint8Array(HN * HN * 4);
  for (let i = 0; i < HN * HN; i++) { const v = Math.max(0, Math.min(255, (HGT[i] + 24) / 80 * 255)); d[i * 4] = v; d[i * 4 + 3] = 255; }
  if (hgtTex) hgtTex.dispose();
  hgtTex = dataTex(d, HN, HN); hgtU.value = hgtTex;
}
function waterMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x1a5470, roughness: 0.06, metalness: 0.02, transparent: true, opacity: 1, normalMap: waterNrm, normalScale: new THREE.Vector2(0.55, 0.55), envMapIntensity: 1.8 });
  m.onBeforeCompile = sh => {
    sh.uniforms.uFog = fogU; sh.uniforms.uFogOn = fogOn; sh.uniforms.uHgt = hgtU; sh.uniforms.uTime = timeU;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFogUv; varying vec3 vWp;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vWp = (modelMatrix * vec4(transformed, 1.0)).xyz; vFogUv = vWp.xz / vec2(${WW}.0, ${WH}.0);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uFog; uniform sampler2D uHgt; uniform float uFogOn; uniform float uTime; varying vec2 vFogUv; varying vec3 vWp;\n' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec2 hu = clamp(vWp.xz / vec2(${WW}.0, ${WH}.0), 0.0, 1.0) * ${((HN - 1) / HN).toFixed(5)} + ${(0.5 / HN).toFixed(5)};
          float th = texture2D(uHgt, hu).r * 80.0 - 24.0;
          float dep = clamp((${WATER_Y}.0 - th) / 14.0, 0.0, 1.0);
          vec3 shallow = diffuseColor.rgb * vec3(1.6, 2.2, 1.9) + vec3(0.02, 0.05, 0.04);
          diffuseColor.rgb = mix(shallow, diffuseColor.rgb * 0.75, smoothstep(0.0, 0.8, dep));
          diffuseColor.a = mix(0.35, 0.93, smoothstep(0.0, 0.55, dep));
          float fn = vnoise(vWp.xz * 0.12 + vec2(uTime * 0.7, uTime * 0.4)) * 0.6 + vnoise(vWp.xz * 0.35 - uTime * 0.5) * 0.4;
          float foam = (1.0 - smoothstep(0.0, 0.16, dep)) * smoothstep(0.35, 0.75, fn);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.9, 0.92), foam * 0.75);
          diffuseColor.a = max(diffuseColor.a, foam * 0.9); }`)
      .replace('#include <dithering_fragment>', FOG_APPLY);
  };
  return m;
}
function outerH(x, z) {
  const cx = Math.max(0, Math.min(WW, x)), cz = Math.max(0, Math.min(WH, z));
  const d = Math.hypot(x - cx, z - cz) / TILE;
  const edge = heightAt(Math.max(1, Math.min(WW - 1, cx)), Math.max(1, Math.min(WH - 1, cz)));
  const wet = edge < WATER_Y - 1;
  const hill = Math.pow(d, 1.25) * 2.4 * (0.45 + fbm(x * 0.004, z * 0.004, 77)) * (wet ? Math.min(1, Math.max(0, d - 6) / 6) : 1);
  return edge * Math.max(0, 1 - d / 3) + hill;
}
function buildOuter(map) {
  const M = MARGIN, N = MAP_W + 2 * M;
  const geo = new THREE.PlaneGeometry(N * TILE, N * TILE, N, N);
  geo.rotateX(-Math.PI / 2); geo.translate(WW / 2, 0, WH / 2);
  const pos = geo.attributes.position;
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k), z = pos.getZ(k);
    const inside = x > 0.5 && x < WW - 0.5 && z > 0.5 && z < WH - 0.5;
    pos.setY(k, inside ? -45 : outerH(x, z));
  }
  geo.computeVertexNormals();
  outerMesh = new THREE.Mesh(geo, terrainMesh.material);
  outerMesh.receiveShadow = true;
  scene.add(outerMesh);
}

// Swaying grass tufts (one instanced draw call).
let grassMesh = null, grassTiles = null;
function grassMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    sh.uniforms.uFog = fogU; sh.uniforms.uFogOn = fogOn; sh.uniforms.uTime = timeU;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFogUv; uniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec4 ip = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float sw = sin(uTime * 1.8 + ip.x * 0.031 + ip.z * 0.017) * 0.32 + sin(uTime * 3.3 + ip.x * 0.09) * 0.1;
          transformed.x += sw * position.y; transformed.z += sw * 0.45 * position.y; }`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 fw = modelMatrix * instanceMatrix * vec4(transformed, 1.0); vFogUv = fw.xz / vec2(${WW}.0, ${WH}.0); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uFog; uniform float uFogOn; varying vec2 vFogUv;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
      .replace('#include <dithering_fragment>', FOG_APPLY);
  };
  return m;
}
let MAT_GRASS = null;
function buildGrass(map) {
  const dens = TH.veg * (QUAL === 'high' ? (LOW ? 2.2 : 3) : 0.9);
  if (dens <= 0) return;
  const R = mulberry32((map.seed ^ 0x6a55) >>> 0), T = map.terrain, list = [];
  grassTiles = new Map();
  for (let i = 0; i < MAP_N; i++) {
    if (map.ore[i] || (T[i] !== GRASS && !(TH.veg < 0.5 && T[i] === SAND))) continue;
    const tx = i % MAP_W, ty = (i / MAP_W) | 0;
    let n = Math.floor(dens) + (R() < dens % 1 ? 1 : 0);
    if (fbm(tx * 0.15, ty * 0.15, 31) < 0.42) n = Math.floor(n / 2);
    for (let k = 0; k < n; k++) {
      const x = (tx + R()) * TILE, z = (ty + R()) * TILE, s = 3 + R() * 3.5;
      if (!grassTiles.has(i)) grassTiles.set(i, []);
      grassTiles.get(i).push(list.length);
      list.push(placeM(x, heightAt(x, z) - 0.3, z, R() * 6, s * (0.8 + R() * 0.5), s, s * (0.8 + R() * 0.5)));
    }
  }
  if (!list.length) return;
  const g = new MB();
  for (let k = 0; k < 3; k++) g.add(new THREE.PlaneGeometry(0.35, 1).translate(0, 0.5, 0), 0xffffff, 0, 0, 0, 0, k * Math.PI / 3, 0);
  for (let k = 0; k < 3; k++) g.add(new THREE.PlaneGeometry(0.25, 0.7).translate(0, 0.35, 0), 0xffffff, 0.25, 0, 0.1, 0.25, k * Math.PI / 3 + 0.5, 0.3);
  const geo = g.build(), P = geo.attributes.position, Cc = geo.attributes.color, Nn = geo.attributes.normal;
  for (let k = 0; k < P.count; k++) {
    const t = Math.min(1, P.getY(k));
    Cc.setXYZ(k, (TH.vegA[0] + (TH.vegB[0] - TH.vegA[0]) * t) ** 2.2, (TH.vegA[1] + (TH.vegB[1] - TH.vegA[1]) * t) ** 2.2, (TH.vegA[2] + (TH.vegB[2] - TH.vegA[2]) * t) ** 2.2);
    Nn.setXYZ(k, 0, 1, 0);
  }
  if (!MAT_GRASS) MAT_GRASS = grassMaterial();
  grassMesh = new THREE.InstancedMesh(geo, MAT_GRASS, list.length);
  list.forEach((m, i) => grassMesh.setMatrixAt(i, m));
  grassMesh.instanceMatrix.needsUpdate = true;
  grassMesh.receiveShadow = false; grassMesh.castShadow = false;
  scene.add(grassMesh);
}
const ZERO_M = new THREE.Matrix4().makeScale(0, 0, 0);
function hideGrass(e) {
  if (!grassMesh || !grassTiles) return;
  for (let y = e.ty - 1; y <= e.ty + e.h; y++) for (let x = e.tx - 1; x <= e.tx + e.w; x++) {
    const ids = grassTiles.get(y * MAP_W + x);
    if (ids) for (const id of ids) grassMesh.setMatrixAt(id, ZERO_M);
  }
  grassMesh.instanceMatrix.needsUpdate = true;
}

function instanced(geo, mat, list, shadow) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  const c = new THREE.Color();
  list.forEach((it, i) => { m.setMatrixAt(i, it.m); c.setRGB(it.c[0], it.c[1], it.c[2]); m.setColorAt(i, c); });
  m.count = list.length; m.castShadow = shadow; m.receiveShadow = true;
  m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  scene.add(m); decor.push(m);
  return m;
}
function placeM(x, y, z, ry, sx, sy, sz, rx = 0, rz = 0) {
  _e.set(rx, ry, rz); _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.clone(), new THREE.Vector3(sx, sy, sz));
}
function treeGeometry(kind) {
  if (kind === 'snowpine') return G('snowpine', () => new MB().cyl(1.1, 1.6, 7, 0x4a3422, 0, 0, 0, 6)
    .cyl(0, 10, 12, 0x1f3a22, 0, 5, 0, 8).cyl(0, 7.4, 4, 0xf2f6fa, 0, 11.2, 0, 8)
    .cyl(0, 8, 11, 0x24422a, 0, 10, 0, 8).cyl(0, 5.8, 3.5, 0xf2f6fa, 0, 16, 0, 8)
    .cyl(0, 5.5, 9, 0x2a4b30, 0, 15, 0, 8).cyl(0, 3.4, 3.6, 0xf6f9fc, 0, 20.5, 0, 8));
  if (kind === 'broad') return G('broad', () => new MB().cyl(1.1, 1.7, 10, 0x6a4a30, 0, 0, 0, 6)
    .sph(7, 0xffffff, 0, 14, 0, 1, 0.85, 1, 8).sph(5.5, 0xf0f0f0, 3.5, 17.5, 2, 1, 0.9, 1, 7).sph(5, 0xe6e6e6, -3.5, 16.5, -2.5, 1, 0.9, 1, 7));
  if (kind === 'palm') return G('palm', () => {
    const b = new MB();
    for (let k = 0; k < 5; k++) b.cyl(1.1 - k * 0.1, 1.3 - k * 0.1, 4.4, 0x8a6a48, k * 0.9, k * 4.2, 0, 7);
    for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2; b.add(UBOX, 0x3f7a2a, 4.5 + Math.cos(a) * 6, 21, Math.sin(a) * 6, 0, -a, -0.4, 12, 0.4, 2.6); }
    return b.sph(1.6, 0x5a4020, 4.5, 21, 0, 1, 1, 1, 6);
  });
  return G('pine', () => new MB().cyl(1.1, 1.6, 7, 0x5a3e26, 0, 0, 0, 6)
    .cyl(0, 10, 12, 0x23421d, 0, 5, 0, 8).cyl(0, 8, 11, 0x2a4d22, 0, 10, 0, 8).cyl(0, 5.5, 9, 0x32592a, 0, 15, 0, 8));
}
const AUTUMN = [[0.9, 0.42, 0.1], [0.95, 0.62, 0.14], [0.78, 0.22, 0.08], [0.98, 0.8, 0.24], [0.5, 0.56, 0.18], [0.85, 0.5, 0.12]];
function treeTint(R, v) {
  if (TH.tree === 'broad') { const a = AUTUMN[(R() * AUTUMN.length) | 0]; return [a[0] * v, a[1] * v, a[2] * v]; }
  return [v * (0.9 + R() * 0.2), v, v * 0.9];
}
function buildDecor(map) {
  const R = mulberry32((map.seed ^ 0x51ed270b) >>> 0), T = map.terrain;
  const trees = [], rocks = [], bushes = [];
  for (let ty = 0; ty < MAP_H; ty++) for (let tx = 0; tx < MAP_W; tx++) {
    const i = ty * MAP_W + tx, t = T[i], cx = (tx + 0.5) * TILE, cz = (ty + 0.5) * TILE;
    if (t === ROCK) {
      const nb = Math.min(2, 1 + (R() < 0.5));
      for (let k = 0; k < nb; k++) {
        const x = cx + (R() - 0.5) * 24, z = cz + (R() - 0.5) * 24, s = 5 + R() * 7, v = 0.75 + R() * 0.35;
        rocks.push({ m: placeM(x, heightAt(x, z) - 1, z, R() * 6, s, s * (0.55 + R() * 0.35), s * (0.8 + R() * 0.4), R() * 0.4, R() * 0.4), c: [v, v * 0.97, v * 0.92] });
      }
      if (R() < 0.6) {
        const nt = 1 + (R() < 0.4);
        for (let k = 0; k < nt; k++) {
          const x = cx + (R() - 0.5) * 26, z = cz + (R() - 0.5) * 26, s = 0.8 + R() * 0.6, v = 0.75 + R() * 0.4;
          trees.push({ m: placeM(x, heightAt(x, z) - 0.5, z, R() * 6, s, s * (0.85 + R() * 0.3), s), c: [v * (0.9 + R() * 0.2), v, v * 0.9] });
        }
      }
    } else if (t === GRASS && !map.ore[i] && R() < 0.1) {
      const x = cx + (R() - 0.5) * 26, z = cz + (R() - 0.5) * 26, s = 2.5 + R() * 2.2, v = 0.8 + R() * 0.4;
      bushes.push({ m: placeM(x, heightAt(x, z) + s * 0.25, z, R() * 6, s, s * 0.55, s * (0.8 + R() * 0.4)), c: [v * 0.95, v, v * 0.8] });
    } else if (t === SAND && R() < 0.05) {
      const x = cx + (R() - 0.5) * 24, z = cz + (R() - 0.5) * 24, s = 1.5 + R() * 2, v = 0.8 + R() * 0.3;
      rocks.push({ m: placeM(x, heightAt(x, z), z, R() * 6, s, s * 0.6, s), c: [v, v * 0.95, v * 0.88] });
    }
  }
  // forest / scenery on the hills around the map
  const M = MARGIN;
  for (let ty = -M; ty < MAP_H + M; ty++) for (let tx = -M; tx < MAP_W + M; tx++) {
    if (tx >= 0 && ty >= 0 && tx < MAP_W && ty < MAP_H) continue;
    const x = (tx + R()) * TILE, z = (ty + R()) * TILE, h = outerH(x, z);
    if (h < 1) continue;
    if (R() < TH.outer * (0.4 + fbm(tx * 0.2, ty * 0.2, 5))) {
      const s = 0.9 + R() * 0.8, v = 0.7 + R() * 0.4;
      trees.push({ m: placeM(x, h - 0.5, z, R() * 6, s, s * (0.85 + R() * 0.35), s), c: treeTint(R, v) });
    } else if (R() < 0.12) {
      const s = 6 + R() * 10, v = 0.75 + R() * 0.3;
      rocks.push({ m: placeM(x, h - 2, z, R() * 6, s, s * (0.5 + R() * 0.4), s * (0.8 + R() * 0.4), R() * 0.4, R() * 0.4), c: [v, v * 0.97, v * 0.92] });
    }
  }
  for (const t of trees) t.c = treeTint(R, t.c[1]);
  instanced(treeGeometry(TH.tree), MAT.tree, trees, true);
  instanced(new THREE.DodecahedronGeometry(1, 0), MAT.boulder, rocks, true);
  const bushMat = fogify(new THREE.MeshStandardMaterial({ color: TH.bush, roughness: 0.95, flatShading: true }));
  instanced(new THREE.IcosahedronGeometry(1, 0), bushMat, bushes, false);
}
function buildOre(map) {
  if (!oreMesh) {
    oreMesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), MAT.ore, 4000);
    oreMesh.castShadow = true; oreMesh.receiveShadow = true; oreMesh.frustumCulled = false;
  }
  scene.add(oreMesh);
  oreSnap = new Uint16Array(MAP_N);
  rebuildOre(map);
}
function rebuildOre(map) {
  let k = 0;
  const c = new THREE.Color();
  for (let i = 0; i < MAP_N && k < 3996; i++) {
    const a = map.ore[i]; oreSnap[i] = a;
    maskData[i * 4 + 3] = Math.min(255, a / 1000 * 255 * 2);
    if (!a) continue;
    const tx = i % MAP_W, ty = (i / MAP_W) | 0, n = a > 650 ? 4 : a > 350 ? 3 : a > 120 ? 2 : 1, f = 0.55 + 0.6 * Math.min(1, a / 800);
    for (let j = 0; j < n; j++) {
      const r1 = hash2(i, j, 11), r2 = hash2(i, j, 12), r3 = hash2(i, j, 13), r4 = hash2(i, j, 14);
      const x = (tx + 0.15 + r1 * 0.7) * TILE, z = (ty + 0.15 + r2 * 0.7) * TILE, s = f * (0.7 + 0.6 * r3);
      oreMesh.setMatrixAt(k, placeM(x, heightAt(x, z) + 3.5 * s, z, r4 * 6, 3.8 * s, 7.5 * s, 3.8 * s, (r3 - 0.5) * 0.6, (r1 - 0.5) * 0.6));
      c.setRGB(0.95 + r4 * 0.1, 0.62 + r1 * 0.2, 0.12 + r2 * 0.1);
      oreMesh.setColorAt(k++, c);
    }
  }
  oreMesh.count = k;
  oreMesh.instanceMatrix.needsUpdate = true; if (oreMesh.instanceColor) oreMesh.instanceColor.needsUpdate = true;
  maskU.value.needsUpdate = true;
}

/* ------------------------------------------------------------ camera */
function camDist(z) { return (VH / z) / (2 * TANF); }
function applyCam(c, shake) {
  const D = camDist(c.z);
  let sx = 0, sz = 0;
  if (shake > 0.1) { sx = (Math.random() - 0.5) * shake; sz = (Math.random() - 0.5) * shake; }
  camera.position.set(c.x + sx, D * Math.sin(PITCH), c.y + D * Math.cos(PITCH) + sz);
  camera.lookAt(c.x + sx, 0, c.y + sz);
  camera.near = Math.max(4, D * 0.08); camera.far = D * 4 + 3000;
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
}
function groundAt(sx, sy, h = 0, cam) {
  applyCam(cam || H.S.cam, 0);
  v2.set(sx / VW * 2 - 1, -(sy / VH) * 2 + 1);
  ray.setFromCamera(v2, camera);
  const o = ray.ray.origin, d = ray.ray.direction;
  const t = d.y < -1e-4 ? (h - o.y) / d.y : 1e5;
  return { x: o.x + d.x * t, y: o.z + d.z * t };
}
function toScreen(x, y, h) {
  tmpV.set(x, h, y).project(camera);
  return { x: (tmpV.x + 1) / 2 * VW, y: (1 - tmpV.y) / 2 * VH, z: tmpV.z };
}
function resize(w, h) {
  VW = w; VH = h;
  PR = Math.min(window.devicePixelRatio || 1, QUAL === 'low' ? 1.25 : LOW ? 1.5 : 2);
  renderer.setPixelRatio(PR); renderer.setSize(w, h, false);
  sizePost();
  camera.aspect = w / h; camera.updateProjectionMatrix();
  pScale.value = h * PR / (2 * TANF);
}

/* ------------------------------------------------------------ effects */
function light(x, y, z, I, life, col) {
  let best = lights[0];
  for (const L of lights) if (L.t / L.life > best.t / best.life) best = L;
  best.l.position.set(x, y, z); best.l.color.setHex(col || 0xffa050); best.I = I; best.t = 0; best.life = life;
}
function decal(x, z, r) {
  const i = decalN++ % 160;
  decalMesh.setMatrixAt(i, placeM(x, heightAt(x, z) + 0.35, z, Math.random() * 6, r * 2.6, 1, r * 2.6 * rnd(0.8, 1.1)));
  decalMesh.count = Math.min(160, decalN); decalMesh.instanceMatrix.needsUpdate = true;
}
function explosion(x, z, s, yAir) {
  const wet = heightAt(x, z) < WATER_Y - 0.5;
  const y = yAir !== undefined ? yAir : groundY(x, z) + 3;
  if (wet && yAir === undefined) splash(x, z, Math.min(2.5, s));
  if (s >= 4) {
    // superweapon: shock ring, tall mushroom column
    for (let k = 0; k < 40; k++) { const a = k / 40 * 6.283; SMOKE.add(x, y + 2, z, Math.cos(a) * 260, 8, Math.sin(a) * 260, 1.4, 22, 30, COL.dust0, COL.dust1, 0.6, 1.6); }
    for (let k = 0; k < 40; k++) SMOKE.add(x + rnd(-20, 20), y + rnd(0, 30), z + rnd(-20, 20), rnd(-8, 8), rnd(50, 120), rnd(-8, 8), rnd(4, 7), rnd(30, 50), 30, COL.smoke0, COL.smoke1, 0.8, 0.6);
    for (let k = 0; k < 25; k++) FIRE.add(x + rnd(-25, 25), y + rnd(0, 40), z + rnd(-25, 25), rnd(-10, 10), rnd(40, 110), rnd(-10, 10), rnd(1, 2), rnd(40, 70), 30, COL.fire0, COL.fire1, 0.9, 0.6);
    light(x, y + 80, z, 900, 1.8, 0xffc080);
  }
  FIRE.add(x, y + 4, z, 0, 0, 0, 0.16, 50 * s + 30, 60, COL.flash, COL.fire0, 1, 0);
  for (let k = 0; k < 6 + 8 * s; k++) {
    const a = Math.random() * 6.283, v = rnd(15, 45) * s;
    FIRE.add(x + rnd(-4, 4) * s, y + rnd(0, 6) * s, z + rnd(-4, 4) * s, Math.cos(a) * v, rnd(10, 50) * s, Math.sin(a) * v, rnd(0.35, 0.8), rnd(10, 22) * s, 20 * s, COL.fire0, COL.fire1, 0.9, 3, -20);
  }
  for (let k = 0; k < 4 + 6 * s; k++) {
    SMOKE.add(x + rnd(-8, 8) * s, y + rnd(2, 10) * s, z + rnd(-8, 8) * s, rnd(-6, 6) + 5, rnd(10, 28), rnd(-6, 6), rnd(1.6, 3.2), rnd(12, 24) * s, 16 + 10 * s, COL.smoke0, COL.smoke1, 0.7, 0.8);
  }
  for (let k = 0; k < 4 + 8 * s; k++) {
    const a = Math.random() * 6.283, v = rnd(40, 120) * s;
    SMOKE.add(x, y + 2, z, Math.cos(a) * v, rnd(60, 160), Math.sin(a) * v, rnd(0.8, 1.4), rnd(1.6, 3.4), 0, COL.debris, COL.debris, 1, 0.3, 320);
  }
  for (let k = 0; k < 5 + 6 * s; k++) {
    const a = Math.random() * 6.283, v = rnd(80, 200);
    FIRE.add(x, y + 2, z, Math.cos(a) * v, rnd(40, 150), Math.sin(a) * v, rnd(0.3, 0.7), 2.4, 0, COL.spark0, COL.spark1, 1, 1, 260);
  }
  if (s < 4) light(x, y + 18, z, 60 * s + 30, 0.35 + 0.1 * s);
  if (!wet && yAir === undefined) decal(x, z, 7 + 8 * s);
}
function splash(x, z, s) {
  for (let k = 0; k < 10 * s; k++) SMOKE.add(x + rnd(-3, 3) * s, WATER_Y + 1, z + rnd(-3, 3) * s, rnd(-25, 25) * s, rnd(40, 110) * s, rnd(-25, 25) * s, rnd(0.6, 1.1), rnd(3, 6) * s, 8, COL.white, [0.7, 0.8, 0.85], 0.75, 0.5, 220);
  for (let k = 0; k < 4; k++) SMOKE.add(x, WATER_Y + 0.6, z, rnd(-10, 10), 0, rnd(-10, 10), rnd(1.5, 2.5), 6 * s, 14, COL.white, COL.white, 0.5, 1);
}
function smallBoom(x, z, y0) {
  if (y0 === undefined && heightAt(x, z) < WATER_Y - 0.5) { splash(x, z, 0.8); return; }
  const y = y0 !== undefined ? y0 : heightAt(x, z) + 3;
  FIRE.add(x, y, z, 0, 0, 0, 0.12, 26, 40, COL.flash, COL.fire0, 1, 0);
  for (let k = 0; k < 5; k++) FIRE.add(x, y, z, rnd(-20, 20), rnd(5, 30), rnd(-20, 20), rnd(0.2, 0.4), rnd(6, 10), 14, COL.fire0, COL.fire1, 0.9, 3);
  for (let k = 0; k < 3; k++) SMOKE.add(x, y, z, rnd(-5, 5), rnd(8, 18), rnd(-5, 5), rnd(0.9, 1.6), rnd(8, 12), 12, COL.smoke0, COL.smoke1, 0.55, 1);
  if (y0 !== undefined) return;
  for (let k = 0; k < 4; k++) SMOKE.add(x, y, z, rnd(-50, 50), rnd(40, 90), rnd(-50, 50), 0.7, 1.8, 0, COL.dust0, COL.dust0, 1, 0.3, 300);
  decal(x, z, 5);
}
function puff(x, z, n, col, a = 0.6) {
  const y = heightAt(x, z) + 4;
  for (let k = 0; k < n; k++) SMOKE.add(x + rnd(-4, 4), y + rnd(0, 6), z + rnd(-4, 4), rnd(-15, 15), rnd(5, 25), rnd(-15, 15), rnd(0.5, 0.9), rnd(4, 8), 10, col, col, a, 2);
}
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
function shooterAt(x, y) {
  let best = null, bd = 900;
  for (const r of ents3.values()) {
    if (!r.obj.visible) continue;
    const d = (r.e.x - x) ** 2 + (r.e.y - y) ** 2;
    if (d < bd) { bd = d; best = r; }
  }
  return best;
}
function fx(f) {
  if (f.k === 'boom') { explosion(f.x, f.y, f.s || 1, f.a ? Math.max(0, heightAt(f.x, f.y)) + 60 : undefined); return; }
  if (f.k === 'nuke') {
    for (const r of ents3.values()) if (r.doors && Math.hypot(r.e.x - f.x1, r.e.y - f.y1) < 40) r.openT = 4.5;
    const m = new THREE.Mesh(G('nukem', () => new MB().cylX(5, 30, 0xdcdcd4, -15, 0, 0, 14).add(new THREE.ConeGeometry(5, 10, 14), 0xc8362a, 20, 0, 0, 0, 0, -Math.PI / 2)
      .box(1, 14, 1, 0xdcdcd4, -12, 0, 0).box(1, 1, 14, 0xdcdcd4, -12, 0, 0)), MAT.std, true);
    m.visible = false; scene.add(m);
    shots.push({ k: 'n', x1: f.x1, z1: f.y1, x2: f.x2, z2: f.y2, h1: 0, h2: groundY(f.x2, f.y2), t: -1.2, life: f.f || 3.5, m });
    return;
  }
  if (f.k === 'fix') { const y = heightAt(f.x, f.y) + 12; for (let k = 0; k < 4; k++) FIRE.add(f.x + rnd(-6, 6), y, f.y + rnd(-6, 6), rnd(-10, 10), rnd(20, 45), rnd(-10, 10), rnd(0.3, 0.6), 2.4, 0, [0.6, 0.95, 1], [0.3, 0.6, 1], 1, 1, 90); return; }
  if (f.k === 'infil') {
    const col = f.a === 'thief' ? [1, 0.85, 0.25] : [0.45, 0.75, 1];
    for (let k = 0; k < 26; k++) { const a = Math.random() * 6.283, v = rnd(20, 60); FIRE.add(f.x, heightAt(f.x, f.y) + 10, f.y, Math.cos(a) * v, rnd(30, 90), Math.sin(a) * v, rnd(0.6, 1.2), 3.5, 0, col, col, 1, 1, 80); }
    puff(f.x, f.y, 8, COL.white, 0.4);
    return;
  }
  if (f.k === 'promote') {
    const y = heightAt(f.x, f.y) + 16;
    for (let k = 0; k < 18; k++) { const a = Math.random() * 6.283, v = rnd(20, 45); FIRE.add(f.x, y, f.y, Math.cos(a) * v, rnd(30, 70), Math.sin(a) * v, rnd(0.6, 1.1), 3.2, 0, [1, 0.9, 0.4], [1, 0.75, 0.2], 1, 1.2, 60); }
    FIRE.add(f.x, y + 4, f.y, 0, 10, 0, 0.5, 30, 20, [1, 0.95, 0.6], [1, 0.8, 0.3], 0.8, 0);
    return;
  }
  if (f.k === 'bite') {
    const src = shooterAt(f.x1, f.y1); if (src) src.recoil = 1;
    puff(f.x2, f.y2, 3, [0.5, 0.08, 0.06], 0.6);
    return;
  }
  if (f.k === 'die') { puff(f.x, f.y, 4, [0.4, 0.12, 0.1], 0.5); puff(f.x, f.y, 4, COL.dust0, 0.5); return; }
  if (f.k === 'sell') { puff(f.x, f.y, 10 * (f.s || 2), COL.white, 0.5); return; }
  const src = shooterAt(f.x1, f.y1);
  const air = t => Math.max(0, heightAt(f.x2, f.y2)) + (t || 66);
  const mh = src ? baseY(src.e) + (MH[src.type] || 8) * (src.type === 'heavy' ? 1.18 : 1) : f.a1 ? Math.max(0, heightAt(f.x1, f.y1)) + 66 : groundY(f.x1, f.y1) + 8;
  let th = groundY(f.x2, f.y2) + 5;
  if (f.a2) { const tg = shooterAt(f.x2, f.y2); th = tg && UNITS[tg.type] && UNITS[tg.type].move === 'air' ? baseY(tg.e) : air(); }
  if (src) src.recoil = 1;
  if (f.k === 'bullet') {
    shots.push({ k: 'b', x1: f.x1, h1: mh, z1: f.y1, x2: f.x2 + rnd(-3, 3), h2: th + rnd(-2, 2), z2: f.y2 + rnd(-3, 3), t: 0, life: 0.08 });
    FIRE.add(f.x1, mh, f.y1, 0, 0, 0, 0.06, 7, 0, COL.spark0, COL.spark1, 1, 0);
    FIRE.add(f.x2, th, f.y2, rnd(-10, 10), rnd(10, 30), rnd(-10, 10), 0.12, 3, 0, COL.spark0, COL.spark1, 1, 1, 150);
    SMOKE.add(f.x2, th - 3, f.y2, 0, 6, 0, 0.35, 3, 8, COL.dust0, COL.dust1, 0.4, 1);
  } else if (f.k === 'shell') {
    shots.push({ k: 's', x1: f.x1, h1: mh, z1: f.y1, x2: f.x2, h2: th, z2: f.y2, t: 0, life: Math.max(0.1, f.f || 0.12) });
    FIRE.add(f.x1, mh, f.y1, 0, 0, 0, 0.1, 22, 60, COL.flash, COL.fire0, 1, 0);
    for (let k = 0; k < 3; k++) SMOKE.add(f.x1, mh, f.y1, rnd(-8, 8), rnd(4, 14), rnd(-8, 8), rnd(0.6, 1.1), rnd(5, 8), 14, COL.smoke1, COL.white, 0.45, 2);
    light(f.x1, mh + 6, f.y1, 25, 0.12, 0xffc070);
  } else if (f.k === 'rocket' || f.k === 'missile') {
    const m = new THREE.Mesh(rocketGeo, MAT.glow);
    if (f.k === 'missile') m.scale.setScalar(1.5);
    scene.add(m);
    const dist = Math.hypot(f.x2 - f.x1, f.y2 - f.y1);
    shots.push({ k: 'r', x1: f.x1, h1: mh, z1: f.y1, x2: f.x2, h2: th, z2: f.y2, t: 0, life: Math.max(0.2, f.f || 0.4), m, arc: f.k === 'missile' ? Math.min(90, 10 + dist * 0.25) : 14, air: !!f.a2 });
    for (let k = 0; k < 3; k++) SMOKE.add(f.x1, mh, f.y1, rnd(-10, 10), rnd(0, 10), rnd(-10, 10), 0.8, 6, 14, COL.white, COL.smoke1, 0.5, 2);
  }
}
function marker(x, y, col) {
  const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, depthWrite: false, toneMapped: false });
  const m = new THREE.Mesh(G('ring', () => new MB().add(new THREE.RingGeometry(0.82, 1, 32).rotateX(-Math.PI / 2), 0xffffff)), mat);
  const gy = Math.max(WATER_Y, heightAt(x, y)) + 0.8;
  m.position.set(x, gy, y); m.renderOrder = 5;
  scene.add(m);
  const attack = /^#ff4/i.test(col) || /^#ff7/i.test(col);
  const icon = new THREE.Mesh(attack
    ? G('xhair', () => new MB().box(1, 0.1, 0.18, 0xffffff, 0, 0, 0).box(0.18, 0.1, 1, 0xffffff, 0, 0, 0).add(new THREE.RingGeometry(0.32, 0.42, 20).rotateX(-Math.PI / 2), 0xffffff, 0, 0.05, 0))
    : G('arrow', () => new MB().add(new THREE.ConeGeometry(0.5, 1.1, 4), 0xffffff, 0, 0, 0, Math.PI, 0, 0)), mat);
  icon.position.set(x, gy + (attack ? 0.4 : 9), y); icon.renderOrder = 5;
  scene.add(icon);
  markers.push({ m, icon, t: 0, attack, gy });
}
function updateFx(dt) {
  const tp = tracer.geometry.attributes.position, tc = tracer.geometry.attributes.color;
  let n = 0;
  const seg = (x1, y1, z1, x2, y2, z2, r, g, b, r2, g2, b2) => {
    if (n >= 600) return;
    tp.setXYZ(n, x1, y1, z1); tc.setXYZ(n++, r, g, b); tp.setXYZ(n, x2, y2, z2); tc.setXYZ(n++, r2, g2, b2);
  };
  for (const s of shots) {
    s.t += dt;
    const p = Math.min(1, s.t / s.life);
    const x = s.x1 + (s.x2 - s.x1) * p, z = s.z1 + (s.z2 - s.z1) * p;
    if (s.k === 'b') {
      const q = Math.max(0, p - 0.5);
      seg(s.x1 + (s.x2 - s.x1) * q, s.h1 + (s.h2 - s.h1) * q, s.z1 + (s.z2 - s.z1) * q, x, s.h1 + (s.h2 - s.h1) * p, z, 0.4, 0.3, 0.1, 1, 0.9, 0.5);
    } else if (s.k === 's') {
      const h = s.h1 + (s.h2 - s.h1) * p, q = Math.max(0, p - 0.35);
      seg(s.x1 + (s.x2 - s.x1) * q, s.h1 + (s.h2 - s.h1) * q, s.z1 + (s.z2 - s.z1) * q, x, h, z, 0.3, 0.2, 0.05, 1, 0.85, 0.5);
      FIRE.add(x, h, z, 0, 0, 0, 0.05, 6, 0, COL.spark0, COL.spark0, 1, 0);
      if (p >= 1 && !s.done) { s.done = true; smallBoom(s.x2, s.z2); }
    } else if (s.k === 'n') {
      if (s.t < 0) continue;
      s.m.visible = true;
      const up = 0.4, H1 = 900;
      let x, h, zz, nx, nh, nz;
      if (p < up) { const q = p / up; x = s.x1; zz = s.z1; h = q * q * H1; nx = 0.001; nz = 0; nh = 1; }
      else { const q = (p - up) / (1 - up); x = s.x1 + (s.x2 - s.x1) * q; zz = s.z1 + (s.z2 - s.z1) * q; h = H1 * (1 - q * q) + s.h2 * q * q; nx = s.x2 - s.x1; nz = s.z2 - s.z1; nh = -2 * H1 * q + 0.001; }
      s.m.position.set(x, h, zz);
      s.m.rotation.set(0, -Math.atan2(nz, nx), Math.atan2(nh, Math.hypot(nx, nz) / (1 - up) + 0.001));
      for (let k = 0; k < 3; k++) SMOKE.add(x + rnd(-3, 3), h - 4, zz + rnd(-3, 3), rnd(-6, 6), rnd(-6, 6), rnd(-6, 6), rnd(2, 3.5), rnd(10, 16), 20, COL.white, COL.smoke1, 0.6, 0.5);
      FIRE.add(x, h - 6, zz, 0, 0, 0, 0.08, 22, 0, COL.fire0, COL.fire1, 1, 0);
      if (p >= 1 && !s.done) { s.done = true; scene.remove(s.m); }
    } else if (s.k === 'r') {
      const A = s.arc || 14;
      const h = s.h1 + (s.h2 - s.h1) * p + Math.sin(p * Math.PI) * A;
      const nx = s.x2 - s.x1, nz = s.z2 - s.z1, nh = (s.h2 - s.h1) + Math.cos(p * Math.PI) * A * Math.PI;
      s.m.position.set(x, h, z);
      s.m.rotation.set(0, -Math.atan2(nz, nx), Math.atan2(nh, Math.hypot(nx, nz)));
      SMOKE.add(x, h, z, rnd(-3, 3), rnd(2, 6), rnd(-3, 3), rnd(0.6, 1.0), 3.5, 12, COL.white, COL.smoke1, 0.55, 1);
      FIRE.add(x, h, z, 0, 0, 0, 0.06, 6, 0, COL.fire0, COL.fire1, 1, 0);
      if (p >= 1 && !s.done) { s.done = true; scene.remove(s.m); smallBoom(s.x2, s.z2, s.air ? s.h2 : undefined); }
    }
  }
  for (let i = shots.length - 1; i >= 0; i--) if (shots[i].t >= shots[i].life) {
    if (shots[i].m && shots[i].k === 'n') scene.remove(shots[i].m); if (shots[i].m && !shots[i].done) scene.remove(shots[i].m); shots.splice(i, 1); }
  tracer.geometry.setDrawRange(0, n); tp.needsUpdate = tc.needsUpdate = true;
  for (let i = markers.length - 1; i >= 0; i--) {
    const m = markers[i]; m.t += dt;
    const p = m.t / 0.8;
    if (p >= 1) { scene.remove(m.m); if (m.icon) scene.remove(m.icon); m.m.material.dispose(); markers.splice(i, 1); continue; }
    const q = Math.min(1, p / 0.6);
    m.m.scale.setScalar(16 * (1 - q) + 5); m.m.material.opacity = 1 - p * p;
    if (m.icon) {
      if (m.attack) { m.icon.scale.setScalar(14 * (1.3 - 0.3 * q)); m.icon.rotation.y = p * 3; }
      else { m.icon.scale.setScalar(6); m.icon.position.y = m.gy + 4 + Math.abs(Math.sin(p * Math.PI * 2.5)) * 8 * (1 - p); }
    }
  }
  for (const L of lights) { L.t += dt; const k = Math.min(1, L.t / L.life); L.l.intensity = L.I * (1 - k) * (1 - k); }
  FIRE.update(dt); SMOKE.update(dt);
}

/* ------------------------------------------------------------ entity sync */
function nearView(x, y) { const c = H.S.cam, r = VH / c.z * 1.4 + 200; return Math.abs(x - c.x) < r && Math.abs(y - c.y) < r; }
let blobMat = null;
function addBlob(r, e) {
  if (e.kind === 'u' && UNITS[e.type].move) return;
  if (!blobMat) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 6, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(0.6, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    blobMat = fogify(new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
  }
  const m = new THREE.Mesh(G('blobq', () => new MB().add(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), 0xffffff)), blobMat);
  if (e.kind === 'b') { m.scale.set(e.w * TILE * 1.35, 1, e.h * TILE * 1.35); m.position.y = 0.3; }
  else { const s = e.r * 2.6 / UNIT_VIS / (e.type === 'rifle' || e.type === 'rocket' ? 1.25 : 1); m.scale.set(s, 1, s); m.position.y = 0.4; }
  m.renderOrder = 1;
  r.obj.add(m);
}
const TRACK_MAX = 1400, TRACK_LIFE = 30;
let trackMesh = null, trackN = 0;
const trackBorn = new Float32Array(TRACK_MAX).fill(-1e9);
function makeTracks() {
  const c = document.createElement('canvas'); c.width = 32; c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 32, 32);
  for (const y0 of [3, 22]) {
    g.fillStyle = 'rgb(205,198,186)'; g.fillRect(0, y0, 32, 7);
    for (let x = 0; x < 32; x += 4) { g.fillStyle = 'rgb(172,163,148)'; g.fillRect(x, y0 + 1, 2, 5); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  trackMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true, fog: false, polygonOffset: true, polygonOffsetFactor: -2 }), TRACK_MAX);
  trackMesh.material.onBeforeCompile = sh => {
    // instance colour r = 1 + age fraction; fade the multiply toward white (no change) as marks age
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>',
      '#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), clamp(vColor.r - 1.0, 0.0, 1.0));\n#endif');
  };
  trackMesh.count = 0; trackMesh.frustumCulled = false; trackMesh.renderOrder = 1;
  const white = new THREE.Color(1, 1, 1);
  for (let i = 0; i < TRACK_MAX; i++) { trackMesh.setMatrixAt(i, ZERO_M); trackMesh.setColorAt(i, white); }
  scene.add(trackMesh);
}
function addTrack(x, z, a, w) {
  if (!trackMesh || heightAt(x, z) < WATER_Y) return;
  const i = trackN++ % TRACK_MAX;
  trackMesh.setMatrixAt(i, placeM(x, heightAt(x, z) + 0.25, z, -a, 9, 1, w));
  trackBorn[i] = time;
  trackMesh.count = Math.min(TRACK_MAX, trackN);
  trackMesh.instanceMatrix.needsUpdate = true;
}
const _tc = new THREE.Color();
// older marks fade out: a brighter instance colour lifts the multiply toward white
function fadeTracks() {
  if (!trackMesh) return;
  for (let i = 0; i < trackMesh.count; i++) {
    const k = Math.min(1, Math.max(0, (time - trackBorn[i]) / TRACK_LIFE));
    const v = 1 + k;
    trackMesh.setColorAt(i, _tc.setRGB(v, v, v));
  }
  if (trackMesh.instanceColor) trackMesh.instanceColor.needsUpdate = true;
}
function selRing(r) {
  if (r.sel) return r.sel;
  const e = r.e;
  let m;
  if (e.kind === 'b') {
    const w = e.w * TILE + 6, d = e.h * TILE + 6, t = 2;
    m = new THREE.Mesh(G('frame' + e.w + 'x' + e.h, () => new MB().box(w, 0.5, t, 0xffffff, 0, 0, -d / 2).box(w, 0.5, t, 0xffffff, 0, 0, d / 2)
      .box(t, 0.5, d, 0xffffff, -w / 2, 0, 0).box(t, 0.5, d, 0xffffff, w / 2, 0, 0)), MAT.selG);
    m.position.y = 2.6;
  } else {
    m = new THREE.Mesh(G('selring', () => new MB().add(new THREE.RingGeometry(0.86, 1, 28).rotateX(-Math.PI / 2), 0xffffff)), MAT.selG);
    const s = (e.r + 4) / r.obj.scale.x; m.scale.set(s, 1, s); m.position.y = 0.8 / r.obj.scale.x;
    const dash = new THREE.Mesh(G('seldash', () => { const b = new MB(); for (let k = 0; k < 10; k++) b.add(new THREE.RingGeometry(1.12, 1.22, 6, 1, k * Math.PI / 5, Math.PI / 9).rotateX(-Math.PI / 2), 0xffffff); return b; }), MAT.selG);
    m.add(dash); r.selDash = dash; r.selBase = s;
  }
  m.renderOrder = 5;
  r.obj.add(m); r.sel = m;
  return m;
}
function syncEnts(dt, t) {
  const S = H.S, w = S.world;
  frameNo++;
  for (const e of w.ents) {
    if (e.dead) continue;
    let r = ents3.get(e.id);
    if (!H.visibleEnt(e)) { if (r) { r.obj.visible = false; r.f = frameNo; } continue; }
    if (!r) {
      r = makeModel(e.type, e.team);
      if (e.kind === 'u') r.obj.scale.multiplyScalar(UNIT_VIS);
      addBlob(r, e);
      if (e.kind === 'b') hideGrass(e);
      r.e = e; r.type = e.type; r.kind = e.kind; r.lx = e.x; r.ly = e.y; r.walk = Math.random() * 6; r.recoil = 0; r.mine = 0; r.cargo = e.cargo || 0;
      scene.add(r.obj); ents3.set(e.id, r);
    }
    r.e = e; r.f = frameNo; r.obj.visible = true;
    const sel = S.sel.has(e.id);
    if (sel || r.sel) {
      const m = selRing(r); m.visible = sel; m.material = e.team === S.myTeam ? MAT.selG : MAT.selR;
      if (sel) {
        if (!r.selT) r.selT = t; // pop in when first selected
        const pop = Math.min(1, (t - r.selT) * 6), k = (0.7 + 0.3 * pop) * (1 + Math.sin(t * 5) * 0.04);
        if (r.selBase) m.scale.set(r.selBase * k, 1, r.selBase * k); else m.scale.set(k, 1, k);
        if (r.selDash) { r.selDash.rotation.y = t * 0.9; r.selDash.material = m.material; }
      } else r.selT = 0;
    }
    if (e.kind === 'u') updUnit(r, e, dt); else updBuilding(r, e, dt, t);
  }
  for (const [id, r] of ents3) {
    if (r.f === frameNo) continue;
    if (r.obj.visible && r.inf && !r.animal && !UNITS[r.type].infil) {
      // soldiers fall over, then sink away
      if (r.sel) r.sel.visible = false;
      r.obj.traverse(m => { if (m.isMesh && m.material && m.material.color === undefined) m.visible = false; });
      wrecks.push({ o: r.obj, t: 0, mode: 'corpse', mixer: r.mixer });
    } else if (r.obj.visible && r.animal) { if (r.sel) r.sel.visible = false; r.obj.traverse(m => { if (m.isMesh && m.material && m.material.color === undefined) m.visible = false; }); wrecks.push({ o: r.obj, t: 0, mode: 'corpse', mixer: r.mixer }); }
    else if (r.obj.visible && r.kind === 'u' && !r.inf && !UNITS[r.type].infil && r.type !== 'rifle' && r.type !== 'rocket') toWreck(r);
    else scene.remove(r.obj);
    ents3.delete(id);
  }
  for (let i = wrecks.length - 1; i >= 0; i--) {
    const wr = wrecks[i]; wr.t += dt;
    const p = wr.o.position;
    if (wr.mode === 'fall') {
      wr.vy -= 160 * dt; p.y += wr.vy * dt; p.x += wr.vx * dt; p.z += wr.vz * dt;
      wr.o.rotation.y += wr.spin * dt; wr.o.rotation.x += wr.spin * 0.3 * dt;
      if (Math.random() < dt * 40) SMOKE.add(p.x, p.y, p.z, 0, 4, 0, rnd(1.2, 2), rnd(5, 8), 10, COL.smoke0, COL.smoke1, 0.7, 0.5);
      const gy = groundY(p.x, p.z);
      if (p.y <= gy + 2) {
        p.y = gy + 2; wr.mode = gy <= WATER_Y + 0.1 ? 'sink' : 'ground'; wr.t = 0;
        if (wr.mode === 'sink') splash(p.x, p.z, 1.4); else explosion(p.x, p.z, 0.9);
        wr.o.rotation.x = 0.4;
      }
      continue;
    }
    if (wr.mode === 'corpse') {
      const k = Math.min(1, wr.t / 0.5);
      wr.o.rotation.order = 'YXZ'; wr.o.rotation.x = k * 1.45;
      if (wr.t > 3) p.y -= dt * 6;
      if (wr.t > 5) { scene.remove(wr.o); wrecks.splice(i, 1); }
      continue;
    }
    if (wr.mode === 'sink') {
      p.y -= dt * (wr.t < 2 ? 1 : 3.5); wr.o.rotation.z += dt * 0.08;
      if (wr.t < 5 && Math.random() < dt * 10) SMOKE.add(p.x + rnd(-8, 8), WATER_Y + 4, p.z + rnd(-8, 8), 4, rnd(10, 18), 0, rnd(1.5, 2.5), rnd(6, 10), 12, COL.smoke0, COL.smoke1, 0.55, 0.4);
      if (wr.t > 9) { scene.remove(wr.o); wrecks.splice(i, 1); }
      continue;
    }
    if (wr.t < 6 && Math.random() < dt * 14 && nearView(p.x, p.z)) FIRE.add(p.x + rnd(-6, 6), p.y + rnd(6, 10), p.z + rnd(-6, 6), rnd(-3, 3), rnd(15, 30), rnd(-3, 3), rnd(0.4, 0.8), rnd(5, 9), 6, COL.fire0, COL.fire1, 0.85, 1);
    if (wr.t < 11 && Math.random() < dt * 8 && nearView(p.x, p.z)) SMOKE.add(p.x + rnd(-5, 5), p.y + 10, p.z + rnd(-5, 5), 6, rnd(14, 24), rnd(-2, 2), rnd(2, 3.5), rnd(6, 10), 14, COL.smoke0, COL.smoke1, 0.6, 0.4);
    if (wr.t > 14) p.y -= dt * 4;
    if (wr.t > 18) { scene.remove(wr.o); wrecks.splice(i, 1); }
  }
}
function toWreck(r) {
  r.obj.traverse(m => { if (m.isMesh) { if (m === r.sel || m.material === MAT.glow || m.material === rotorMat) m.visible = false; else m.material = m.geometry.attributes.color ? MAT.wreck : MAT.wreckFlat; } });
  if (r.turret) { r.turret.rotation.y += rnd(-0.6, 0.6); r.turret.rotation.z = rnd(-0.15, 0.15); }
  if (!r.jet && !r.rotor) r.obj.rotation.z = rnd(-0.05, 0.05);
  const mode = r.jet || r.rotor ? 'fall' : r.ship ? 'sink' : 'ground';
  const p = r.obj.position;
  wrecks.push({ o: r.obj, t: 0, mode, vy: 0, vx: r.jet ? Math.cos(r.e.a) * 120 : 0, vz: r.jet ? Math.sin(r.e.a) * 120 : 0, spin: rnd(2, 5) * (Math.random() < 0.5 ? -1 : 1) });
  if (mode === 'fall') p.y += 0;
  if (wrecks.length > 25) { scene.remove(wrecks[0].o); wrecks.shift(); }
}
function updUnit(r, e, dt) {
  const h = baseY(e), o = r.obj;
  o.position.set(e.x, h, e.y);
  const sp = dt > 0 ? Math.hypot(e.x - r.lx, e.y - r.ly) / dt : 0;
  if (r.jet && dt > 0) {
    const turn = angDiff(r.la === undefined ? e.a : r.la, e.a) / dt;
    r.roll = (r.roll || 0) + (Math.max(-1, Math.min(1, turn * 0.45)) - (r.roll || 0)) * Math.min(1, dt * 4);
    o.rotation.x = r.roll;
    if (Math.random() < dt * 30 && nearView(e.x, e.y)) {
      const bx = e.x - Math.cos(e.a) * 20, bz = e.y - Math.sin(e.a) * 20;
      SMOKE.add(bx, h, bz, 0, 0, 0, 0.9, 2.5, 5, COL.white, COL.white, 0.25, 0);
    }
  }
  r.la = e.a;
  o.rotation.y = -(r.real && !r.turret && !r.inf && e.ta !== undefined ? e.ta : e.a);
  if (!r.inf && !r.jet && !r.rotor && !r.ship) {
    const yaw = -o.rotation.y, c = Math.cos(yaw), sn = Math.sin(yaw), L = e.r * 0.9;
    const pitch = Math.atan2(heightAt(e.x + c * L, e.y + sn * L) - heightAt(e.x - c * L, e.y - sn * L), 2 * L);
    const roll = Math.atan2(heightAt(e.x - sn * L * 0.7, e.y + c * L * 0.7) - heightAt(e.x + sn * L * 0.7, e.y - c * L * 0.7), 1.4 * L);
    r.tp = (r.tp || 0) + (pitch - (r.tp || 0)) * Math.min(1, dt * 8); r.trl = (r.trl || 0) + (roll - (r.trl || 0)) * Math.min(1, dt * 8);
    o.rotation.order = 'YXZ';
    const moving = dt > 0 && Math.hypot(e.x - r.lx, e.y - r.ly) / dt > 6;
    r.bob = (r.bob || 0) + dt * (moving ? 14 : 0);
    o.rotation.z = r.tp + (moving ? Math.sin(r.bob) * 0.012 : 0) - r.recoil * 0.05; o.rotation.x = r.trl;
    o.position.y += moving ? Math.abs(Math.sin(r.bob * 0.5)) * 0.35 : 0;
  }
  if (r.real && r.piv) r.piv.position.x = r.animal ? r.recoil * 4 : -r.recoil * 1.5; // animals lunge forward when they bite
  if (r.mixer) {
    if (r.acts.aim === r.acts.run) {
      // single-clip animals (bear, scorpion): play the clip while moving or biting, nearly freeze it when standing
      r.acts.run.timeScale = sp > 3 || r.recoil > 0.3 ? Math.min(1.6, 0.6 + sp / 60) : 0.08;
    } else {
      const want = sp > 3 ? r.acts.run : r.recoil > 0.35 ? r.acts.shoot : r.acts.aim;
      if (want && want !== r.cur) { r.cur.fadeOut(0.18); want.reset().fadeIn(0.18).play(); r.cur = want; }
    }
    if (nearView(e.x, e.y)) r.mixer.update(dt);
  }
  if (r.gait) {
    // static models: bounding run / side-to-side crawl
    const mv = sp > 3;
    r.phase += dt * (mv ? (r.gait === 'crawl' ? 7 : 11) : 1.5);
    const k = mv ? 1 : 0.15;
    if (r.gait === 'crawl') { o.rotation.order = 'YXZ'; o.rotation.x = Math.sin(r.phase) * 0.12 * k; r.piv.position.y = 0; }
    else { r.piv.position.y = Math.abs(Math.sin(r.phase)) * 1.6 * k; o.rotation.z = Math.sin(r.phase) * 0.09 * k - r.recoil * 0.25; }
  }
  r.lx = e.x; r.ly = e.y;
  if (r.rotor) {
    r.rotor.rotation.y += dt * 28; r.tail.rotation.z += dt * 40;
    r.tilt = (r.tilt || 0) + ((sp > 5 ? -0.22 : 0) - (r.tilt || 0)) * Math.min(1, dt * 3);
    o.rotation.z = r.tilt;
    o.position.y += Math.sin(time * 2 + e.id) * 1.2;
  }
  if (r.ship) {
    o.position.y += Math.sin(time * 1.6 + e.id) * 0.5;
    o.rotation.z = Math.sin(time * 1.3 + e.id) * 0.025; o.rotation.x = Math.sin(time * 1.1 + e.id * 2) * 0.03;
    if (r.radar) r.radar.rotation.y += dt * 2;
    if (sp > 8 && Math.random() < dt * 22 && nearView(e.x, e.y)) {
      const c = Math.cos(e.a), sn = Math.sin(e.a), side = Math.random() < 0.5 ? -1 : 1, len = e.r;
      SMOKE.add(e.x + c * len * 0.7 - sn * side * 5, WATER_Y + 0.6, e.y + sn * len * 0.7 + c * side * 5, -sn * side * 14, 1, c * side * 14, rnd(1.2, 2), 3, 6, COL.white, COL.white, 0.5, 1);
      SMOKE.add(e.x - c * len, WATER_Y + 0.6, e.y - sn * len, rnd(-3, 3), 1, rnd(-3, 3), rnd(1.5, 2.5), 5, 7, COL.white, COL.white, 0.45, 1);
    }
  }
  r.recoil = Math.max(0, r.recoil - dt * 4);
  if (r.legs) {
    if (sp > 3) r.walk += dt * 11; else r.walk *= 0.85;
    const s = sp > 3 ? Math.sin(r.walk) * 0.65 : 0;
    r.legs[0].rotation.z = s; r.legs[1].rotation.z = -s;
    r.body.position.y = sp > 3 ? Math.abs(Math.cos(r.walk)) * 0.5 : 0;
    r.body.position.x = -r.recoil * 0.8;
  }
  if (r.turret) r.turret.rotation.y = -((e.ta === undefined ? e.a : e.ta) - e.a);
  if (r.barrel) r.barrel.position.x = 5.8 - r.recoil * 2.5;
  if (r.wheels) for (const wl of r.wheels) wl.rotation.z -= sp * dt / 2.9;
  if (r.cargo !== undefined && r.drill) {
    const c = e.cargo || 0;
    if (c > r.cargo) r.mine = 0.8;
    r.cargo = c; r.mine -= dt;
    r.drill.rotation.z -= (r.mine > 0 ? 9 : sp > 3 ? 2 : 0) * dt;
    const f = c / HARV_CAP;
    r.cargo3 = r.cargo3 === undefined ? f : r.cargo3 + (f - r.cargo3) * Math.min(1, dt * 3);
    r.obj.children[1].visible = r.cargo3 > 0.02; r.obj.children[1].scale.y = Math.max(0.05, r.cargo3 * 5);
    if (r.mine > 0 && Math.random() < dt * 12 && nearView(e.x, e.y)) {
      const fx = e.x + Math.cos(e.a) * 18, fz = e.y + Math.sin(e.a) * 18;
      SMOKE.add(fx, h + 3, fz, rnd(-12, 12), rnd(8, 22), rnd(-12, 12), rnd(0.6, 1.1), rnd(5, 9), 12, COL.dust0, COL.dust1, 0.45, 2);
      FIRE.add(fx, h + 3, fz, rnd(-30, 30), rnd(30, 60), rnd(-30, 30), 0.4, 1.8, 0, COL.gold, COL.gold, 0.9, 0.5, 200);
    }
  }
  if (r.kind === 'u' && !r.legs && !r.inf && !r.ship && !r.jet && !r.rotor && sp > 2) {
    r.tr = (r.tr || 0) + sp * dt;
    if (r.tr > 6) { r.tr = 0; addTrack(e.x - Math.cos(e.a) * e.r * 0.5, e.y - Math.sin(e.a) * e.r * 0.5, e.a, e.r * 1.55); }
  }
  if (r.rotor && Math.random() < dt * 7 && nearView(e.x, e.y)) {
    const gy = groundY(e.x, e.y), a = Math.random() * 6.283, wet = gy <= WATER_Y + 0.1;
    SMOKE.add(e.x + Math.cos(a) * 6, gy + 1.5, e.y + Math.sin(a) * 6, Math.cos(a) * rnd(40, 70), rnd(2, 8), Math.sin(a) * rnd(40, 70), rnd(0.7, 1.2), rnd(7, 11), 16,
      wet ? COL.white : COL.dust0, wet ? COL.white : COL.dust1, wet ? 0.35 : 0.22, 1.5);
  }
  if (r.kind === 'u' && !r.legs && !r.inf && !r.ship && !r.jet && !r.rotor && sp > 20 && Math.random() < dt * 10 && nearView(e.x, e.y)) {
    SMOKE.add(e.x - Math.cos(e.a) * 12 + rnd(-4, 4), h + 2, e.y - Math.sin(e.a) * 12 + rnd(-4, 4), rnd(-4, 4), rnd(3, 8), rnd(-4, 4), rnd(0.7, 1.2), rnd(5, 8), 12, COL.dust0, COL.dust1, 0.3, 1.5);
  }
}
function updBuilding(r, e, dt, t) {
  const o = r.obj;
  o.position.set(e.x, Math.max(0, heightAt(e.x, e.y)), e.y);
  const age = H.S.now - (e.seenAt === undefined ? -9 : e.seenAt);
  if (age < 1.2) {
    const p = Math.max(0.02, age / 1.2);
    o.scale.set(1, 1 - Math.pow(1 - p, 3), 1);
    if (Math.random() < dt * 30) SMOKE.add(e.x + rnd(-0.5, 0.5) * e.w * TILE, 3, e.y + rnd(-0.5, 0.5) * e.h * TILE, rnd(-15, 15), rnd(5, 18), rnd(-15, 15), rnd(0.8, 1.4), rnd(8, 14), 14, COL.dust0, COL.dust1, 0.5, 1.5);
  } else if (o.scale.y !== 1) o.scale.set(1, 1, 1);
  if (r.head) r.head.rotation.y = -(e.ta || 0);
  if (r.inner && r.face === undefined && world) {
    let best = 0, bn = -1;
    for (let k = 0; k < 4; k++) {
      const dx = [0, 1, 0, -1][k], dy = [1, 0, -1, 0][k];
      let n = 0;
      for (let d = 1; d <= 3; d++) for (let o2 = -1; o2 <= e.w; o2++) {
        const tx = dx ? (dx > 0 ? e.tx + e.w - 1 + d : e.tx - d) : e.tx + o2;
        const ty = dy ? (dy > 0 ? e.ty + e.h - 1 + d : e.ty - d) : e.ty + o2;
        if (tx >= 0 && ty >= 0 && tx < MAP_W && ty < MAP_H && world.map.terrain[ty * MAP_W + tx] === WATER) n++;
      }
      if (n > bn) { bn = n; best = k; }
    }
    r.face = best; r.inner.rotation.y = [0, Math.PI / 2, Math.PI, -Math.PI / 2][best];
  }
  if (r.crane) r.crane.rotation.y = Math.sin(t * 0.3 + e.id) * 0.8;
  if (r.spinners) for (const sp of r.spinners) sp.g.rotation.y = t * sp.v + e.id;
  if (r.doors) {
    r.openT -= dt;
    const want = r.openT > 0 ? 1 : 0;
    r.open = (r.open || 0) + (want - (r.open || 0)) * Math.min(1, dt * 2.5);
    r.doors.forEach(d => { d.position.x = d.userData.x0 * (1 + r.open * 1.9); });
    r.missile.visible = r.open > 0.05 && r.openT > 1.2;
    r.missile.position.y = -44 + r.open * 36;
  }
  if (r.dish) r.dish.rotation.y = t * 1.2;
  if (r.blink) r.blink.visible = (t + e.id * 0.37) % 1.2 < 0.6;
  if (r.flag) { r.flag.rotation.y = Math.sin(t * 3 + e.id) * 0.35 + 0.3; r.flag.children[0].rotation.x = Math.sin(t * 5 + e.id) * 0.12; }
  if (!nearView(e.x, e.y)) return;
  if (e.rep && Math.random() < dt * 14) {
    const bh = BH[e.type] || 20;
    FIRE.add(e.x + rnd(-0.4, 0.4) * e.w * TILE, bh * rnd(0.6, 1), e.y + rnd(-0.4, 0.4) * e.h * TILE, rnd(-20, 20), rnd(20, 50), rnd(-20, 20), rnd(0.3, 0.6), 2.6, 0, [0.65, 0.95, 1], [0.3, 0.6, 1], 1, 1, 120);
    if (Math.random() < 0.3) FIRE.add(e.x, bh + 12, e.y, 0, 8, 0, 0.6, 9, 4, [1, 0.9, 0.3], [1, 0.7, 0.2], 0.7, 1);
  }
  if (r.steam && Math.random() < dt * 5) for (const s of r.steam) SMOKE.add(e.x + s[0], s[1], e.y + s[2], rnd(2, 6), rnd(12, 20), rnd(-2, 2), rnd(2.5, 4), 8, 10, COL.steam, COL.steam, 0.32, 0.3);
  if (r.chimney && Math.random() < dt * 4) SMOKE.add(e.x + r.chimney[0], r.chimney[1], e.y + r.chimney[2], rnd(4, 8), rnd(12, 18), rnd(-2, 2), rnd(2.5, 4), 5, 8, COL.smoke1, COL.steam, 0.35, 0.3);
  const hp = e.hp / e.maxHp, bh = BH[e.type] || 20;
  if (hp < 0.55 && Math.random() < dt * (hp < 0.3 ? 14 : 6)) {
    SMOKE.add(e.x + rnd(-0.4, 0.4) * e.w * TILE, bh * rnd(0.5, 0.9), e.y + rnd(-0.4, 0.4) * e.h * TILE, rnd(4, 9), rnd(16, 26), rnd(-2, 2), rnd(2, 3.5), rnd(8, 12), 14, COL.smoke0, COL.smoke1, 0.65, 0.3);
  }
  if (hp < 0.3 && Math.random() < dt * 16) {
    FIRE.add(e.x + rnd(-0.35, 0.35) * e.w * TILE, bh * rnd(0.4, 0.8), e.y + rnd(-0.35, 0.35) * e.h * TILE, rnd(-3, 3), rnd(14, 28), rnd(-3, 3), rnd(0.4, 0.8), rnd(6, 11), 4, COL.fire0, COL.fire1, 0.85, 1);
  }
}
function updGhost() {
  const gp = H.ghost();
  if (!gp) { if (ghost) ghost.g.visible = false; return; }
  if (!ghost || ghost.type !== gp.type) {
    if (ghost) scene.remove(ghost.g);
    const r = makeModel(gp.type, H.S.myTeam), d = BUILDINGS[gp.type];
    r.obj.traverse(m => { if (m.isMesh) { m.material = m.geometry.attributes.color ? MAT.ghost : MAT.ghostFlat; m.castShadow = false; } });
    const g = new THREE.Group(); g.add(r.obj);
    const q = new THREE.Mesh(new THREE.PlaneGeometry(d.w * TILE, d.h * TILE).rotateX(-Math.PI / 2), MAT.ok);
    q.position.y = 2.8; q.renderOrder = 5; g.add(q);
    ghost = { g, q, type: gp.type };
    scene.add(g);
  }
  const d = BUILDINGS[gp.type];
  ghost.g.visible = true;
  ghost.g.position.set((gp.tx + d.w / 2) * TILE, 0, (gp.ty + d.h / 2) * TILE);
  ghost.q.material = gp.ok ? MAT.ok : MAT.bad;
}

/* ------------------------------------------------------------ fog of war */
function setFog(vis, explored, all) {
  for (let i = 0; i < MAP_N; i++) fogTgt[i] = all || vis[i] ? 1 : explored[i] ? 0.56 : 0.2;
  if (fogFresh) { fogCur.set(fogTgt); fogFresh = false; }
}
function updFog(dt) {
  const k = Math.min(1, dt * 5), d = fogData;
  for (let i = 0; i < MAP_N; i++) { const c = fogCur[i] += (fogTgt[i] - fogCur[i]) * k; d[i * 4] = c * 255; }
  fogU.value.needsUpdate = true;
}

/* ------------------------------------------------------------ weather & time of day (visual only) */
const WEATHER = { temperate: 'rain', tropical: 'storm', desert: 'sand', snow: 'snow', autumn: 'leaves' };
const WX = { kind: 'rain', I: 0, target: 0, t: 20, flash: 0, on: true, mesh: null, tod: 'day', thunder: null };
const WXU = { uC: { value: new THREE.Vector2() }, uSize: { value: 1400 }, uH: { value: 260 }, uTime: timeU, uFall: { value: 300 },
  uWind: { value: new THREE.Vector2(20, 6) }, uScale: pScale, uPt: { value: 2 }, uA: { value: 0 }, uKind: { value: 0 }, uGamma: pGamma };
const WX_VS = `attribute vec3 seed; uniform vec2 uC; uniform float uSize, uH, uTime, uFall, uScale, uPt, uKind; uniform vec2 uWind; varying float vS; varying float vK;
void main(){
  float sp = 0.7 + 0.6 * seed.x;
  float y = fract(seed.y - uTime * uFall * sp / uH) * uH;
  vec2 w = uWind * uTime * (0.6 + 0.4 * seed.z);
  if (uKind > 0.5 && uKind < 1.5) w.x += sin(uTime * 1.3 + seed.z * 40.0) * 8.0;
  if (uKind > 2.5) { w.x += sin(uTime * 2.0 + seed.z * 30.0) * 14.0; w.y += cos(uTime * 1.7 + seed.x * 30.0) * 10.0; }
  float x = uC.x + (fract(seed.x + (w.x - uC.x) / uSize) - 0.5) * uSize;
  float z = uC.y + (fract(seed.z + (w.y - uC.y) / uSize) - 0.5) * uSize;
  vec4 mv = modelViewMatrix * vec4(x, y, z, 1.0);
  vS = seed.z; vK = uKind;
  gl_PointSize = uPt * uScale / -mv.z * (0.6 + 0.8 * seed.z);
  gl_Position = projectionMatrix * mv; }`;
const WX_FS = `uniform float uA, uGamma; varying float vS; varying float vK;
void main(){
  vec2 p = gl_PointCoord - 0.5; float a; vec3 c;
  if (vK < 0.5) { a = (1.0 - smoothstep(0.02, 0.07, abs(p.x))) * (1.0 - smoothstep(0.3, 0.5, abs(p.y))); c = vec3(0.75, 0.82, 0.9); }
  else if (vK < 1.5) { a = 1.0 - smoothstep(0.15, 0.5, length(p)); c = vec3(1.0); }
  else if (vK < 2.5) { a = (1.0 - smoothstep(0.0, 0.5, length(p))) * 0.55; c = vec3(0.85, 0.66, 0.42); }
  else { float r = vS * 6.28; vec2 q = mat2(cos(r), -sin(r), sin(r), cos(r)) * p; a = 1.0 - step(0.22, max(abs(q.x), abs(q.y * 1.8))); c = mix(vec3(0.85, 0.35, 0.08), vec3(0.95, 0.7, 0.15), fract(vS * 7.0)); }
  if (a * uA < 0.01) discard;
  gl_FragColor = vec4(pow(c, vec3(uGamma)) * (uGamma > 1.5 ? 1.3 : 1.0), a * uA); }`;
function buildWeather() {
  if (WX.mesh) { scene.remove(WX.mesh); WX.mesh.geometry.dispose(); }
  const N = QUAL === 'high' ? (LOW ? 2200 : 3500) : 1000, seed = new Float32Array(N * 3), pos = new Float32Array(N * 3);
  for (let i = 0; i < N * 3; i++) seed[i] = Math.random();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
  WX.mesh = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: WXU, vertexShader: WX_VS, fragmentShader: WX_FS, transparent: true, depthWrite: false }));
  WX.mesh.frustumCulled = false; WX.mesh.renderOrder = 6;
  scene.add(WX.mesh);
}
function setupWeather(theme) {
  WX.kind = WEATHER[theme] || 'rain';
  WX.I = WX.kind === 'snow' ? 0.8 : 0; WX.target = WX.I; WX.t = 25 + Math.random() * 30;
  const P = { rain: [0, 340, 2.6, [24, 8]], storm: [0, 420, 3, [60, 20]], snow: [1, 34, 3.2, [10, 4]], sand: [2, 26, 7, [210, 45]], leaves: [3, 26, 4.5, [24, 10]] }[WX.kind];
  WXU.uKind.value = P[0]; WXU.uFall.value = P[1]; WXU.uPt.value = P[2]; WXU.uWind.value.set(P[3][0], P[3][1]);
  buildWeather();
}
function updateWeather(dt, D) {
  if (!WX.mesh) return;
  // weather comes and goes; snow keeps falling
  WX.t -= dt;
  if (WX.t <= 0) {
    if (WX.kind === 'snow') { WX.target = 0.55 + Math.random() * 0.45; WX.t = 30 + Math.random() * 40; }
    else { WX.target = WX.target > 0.3 ? 0 : (WX.kind === 'storm' ? 0.85 + Math.random() * 0.15 : 0.6 + Math.random() * 0.4); WX.t = WX.target ? 45 + Math.random() * 50 : 50 + Math.random() * 70; }
  }
  if (!WX.on) WX.target = 0;
  WX.I += (WX.target - WX.I) * Math.min(1, dt * 0.25);
  const I = WX.I;
  WXU.uC.value.set(H.S.cam.x, H.S.cam.y - D * 0.25);
  WXU.uSize.value = Math.max(900, D * 2.4); WXU.uH.value = Math.max(220, D * 0.45);
  WXU.uA.value = I * (WX.kind === 'sand' ? 0.45 : WX.kind === 'snow' ? 0.9 : 0.75);
  WX.mesh.visible = I > 0.02;
  wetU.value += (((WX.kind === 'rain' || WX.kind === 'storm') ? I : 0) - wetU.value) * Math.min(1, dt * 0.15);
  // lightning during storms
  WX.flash = Math.max(0, WX.flash - dt * 5);
  if ((WX.kind === 'storm' || (WX.kind === 'rain' && I > 0.85)) && I > 0.6 && Math.random() < dt * 0.06) {
    WX.flash = 1;
    if (H.onThunder) setTimeout(() => H.onThunder(), 300 + Math.random() * 1500);
  }
}
// time of day tints the theme's lighting
const TOD = {
  day: { sun: 1, sunCol: null, hemi: 1, haze: null, env: 1, glow: 0, sunPos: [-700, 1300, 560] },
  sunset: { sun: 0.85, sunCol: 0xffc28a, hemi: 0.8, haze: 0xd89a70, hazeMix: 0.32, env: 0.8, glow: 0.35, sunPos: [-1500, 520, 380], skyMul: [1.12, 0.92, 0.8] },
  night: { sun: 0.42, sunCol: 0x9ab4ff, hemi: 0.35, haze: 0x0a0f1c, hazeMix: 0.88, env: 0.22, glow: 1, sunPos: [-500, 1300, 700], skyMul: [0.35, 0.45, 0.8] },
};
function todTheme(th) {
  const T = TOD[WX.tod] || TOD.day;
  if (T === TOD.day) return th;
  const mul = (a, m) => [a[0] * m[0], a[1] * m[1], a[2] * m[2]];
  const hz = new THREE.Color(th.haze).lerp(new THREE.Color(T.haze), T.hazeMix);
  return { ...th, sun: T.sunCol, sunI: th.sunI * T.sun, haze: hz.getHex(), sky: mul(th.sky, T.skyMul), horizon: mul(th.horizon, T.skyMul), ground: mul(th.ground, [T.env, T.env, T.env]) };
}
// night lights: lit windows, headlights, navigation lights
let GLOW = null;
const LAMP = [1, 0.82, 0.5], HEAD = [1, 0.95, 0.8], RED = [1, 0.2, 0.15], GRN = [0.2, 1, 0.3];
function updateGlows(t) {
  const T = TOD[WX.tod] || TOD.day;
  if (!T.glow) { if (GLOW) GLOW.geo.setDrawRange(0, 0); return; }
  if (!GLOW) { GLOW = new PSys(900, true); scene.add(GLOW.points); }
  const P = GLOW.pos, Cc = GLOW.col, Sz = GLOW.size;
  let n = 0;
  const put = (x, y, z, s, c, a) => { if (n >= 900) return; P[n * 3] = x; P[n * 3 + 1] = y; P[n * 3 + 2] = z; Sz[n] = s; Cc[n * 4] = c[0]; Cc[n * 4 + 1] = c[1]; Cc[n * 4 + 2] = c[2]; Cc[n * 4 + 3] = a * T.glow; n++; };
  for (const r of ents3.values()) {
    if (!r.obj.visible) continue;
    const e = r.e, x = e.x, z = e.y;
    if (!nearView(x, z)) continue;
    if (r.kind === 'b') {
      const bh = BH[e.type] || 16, k = 3 + (e.id % 3);
      for (let i = 0; i < k; i++) { const a = hash2(e.id, i, 5), b = hash2(e.id, i, 6); put(x + (a - 0.5) * e.w * TILE * 0.7, 4 + b * bh * 0.7, z + e.h * TILE * 0.3 + (b - 0.5) * 8, 7, LAMP, 0.55 + 0.35 * Math.sin(t * 0.7 + i + e.id)); }
      put(x - e.w * TILE * 0.45, 3, z + e.h * TILE * 0.5, 16, LAMP, 0.45);
    } else if (!r.inf) {
      const y = r.obj.position.y, c = Math.cos(e.a), sn = Math.sin(e.a), f = e.r * 1.15, sd = e.r * 0.45;
      if (r.jet || r.rotor) { const blink = (t * 1.3 + e.id) % 1 < 0.5; put(x - sn * 12, y + 2, z + c * 12, 6, RED, blink ? 1 : 0.2); put(x + sn * 12, y + 2, z - c * 12, 6, GRN, blink ? 1 : 0.2); continue; }
      if (r.ship) { put(x, y + 16, z, 7, (t + e.id) % 1.6 < 0.8 ? RED : LAMP, 0.9); }
      put(x + c * f - sn * sd, y + 4, z + sn * f + c * sd, 7, HEAD, 1); put(x + c * f + sn * sd, y + 4, z + sn * f - c * sd, 7, HEAD, 1);
      put(x + c * (f + 14), heightAt(x + c * (f + 14), z + sn * (f + 14)) + 1, z + sn * (f + 14), 26, HEAD, 0.28); // light pool on the ground
    }
  }
  GLOW.geo.setDrawRange(0, n);
  GLOW.aP.needsUpdate = GLOW.aC.needsUpdate = GLOW.aS.needsUpdate = GLOW.aR.needsUpdate = true;
}
function setAtmosphere(o) {
  if (o.weather !== undefined) WX.on = !!o.weather;
  if (o.tod) WX.tod = o.tod;
  if (o.force !== undefined) { WX.I = WX.target = o.force; WX.t = 999; } // testing aid
}

/* ------------------------------------------------------------ frame */
function render(dt) {
  const S = H.S, adt = S.paused ? 0 : dt;
  time += adt;
  applyCam(S.cam, S.shake);
  const ext = Math.max(VW, VH) / S.cam.z * 0.72 + 120, sc = sun.shadow.camera;
  if (Math.abs(sc.right - ext) > 1) { sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.updateProjectionMatrix(); }
  const tx = S.cam.x, tz = S.cam.y - ext * 0.2, sp = (TOD[WX.tod] || TOD.day).sunPos;
  sun.target.position.set(tx, 0, tz); sun.position.set(tx + sp[0], sp[1], tz + sp[2]);
  sun.intensity = baseSunI * (1 - 0.45 * WX.I * (WX.kind === 'snow' ? 0.4 : 1)) + WX.flash * 3;
  hemi.intensity = baseHemiI * (1 - 0.2 * WX.I) + WX.flash * 2.5;
  syncEnts(adt, time);
  oreT -= dt;
  if (oreT <= 0 && world) {
    oreT = 0.5;
    const ore = world.map.ore;
    for (let i = 0; i < MAP_N; i++) if (ore[i] !== oreSnap[i]) { rebuildOre(world.map); break; }
  }
  updFog(dt);
  updateFx(adt);
  updGhost();
  if (waterNrm) { waterNrm.offset.x = time * 0.012; waterNrm.offset.y = time * 0.007; }
  timeU.value = time;
  trackFadeT -= dt; if (trackFadeT <= 0) { trackFadeT = 0.5; fadeTracks(); }
  const D = camDist(S.cam.z);
  updateWeather(adt, D);
  updateGlows(time);
  const fogK = 1 - 0.4 * WX.I * (WX.kind === 'sand' ? 0.9 : WX.kind === 'snow' ? 0.6 : 0.8);
  scene.fog.near = D * 1.15 * fogK; scene.fog.far = D * 3.6 * fogK;
  if (QUAL === 'high' && post) renderPost(); else renderer.render(scene, camera);
}

/* ------------------------------------------------------------ build-menu icons */
let iconRT = null, iconScene = null, iconCam = null;
const iconCache = {};
function icon(type, team) {
  const key = type + team;
  const out = document.createElement('canvas');
  out.width = 96; out.height = 72;
  if (!iconCache[key]) {
    const W = 192, Hh = 144;
    if (!iconRT) {
      iconRT = new THREE.WebGLRenderTarget(W, Hh, { samples: 4 });
      iconRT.texture.colorSpace = THREE.SRGBColorSpace;
      iconScene = new THREE.Scene(); iconScene.environment = envTex;
      iconScene.add(new THREE.HemisphereLight(0xdfe8ff, 0x50483a, envTex ? 0.6 : 1.6));
      const dl = new THREE.DirectionalLight(0xffffff, 2.4); dl.position.set(-1, 2, 1.2); iconScene.add(dl);
      iconCam = new THREE.PerspectiveCamera(28, W / Hh, 1, 3000);
    }
    const r = makeModel(type, team);
    const box = new THREE.Box3().setFromObject(r.obj), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
    if (BUILDINGS[type]) r.obj.rotation.y = 0; else r.obj.rotation.y = 0.6;
    if (r.cargo) { r.cargo.scale.y = 3; }
    iconScene.add(r.obj);
    const rad = Math.max(sz.x, sz.z, sz.y) * 0.62;
    const dir = new THREE.Vector3(0.75, 0.85, 1.25).normalize();
    iconCam.position.copy(c).addScaledVector(dir, rad / Math.tan(14 * Math.PI / 180));
    iconCam.lookAt(c);
    const prevOn = fogOn.value; fogOn.value = 0;
    renderer.setRenderTarget(iconRT); renderer.setClearColor(0x000000, 0); renderer.clear();
    renderer.render(iconScene, iconCam);
    const buf = new Uint8Array(W * Hh * 4);
    renderer.readRenderTargetPixels(iconRT, 0, 0, W, Hh, buf);
    renderer.setRenderTarget(null); renderer.setClearColor(0x07090c, 1);
    fogOn.value = prevOn;
    iconScene.remove(r.obj);
    const big = document.createElement('canvas'); big.width = W; big.height = Hh;
    const bg = big.getContext('2d'), img = bg.createImageData(W, Hh);
    for (let y = 0; y < Hh; y++) img.data.set(buf.subarray((Hh - 1 - y) * W * 4, (Hh - y) * W * 4), y * W * 4);
    bg.putImageData(img, 0, 0);
    iconCache[key] = big;
  }
  out.getContext('2d').drawImage(iconCache[key], 0, 0, 96, 72);
  return out;
}

window.R3D = { init, setWorld, setQuality, setAtmosphere, weather: () => ({ kind: WX.kind, I: WX.I, flash: WX.flash }), THEMES, resize, render, setFog, fx, marker, groundAt, toScreen, heightAt, baseY, icon, BH, UH, _dbg: () => ({ renderer, scene, sun, camera }) };
})();
