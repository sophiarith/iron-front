/* Iron Front — client: rendering, input (mouse/touch/keys), UI, audio, online play */
(function () {
'use strict';
const { TILE, MAP_W, MAP_H, MAP_N, GRASS, WATER, ROCK, SAND, HARV_CAP, BUILDINGS, UNITS, TYPE_LIST, TYPE_IDX, World, AI, angDiff, mulberry32 } = window.IF;
const $ = id => document.getElementById(id);
const TEAM_COL = ['#3d8bff', '#ff4d3d'], TEAM_DARK = ['#1d4c99', '#992a1f'];
const STEP = 1 / 30, ZMIN = 0.45, ZMAX = 2.2;
const NET_PREFIX = 'ironfront-rts-v1-';
const IS_TOUCH = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const TABS = { base: ['power', 'barracks', 'refinery', 'factory', 'pillbox', 'turret'], inf: ['rifle', 'rocket'], veh: ['jeep', 'tank', 'heavy', 'harvester'] };

const S = {
  world: null, mode: null, myTeam: 0, diff: 'normal', running: false, paused: false, over: false,
  cam: { x: 0, y: 0, z: 1 }, sel: new Set(), placing: null, amove: false, boxMode: false, box: null,
  groups: {}, vis: new Uint8Array(MAP_N), explored: new Uint8Array(MAP_N),
  fx: [], parts: [], decals: [], netFx: [], netNotes: [],
  acc: 0, last: 0, now: 0, visT: 0, uiT: 0, miniT: 0, snapT: 0, shake: 0,
  mouse: null, mouseIn: false, keys: {}, tab: 'base', selKey: '',
};
let view, ctx, mini, mctx, VW = 1, VH = 1, DPR = 1;
let terrainCv = null, fogCv, fogCtx, fogImg, miniCv, miniCtx, miniImg;

/* ============================================================ audio */
const Snd = {
  ac: null, on: true, last: {}, noise: null, master: null,
  unlock() {
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return; }
    try {
      this.ac = new (window.AudioContext || window.webkitAudioContext)();
      const len = this.ac.sampleRate, b = this.ac.createBuffer(1, len, len), d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = b;
      this.master = this.ac.createGain(); this.master.gain.value = 0.45; this.master.connect(this.ac.destination);
    } catch (e) { this.ac = null; }
  },
  play(name, vol = 1) {
    if (!this.on || !this.ac || vol <= 0.03) return;
    const ac = this.ac, now = ac.currentTime;
    if (this.last[name] && now - this.last[name] < 0.05) return;
    this.last[name] = now;
    const out = ac.createGain(); out.gain.value = Math.min(1, vol); out.connect(this.master);
    const noise = (dur, type, f0, f1, g0) => {
      const s = ac.createBufferSource(); s.buffer = this.noise;
      const f = ac.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(f0, now);
      if (f1) f.frequency.exponentialRampToValueAtTime(f1, now + dur);
      const g = ac.createGain(); g.gain.setValueAtTime(g0, now); g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      s.connect(f); f.connect(g); g.connect(out); s.start(now, Math.random() * 0.5); s.stop(now + dur + 0.02);
    };
    const tone = (dur, type, f0, f1, g0, delay = 0) => {
      const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, now + delay);
      if (f1) o.frequency.exponentialRampToValueAtTime(f1, now + delay + dur);
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.exponentialRampToValueAtTime(g0, now + delay + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
      o.connect(g); g.connect(out); o.start(now + delay); o.stop(now + delay + dur + 0.02);
    };
    switch (name) {
      case 'shot': noise(0.06, 'bandpass', 2500, 1200, 0.35); break;
      case 'cannon': noise(0.25, 'lowpass', 900, 120, 0.6); tone(0.18, 'sine', 120, 40, 0.5); break;
      case 'rocket': noise(0.4, 'bandpass', 1400, 300, 0.35); break;
      case 'boom': noise(0.9, 'lowpass', 700, 60, 0.9); tone(0.5, 'sine', 70, 30, 0.6); break;
      case 'die': noise(0.12, 'bandpass', 600, 300, 0.2); break;
      case 'click': tone(0.05, 'square', 700, 0, 0.06); break;
      case 'select': tone(0.06, 'triangle', 520, 780, 0.12); break;
      case 'ack': tone(0.07, 'triangle', 660, 440, 0.12); break;
      case 'ready': tone(0.12, 'triangle', 660, 0, 0.15); tone(0.18, 'triangle', 990, 0, 0.15, 0.12); break;
      case 'unit': tone(0.1, 'triangle', 520, 0, 0.12); tone(0.12, 'triangle', 780, 0, 0.12, 0.09); break;
      case 'alert': tone(0.18, 'sawtooth', 440, 0, 0.08); tone(0.25, 'sawtooth', 330, 0, 0.08, 0.2); break;
      case 'sell': tone(0.08, 'triangle', 880, 0, 0.12); tone(0.1, 'triangle', 1320, 0, 0.12, 0.07); break;
      case 'error': tone(0.15, 'square', 180, 0, 0.07); break;
      case 'place': noise(0.2, 'lowpass', 500, 100, 0.5); tone(0.15, 'sine', 200, 80, 0.3); break;
    }
  },
};

/* ============================================================ helpers */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const tileOf = (x, y) => clamp(Math.floor(y / TILE), 0, MAP_H - 1) * MAP_W + clamp(Math.floor(x / TILE), 0, MAP_W - 1);
const myT = () => S.world.teams[S.myTeam];
const screenToWorld = (sx, sy) => ({ x: S.cam.x + sx / S.cam.z, y: S.cam.y + sy / S.cam.z });
function isVisAt(x, y) { return S.over || S.vis[tileOf(x, y)] === 1; }
function visibleEnt(e) {
  if (e.team === S.myTeam || S.over) return true;
  if (e.kind === 'b') return S.explored[tileOf(e.x, e.y)] === 1;
  return S.vis[tileOf(e.x, e.y)] === 1;
}
function volAt(x, y) {
  const cx = S.cam.x + VW / S.cam.z / 2, cy = S.cam.y + VH / S.cam.z / 2;
  const d = Math.hypot(x - cx, y - cy), r = Math.hypot(VW, VH) / S.cam.z;
  return clamp(1 - d / r, 0, 1) * 0.9;
}
function issue(c) {
  if (S.mode === 'client') Net.send({ k: 'c', c });
  else S.world.cmd(S.myTeam, c);
}
function toast(text, kind) {
  const el = $('toast');
  const d = document.createElement('div');
  d.className = 'tmsg' + (kind ? ' ' + kind : '');
  d.textContent = text;
  el.appendChild(d);
  while (el.children.length > 3) el.removeChild(el.firstChild);
  setTimeout(() => d.classList.add('fade'), 2200);
  setTimeout(() => d.remove(), 2800);
}
function rr(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

/* ============================================================ terrain pre-render */
function renderTerrain(map) {
  const cv = document.createElement('canvas');
  cv.width = MAP_W * TILE; cv.height = MAP_H * TILE;
  const g = cv.getContext('2d');
  const R = mulberry32((map.seed ^ 0x9e3779b9) >>> 0);
  const T = map.terrain;
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    const i = y * MAP_W + x, v = map.deco[i] / 255;
    g.fillStyle = `hsl(${92 + v * 6},32%,${28 + v * 1.2}%)`;
    g.fillRect(x * TILE, y * TILE, TILE, TILE);
  }
  for (let k = 0; k < 5000; k++) {
    const x = R() * cv.width, y = R() * cv.height;
    g.fillStyle = `hsla(${78 + R() * 34},${30 + R() * 15}%,${20 + R() * 16}%,0.22)`;
    g.beginPath(); g.arc(x, y, 6 + R() * 22, 0, 7); g.fill();
  }
  const blob = (type, r, colFn) => {
    for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
      const i = y * MAP_W + x;
      if (T[i] !== type) continue;
      g.fillStyle = colFn(map.deco[i] / 255);
      g.beginPath(); g.arc((x + 0.5) * TILE, (y + 0.5) * TILE, r, 0, 7); g.fill();
      g.fillRect(x * TILE + 4, y * TILE + 4, TILE - 8, TILE - 8);
    }
  };
  blob(SAND, TILE * 0.78, v => `hsl(42,32%,${48 + v * 6}%)`);
  blob(ROCK, TILE * 0.7, v => `hsl(35,14%,${30 + v * 5}%)`);
  blob(WATER, TILE * 0.72, v => `hsl(205,48%,${24 + v * 3}%)`);
  // water shine
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    if (T[y * MAP_W + x] !== WATER) continue;
    g.strokeStyle = 'rgba(160,210,255,0.18)'; g.lineWidth = 1.5;
    for (let k = 0; k < 2; k++) {
      const px = x * TILE + R() * TILE, py = y * TILE + R() * TILE;
      g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + 5, py - 3, px + 10, py); g.stroke();
    }
  }
  // grass tufts
  for (let k = 0; k < 9000; k++) {
    const x = R() * cv.width, y = R() * cv.height;
    if (T[tileOf(x, y)] !== GRASS) continue;
    g.strokeStyle = R() < 0.5 ? 'rgba(20,40,10,0.35)' : 'rgba(170,200,110,0.25)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 3, y - 3 - R() * 3); g.stroke();
  }
  // boulders
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    if (T[y * MAP_W + x] !== ROCK) continue;
    const n = 2 + ((R() * 2) | 0);
    for (let k = 0; k < n; k++) boulder(g, x * TILE + 7 + R() * 18, y * TILE + 7 + R() * 18, 6 + R() * 6, R);
  }
  // map edge vignette
  const grd = g.createLinearGradient(0, 0, 40, 0);
  grd.addColorStop(0, 'rgba(0,0,0,.5)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 40, cv.height);
  return cv;
}
function boulder(g, x, y, r, R) {
  g.fillStyle = 'rgba(0,0,0,.3)';
  g.beginPath(); g.ellipse(x + 3, y + 4, r, r * 0.8, 0, 0, 7); g.fill();
  const n = 7, pts = [];
  for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, q = r * (0.75 + R() * 0.35); pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q * 0.85]); }
  g.fillStyle = `hsl(30,6%,${38 + R() * 12}%)`;
  g.beginPath(); pts.forEach((p, k) => k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1; g.stroke();
  g.fillStyle = 'rgba(255,255,255,.14)';
  g.beginPath(); g.ellipse(x - r * 0.25, y - r * 0.3, r * 0.45, r * 0.3, -0.4, 0, 7); g.fill();
}

/* ============================================================ entity drawing */
function crystal(g, x, y, s) {
  g.fillStyle = '#d9a521';
  g.beginPath(); g.moveTo(x, y - s * 1.4); g.lineTo(x + s, y); g.lineTo(x, y + s * 0.9); g.lineTo(x - s, y); g.closePath(); g.fill();
  g.fillStyle = '#ffe58a';
  g.beginPath(); g.moveTo(x, y - s * 1.4); g.lineTo(x + s * 0.5, y - s * 0.2); g.lineTo(x, y); g.closePath(); g.fill();
}
function drawOre(g, x0, y0, x1, y1) {
  const ore = S.world.map.ore;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * MAP_W + x, a = ore[i];
    if (!a || !S.explored[i]) continue;
    const px = x * TILE, py = y * TILE;
    g.fillStyle = 'rgba(95,72,30,.35)';
    g.beginPath(); g.ellipse(px + 16, py + 16, 15, 13, 0, 0, 7); g.fill();
    let h = (i * 2654435761) >>> 0;
    const n = Math.min(5, 1 + ((a / 160) | 0));
    for (let k = 0; k < n; k++) {
      h = (Math.imul(h, 1103515245) + 12345) >>> 0; const cx = px + 6 + (h >>> 8) % 20;
      h = (Math.imul(h, 1103515245) + 12345) >>> 0; const cy = py + 7 + (h >>> 8) % 19;
      crystal(g, cx, cy, 2.5 + ((h >>> 4) % 3));
    }
  }
}
function box3(g, x, y, w, h, top, side) {
  g.fillStyle = side; g.fillRect(x, y, w, h);
  g.fillStyle = top; g.fillRect(x, y, w, h - 5);
  g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x, y, w, 2);
  g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}
function circ(g, x, y, r, c1, c2) {
  const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
  gr.addColorStop(0, c1); gr.addColorStop(1, c2);
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 1; g.stroke();
}
function hazard(g, x, y, w, h) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = '#e0b020'; g.fillRect(x, y, w, h);
  g.strokeStyle = '#222'; g.lineWidth = 4;
  for (let k = -h; k < w; k += 9) { g.beginPath(); g.moveTo(x + k, y + h); g.lineTo(x + k + h, y); g.stroke(); }
  g.restore();
}

function drawBuilding(g, e, t) {
  const d = BUILDINGS[e.type], x = e.tx * TILE, y = e.ty * TILE, w = d.w * TILE, h = d.h * TILE;
  const tc = TEAM_COL[e.team], td = TEAM_DARK[e.team];
  g.fillStyle = 'rgba(0,0,0,.32)'; g.fillRect(x + 5, y + 6, w - 2, h - 2);
  if (e.type !== 'pillbox' && e.type !== 'turret') {
    g.fillStyle = '#5b6066'; g.fillRect(x + 1, y + 1, w - 2, h - 2);
    g.strokeStyle = '#3c4044'; g.lineWidth = 1; g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
  }
  switch (e.type) {
    case 'hq': {
      box3(g, x + 5, y + 8, w - 10, h - 14, '#8d949b', '#5f656b');
      g.fillStyle = tc; g.fillRect(x + 5, y + h - 17, w - 10, 5);
      circ(g, x + 27, y + 30, 13, '#b8c0c8', '#6e767e');
      g.fillStyle = '#26323d';
      for (let k = 0; k < 4; k++) g.fillRect(x + 12 + k * 18, y + h - 27, 10, 5);
      g.save(); g.translate(x + w - 24, y + 27); g.rotate(t * 1.3);
      g.fillStyle = '#dfe5ea'; g.beginPath(); g.ellipse(0, 0, 12, 5, 0, 0, 7); g.fill();
      g.strokeStyle = '#555'; g.lineWidth = 1; g.stroke();
      g.fillStyle = '#444'; g.fillRect(-1, -1, 9, 2);
      g.restore();
      g.fillStyle = (t % 1.2 < 0.6) ? '#ff5544' : '#4a1f1f'; g.fillRect(x + 44, y + 13, 3, 3);
      break;
    }
    case 'power': {
      box3(g, x + 5, y + 34, w - 10, h - 39, '#8b8f86', '#5c6058');
      g.fillStyle = tc; g.fillRect(x + 5, y + h - 12, w - 10, 4);
      const tower = (cx, cy, r) => { circ(g, cx, cy, r, '#c3c7c0', '#74786f'); g.fillStyle = '#2b2e30'; g.beginPath(); g.arc(cx, cy, r * 0.55, 0, 7); g.fill(); };
      tower(x + 19, y + 19, 12); tower(x + 45, y + 21, 10);
      g.fillStyle = '#ffd84a';
      const bx = x + w - 18, by = y + h - 22;
      g.beginPath(); g.moveTo(bx + 4, by); g.lineTo(bx, by + 6); g.lineTo(bx + 3, by + 6); g.lineTo(bx + 1, by + 11); g.lineTo(bx + 6, by + 4); g.lineTo(bx + 3, by + 4); g.closePath(); g.fill();
      break;
    }
    case 'barracks': {
      g.fillStyle = '#56603f'; rr(g, x + 6, y + 9, w - 12, h - 18, 11); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1; g.stroke();
      g.strokeStyle = 'rgba(0,0,0,.25)';
      for (let k = x + 14; k < x + w - 8; k += 8) { g.beginPath(); g.moveTo(k, y + 10); g.lineTo(k, y + h - 10); g.stroke(); }
      g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 8, y + 12, w - 16, 5);
      g.fillStyle = '#2a2d22'; g.fillRect(x + w / 2 - 7, y + h - 15, 14, 8);
      g.fillStyle = '#ccc'; g.fillRect(x + w - 11, y + 4, 2, 18);
      const wave = Math.sin(t * 5 + e.tx) * 2;
      g.fillStyle = tc; g.beginPath(); g.moveTo(x + w - 9, y + 4); g.lineTo(x + w, y + 7 + wave); g.lineTo(x + w - 9, y + 11); g.closePath(); g.fill();
      break;
    }
    case 'refinery': {
      box3(g, x + 4, y + 6, 54, h - 22, '#878c79', '#5c604f');
      g.fillStyle = tc; g.fillRect(x + 4, y + 30, 54, 4);
      g.fillStyle = '#2e3329'; g.fillRect(x + 12, y + 12, 10, 8); g.fillRect(x + 30, y + 12, 10, 8);
      circ(g, x + 75, y + 22, 15, '#d6bb6a', '#7d6a35');
      g.strokeStyle = td; g.lineWidth = 3; g.beginPath(); g.arc(x + 75, y + 22, 9, 0, 7); g.stroke();
      hazard(g, x + 24, y + h - 13, 48, 10);
      break;
    }
    case 'factory': {
      box3(g, x + 5, y + 6, w - 10, h - 30, '#7d848a', '#555b60');
      g.fillStyle = tc; g.fillRect(x + 5, y + 10, w - 10, 5);
      g.fillStyle = '#3b4045';
      for (let k = 0; k < 3; k++) g.fillRect(x + 16 + k * 24, y + 24, 14, 10);
      g.fillStyle = '#ccd'; g.fillRect(x + 14, y + 46, w - 28, 3);
      g.fillStyle = '#2d3135'; g.fillRect(x + 22, y + h - 26, w - 44, 22);
      g.strokeStyle = '#4f555a'; g.lineWidth = 2;
      for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(x + 22, y + h - 22 + k * 5); g.lineTo(x + w - 22, y + h - 22 + k * 5); g.stroke(); }
      g.fillStyle = (t % 1 < 0.5) ? '#ffcc33' : '#6a5520'; g.fillRect(x + 16, y + h - 24, 3, 3); g.fillRect(x + w - 19, y + h - 24, 3, 3);
      break;
    }
    case 'pillbox': {
      const cx = x + 16, cy = y + 16;
      g.fillStyle = '#8b8b80'; g.beginPath();
      for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2 + Math.PI / 8; g[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * 14, cy + Math.sin(a) * 14); }
      g.closePath(); g.fill(); g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1; g.stroke();
      g.fillStyle = 'rgba(255,255,255,.15)'; g.beginPath(); g.arc(cx - 3, cy - 3, 7, 0, 7); g.fill();
      g.save(); g.translate(cx, cy); g.rotate(e.ta || 0);
      g.fillStyle = '#1b1d1f'; g.fillRect(7, -4, 7, 8); g.fillStyle = '#333'; g.fillRect(10, -1, 8, 2);
      g.restore();
      g.fillStyle = tc; g.beginPath(); g.arc(cx, cy, 4, 0, 7); g.fill();
      break;
    }
    case 'turret': {
      const cx = x + 16, cy = y + 16;
      circ(g, cx, cy, 14, '#8a9097', '#4d5257');
      g.strokeStyle = tc; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, 11, 0, 7); g.stroke();
      g.save(); g.translate(cx, cy); g.rotate(e.ta || 0);
      g.fillStyle = '#2f3337'; g.fillRect(2, -2.5, 18, 5);
      g.fillStyle = '#1e2124'; g.fillRect(17, -3, 4, 6);
      circ(g, 0, 0, 7, tc, td);
      g.restore();
      break;
    }
  }
}

function drawUnit(g, e) {
  const tc = TEAM_COL[e.team], td = TEAM_DARK[e.team];
  g.save(); g.translate(e.x, e.y);
  switch (e.type) {
    case 'rifle': case 'rocket': {
      g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(2, 3, 5, 4, 0, 0, 7); g.fill();
      g.rotate(e.a);
      if (e.type === 'rocket') { g.fillStyle = '#4c5a35'; g.fillRect(-4, 1.5, 12, 3.2); g.fillStyle = '#222'; g.fillRect(7, 1.5, 2, 3.2); }
      else { g.strokeStyle = '#1a1a1a'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(1, 2.5); g.lineTo(9, 2.5); g.stroke(); }
      g.fillStyle = tc; g.beginPath(); g.ellipse(0, 0, 3.6, 4.6, 0, 0, 7); g.fill();
      g.strokeStyle = td; g.lineWidth = 1; g.stroke();
      g.fillStyle = '#3b4a2a'; g.beginPath(); g.arc(0.5, 0, 2.6, 0, 7); g.fill();
      break;
    }
    case 'tank': case 'heavy': {
      const big = e.type === 'heavy', L = big ? 14 : 12, Wd = big ? 11 : 9;
      g.rotate(e.a);
      g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(-L + 3, -Wd + 4, L * 2, Wd * 2);
      g.fillStyle = '#25272a'; g.fillRect(-L, -Wd, L * 2, 4.5); g.fillRect(-L, Wd - 4.5, L * 2, 4.5);
      g.strokeStyle = '#3d4044'; g.lineWidth = 1;
      for (let k = -L + 2; k < L; k += 4) { g.beginPath(); g.moveTo(k, -Wd); g.lineTo(k, -Wd + 4.5); g.moveTo(k, Wd - 4.5); g.lineTo(k, Wd); g.stroke(); }
      g.fillStyle = td; g.fillRect(-L + 1, -Wd + 4, L * 2 - 2, Wd * 2 - 8);
      g.fillStyle = tc; g.fillRect(-L + 2, -Wd + 5, L * 2 - 5, Wd * 2 - 10);
      g.rotate((e.ta || e.a) - e.a);
      g.fillStyle = '#2f3337';
      if (big) { g.fillRect(3, -4, 16, 3); g.fillRect(3, 1, 16, 3); } else g.fillRect(3, -1.6, 14, 3.2);
      circ(g, 0, 0, big ? 7 : 5.5, tc, td);
      break;
    }
    case 'jeep': {
      g.rotate(e.a);
      g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(-7, -4, 18, 12);
      g.fillStyle = '#1d1d1d'; g.fillRect(-8, -7, 5, 3); g.fillRect(4, -7, 5, 3); g.fillRect(-8, 4, 5, 3); g.fillRect(4, 4, 5, 3);
      g.fillStyle = tc; rr(g, -9, -5, 19, 10, 3); g.fill();
      g.fillStyle = '#9fc5e8'; g.fillRect(3, -4, 3, 8);
      g.rotate((e.ta || e.a) - e.a);
      g.fillStyle = '#222'; g.fillRect(-2, -1, 10, 2);
      g.fillStyle = td; g.beginPath(); g.arc(-2, 0, 3, 0, 7); g.fill();
      break;
    }
    case 'harvester': {
      g.rotate(e.a);
      g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(-11, -6, 26, 18);
      g.fillStyle = '#25272a'; g.fillRect(-13, -10, 26, 4); g.fillRect(-13, 6, 26, 4);
      g.fillStyle = '#b8932a'; g.fillRect(-13, -7, 26, 14);
      g.fillStyle = '#5a4a1c'; g.fillRect(-11, -5, 13, 10);
      const fill = (e.cargo || 0) / HARV_CAP;
      if (fill > 0) { g.fillStyle = '#e8b830'; g.fillRect(-11, -5 + 10 * (1 - fill), 13, 10 * fill); }
      g.fillStyle = tc; g.fillRect(4, -7, 8, 14);
      g.fillStyle = '#9fc5e8'; g.fillRect(9, -5, 2, 10);
      g.fillStyle = '#777'; g.fillRect(12, -8, 3, 16);
      break;
    }
  }
  g.restore();
}

/* ============================================================ effects */
function addPart(p) { if (S.parts.length < 700) S.parts.push(p); }
function explosion(x, y, s) {
  S.fx.push({ k: 'flash', x, y, r: 16 + 12 * s, t: 0, life: 0.25 });
  for (let k = 0; k < 8 + s * 6; k++) {
    const a = Math.random() * 6.283, v = 20 + Math.random() * 60 * s;
    addPart({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.4 + Math.random() * 0.4, max: 0.8, r: 3 + Math.random() * 4 * s, grow: 6, c: Math.random() < 0.5 ? '#ffb347' : '#ff6a2a', drag: 3 });
  }
  for (let k = 0; k < 4 + s * 4; k++) {
    addPart({ x: x + (Math.random() - 0.5) * 12 * s, y: y + (Math.random() - 0.5) * 12 * s, vx: (Math.random() - 0.5) * 20, vy: -10 - Math.random() * 20, life: 1 + Math.random() * 1.2, max: 2.2, r: 4 + Math.random() * 5 * s, grow: 8, c: '#555', drag: 1 });
  }
  for (let k = 0; k < 3 + s * 3; k++) {
    const a = Math.random() * 6.283, v = 60 + Math.random() * 90;
    addPart({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5, max: 0.5, r: 1.5, grow: 0, c: '#2a2a2a', drag: 2 });
  }
  S.decals.push({ x, y, r: 8 + 9 * s });
  if (S.decals.length > 160) S.decals.shift();
  if (s > 1.5 && volAt(x, y) > 0.5) S.shake = Math.max(S.shake, s * 2.5);
}
function puff(x, y, s, c) {
  for (let k = 0; k < 5 * s; k++) addPart({ x, y, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30, life: 0.5, max: 0.6, r: 2 + Math.random() * 3 * s, grow: 5, c: c || '#8a8070', drag: 2 });
}
function spawnFx(f) {
  if (f.k === 'boom' || f.k === 'die' || f.k === 'sell') {
    if (!isVisAt(f.x, f.y)) return;
    const vol = volAt(f.x, f.y);
    if (f.k === 'boom') { explosion(f.x, f.y, f.s || 1); Snd.play('boom', vol); }
    else if (f.k === 'die') { puff(f.x, f.y, 1, '#6b2020'); puff(f.x, f.y, 1); Snd.play('die', vol); }
    else { puff(f.x, f.y, f.s * 2, '#ccc'); Snd.play('sell', 0.7); }
    return;
  }
  if (!isVisAt(f.x2, f.y2) && !isVisAt(f.x1, f.y1)) return;
  const vol = volAt(f.x2, f.y2);
  if (f.k === 'bullet') {
    S.fx.push({ k: 'bullet', x1: f.x1, y1: f.y1, x2: f.x2, y2: f.y2, t: 0, life: 0.07 });
    addPart({ x: f.x2, y: f.y2, vx: 0, vy: 0, life: 0.12, max: 0.12, r: 2, grow: 4, c: '#ffe27a', drag: 0 });
    Snd.play('shot', vol);
  } else if (f.k === 'shell') {
    S.fx.push({ k: 'shell', x1: f.x1, y1: f.y1, x2: f.x2, y2: f.y2, t: 0, life: f.f || 0.12 });
    addPart({ x: f.x1, y: f.y1, vx: 0, vy: 0, life: 0.1, max: 0.1, r: 4, grow: 20, c: '#ffd36a', drag: 0 });
    Snd.play('cannon', vol);
  } else if (f.k === 'rocket') {
    S.fx.push({ k: 'rocket', x1: f.x1, y1: f.y1, x2: f.x2, y2: f.y2, t: 0, life: f.f || 0.4 });
    Snd.play('rocket', vol);
  }
}
function updateFx(dt) {
  for (const f of S.fx) {
    f.t += dt;
    if (f.k === 'rocket' && f.t < f.life) {
      const p = f.t / f.life;
      addPart({ x: f.x1 + (f.x2 - f.x1) * p, y: f.y1 + (f.y2 - f.y1) * p, vx: 0, vy: -5, life: 0.5, max: 0.5, r: 2, grow: 6, c: '#bbb', drag: 0 });
    }
    if ((f.k === 'rocket' || f.k === 'shell') && f.t >= f.life && !f.done) {
      f.done = true; explosion(f.x2, f.y2, 0.35);
    }
  }
  S.fx = S.fx.filter(f => f.t < f.life);
  for (const p of S.parts) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
    const dr = Math.max(0, 1 - p.drag * dt); p.vx *= dr; p.vy *= dr; p.r += p.grow * dt;
  }
  S.parts = S.parts.filter(p => p.life > 0);
}
function drawFx(g) {
  for (const f of S.fx) {
    const p = Math.min(1, f.t / f.life);
    if (f.k === 'bullet') {
      g.strokeStyle = `rgba(255,230,120,${1 - p})`; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(f.x1, f.y1); g.lineTo(f.x2, f.y2); g.stroke();
    } else if (f.k === 'shell') {
      const x = f.x1 + (f.x2 - f.x1) * p, y = f.y1 + (f.y2 - f.y1) * p;
      g.strokeStyle = 'rgba(255,220,140,.9)'; g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(x - (f.x2 - f.x1) * 0.15, y - (f.y2 - f.y1) * 0.15); g.lineTo(x, y); g.stroke();
    } else if (f.k === 'rocket') {
      const x = f.x1 + (f.x2 - f.x1) * p, y = f.y1 + (f.y2 - f.y1) * p;
      g.fillStyle = '#fff3c0'; g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fill();
    } else if (f.k === 'flash') {
      g.fillStyle = `rgba(255,220,150,${0.7 * (1 - p)})`;
      g.beginPath(); g.arc(f.x, f.y, f.r * (0.5 + p), 0, 7); g.fill();
    } else if (f.k === 'marker') {
      g.strokeStyle = f.c; g.globalAlpha = 1 - p; g.lineWidth = 2;
      g.beginPath(); g.arc(f.x, f.y, 14 * (1 - p) + 3, 0, 7); g.stroke(); g.globalAlpha = 1;
    }
  }
  for (const p of S.parts) {
    g.globalAlpha = clamp(p.life / p.max, 0, 1) * (p.c === '#555' || p.c === '#bbb' ? 0.5 : 0.9);
    g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fill();
  }
  g.globalAlpha = 1;
}
function marker(x, y, c) { S.fx.push({ k: 'marker', x, y, c, t: 0, life: 0.5 }); }

/* ============================================================ rendering */
function resize() {
  const r = view.parentElement.getBoundingClientRect();
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  VW = Math.max(1, r.width); VH = Math.max(1, r.height);
  view.width = Math.round(VW * DPR); view.height = Math.round(VH * DPR);
  const mr = mini.getBoundingClientRect();
  mini.width = Math.max(1, Math.round(mr.width * DPR)); mini.height = Math.max(1, Math.round(mr.height * DPR));
  if (S.world) clampCam();
}
function clampCam() {
  const ww = MAP_W * TILE, wh = MAP_H * TILE, vw = VW / S.cam.z, vh = VH / S.cam.z;
  S.cam.x = vw >= ww ? (ww - vw) / 2 : clamp(S.cam.x, 0, ww - vw);
  S.cam.y = vh >= wh ? (wh - vh) / 2 : clamp(S.cam.y, 0, wh - vh);
}
function centerOn(x, y) { S.cam.x = x - VW / S.cam.z / 2; S.cam.y = y - VH / S.cam.z / 2; clampCam(); }
function updateFog() {
  if (S.over) { S.vis.fill(1); S.explored.fill(1); }
  else S.world.computeVis(S.myTeam, S.vis, S.explored);
  const d = fogImg.data;
  for (let i = 0; i < MAP_N; i++) d[i * 4 + 3] = S.vis[i] ? 0 : (S.explored[i] ? 125 : 255);
  fogCtx.putImageData(fogImg, 0, 0);
}

function render() {
  const g = ctx, w = S.world, z = S.cam.z;
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.fillStyle = '#05070a'; g.fillRect(0, 0, VW, VH);
  let sx = 0, sy = 0;
  if (S.shake > 0.1) { sx = (Math.random() - 0.5) * S.shake; sy = (Math.random() - 0.5) * S.shake; }
  g.save();
  g.scale(z, z); g.translate(-S.cam.x + sx, -S.cam.y + sy);
  const vx0 = S.cam.x, vy0 = S.cam.y, vx1 = vx0 + VW / z, vy1 = vy0 + VH / z;
  const tx0 = clamp(Math.floor(vx0 / TILE) - 1, 0, MAP_W - 1), ty0 = clamp(Math.floor(vy0 / TILE) - 1, 0, MAP_H - 1);
  const tx1 = clamp(Math.ceil(vx1 / TILE) + 1, 0, MAP_W - 1), ty1 = clamp(Math.ceil(vy1 / TILE) + 1, 0, MAP_H - 1);
  const ix = tx0 * TILE, iy = ty0 * TILE, iw = (tx1 - tx0 + 1) * TILE, ih = (ty1 - ty0 + 1) * TILE;
  g.drawImage(terrainCv, ix, iy, iw, ih, ix, iy, iw, ih);
  g.fillStyle = 'rgba(20,16,10,.45)';
  for (const d of S.decals) {
    if (d.x < vx0 - 40 || d.x > vx1 + 40 || d.y < vy0 - 40 || d.y > vy1 + 40) continue;
    g.beginPath(); g.ellipse(d.x, d.y, d.r, d.r * 0.8, 0, 0, 7); g.fill();
  }
  drawOre(g, tx0, ty0, tx1, ty1);
  const inView = (e, m) => e.x > vx0 - m && e.x < vx1 + m && e.y > vy0 - m && e.y < vy1 + m;
  const bs = [], us = [];
  for (const e of w.ents) {
    if (e.dead || !visibleEnt(e)) continue;
    if (e.kind === 'b') { if (inView(e, 120)) bs.push(e); } else if (inView(e, 30)) us.push(e);
  }
  bs.sort((a, b) => a.y - b.y);
  for (const b of bs) {
    const age = S.now - (b.seenAt || -9);
    if (age < 0.6) {
      const d = BUILDINGS[b.type], p = age / 0.6;
      g.save(); g.beginPath(); g.rect(b.tx * TILE, (b.ty + d.h * (1 - p)) * TILE, d.w * TILE, d.h * TILE * p + 2); g.clip();
      drawBuilding(g, b, S.now); g.restore();
    } else drawBuilding(g, b, S.now);
    if (b.hp < b.maxHp * 0.5) {
      g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.arc(b.x - 6, b.y + 4, 8, 0, 7); g.fill();
      if (Math.random() < 0.15) addPart({ x: b.x + (Math.random() - 0.5) * b.w * 16, y: b.y + (Math.random() - 0.5) * b.h * 12, vx: 4, vy: -18, life: 1.6, max: 1.6, r: 4, grow: 7, c: '#333', drag: 0 });
      if (b.hp < b.maxHp * 0.25 && Math.random() < 0.2) addPart({ x: b.x + (Math.random() - 0.5) * b.w * 14, y: b.y, vx: 0, vy: -20, life: 0.4, max: 0.5, r: 3, grow: 3, c: '#ff8a2a', drag: 0 });
    }
    if (b.type === 'power' && Math.random() < 0.08) addPart({ x: b.tx * TILE + 19, y: b.ty * TILE + 17, vx: 6, vy: -14, life: 1.8, max: 1.8, r: 4, grow: 6, c: '#ddd', drag: 0 });
  }
  us.sort((a, b) => a.y - b.y);
  for (const u of us) drawUnit(g, u);
  drawFx(g);
  // fog of war
  g.imageSmoothingEnabled = true;
  g.drawImage(fogCv, 0, 0, MAP_W, MAP_H, 0, 0, MAP_W * TILE, MAP_H * TILE);
  // selection + health
  for (const e of bs.concat(us)) {
    const sel = S.sel.has(e.id);
    if (sel) drawSel(g, e);
    if (sel || (e.hp < e.maxHp && e.team === S.myTeam) || (e.hp < e.maxHp && S.hoverId === e.id)) drawHp(g, e);
  }
  // rally / path lines for selected units
  g.setLineDash([4, 5]); g.lineWidth = 1;
  for (const id of S.sel) {
    const u = w.byId.get(id);
    if (!u || u.kind !== 'u' || S.mode === 'client' || !u.path || !u.path.length) continue;
    g.strokeStyle = u.order.t === 'amove' ? 'rgba(255,120,90,.5)' : 'rgba(120,255,140,.45)';
    g.beginPath(); g.moveTo(u.x, u.y); for (const p of u.path) g.lineTo(p[0], p[1]); g.stroke();
  }
  g.setLineDash([]);
  drawGhost(g);
  g.restore();
  if (S.box) {
    const x = Math.min(S.box.x0, S.box.x1), y = Math.min(S.box.y0, S.box.y1);
    g.strokeStyle = '#6dff8a'; g.lineWidth = 1; g.fillStyle = 'rgba(109,255,138,.08)';
    g.fillRect(x, y, Math.abs(S.box.x1 - S.box.x0), Math.abs(S.box.y1 - S.box.y0));
    g.strokeRect(x + 0.5, y + 0.5, Math.abs(S.box.x1 - S.box.x0), Math.abs(S.box.y1 - S.box.y0));
  }
}
function drawSel(g, e) {
  g.strokeStyle = e.team === S.myTeam ? '#7dff8f' : '#ff7d6d'; g.lineWidth = 1.5;
  let x, y, w, h;
  if (e.kind === 'b') { x = e.tx * TILE; y = e.ty * TILE; w = e.w * TILE; h = e.h * TILE; }
  else { const r = e.r + 4; x = e.x - r; y = e.y - r; w = h = r * 2; }
  const c = Math.min(8, w / 3);
  g.beginPath();
  g.moveTo(x, y + c); g.lineTo(x, y); g.lineTo(x + c, y);
  g.moveTo(x + w - c, y); g.lineTo(x + w, y); g.lineTo(x + w, y + c);
  g.moveTo(x + w, y + h - c); g.lineTo(x + w, y + h); g.lineTo(x + w - c, y + h);
  g.moveTo(x + c, y + h); g.lineTo(x, y + h); g.lineTo(x, y + h - c);
  g.stroke();
}
function drawHp(g, e) {
  const p = clamp(e.hp / e.maxHp, 0, 1);
  let x, y, w;
  if (e.kind === 'b') { x = e.tx * TILE + 4; y = e.ty * TILE - 6; w = e.w * TILE - 8; }
  else { w = e.r * 2 + 6; x = e.x - w / 2; y = e.y - e.r - 9; }
  g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x - 1, y - 1, w + 2, 5);
  g.fillStyle = p > 0.6 ? '#4be06a' : p > 0.3 ? '#f0c43a' : '#f0503a';
  g.fillRect(x, y, w * p, 3);
}
function ghostPos() {
  if (!S.placing || !S.ghost) return null;
  const d = BUILDINGS[S.placing];
  return { tx: Math.round(S.ghost.x / TILE - d.w / 2), ty: Math.round(S.ghost.y / TILE - d.h / 2), d };
}
function drawGhost(g) {
  const gp = ghostPos();
  if (!gp) return;
  const ok = S.world.canPlace(S.myTeam, S.placing, gp.tx, gp.ty);
  g.globalAlpha = 0.55;
  drawBuilding(g, { type: S.placing, team: S.myTeam, tx: gp.tx, ty: gp.ty, ta: 0.6 }, S.now);
  g.globalAlpha = 1;
  g.fillStyle = ok ? 'rgba(80,255,120,.25)' : 'rgba(255,70,60,.35)';
  g.fillRect(gp.tx * TILE, gp.ty * TILE, gp.d.w * TILE, gp.d.h * TILE);
  g.strokeStyle = ok ? '#6dff8a' : '#ff5a4a'; g.lineWidth = 2;
  g.strokeRect(gp.tx * TILE, gp.ty * TILE, gp.d.w * TILE, gp.d.h * TILE);
}

/* ============================================================ minimap */
const MINI_COL = { [GRASS]: [62, 92, 44], [WATER]: [30, 70, 110], [ROCK]: [92, 86, 78], [SAND]: [150, 132, 90] };
function updateMini() {
  const w = S.world, m = w.map, d = miniImg.data;
  for (let i = 0; i < MAP_N; i++) {
    let c = m.ore[i] ? [215, 170, 40] : MINI_COL[m.terrain[i]];
    let k = 1;
    if (!S.explored[i]) k = 0.16; else if (!S.vis[i]) k = 0.55;
    d[i * 4] = c[0] * k; d[i * 4 + 1] = c[1] * k; d[i * 4 + 2] = c[2] * k; d[i * 4 + 3] = 255;
  }
  const put = (x, y, c) => { if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return; const i = (y * MAP_W + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; };
  const cols = [[90, 160, 255], [255, 90, 70]];
  for (const e of w.ents) {
    if (e.dead || !visibleEnt(e)) continue;
    const c = cols[e.team];
    if (e.kind === 'b') { for (let y = e.ty; y < e.ty + e.h; y++) for (let x = e.tx; x < e.tx + e.w; x++) put(x, y, c); }
    else put(Math.floor(e.x / TILE), Math.floor(e.y / TILE), S.sel.has(e.id) ? [255, 255, 255] : c);
  }
  miniCtx.putImageData(miniImg, 0, 0);
}
function drawMini() {
  const mw = mini.width, mh = mini.height;
  mctx.imageSmoothingEnabled = false;
  mctx.drawImage(miniCv, 0, 0, mw, mh);
  const sx = mw / (MAP_W * TILE), sy = mh / (MAP_H * TILE);
  mctx.strokeStyle = '#fff'; mctx.lineWidth = Math.max(1, DPR);
  mctx.strokeRect(S.cam.x * sx, S.cam.y * sy, VW / S.cam.z * sx, VH / S.cam.z * sy);
}

/* ============================================================ input */
function pick(x, y) {
  let best = null, bd = 1e9;
  for (const e of S.world.ents) {
    if (e.dead || e.kind !== 'u' || !visibleEnt(e)) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d < e.r + (IS_TOUCH ? 10 : 5) && d < bd) { bd = d; best = e; }
  }
  if (best) return best;
  for (const e of S.world.ents) {
    if (e.dead || e.kind !== 'b' || !visibleEnt(e)) continue;
    if (x >= e.tx * TILE && x < (e.tx + e.w) * TILE && y >= e.ty * TILE && y < (e.ty + e.h) * TILE) return e;
  }
  return null;
}
function selUnits() {
  const out = [];
  for (const id of S.sel) { const e = S.world.byId.get(id); if (e && !e.dead && e.kind === 'u' && e.team === S.myTeam) out.push(e); }
  return out;
}
function selectArmy() {
  S.sel.clear();
  for (const e of S.world.ents) if (!e.dead && e.kind === 'u' && e.team === S.myTeam && UNITS[e.type].weapon) S.sel.add(e.id);
  if (S.sel.size) Snd.play('select');
}
function selectSameType(type) {
  const x0 = S.cam.x, y0 = S.cam.y, x1 = x0 + VW / S.cam.z, y1 = y0 + VH / S.cam.z;
  S.sel.clear();
  for (const e of S.world.ents) if (!e.dead && e.kind === 'u' && e.team === S.myTeam && e.type === type && e.x > x0 && e.x < x1 && e.y > y0 && e.y < y1) S.sel.add(e.id);
  Snd.play('select');
}
function command(hit, x, y) {
  const units = selUnits(), ids = units.map(u => u.id);
  if (!ids.length) return;
  if (hit && hit.team !== S.myTeam) { issue({ t: 'attack', ids, target: hit.id }); marker(hit.x, hit.y, '#ff4030'); }
  else {
    const ti = tileOf(x, y);
    if (units.every(u => u.type === 'harvester') && S.world.map.ore[ti] > 0) issue({ t: 'harvest', ids, tile: ti });
    else issue({ t: 'move', ids, x, y });
    marker(x, y, '#5dff7a');
  }
  Snd.play('ack');
}
let lastTap = { t: 0, x: 0, y: 0 };
function tap(sx, sy, btn, shift) {
  const w = screenToWorld(sx, sy);
  if (S.placing) {
    if (btn === 2) { cancelPlacing(); return; }
    S.ghost = { x: w.x, y: w.y };
    tryPlace();
    return;
  }
  const hit = pick(w.x, w.y);
  const units = selUnits();
  const now = performance.now();
  const dbl = now - lastTap.t < 350 && Math.hypot(sx - lastTap.x, sy - lastTap.y) < 24;
  lastTap = { t: now, x: sx, y: sy };
  if (btn === 2) { if (units.length) command(hit, w.x, w.y); else S.sel.clear(); S.amove = false; return; }
  if (S.amove && units.length) {
    issue({ t: 'amove', ids: units.map(u => u.id), x: w.x, y: w.y });
    marker(w.x, w.y, '#ff7a3c'); S.amove = false; Snd.play('ack'); return;
  }
  if (hit && hit.team === S.myTeam) {
    if (dbl && hit.kind === 'u' && S.sel.has(hit.id)) { selectSameType(hit.type); return; }
    if (shift) { if (S.sel.has(hit.id)) S.sel.delete(hit.id); else S.sel.add(hit.id); }
    else { S.sel.clear(); S.sel.add(hit.id); }
    Snd.play('select');
    return;
  }
  if (units.length) { command(hit, w.x, w.y); return; }
  S.sel.clear();
}
function finishBox(shift) {
  const a = screenToWorld(Math.min(S.box.x0, S.box.x1), Math.min(S.box.y0, S.box.y1));
  const b = screenToWorld(Math.max(S.box.x0, S.box.x1), Math.max(S.box.y0, S.box.y1));
  const found = [];
  for (const e of S.world.ents) if (!e.dead && e.kind === 'u' && e.team === S.myTeam && e.x >= a.x && e.x <= b.x && e.y >= a.y && e.y <= b.y) found.push(e);
  const combat = found.filter(e => UNITS[e.type].weapon);
  const pickList = combat.length ? combat : found;
  if (!shift) S.sel.clear();
  for (const e of pickList) S.sel.add(e.id);
  if (pickList.length) Snd.play('select');
}
function tryPlace() {
  const gp = ghostPos();
  if (!gp) return;
  if (!S.world.canPlace(S.myTeam, S.placing, gp.tx, gp.ty)) { toast("Can't build there — must be clear ground near your base", 'bad'); Snd.play('error'); return; }
  issue({ t: 'place', type: S.placing, tx: gp.tx, ty: gp.ty });
  Snd.play('place');
  cancelPlacing();
}
function cancelPlacing() { S.placing = null; S.ghost = null; $('placebar').classList.add('hidden'); }
function startPlacing(type) {
  S.placing = type; S.amove = false;
  S.ghost = S.mouse && S.mouseIn ? screenToWorld(S.mouse.x, S.mouse.y) : screenToWorld(VW / 2, VH / 2);
  $('placeName').textContent = BUILDINGS[type].name;
  $('placebar').classList.remove('hidden');
}

function setupInput() {
  const ptrs = new Map();
  let drag = null, pinch = null;
  const rel = e => { const r = view.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  view.addEventListener('contextmenu', e => e.preventDefault());
  view.addEventListener('pointerdown', e => {
    Snd.unlock();
    try { view.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    const p = rel(e);
    ptrs.set(e.pointerId, { x: p.x, y: p.y });
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, z: S.cam.z, cx: S.cam.x, cy: S.cam.y };
      drag = null; S.box = null; return;
    }
    if (ptrs.size > 2) return;
    drag = { id: e.pointerId, mode: null, btn: e.button, type: e.pointerType, sx: p.x, sy: p.y, cx: S.cam.x, cy: S.cam.y, shift: e.shiftKey || e.ctrlKey || e.metaKey };
  });
  view.addEventListener('pointermove', e => {
    const p = rel(e);
    if (e.pointerType === 'mouse') { S.mouse = p; S.mouseIn = true; if (S.placing) S.ghost = screenToWorld(p.x, p.y); }
    const pp = ptrs.get(e.pointerId);
    if (pp) { pp.x = p.x; pp.y = p.y; }
    if (pinch && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const nz = clamp(pinch.z * d / pinch.d, ZMIN, ZMAX);
      const wx = pinch.cx + pinch.mx / pinch.z, wy = pinch.cy + pinch.my / pinch.z;
      S.cam.z = nz; S.cam.x = wx - mx / nz; S.cam.y = wy - my / nz; clampCam();
      return;
    }
    if (!drag || drag.id !== e.pointerId) return;
    const dx = p.x - drag.sx, dy = p.y - drag.sy;
    if (!drag.mode && Math.hypot(dx, dy) > (drag.type === 'mouse' ? 6 : 12)) {
      if (drag.type === 'mouse') drag.mode = drag.btn === 0 ? (S.placing ? 'none' : 'box') : 'pan';
      else if (S.placing) { drag.mode = 'ghost'; }
      else drag.mode = S.boxMode ? 'box' : 'pan';
    }
    if (drag.mode === 'pan') { S.cam.x = drag.cx - dx / S.cam.z; S.cam.y = drag.cy - dy / S.cam.z; clampCam(); }
    else if (drag.mode === 'box') S.box = { x0: drag.sx, y0: drag.sy, x1: p.x, y1: p.y };
    else if (drag.mode === 'ghost') S.ghost = screenToWorld(p.x, p.y);
  });
  const end = (e, cancelled) => {
    ptrs.delete(e.pointerId);
    if (pinch) { if (ptrs.size < 2) { pinch = null; drag = null; } return; }
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag; drag = null;
    if (cancelled) { S.box = null; return; }
    if (d.mode === 'box') { if (S.box) finishBox(d.shift); S.box = null; return; }
    if (d.mode === 'ghost') return; // finger released: ghost stays, tap again or press Place
    if (d.mode) return;
    const p = rel(e);
    tap(p.x, p.y, d.type === 'mouse' ? d.btn : 0, d.shift);
  };
  view.addEventListener('pointerup', e => end(e, false));
  view.addEventListener('pointercancel', e => end(e, true));
  view.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') S.mouseIn = false; });
  view.addEventListener('wheel', e => {
    e.preventDefault();
    const p = rel(e), w = screenToWorld(p.x, p.y);
    const nz = clamp(S.cam.z * (e.deltaY < 0 ? 1.12 : 1 / 1.12), ZMIN, ZMAX);
    S.cam.z = nz; S.cam.x = w.x - p.x / nz; S.cam.y = w.y - p.y / nz; clampCam();
  }, { passive: false });

  // minimap
  let miniDrag = false;
  const miniGo = e => {
    const r = mini.getBoundingClientRect();
    const wx = (e.clientX - r.left) / r.width * MAP_W * TILE, wy = (e.clientY - r.top) / r.height * MAP_H * TILE;
    return { x: wx, y: wy };
  };
  mini.addEventListener('contextmenu', e => e.preventDefault());
  mini.addEventListener('pointerdown', e => {
    Snd.unlock();
    const w = miniGo(e);
    if (e.button === 2) { if (selUnits().length) command(null, w.x, w.y); return; }
    miniDrag = true; try { mini.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    centerOn(w.x, w.y);
  });
  mini.addEventListener('pointermove', e => { if (miniDrag) { const w = miniGo(e); centerOn(w.x, w.y); } });
  mini.addEventListener('pointerup', () => { miniDrag = false; });
  mini.addEventListener('pointercancel', () => { miniDrag = false; });

  window.addEventListener('keydown', e => {
    if (!S.running || (e.target && e.target.tagName === 'INPUT')) return;
    S.keys[e.key] = true;
    const k = e.key.toLowerCase();
    if (k === 'escape') {
      if (S.placing) cancelPlacing(); else if (S.amove) S.amove = false; else if (S.sel.size) S.sel.clear(); else togglePause();
    } else if (k === 'a' && !e.ctrlKey && !e.metaKey) { if (selUnits().length) S.amove = true; }
    else if (k === 's') { const ids = selUnits().map(u => u.id); if (ids.length) issue({ t: 'stop', ids }); }
    else if (k === 'h' || k === ' ') { e.preventDefault(); centerOnBase(); }
    else if (k === 'q' || (k === 'a' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); selectArmy(); }
    else if (k === 'delete' || k === 'backspace') sellSelected();
    else if (/^[1-9]$/.test(e.key)) {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); S.groups[e.key] = [...S.sel]; toast('Group ' + e.key + ' assigned'); }
      else if (S.groups[e.key]) {
        const ids = S.groups[e.key].filter(id => S.world.byId.has(id));
        const again = S.lastGroup === e.key && performance.now() - S.lastGroupT < 400;
        S.sel = new Set(ids); S.lastGroup = e.key; S.lastGroupT = performance.now();
        if (again && ids.length) { const u = S.world.byId.get(ids[0]); centerOn(u.x, u.y); }
      }
    }
  });
  window.addEventListener('keyup', e => { delete S.keys[e.key]; });
  window.addEventListener('blur', () => { S.keys = {}; });
}
function centerOnBase() {
  const hq = S.world.ents.find(e => e.team === S.myTeam && e.type === 'hq') || S.world.ents.find(e => e.team === S.myTeam);
  if (hq) centerOn(hq.x, hq.y);
}
function sellSelected() {
  for (const id of S.sel) { const e = S.world.byId.get(id); if (e && e.kind === 'b' && e.team === S.myTeam && e.type !== 'hq') issue({ t: 'sell', id }); }
  S.sel.clear();
}
function updateCamera(dt) {
  const sp = 800 / S.cam.z * dt;
  let dx = 0, dy = 0;
  if (S.keys.ArrowLeft) dx -= sp; if (S.keys.ArrowRight) dx += sp;
  if (S.keys.ArrowUp) dy -= sp; if (S.keys.ArrowDown) dy += sp;
  if (S.mouseIn && S.mouse && !IS_TOUCH && document.hasFocus()) {
    const m = 8;
    if (S.mouse.x < m) dx -= sp; else if (S.mouse.x > VW - m) dx += sp;
    if (S.mouse.y < m) dy -= sp; else if (S.mouse.y > VH - m) dy += sp;
  }
  if (dx || dy) { S.cam.x += dx; S.cam.y += dy; clampCam(); }
  S.shake *= Math.max(0, 1 - dt * 8);
}

/* ============================================================ sidebar UI */
const btns = {};
function iconFor(type, team) {
  const cv = document.createElement('canvas');
  cv.width = 96; cv.height = 72;
  const g = cv.getContext('2d');
  if (BUILDINGS[type]) {
    const d = BUILDINGS[type], s = Math.min(86 / (d.w * TILE), 64 / (d.h * TILE), 1.6);
    g.translate(48 - d.w * TILE * s / 2, 36 - d.h * TILE * s / 2); g.scale(s, s);
    drawBuilding(g, { type, team, tx: 0, ty: 0, ta: -0.7 }, 0.3);
  } else {
    g.translate(48, 38); g.scale(2.4, 2.4);
    drawUnit(g, { type, team, x: 0, y: 0, a: -0.5, ta: -0.5, cargo: HARV_CAP * 0.6 });
  }
  return cv;
}
function buildSidebar() {
  const grid = $('grid');
  grid.innerHTML = '';
  for (const tab of Object.keys(TABS)) for (const type of TABS[tab]) {
    const def = BUILDINGS[type] || UNITS[type];
    const b = document.createElement('button');
    b.className = 'bb'; b.dataset.tab = tab;
    b.appendChild(iconFor(type, S.myTeam));
    b.insertAdjacentHTML('beforeend', `<div class="nm">${def.name}</div><div class="cs">$${def.cost}</div><div class="prog"></div><div class="badge"></div><span class="x" title="Cancel">✕</span><div class="lk"></div>`);
    b.addEventListener('click', ev => {
      Snd.unlock();
      if (ev.target.classList.contains('x')) { cancelProd(type); return; }
      onBuildBtn(type);
    });
    b.addEventListener('contextmenu', ev => { ev.preventDefault(); cancelProd(type); });
    grid.appendChild(b);
    btns[type] = b;
  }
  setTab(S.tab);
}
function setTab(tab) {
  S.tab = tab;
  for (const b of document.querySelectorAll('#tabs button')) b.classList.toggle('on', b.dataset.tab === tab);
  for (const t in btns) btns[t].style.display = btns[t].dataset.tab === tab ? '' : 'none';
}
function cancelProd(type) {
  const T = myT();
  if (BUILDINGS[type]) { if (T.bprod && T.bprod.type === type) { issue({ t: 'cancelBuild' }); if (S.placing === type) cancelPlacing(); Snd.play('click'); } }
  else if (T.queues[UNITS[type].cat].items.includes(type)) { issue({ t: 'cancelTrain', type }); Snd.play('click'); }
}
function lockReason(type) {
  const T = myT();
  if (BUILDINGS[type]) {
    if (!T.has.hq) return 'Needs HQ';
    const miss = BUILDINGS[type].req.find(r => !T.has[r]);
    return miss ? 'Needs ' + BUILDINGS[miss].name : '';
  }
  const d = UNITS[type];
  return T.has[d.from] ? '' : 'Needs ' + BUILDINGS[d.from].name;
}
function onBuildBtn(type) {
  const T = myT(), lock = lockReason(type);
  if (lock) { toast(lock, 'bad'); Snd.play('error'); return; }
  if (BUILDINGS[type]) {
    if (T.bprod) {
      if (T.bprod.type === type && T.bprod.ready) { startPlacing(type); Snd.play('click'); }
      else toast('Already constructing ' + BUILDINGS[T.bprod.type].name, 'bad');
      return;
    }
    if (T.credits < BUILDINGS[type].cost) { toast('Insufficient funds', 'bad'); Snd.play('error'); return; }
    issue({ t: 'build', type }); Snd.play('click');
  } else {
    if (T.credits < UNITS[type].cost) { toast('Insufficient funds', 'bad'); Snd.play('error'); return; }
    if (T.queues[UNITS[type].cat].items.length >= 10) { toast('Queue full', 'bad'); return; }
    issue({ t: 'train', type }); Snd.play('click');
  }
}
function updateSidebar() {
  const T = myT();
  $('credits').textContent = '$' + Math.floor(T.credits);
  const low = T.powerUse > T.powerProd;
  $('power').textContent = `⚡ ${T.powerProd}/${T.powerUse}`;
  $('power').classList.toggle('bad', low);
  for (const type in btns) {
    const b = btns[type], lock = lockReason(type);
    b.classList.toggle('locked', !!lock);
    b.querySelector('.lk').textContent = lock;
    let prog = 0, ready = false, active = false, count = 0;
    if (BUILDINGS[type]) {
      if (T.bprod && T.bprod.type === type) { prog = T.bprod.prog; ready = T.bprod.ready; active = true; }
      b.classList.toggle('busy', !!T.bprod && T.bprod.type !== type);
    } else {
      const q = T.queues[UNITS[type].cat];
      count = q.items.filter(t => t === type).length;
      if (q.items[0] === type) prog = q.prog;
      active = count > 0;
    }
    const def = BUILDINGS[type] || UNITS[type];
    b.classList.toggle('poor', T.credits < def.cost && !active);
    b.classList.toggle('ready', ready);
    b.classList.toggle('active', active);
    b.querySelector('.prog').style.height = (active ? prog * 100 : 0) + '%';
    const badge = b.querySelector('.badge');
    badge.textContent = ready ? 'READY' : count > 1 ? count : count === 1 ? '1' : '';
    badge.style.display = (ready || count) ? '' : 'none';
  }
  const tabsReady = { base: !!(T.bprod && T.bprod.ready) };
  for (const tb of document.querySelectorAll('#tabs button')) tb.classList.toggle('alert', !!tabsReady[tb.dataset.tab]);
  updateSelInfo();
  $('bAmove').classList.toggle('on', S.amove);
  $('bBox').classList.toggle('on', S.boxMode);
}
function updateSelInfo() {
  const w = S.world, items = [];
  for (const id of S.sel) { const e = w.byId.get(id); if (e && !e.dead) items.push(e); else S.sel.delete(id); }
  let key = items.length ? items.map(e => e.id).join(',') + '|' + items.reduce((s, e) => s + Math.ceil(e.hp / e.maxHp * 20), 0) : 'none';
  if (items.length === 1 && items[0].type === 'harvester') key += '|' + Math.round(items[0].cargo / 60);
  if (key === S.selKey) return;
  S.selKey = key;
  const el = $('selinfo');
  if (!items.length) {
    el.innerHTML = `<div class="dim">${IS_TOUCH ? 'Tap a unit to select it, then tap the ground to move or an enemy to attack.' : 'Click units or drag a box to select. Click ground to move, enemies to attack.'}</div>`;
    return;
  }
  if (items.length === 1) {
    const e = items[0], def = BUILDINGS[e.type] || UNITS[e.type];
    const p = Math.round(e.hp / e.maxHp * 100);
    let extra = '';
    if (e.type === 'harvester') extra = `<div class="dim">Ore: ${Math.round((e.cargo || 0) / HARV_CAP * 100)}%</div>`;
    const sell = e.kind === 'b' && e.team === S.myTeam && e.type !== 'hq' ? `<button class="sm" id="bSell">Sell +$${Math.round(def.cost * 0.5 * e.hp / e.maxHp)}</button>` : '';
    el.innerHTML = `<div class="sname">${def.name}${e.team !== S.myTeam ? ' <span class="bad">(enemy)</span>' : ''}</div><div class="hpbar"><i style="width:${p}%"></i></div>${extra}${sell}`;
    const sb = $('bSell'); if (sb) sb.onclick = () => { sellSelected(); };
    return;
  }
  const counts = {};
  for (const e of items) counts[e.type] = (counts[e.type] || 0) + 1;
  el.innerHTML = `<div class="sname">${items.length} selected</div><div class="dim">${Object.entries(counts).map(([t, n]) => `${(UNITS[t] || BUILDINGS[t]).name} ×${n}`).join('<br>')}</div>`;
}

/* ============================================================ networking (PeerJS / WebRTC) */
const Net = {
  peer: null, conn: null,
  available() { return typeof window.Peer === 'function' && navigator.onLine !== false; },
  code() { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 5; i++) s += A[(Math.random() * A.length) | 0]; return s; },
  host(cb) {
    this.close();
    const code = this.code();
    const peer = new window.Peer(NET_PREFIX + code, { debug: 0 });
    this.peer = peer;
    peer.on('open', () => cb('code', code));
    peer.on('error', err => { if (err.type === 'unavailable-id') this.host(cb); else cb('error', netErr(err)); });
    peer.on('connection', conn => {
      if (this.conn) { conn.on('open', () => { conn.send({ k: 'full' }); setTimeout(() => conn.close(), 400); }); return; }
      this.conn = conn;
      conn.on('open', () => {
        const seed = (Math.random() * 2147483647) | 0;
        conn.send({ k: 'start', seed });
        startGame({ mode: 'host', seed, myTeam: 0 });
      });
      conn.on('data', onNetData);
      conn.on('close', onNetClose);
    });
  },
  join(code, cb) {
    this.close();
    const peer = new window.Peer({ debug: 0 });
    this.peer = peer;
    peer.on('open', () => {
      cb('status', 'Connecting to host…');
      const conn = peer.connect(NET_PREFIX + code, { reliable: true, serialization: 'json' });
      this.conn = conn;
      conn.on('open', () => cb('status', 'Connected — starting…'));
      conn.on('data', onNetData);
      conn.on('close', onNetClose);
    });
    peer.on('error', err => cb('error', err.type === 'peer-unavailable' ? 'No game found with that code.' : netErr(err)));
  },
  send(m) { if (this.conn && this.conn.open) { try { this.conn.send(m); } catch (e) { /* ignore */ } } },
  close() {
    const c = this.conn, p = this.peer;
    this.conn = null; this.peer = null;
    try { if (c) c.close(); } catch (e) { /* ignore */ }
    try { if (p) p.destroy(); } catch (e) { /* ignore */ }
  },
};
function netErr(err) {
  const t = err && err.type;
  if (t === 'network' || t === 'server-error' || t === 'socket-error') return 'Cannot reach the matchmaking server. Check your internet connection.';
  if (t === 'browser-incompatible') return 'This browser does not support online play.';
  return 'Connection error: ' + (t || err);
}
function onNetData(m) {
  if (!m || typeof m !== 'object') return;
  if (m.k === 'start' && !S.running) startGame({ mode: 'client', seed: m.seed, myTeam: 1 });
  else if (m.k === 's' && S.mode === 'client' && S.running) applySnap(m);
  else if (m.k === 'c' && S.mode === 'host' && S.running) { try { S.world.cmd(1, m.c); } catch (e) { /* ignore bad input */ } }
  else if (m.k === 'full') { $('netStatus').textContent = 'That game is already full.'; }
}
function onNetClose() {
  if (!S.running || S.over) return;
  if (S.mode === 'host') {
    toast('Opponent disconnected — the AI takes over their side', 'bad');
    S.world.ais.push(new AI(S.world, 1, 'normal'));
    S.mode = 'offline';
  } else if (S.mode === 'client') {
    showOver('Connection lost', 'The host left the game.', null);
  }
}
function teamState(T) { return { c: Math.floor(T.credits), pp: T.powerProd, pu: T.powerUse, b: T.bprod, q: T.queues }; }
function sendSnap() {
  const w = S.world, e = [];
  for (const x of w.ents) {
    if (x.dead) continue;
    if (x.kind === 'u') e.push([x.id, TYPE_IDX[x.type], x.team, Math.round(x.x), Math.round(x.y), Math.ceil(x.hp), Math.round(x.a * 100), Math.round(x.ta * 100), x.cargo | 0]);
    else e.push([x.id, TYPE_IDX[x.type], x.team, x.tx, x.ty, Math.ceil(x.hp), 0, Math.round(x.ta * 100), 0]);
  }
  const ore = [];
  for (const i of w.oreDirty) ore.push(i, w.map.ore[i]);
  w.oreDirty.clear();
  const m = { k: 's', e, tm: teamState(w.teams[1]), fx: S.netFx.splice(0), n: S.netNotes.splice(0), ore, win: w.winner };
  if (w.winner >= 0) m.st = w.teams.map(t => t.stats);
  Net.send(m);
}
function applySnap(m) {
  const w = S.world, seen = new Set();
  let bChanged = false;
  for (const a of m.e) {
    const [id, ti, team, x, y, hp, an, ta, ex] = a;
    const type = TYPE_LIST[ti];
    if (!type) continue;
    let e = w.byId.get(id);
    if (!e) {
      if (BUILDINGS[type]) {
        const d = BUILDINGS[type];
        e = { id, kind: 'b', type, team, tx: x, ty: y, w: d.w, h: d.h, x: (x + d.w / 2) * TILE, y: (y + d.h / 2) * TILE, hp, maxHp: d.hp, ta: ta / 100, seenAt: S.firstSnap ? S.now : -9 };
        bChanged = true;
      } else {
        const d = UNITS[type];
        e = { id, kind: 'u', type, team, x, y, nx: x, ny: y, a: an / 100, ta: ta / 100, na: an / 100, nta: ta / 100, hp, maxHp: d.hp, r: d.r, cargo: ex };
      }
      w.byId.set(id, e); w.ents.push(e);
    }
    e.hp = hp;
    if (e.kind === 'u') { e.nx = x; e.ny = y; e.na = an / 100; e.nta = ta / 100; e.cargo = ex; }
    else e.nta = ta / 100;
    seen.add(id);
  }
  S.firstSnap = true;
  if (w.ents.some(e => !seen.has(e.id))) {
    w.ents = w.ents.filter(e => { if (seen.has(e.id)) return true; w.byId.delete(e.id); if (e.kind === 'b') bChanged = true; return false; });
  }
  if (bChanged) {
    w.bmap.fill(0);
    for (const e of w.ents) if (e.kind === 'b') for (let y = e.ty; y < e.ty + e.h; y++) for (let x = e.tx; x < e.tx + e.w; x++) w.bmap[y * MAP_W + x] = e.id;
  }
  w.recalc();
  const T = w.teams[1];
  T.credits = m.tm.c; T.powerProd = m.tm.pp; T.powerUse = m.tm.pu; T.bprod = m.tm.b; T.queues = m.tm.q;
  for (let k = 0; k < m.ore.length; k += 2) w.map.ore[m.ore[k]] = m.ore[k + 1];
  for (const f of m.fx) spawnFx(f);
  for (const n of m.n) showNote(n);
  if (m.win >= 0 && !S.over) { if (m.st) w.teams.forEach((t, i) => { t.stats = m.st[i]; }); w.winner = m.win; }
}
function interpClient(dt) {
  const k = Math.min(1, dt * 10);
  for (const e of S.world.ents) {
    if (e.kind === 'u') {
      if (Math.abs(e.nx - e.x) > 64 || Math.abs(e.ny - e.y) > 64) { e.x = e.nx; e.y = e.ny; }
      else { e.x += (e.nx - e.x) * k; e.y += (e.ny - e.y) * k; }
      e.a += angDiff(e.a, e.na) * k; e.ta += angDiff(e.ta, e.nta) * k;
    } else if (e.nta !== undefined) e.ta += angDiff(e.ta, e.nta) * k;
  }
}

/* ============================================================ game flow */
function showNote(n) {
  toast(n.text, n.snd === 'alert' || n.snd === 'error' ? 'bad' : n.snd === 'ready' ? 'good' : '');
  if (n.snd) Snd.play(n.snd, 0.9);
}
function showScreen(id) {
  for (const s of document.querySelectorAll('.screen')) s.classList.add('hidden');
  if (id) $(id).classList.remove('hidden');
}
function startGame(opts) {
  S.mode = opts.mode; S.myTeam = opts.myTeam; S.diff = opts.diff || S.diff;
  S.world = new World(opts.seed);
  S.world.ais = [];
  if (S.mode !== 'client') S.world.setupStart(4000);
  if (S.mode === 'offline') S.world.ais.push(new AI(S.world, 1, S.diff));
  S.sel.clear(); S.groups = {}; S.fx = []; S.parts = []; S.decals = []; S.netFx = []; S.netNotes = [];
  S.vis.fill(0); S.explored.fill(0); S.placing = null; S.amove = false; S.over = false; S.paused = false;
  S.firstSnap = false; S.acc = 0; S.selKey = ''; S.box = null;
  terrainCv = renderTerrain(S.world.map);
  $('placebar').classList.add('hidden');
  $('toast').innerHTML = '';
  showScreen(null);
  $('game').classList.remove('hidden');
  $('bPauseLbl').textContent = S.mode === 'offline' ? 'Paused' : 'Menu';
  resize();
  S.cam.z = clamp(Math.min(VW, VH) / (11 * TILE), 0.6, 1.3);
  const b = S.world.map.bases[S.myTeam];
  centerOn((b.x + 1.5) * TILE, (b.y + 1.5) * TILE);
  buildSidebar();
  updateFog(); updateMini();
  S.running = true;
  S.last = S.simLast = performance.now();
  toast(S.mode === 'offline' ? 'Build a Power Plant, then a Refinery to start earning.' : 'Online match started — you are ' + (S.myTeam === 0 ? 'Blue' : 'Red') + '. Good luck!', 'good');
}
function stopGame() {
  S.running = false;
  Net.close();
  $('game').classList.add('hidden');
  showScreen('menu');
  refreshNetUI();
}
function showOver(title, sub, win) {
  S.over = true;
  updateFog();
  const st = S.world.teams[S.myTeam].stats;
  $('overTitle').textContent = title;
  $('overTitle').className = win === true ? 'good' : win === false ? 'bad' : '';
  $('overSub').textContent = sub;
  $('overStats').innerHTML = `<div><b>${st.built}</b><span>built</span></div><div><b>${st.killed}</b><span>destroyed</span></div><div><b>${st.lost}</b><span>lost</span></div><div><b>$${st.harvested}</b><span>harvested</span></div>`;
  $('bAgain').classList.toggle('hidden', S.mode !== 'offline');
  showScreen('over');
  Snd.play(win ? 'ready' : 'alert');
}
function togglePause() {
  if (!S.running || S.over) return;
  const open = $('pause').classList.contains('hidden');
  if (open) { showScreen('pause'); if (S.mode === 'offline') S.paused = true; }
  else { showScreen(null); S.paused = false; S.last = S.simLast = performance.now(); }
}

// Simulation + networking run on a timer (not requestAnimationFrame) so an online
// host keeps the match going even when its tab/app is briefly in the background.
function simTick() {
  if (!S.running || S.mode === 'client') return;
  const nowMs = performance.now();
  const dt = Math.min(1, (nowMs - S.simLast) / 1000);
  S.simLast = nowMs;
  if (S.mode === 'offline' && document.hidden) return; // auto-pause single player
  const w = S.world;
  if (!S.paused && !S.over) {
    S.acc += dt;
    let n = 0;
    while (S.acc >= STEP && n < 30) { w.update(STEP); S.acc -= STEP; n++; }
    if (n === 30) S.acc = 0;
  }
  for (const e of w.ents) if (e.kind === 'b' && e.seenAt === undefined) e.seenAt = w.time > 0.5 ? S.now : -9;
  const fx = w.fxOut.splice(0);
  if (!document.hidden) for (const f of fx) spawnFx(f);
  for (const n of w.notes.splice(0)) {
    if (n.team === S.myTeam) showNote(n);
    else if (S.mode === 'host') S.netNotes.push(n);
  }
  if (S.mode === 'host') {
    S.netFx.push(...fx);
    if (S.netFx.length > 300) S.netFx.splice(0, S.netFx.length - 300);
    S.snapT -= dt;
    if (S.snapT <= 0) { S.snapT = 0.1; sendSnap(); }
  } else w.oreDirty.clear();
}

function frame(ts) {
  requestAnimationFrame(frame);
  if (!S.running) return;
  const dt = Math.min(0.1, (ts - S.last) / 1000);
  S.last = ts;
  const w = S.world;
  if (S.mode === 'client') interpClient(dt);
  if (!S.paused) S.now += dt;
  updateFx(S.paused ? 0 : dt);
  updateCamera(dt);
  S.visT -= dt;
  if (S.visT <= 0) { S.visT = 0.2; updateFog(); }
  if (S.mouse && S.mouseIn && !IS_TOUCH) {
    const h = pick(...Object.values(screenToWorld(S.mouse.x, S.mouse.y)));
    S.hoverId = h ? h.id : 0;
    view.style.cursor = S.placing ? 'copy' : S.amove ? 'crosshair' : h && h.team !== S.myTeam && selUnits().length ? 'crosshair' : h && h.team === S.myTeam ? 'pointer' : 'default';
  }
  render();
  S.miniT -= dt;
  if (S.miniT <= 0) { S.miniT = 0.25; updateMini(); }
  drawMini();
  S.uiT -= dt;
  if (S.uiT <= 0) { S.uiT = 0.15; updateSidebar(); }
  if (w.winner >= 0 && !S.over) {
    if (w.winner === 2) showOver('Draw', 'Both bases were destroyed.', null);
    else if (w.winner === S.myTeam) showOver('Victory!', 'The enemy base has been destroyed.', true);
    else showOver('Defeat', 'Your base has fallen.', false);
  }
}

/* ============================================================ menus */
function refreshNetUI() {
  const ok = Net.available();
  $('bHost').disabled = !ok; $('bJoin').disabled = !ok; $('code').disabled = !ok;
  if (!ok) $('netStatus').textContent = navigator.onLine === false ? 'You are offline — online play unavailable. Skirmish works offline.' : 'Online module not loaded — connect to the internet once and reload.';
  else if (!$('netStatus').dataset.keep) $('netStatus').textContent = '';
}
function setupMenus() {
  for (const b of document.querySelectorAll('#diff button')) b.addEventListener('click', () => {
    S.diff = b.dataset.d;
    for (const x of document.querySelectorAll('#diff button')) x.classList.toggle('on', x === b);
    try { localStorage.setItem('if-diff', S.diff); } catch (e) { /* ignore */ }
  });
  try { const d = localStorage.getItem('if-diff'); if (d) { const b = document.querySelector(`#diff button[data-d="${d}"]`); if (b) b.click(); } } catch (e) { /* ignore */ }
  $('bPlay').onclick = () => { Snd.unlock(); startGame({ mode: 'offline', seed: (Math.random() * 2147483647) | 0, myTeam: 0 }); };
  $('bHost').onclick = () => {
    Snd.unlock();
    showScreen('lobby');
    $('hostCode').textContent = '·····';
    $('lobbyStatus').textContent = 'Contacting matchmaking server…';
    Net.host((kind, v) => {
      if (kind === 'code') { $('hostCode').textContent = v; $('lobbyStatus').textContent = 'Share this code with your opponent. Waiting for them to join…'; }
      else if (kind === 'error') $('lobbyStatus').textContent = v;
    });
  };
  $('bCancelHost').onclick = () => { Net.close(); showScreen('menu'); };
  $('bCopy').onclick = () => { const c = $('hostCode').textContent; if (navigator.clipboard) navigator.clipboard.writeText(c).then(() => { $('bCopy').textContent = 'Copied!'; setTimeout(() => { $('bCopy').textContent = 'Copy code'; }, 1500); }, () => {}); };
  const join = () => {
    Snd.unlock();
    const code = $('code').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 5) { $('netStatus').textContent = 'Enter the 5-character code from the host.'; return; }
    $('netStatus').textContent = 'Connecting…';
    Net.join(code, (kind, v) => { $('netStatus').textContent = v; });
  };
  $('bJoin').onclick = join;
  $('code').addEventListener('keydown', e => { if (e.key === 'Enter') join(); });
  $('bHelp').onclick = () => showScreen('help');
  $('bHelpBack').onclick = () => showScreen('menu');
  $('bResume').onclick = () => togglePause();
  $('bSurrender').onclick = () => { showScreen(null); S.paused = false; issue({ t: 'surrender' }); if (S.mode === 'offline') S.world.winner = 1; };
  $('bQuit').onclick = () => stopGame();
  $('bAgain').onclick = () => startGame({ mode: 'offline', seed: (Math.random() * 2147483647) | 0, myTeam: 0 });
  $('bMenu').onclick = () => stopGame();
  $('bMenuTop').onclick = () => togglePause();
  $('bSound').onclick = () => { Snd.on = !Snd.on; $('bSound').textContent = Snd.on ? '🔊' : '🔇'; Snd.unlock(); };
  $('bFull').onclick = () => {
    const d = document.documentElement;
    if (!document.fullscreenElement) { const r = d.requestFullscreen || d.webkitRequestFullscreen; if (r) r.call(d).catch && r.call(d).catch(() => {}); }
    else if (document.exitFullscreen) document.exitFullscreen();
  };
  if (!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen)) $('bFull').classList.add('hidden');
  for (const b of document.querySelectorAll('#tabs button')) b.addEventListener('click', () => { setTab(b.dataset.tab); Snd.play('click'); });
  $('bBox').onclick = () => { S.boxMode = !S.boxMode; toast(S.boxMode ? 'Box select: drag to select units' : 'Drag to move the camera'); };
  $('bAmove').onclick = () => { if (selUnits().length) { S.amove = !S.amove; if (S.amove) toast('Tap a location to attack-move'); } else toast('Select units first'); };
  $('bStop').onclick = () => { const ids = selUnits().map(u => u.id); if (ids.length) { issue({ t: 'stop', ids }); Snd.play('ack'); } };
  $('bArmy').onclick = () => selectArmy();
  $('bBase').onclick = () => centerOnBase();
  $('bDesel').onclick = () => { S.sel.clear(); S.amove = false; };
  $('bPlaceCancel').onclick = () => cancelPlacing();
  $('bPlaceOk').onclick = () => tryPlace();
  if (!IS_TOUCH) { $('bBox').classList.add('hidden'); $('bPlaceOk').classList.add('hidden'); }
  window.addEventListener('online', refreshNetUI);
  window.addEventListener('offline', refreshNetUI);
  refreshNetUI();
  // PWA install prompt
  let deferred = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('bInstall').classList.remove('hidden'); });
  $('bInstall').onclick = () => { if (deferred) { deferred.prompt(); deferred = null; $('bInstall').classList.add('hidden'); } };
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.navigator.standalone;
  if (ios) $('installHint').textContent = 'Tip: tap Share → "Add to Home Screen" to install and play offline.';
}

function init() {
  view = $('view'); ctx = view.getContext('2d');
  mini = $('mini'); mctx = mini.getContext('2d');
  fogCv = document.createElement('canvas'); fogCv.width = MAP_W; fogCv.height = MAP_H;
  fogCtx = fogCv.getContext('2d'); fogImg = fogCtx.createImageData(MAP_W, MAP_H);
  for (let i = 0; i < MAP_N; i++) { fogImg.data[i * 4] = 6; fogImg.data[i * 4 + 1] = 8; fogImg.data[i * 4 + 2] = 12; }
  miniCv = document.createElement('canvas'); miniCv.width = MAP_W; miniCv.height = MAP_H;
  miniCtx = miniCv.getContext('2d'); miniImg = miniCtx.createImageData(MAP_W, MAP_H);
  setupInput(); setupMenus();
  window.addEventListener('resize', resize);
  if (window.ResizeObserver) new ResizeObserver(resize).observe(view.parentElement);
  document.addEventListener('visibilitychange', () => { S.last = performance.now(); });
  requestAnimationFrame(frame);
  setInterval(simTick, 1000 / 30);
  if (/[?&]debug\b/.test(location.search)) window.__IF = { S, AI, startGame, centerOn };
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  // let the online module load (deferred script) then refresh the buttons
  window.addEventListener('load', refreshNetUI);
}
init();
})();
