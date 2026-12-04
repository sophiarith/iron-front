/* Iron Front — simulation core (map, units, combat, economy, AI).
   Has no DOM access so it runs in the browser and in Node (for tests). */
(function (root) {
'use strict';

const TILE = 32, MAP_W = 80, MAP_H = 80, MAP_N = MAP_W * MAP_H;
const GRASS = 0, WATER = 1, ROCK = 2, SAND = 3;
const HARV_CAP = 600;
const BUILD_SPEED = 2.5; // global multiplier: higher = faster construction and training
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];

// ---------------------------------------------------------------- definitions
const BUILDINGS = {
  hq:       { name: 'Command HQ',   w: 3, h: 3, cost: 0,    power: 20,  hp: 1600, time: 0,  req: [],           sight: 9, buildable: false },
  power:    { name: 'Power Plant',  w: 2, h: 2, cost: 300,  power: 100, hp: 500,  time: 6,  req: [],           sight: 5 },
  barracks: { name: 'Barracks',     w: 2, h: 2, cost: 400,  power: -20, hp: 600,  time: 7,  req: ['power'],    sight: 5 },
  refinery: { name: 'Ore Refinery', w: 3, h: 2, cost: 1400, power: -30, hp: 900,  time: 10, req: ['power'],    sight: 5 },
  factory:  { name: 'War Factory',  w: 3, h: 3, cost: 1600, power: -40, hp: 1200, time: 12, req: ['refinery'], sight: 5 },
  pillbox:  { name: 'Pillbox',      w: 1, h: 1, cost: 400,  power: -10, hp: 450,  time: 5,  req: ['barracks'], sight: 7, weapon: 'mg' },
  turret:   { name: 'Gun Turret',   w: 1, h: 1, cost: 700,  power: -25, hp: 600,  time: 8,  req: ['factory'],  sight: 8, weapon: 'tcannon' },
};

const UNITS = {
  rifle:     { name: 'Rifleman',       cost: 100,  hp: 50,  speed: 36, armor: 'inf',   weapon: 'rifle',   sight: 6,   time: 4,  from: 'barracks', r: 5,  cat: 'inf' },
  rocket:    { name: 'Rocket Trooper', cost: 300,  hp: 45,  speed: 32, armor: 'inf',   weapon: 'rocket',  sight: 6.5, time: 6,  from: 'barracks', r: 5,  cat: 'inf' },
  jeep:      { name: 'Scout Buggy',    cost: 500,  hp: 170, speed: 96, armor: 'light', weapon: 'jeepgun', sight: 8,   time: 6,  from: 'factory',  r: 10, cat: 'veh', turn: 7 },
  tank:      { name: 'Battle Tank',    cost: 850,  hp: 380, speed: 56, armor: 'heavy', weapon: 'cannon',  sight: 6,   time: 9,  from: 'factory',  r: 12, cat: 'veh', turn: 4 },
  heavy:     { name: 'Siege Tank',     cost: 1400, hp: 700, speed: 38, armor: 'heavy', weapon: 'hcannon', sight: 6.5, time: 13, from: 'factory',  r: 14, cat: 'veh', turn: 2.6 },
  harvester: { name: 'Harvester',      cost: 1100, hp: 650, speed: 44, armor: 'heavy', weapon: null,      sight: 4,   time: 10, from: 'factory',  r: 13, cat: 'veh', turn: 3 },
};

const WEAPONS = {
  rifle:   { dmg: 9,  range: 4.5, cd: 0.9, type: 'bullet' },
  mg:      { dmg: 8,  range: 5.5, cd: 0.3, type: 'bullet' },
  jeepgun: { dmg: 7,  range: 5,   cd: 0.3, type: 'bullet' },
  rocket:  { dmg: 42, range: 6,   cd: 2.2, type: 'rocket', flight: 0.4 },
  cannon:  { dmg: 32, range: 5,   cd: 1.4, type: 'shell',  flight: 0.12 },
  hcannon: { dmg: 58, range: 5.5, cd: 1.8, type: 'shell',  flight: 0.12 },
  tcannon: { dmg: 40, range: 6.5, cd: 1.5, type: 'shell',  flight: 0.12 },
};

const ARMOR = {
  bullet: { inf: 1,    light: 0.5, heavy: 0.2, bldg: 0.25 },
  rocket: { inf: 0.35, light: 1,   heavy: 1,   bldg: 0.75 },
  shell:  { inf: 0.45, light: 1,   heavy: 0.8, bldg: 1 },
};

const TYPE_LIST = Object.keys(BUILDINGS).concat(Object.keys(UNITS));
const TYPE_IDX = {}; TYPE_LIST.forEach((t, i) => { TYPE_IDX[t] = i; });

// ---------------------------------------------------------------- helpers
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function angDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
function turnToward(a, b, max) {
  const d = angDiff(a, b);
  if (Math.abs(d) <= max) return b;
  return a + Math.sign(d) * max;
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// ---------------------------------------------------------------- map generation
// Maps are 180° rotationally symmetric so both sides are equally fair.
function genMap(seed) {
  for (let k = 0; k < 40; k++) {
    const m = tryGenMap((seed + k * 7919) >>> 0);
    if (m) { m.seed = seed; return m; }
  }
  throw new Error('map generation failed');
}

function tryGenMap(seed) {
  const R = mulberry32(seed);
  const W = MAP_W, H = MAP_H;
  const terrain = new Uint8Array(MAP_N), ore = new Uint16Array(MAP_N), deco = new Uint8Array(MAP_N);
  const c = (W - 1) / 2;
  const bases = [{ x: 8, y: 8 }, { x: W - 11, y: H - 11 }];
  const bc = [[9.5, 9.5], [W - 10.5, H - 10.5]];
  const nearBase = (x, y, d) => bc.some(b => Math.hypot(x - b[0], y - b[1]) < d);
  const inb = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const setT = (x, y, v) => {
    if (!inb(x, y)) return;
    terrain[y * W + x] = v; terrain[(H - 1 - y) * W + (W - 1 - x)] = v;
  };
  const getT = (x, y) => terrain[y * W + x];
  for (let i = 0; i < MAP_N; i++) deco[i] = (R() * 256) | 0;

  // A winding river across the anti-diagonal with three fords.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = x - c, py = y - c;
    const u = (px - py) / Math.SQRT2, v = (px + py) / Math.SQRT2;
    const dv = Math.abs(v - 3 * Math.sin(u * 0.13));
    const au = Math.abs(u);
    const ford = au < 2.6 || Math.abs(au - 20) < 2.6;
    const i = y * W + x;
    if (dv < 1.9) terrain[i] = ford ? SAND : WATER;
    else if (dv < 2.9) terrain[i] = SAND;
  }
  // Lakes
  for (let k = 0; k < 4; k++) {
    const cx = 4 + R() * (W - 8), cy = 4 + R() * (H - 8);
    if (nearBase(cx, cy, 15)) continue;
    const r = 1.8 + R() * 2.6;
    for (let dy = -7; dy <= 7; dy++) for (let dx = -7; dx <= 7; dx++) {
      const x = Math.round(cx + dx), y = Math.round(cy + dy);
      if (!inb(x, y)) continue;
      const d = Math.hypot(x - cx, y - cy) + (R() - 0.5) * 1.1;
      if (d < r) setT(x, y, WATER);
      else if (d < r + 1.3 && getT(x, y) !== WATER) setT(x, y, SAND);
    }
  }
  // Rock outcrops
  for (let k = 0; k < 18; k++) {
    const cx = 3 + R() * (W - 6), cy = 3 + R() * (H - 6);
    if (nearBase(cx, cy, 12)) continue;
    const r = 0.8 + R() * 1.7;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const x = Math.round(cx + dx), y = Math.round(cy + dy);
      if (!inb(x, y)) continue;
      if (Math.hypot(x - cx, y - cy) < r && R() < 0.85 && getT(x, y) !== WATER) setT(x, y, ROCK);
    }
  }
  // Clear base areas
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    if (Math.hypot(x - bc[0][0], y - bc[0][1]) < 8.5) setT(x, y, GRASS);
  // Ore fields
  const field = (cx, cy, r, amt) => {
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
      const x = Math.round(cx + dx), y = Math.round(cy + dy);
      if (!inb(x, y)) continue;
      const d = Math.hypot(x - cx, y - cy) + (R() - 0.5) * 0.9;
      if (d >= r) continue;
      const t = getT(x, y);
      if (t === WATER) continue;
      if (t === ROCK) setT(x, y, GRASS);
      const a = Math.min(1000, Math.round(amt * (1 - d / (r + 1.5)) + 120));
      ore[y * W + x] = a; ore[(H - 1 - y) * W + (W - 1 - x)] = a;
    }
  };
  field(20, 9.5, 2.7, 520);
  field(9.5, 21, 2.7, 520);
  let made = 0;
  for (let k = 0; k < 40 && made < 3; k++) {
    const cx = 6 + R() * (W - 12), cy = 6 + R() * (H - 12);
    if (nearBase(cx, cy, 20)) continue;
    if (Math.abs((cx - c) + (cy - c)) < 6) continue; // keep off the river
    field(cx, cy, 2.4 + R() * 1.4, 750);
    made++;
  }
  // Connectivity: everything must be reachable from base 0, and base 1 must be reachable.
  const pass = i => terrain[i] === GRASS || terrain[i] === SAND;
  const reach = new Uint8Array(MAP_N), q = new Int32Array(MAP_N);
  let qh = 0, qt = 0;
  const s0 = 9 * W + 9;
  reach[s0] = 1; q[qt++] = s0;
  while (qh < qt) {
    const i = q[qh++], x = i % W, y = (i / W) | 0;
    for (let k = 0; k < 4; k++) {
      const nx = x + DX[k], ny = y + DY[k];
      if (!inb(nx, ny)) continue;
      const j = ny * W + nx;
      if (!reach[j] && pass(j)) { reach[j] = 1; q[qt++] = j; }
    }
  }
  if (!reach[(H - 10) * W + (W - 10)]) return null;
  for (let i = 0; i < MAP_N; i++) {
    if (pass(i) && !reach[i]) terrain[i] = ROCK;
    if (!pass(i)) ore[i] = 0;
  }
  return { W, H, terrain, ore, oreMax: ore.slice(), deco, bases };
}

function newTeam(id) {
  return {
    id, credits: 0, powerProd: 0, powerUse: 0, has: {}, bprod: null, rr: 0,
    queues: { inf: { items: [], prog: 0 }, veh: { items: [], prog: 0 } },
    incomeMult: 1, buildMult: 1, alertT: -99,
    stats: { built: 0, lost: 0, killed: 0, harvested: 0 },
  };
}

// ---------------------------------------------------------------- world
class World {
  constructor(seed) {
    this.seed = seed;
    this.map = genMap(seed);
    this.ents = []; this.byId = new Map(); this.nextId = 1; this.time = 0;
    this.bmap = new Int32Array(MAP_N);
    this.teams = [newTeam(0), newTeam(1)];
    this.fxOut = []; this.notes = []; this.pending = []; this.oreDirty = new Set();
    this.oreT = 3; this.recalcT = 0; this.winT = 1; this.winner = -1; this.ais = [];
    this._g = new Float32Array(MAP_N); this._f = new Float32Array(MAP_N);
    this._came = new Int32Array(MAP_N); this._seen = new Uint32Array(MAP_N);
    this._closed = new Uint32Array(MAP_N); this._gen = 0;
  }

  setupStart(credits) {
    const start = ['rifle', 'rifle', 'rifle', 'rocket', 'tank'];
    const offs = [[4, 0.5], [4, 1.5], [0.5, 4], [1.5, 4], [3.5, 3.5]];
    for (const t of [0, 1]) {
      const b = this.map.bases[t];
      this.addBuilding('hq', t, b.x, b.y);
      this.teams[t].credits = credits;
      const sx = (b.x + 1.5) * TILE, sy = (b.y + 1.5) * TILE, dir = t === 0 ? 1 : -1;
      start.forEach((type, k) => this.addUnit(type, t, sx + dir * offs[k][0] * TILE, sy + dir * offs[k][1] * TILE));
    }
    this.recalc();
  }

  note(team, text, snd) { this.notes.push({ team, text, snd }); }

  // ---- tiles / passability
  passableT(x, y) {
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return false;
    const i = y * MAP_W + x, t = this.map.terrain[i];
    return (t === GRASS || t === SAND) && this.bmap[i] === 0;
  }
  passableW(x, y) { return this.passableT(Math.floor(x / TILE), Math.floor(y / TILE)); }

  nearestPassable(tx, ty, maxR, fx, fy) {
    tx = clamp(tx, 0, MAP_W - 1); ty = clamp(ty, 0, MAP_H - 1);
    if (this.passableT(tx, ty)) return ty * MAP_W + tx;
    for (let r = 1; r <= maxR; r++) {
      let best = -1, bd = 1e9;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = tx + dx, y = ty + dy;
        if (!this.passableT(x, y)) continue;
        const d = (x - fx) * (x - fx) + (y - fy) * (y - fy);
        if (d < bd) { bd = d; best = y * MAP_W + x; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  // ---- A* pathfinding on the tile grid (8-way, no corner cutting)
  pathTiles(s, g) {
    const W = MAP_W, gen = ++this._gen;
    const G = this._g, F = this._f, C = this._came, SN = this._seen, CL = this._closed;
    const gx = g % W, gy = (g / W) | 0;
    const h = i => { const dx = Math.abs(i % W - gx), dy = Math.abs(((i / W) | 0) - gy); return dx + dy - 0.5858 * Math.min(dx, dy); };
    const heap = [];
    const push = i => {
      heap.push(i); let k = heap.length - 1;
      while (k > 0) { const p = (k - 1) >> 1; if (F[heap[p]] <= F[i]) break; heap[k] = heap[p]; k = p; }
      heap[k] = i;
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        let k = 0; const n = heap.length;
        for (;;) {
          let l = 2 * k + 1, r = l + 1, m = k;
          let mv = F[last];
          if (l < n && F[heap[l]] < mv) { m = l; mv = F[heap[l]]; }
          if (r < n && F[heap[r]] < mv) { m = r; }
          if (m === k) break;
          heap[k] = heap[m]; k = m;
        }
        heap[k] = last;
      }
      return top;
    };
    SN[s] = gen; G[s] = 0; F[s] = h(s); C[s] = -1; push(s);
    let best = s, bestH = h(s), iter = 0;
    while (heap.length) {
      const cur = pop();
      if (CL[cur] === gen) continue;
      CL[cur] = gen;
      if (cur === g) { best = g; break; }
      const hc = F[cur] - G[cur];
      if (hc < bestH) { bestH = hc; best = cur; }
      if (++iter > 7000) break;
      const cx = cur % W, cy = (cur / W) | 0;
      for (let k = 0; k < 8; k++) {
        const dx = DX[k], dy = DY[k], nx = cx + dx, ny = cy + dy;
        if (!this.passableT(nx, ny)) continue;
        if (dx && dy && (!this.passableT(nx, cy) || !this.passableT(cx, ny))) continue;
        const ni = ny * W + nx;
        if (CL[ni] === gen) continue;
        const ng = G[cur] + (dx && dy ? 1.4142 : 1);
        if (SN[ni] !== gen || ng < G[ni]) { SN[ni] = gen; G[ni] = ng; F[ni] = ng + h(ni); C[ni] = cur; push(ni); }
      }
    }
    const out = [];
    let c = best;
    while (c !== s && c !== -1) { out.push(c); c = C[c]; }
    out.reverse();
    return out;
  }

  findPath(x0, y0, x1, y1) {
    const sx = clamp(Math.floor(x0 / TILE), 0, MAP_W - 1), sy = clamp(Math.floor(y0 / TILE), 0, MAP_H - 1);
    let gx = clamp(Math.floor(x1 / TILE), 0, MAP_W - 1), gy = clamp(Math.floor(y1 / TILE), 0, MAP_H - 1);
    let exact = true;
    if (!this.passableT(gx, gy)) {
      const p = this.nearestPassable(gx, gy, 14, sx, sy);
      if (p < 0) return null;
      gx = p % MAP_W; gy = (p / MAP_W) | 0; exact = false;
    }
    const s = sy * MAP_W + sx, g = gy * MAP_W + gx;
    const center = i => [(i % MAP_W + 0.5) * TILE, (((i / MAP_W) | 0) + 0.5) * TILE];
    if (s === g) return [exact ? [x1, y1] : center(g)];
    const tiles = this.pathTiles(s, g);
    if (!tiles.length) return null;
    const pts = tiles.map(center);
    if (exact && tiles[tiles.length - 1] === g) pts[pts.length - 1] = [x1, y1];
    return this.smooth(x0, y0, pts);
  }

  los(x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy);
    if (d < 1) return true;
    const n = Math.ceil(d / 8), nx = -dy / d * 7, ny = dx / d * 7;
    for (let k = 1; k <= n; k++) {
      const px = x0 + dx * k / n, py = y0 + dy * k / n;
      if (!this.passableW(px, py) || !this.passableW(px + nx, py + ny) || !this.passableW(px - nx, py - ny)) return false;
    }
    return true;
  }

  smooth(x, y, pts) {
    const out = [];
    let ax = x, ay = y, i = 0;
    while (i < pts.length) {
      let j = Math.min(pts.length - 1, i + 10);
      while (j > i && !this.los(ax, ay, pts[j][0], pts[j][1])) j--;
      out.push(pts[j]); ax = pts[j][0]; ay = pts[j][1]; i = j + 1;
    }
    return out;
  }

  // ---- entities
  addBuilding(type, team, tx, ty) {
    const d = BUILDINGS[type];
    const e = {
      id: this.nextId++, kind: 'b', type, team, tx, ty, w: d.w, h: d.h,
      x: (tx + d.w / 2) * TILE, y: (ty + d.h / 2) * TILE, hp: d.hp, maxHp: d.hp,
      ta: team === 0 ? 0.8 : -2.3, cool: 0, target: null, scanT: 0, lastHit: -99,
    };
    this.ents.push(e); this.byId.set(e.id, e);
    for (let y = ty; y < ty + d.h; y++) for (let x = tx; x < tx + d.w; x++) this.bmap[y * MAP_W + x] = e.id;
    this.recalc();
    if (type === 'refinery') this.spawnUnitFrom('harvester', e);
    return e;
  }

  addUnit(type, team, x, y) {
    const d = UNITS[type];
    const a = team === 0 ? 0.7 : -2.4;
    const u = {
      id: this.nextId++, kind: 'u', type, team, x, y, a, ta: a, hp: d.hp, maxHp: d.hp, r: d.r,
      order: { t: 'idle' }, path: null, dest: null, target: null, autoT: false,
      cool: 0, scanT: Math.random() * 0.3, repathT: 0, progT: 1.2, px: x, py: y, stuckN: 0,
      cargo: 0, hs: 'seek', tmr: 0, failN: 0, oreT: -1, skip: -1, refId: 0, lastHit: -99,
    };
    this.ents.push(u); this.byId.set(u.id, u);
    return u;
  }

  spawnUnitFrom(type, b) {
    const ex = b.tx + Math.floor(b.w / 2), ey = b.ty + b.h;
    const p = this.nearestPassable(ex, ey, 10, ex, ey);
    if (p < 0) return null;
    const u = this.addUnit(type, b.team, (p % MAP_W + 0.5) * TILE, (((p / MAP_W) | 0) + 0.5) * TILE);
    u.a = u.ta = Math.PI / 2;
    if (type !== 'harvester') {
      const cx = MAP_W * TILE / 2, cy = MAP_H * TILE / 2;
      const dx = cx - u.x, dy = cy - u.y, d = Math.hypot(dx, dy) || 1;
      this.orderMove(u, u.x + dx / d * 2.5 * TILE + (Math.random() - 0.5) * 2 * TILE,
        u.y + dy / d * 2.5 * TILE + (Math.random() - 0.5) * 2 * TILE, false);
    }
    return u;
  }

  clearB(b) {
    for (let y = b.ty; y < b.ty + b.h; y++) for (let x = b.tx; x < b.tx + b.w; x++) {
      const i = y * MAP_W + x;
      if (this.bmap[i] === b.id) this.bmap[i] = 0;
    }
  }

  recalc() {
    for (const T of this.teams) { T.powerProd = 0; T.powerUse = 0; T.has = {}; }
    for (const e of this.ents) {
      if (e.dead || e.kind !== 'b') continue;
      const T = this.teams[e.team], d = BUILDINGS[e.type];
      T.has[e.type] = (T.has[e.type] || 0) + 1;
      if (d.power > 0) T.powerProd += d.power; else T.powerUse -= d.power;
    }
  }

  reqMet(team, req) { const h = this.teams[team].has; return req.every(r => h[r] > 0); }

  distTo(a, t) {
    if (t.kind === 'b') {
      const l = t.tx * TILE, r = (t.tx + t.w) * TILE, tp = t.ty * TILE, bt = (t.ty + t.h) * TILE;
      const dx = Math.max(l - a.x, 0, a.x - r), dy = Math.max(tp - a.y, 0, a.y - bt);
      return Math.hypot(dx, dy);
    }
    return Math.max(0, Math.hypot(t.x - a.x, t.y - a.y) - t.r);
  }

  nearestEnemy(src, range, unitsOnly) {
    let best = null, bs = 1e9;
    for (const e of this.ents) {
      if (e.dead || e.team === src.team) continue;
      if (unitsOnly && e.kind !== 'u') continue;
      const d = this.distTo(src, e);
      if (d > range) continue;
      const s = e.kind === 'b' ? d + 48 : d;
      if (s < bs) { bs = s; best = e; }
    }
    return best;
  }

  nearestOwn(u, type) {
    let best = null, bd = 1e12;
    for (const e of this.ents) {
      if (e.dead || e.team !== u.team || e.type !== type) continue;
      const d = (e.x - u.x) ** 2 + (e.y - u.y) ** 2;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  // ---- placement
  canPlace(team, type, tx, ty, strict) {
    const d = BUILDINGS[type];
    if (!d || !Number.isInteger(tx) || !Number.isInteger(ty)) return false;
    if (tx < 0 || ty < 0 || tx + d.w > MAP_W || ty + d.h > MAP_H) return false;
    const pad = strict ? 1 : 0;
    for (let y = ty - pad; y < ty + d.h + pad; y++) for (let x = tx - pad; x < tx + d.w + pad; x++) {
      const inside = x >= tx && x < tx + d.w && y >= ty && y < ty + d.h;
      if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) { if (inside) return false; continue; }
      const i = y * MAP_W + x;
      if (inside) {
        const t = this.map.terrain[i];
        if ((t !== GRASS && t !== SAND) || this.bmap[i] || this.map.ore[i] > 0) return false;
      } else if (this.bmap[i]) return false;
    }
    const L = tx * TILE - 4, Rr = (tx + d.w) * TILE + 4, Tp = ty * TILE - 4, B = (ty + d.h) * TILE + 4;
    for (const e of this.ents) if (e.kind === 'u' && !e.dead && e.x > L && e.x < Rr && e.y > Tp && e.y < B) return false;
    for (const e of this.ents) {
      if (e.kind !== 'b' || e.dead || e.team !== team) continue;
      const gx = Math.max(e.tx - (tx + d.w), tx - (e.tx + e.w), 0);
      const gy = Math.max(e.ty - (ty + d.h), ty - (e.ty + e.h), 0);
      if (Math.max(gx, gy) <= 3) return true;
    }
    return false;
  }

  // ---- orders
  setPath(u, x, y) {
    u.dest = [x, y]; u.path = this.findPath(u.x, u.y, x, y);
    u.progT = 1.2; u.px = u.x; u.py = u.y; u.stuckN = 0;
  }

  orderMove(u, x, y, amove) {
    u.order = { t: amove ? 'amove' : 'move', x, y };
    u.target = null; u.autoT = false;
    this.setPath(u, x, y);
    if (u.type === 'harvester') u.hs = 'manual';
  }

  groupMove(us, x, y, amove) {
    x = clamp(x, 2, MAP_W * TILE - 2); y = clamp(y, 2, MAP_H * TILE - 2);
    if (us.length === 1) { this.orderMove(us[0], x, y, amove); return; }
    const gtx = Math.floor(x / TILE), gty = Math.floor(y / TILE);
    const byD = (a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y);
    const veh = us.filter(u => UNITS[u.type].cat === 'veh').sort(byD);
    const inf = us.filter(u => UNITS[u.type].cat === 'inf').sort(byD);
    let vi = 0, ii = 0;
    const subs = [[-8, -8], [8, -8], [-8, 8], [8, 8]];
    for (let r = 0; r <= 10 && (vi < veh.length || ii < inf.length); r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const tx = gtx + dx, ty = gty + dy;
        if (!this.passableT(tx, ty)) continue;
        const cx = (tx + 0.5) * TILE, cy = (ty + 0.5) * TILE;
        if (vi < veh.length) this.orderMove(veh[vi++], cx, cy, amove);
        else for (const o of subs) if (ii < inf.length) this.orderMove(inf[ii++], cx + o[0], cy + o[1], amove);
      }
    }
    while (vi < veh.length) this.orderMove(veh[vi++], x, y, amove);
    while (ii < inf.length) this.orderMove(inf[ii++], x, y, amove);
  }

  ownUnits(team, ids) {
    if (!Array.isArray(ids)) return [];
    const out = [];
    for (const id of ids.slice(0, 300)) {
      const e = this.byId.get(id);
      if (e && !e.dead && e.kind === 'u' && e.team === team) out.push(e);
    }
    return out;
  }

  // Every player action (local, AI or remote) goes through here.
  cmd(team, c) {
    if (!c || typeof c !== 'object' || (team !== 0 && team !== 1)) return;
    const T = this.teams[team];
    switch (c.t) {
      case 'move': case 'amove': {
        const us = this.ownUnits(team, c.ids);
        if (us.length && Number.isFinite(c.x) && Number.isFinite(c.y)) this.groupMove(us, c.x, c.y, c.t === 'amove');
        break;
      }
      case 'attack': {
        const t = this.byId.get(c.target);
        if (!t || t.dead || t.team === team) return;
        for (const u of this.ownUnits(team, c.ids)) {
          if (!UNITS[u.type].weapon) continue;
          u.order = { t: 'attack' }; u.target = t.id; u.autoT = false; u.path = null; u.repathT = 0;
        }
        break;
      }
      case 'stop':
        for (const u of this.ownUnits(team, c.ids)) {
          u.order = { t: 'idle' }; u.path = null; u.target = null; u.autoT = false;
          if (u.type === 'harvester') { u.hs = 'idle'; u.tmr = 6; }
        }
        break;
      case 'harvest':
        for (const u of this.ownUnits(team, c.ids)) {
          if (u.type !== 'harvester') continue;
          if (Number.isInteger(c.tile) && c.tile >= 0 && c.tile < MAP_N && this.map.ore[c.tile] > 0) {
            u.oreT = c.tile; this.setPath(u, (c.tile % MAP_W + 0.5) * TILE, (((c.tile / MAP_W) | 0) + 0.5) * TILE); u.hs = 'go';
          } else u.hs = 'seek';
        }
        break;
      case 'build': {
        const d = BUILDINGS[c.type];
        if (!d || d.buildable === false || T.bprod || !T.has.hq || !this.reqMet(team, d.req)) return;
        if (T.credits < d.cost) { this.note(team, 'Insufficient funds', 'error'); return; }
        T.credits -= d.cost; T.bprod = { type: c.type, prog: 0, ready: false };
        break;
      }
      case 'cancelBuild':
        if (T.bprod) { T.credits += BUILDINGS[T.bprod.type].cost; T.bprod = null; }
        break;
      case 'place':
        if (T.bprod && T.bprod.ready && T.bprod.type === c.type && this.canPlace(team, c.type, c.tx, c.ty)) {
          this.addBuilding(c.type, team, c.tx, c.ty);
          T.bprod = null; T.stats.built++;
        }
        break;
      case 'train': {
        const d = UNITS[c.type];
        if (!d) return;
        const q = T.queues[d.cat];
        if (q.items.length >= 10 || !T.has[d.from]) return;
        if (T.credits < d.cost) { this.note(team, 'Insufficient funds', 'error'); return; }
        T.credits -= d.cost; q.items.push(c.type);
        break;
      }
      case 'cancelTrain': {
        const d = UNITS[c.type];
        if (!d) return;
        const q = T.queues[d.cat], i = q.items.lastIndexOf(c.type);
        if (i < 0) return;
        if (i === 0) q.prog = 0;
        q.items.splice(i, 1); T.credits += d.cost;
        break;
      }
      case 'sell': {
        const b = this.byId.get(c.id);
        if (!b || b.dead || b.kind !== 'b' || b.team !== team || b.type === 'hq') return;
        T.credits += Math.round(BUILDINGS[b.type].cost * 0.5 * b.hp / b.maxHp);
        b.dead = true; this.clearB(b);
        this.fxOut.push({ k: 'sell', x: b.x | 0, y: b.y | 0, s: Math.max(b.w, b.h) });
        this.recalc();
        break;
      }
      case 'surrender':
        if (this.winner < 0) this.winner = 1 - team;
        break;
    }
  }

  // ---- combat
  fire(src, t, wn) {
    const W = WEAPONS[wn];
    const off = src.kind === 'b' ? 14 : src.r + 5;
    const mx = src.x + Math.cos(src.ta) * off, my = src.y + Math.sin(src.ta) * off;
    let tx = t.x, ty = t.y;
    if (t.kind === 'b') { tx += (Math.random() - 0.5) * t.w * TILE * 0.5; ty += (Math.random() - 0.5) * t.h * TILE * 0.5; }
    else { tx += (Math.random() - 0.5) * 6; ty += (Math.random() - 0.5) * 6; }
    this.fxOut.push({ k: W.type, x1: mx | 0, y1: my | 0, x2: tx | 0, y2: ty | 0, f: W.flight || 0 });
    const h = { at: this.time + (W.flight || 0), tid: t.id, dmg: W.dmg, wt: W.type, team: src.team, aid: src.id };
    if (W.flight) this.pending.push(h); else this.applyHit(h);
  }

  applyHit(h) {
    const t = this.byId.get(h.tid);
    if (t && !t.dead) this.damage(t, h.dmg, h.wt, h.team, h.aid);
  }

  damage(t, dmg, wt, team, aid) {
    const armor = t.kind === 'b' ? 'bldg' : UNITS[t.type].armor;
    t.hp -= dmg * ARMOR[wt][armor];
    t.lastHit = this.time;
    if (t.kind === 'u' && !t.target && t.order.t === 'idle' && UNITS[t.type].weapon) {
      const a = this.byId.get(aid);
      if (a && !a.dead) { t.target = aid; t.autoT = true; }
    }
    if (t.kind === 'b' || t.type === 'harvester') {
      const T = this.teams[t.team];
      if (this.time - T.alertT > 15) { T.alertT = this.time; this.note(t.team, t.kind === 'b' ? 'Our base is under attack!' : 'Harvester under attack!', 'alert'); }
    }
    if (t.hp <= 0) this.kill(t, team);
  }

  kill(e, byTeam) {
    if (e.dead) return;
    e.dead = true; e.hp = 0;
    this.teams[e.team].stats.lost++;
    if (byTeam !== e.team && this.teams[byTeam]) this.teams[byTeam].stats.killed++;
    if (e.kind === 'b') {
      this.clearB(e);
      this.fxOut.push({ k: 'boom', x: e.x | 0, y: e.y | 0, s: Math.max(e.w, e.h) + 0.5 });
      this.recalc();
      this.note(e.team, BUILDINGS[e.type].name + ' destroyed', 'alert');
    } else {
      const inf = UNITS[e.type].cat === 'inf';
      this.fxOut.push({ k: inf ? 'die' : 'boom', x: e.x | 0, y: e.y | 0, s: inf ? 0.5 : 1 });
      if (!inf) this.note(e.team, UNITS[e.type].name + ' lost', null);
    }
  }

  // ---- per-tick updates
  updateUnit(u, dt) {
    const d = UNITS[u.type];
    if (u.type === 'harvester') { this.updateHarvester(u, dt); this.moveUnit(u, dt); return; }
    u.cool -= dt; u.scanT -= dt; u.repathT -= dt;
    let t = u.target ? this.byId.get(u.target) : null;
    if (u.target && (!t || t.dead)) {
      u.target = null; t = null;
      if (u.order.t === 'attack') { u.order = { t: 'idle' }; u.path = null; }
      else if (u.order.t === 'amove') this.setPath(u, u.order.x, u.order.y);
      else if (u.autoT) u.path = null;
      u.autoT = false;
    }
    if (!t && d.weapon && (u.order.t === 'idle' || u.order.t === 'amove') && u.scanT <= 0) {
      u.scanT = 0.35;
      const e = this.nearestEnemy(u, d.sight * TILE);
      if (e) { u.target = e.id; u.autoT = true; t = e; }
    }
    if (t) {
      const W = WEAPONS[d.weapon];
      const dist = this.distTo(u, t);
      const ang = Math.atan2(t.y - u.y, t.x - u.x);
      if (dist <= W.range * TILE) {
        u.path = null;
        let aimed;
        if (d.cat === 'inf') { u.a = ang; u.ta = ang; aimed = true; }
        else { u.ta = turnToward(u.ta, ang, 5 * dt); aimed = Math.abs(angDiff(u.ta, ang)) < 0.12; }
        if (aimed && u.cool <= 0) { this.fire(u, t, d.weapon); u.cool = W.cd; }
      } else {
        if (d.cat !== 'inf') u.ta = turnToward(u.ta, ang, 4 * dt);
        if (u.autoT && dist > d.sight * TILE * 1.6) {
          u.target = null; u.autoT = false;
          if (u.order.t === 'amove') this.setPath(u, u.order.x, u.order.y); else u.path = null;
        } else if (!u.path || u.repathT <= 0) {
          u.repathT = 1;
          this.setPath(u, t.x, t.y);
        }
      }
    } else {
      if (d.cat !== 'inf') u.ta = turnToward(u.ta, u.a, 3 * dt);
      if ((u.order.t === 'move' || u.order.t === 'amove') && !u.path) u.order = { t: 'idle' };
    }
    this.moveUnit(u, dt);
  }

  findOre(u) {
    const o = this.map.ore;
    const ux = u.x / TILE, uy = u.y / TILE;
    const taken = new Set();
    for (const e of this.ents) if (e !== u && e.type === 'harvester' && !e.dead && e.oreT >= 0) taken.add(e.oreT);
    let best = -1, bd = 1e9;
    for (let i = 0; i < MAP_N; i++) {
      if (!o[i] || i === u.skip || this.bmap[i]) continue;
      const d = Math.hypot(i % MAP_W + 0.5 - ux, ((i / MAP_W) | 0) + 0.5 - uy) + (taken.has(i) ? 4 : 0);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  adjOre(i) {
    const x = i % MAP_W, y = (i / MAP_W) | 0;
    for (let k = 0; k < 8; k++) {
      const nx = x + DX[k], ny = y + DY[k];
      if (this.passableT(nx, ny) && this.map.ore[ny * MAP_W + nx] > 0) return ny * MAP_W + nx;
    }
    return -1;
  }

  updateHarvester(u, dt) {
    const T = this.teams[u.team];
    switch (u.hs) {
      case 'manual':
        if (!u.path) u.hs = u.cargo >= HARV_CAP ? 'return' : 'seek';
        break;
      case 'idle':
        u.tmr -= dt;
        if (u.tmr <= 0) u.hs = 'seek';
        break;
      case 'seek': {
        if (u.cargo >= HARV_CAP) { u.hs = 'return'; break; }
        const ti = this.findOre(u);
        if (ti < 0) { u.hs = u.cargo > 0 ? 'return' : 'idle'; u.tmr = 4; break; }
        u.oreT = ti;
        this.setPath(u, (ti % MAP_W + 0.5) * TILE, (((ti / MAP_W) | 0) + 0.5) * TILE);
        u.hs = 'go';
        break;
      }
      case 'go': {
        if (this.map.ore[u.oreT] === 0) { u.hs = 'seek'; break; }
        if (!u.path) {
          const cx = (u.oreT % MAP_W + 0.5) * TILE, cy = (((u.oreT / MAP_W) | 0) + 0.5) * TILE;
          if (Math.hypot(cx - u.x, cy - u.y) < 22) { u.hs = 'mine'; u.tmr = 0; u.failN = 0; u.skip = -1; }
          else if (++u.failN > 3) { u.skip = u.oreT; u.failN = 0; u.hs = 'idle'; u.tmr = 1; }
          else u.hs = 'seek';
        }
        break;
      }
      case 'mine': {
        u.tmr += dt;
        if (u.tmr >= 0.5) {
          u.tmr = 0;
          const i = u.oreT;
          const take = Math.min(40, this.map.ore[i], HARV_CAP - u.cargo);
          this.map.ore[i] -= take; this.oreDirty.add(i); u.cargo += take;
          if (u.cargo >= HARV_CAP) { u.hs = 'return'; u.oreT = -1; }
          else if (this.map.ore[i] === 0) {
            const n = this.adjOre(i);
            if (n >= 0) { u.oreT = n; this.setPath(u, (n % MAP_W + 0.5) * TILE, (((n / MAP_W) | 0) + 0.5) * TILE); u.hs = 'go'; }
            else u.hs = 'seek';
          }
        }
        break;
      }
      case 'return': {
        const ref = this.nearestOwn(u, 'refinery');
        if (!ref) { u.hs = 'idle'; u.tmr = 3; break; }
        u.refId = ref.id;
        this.setPath(u, ref.x, (ref.ty + ref.h) * TILE + 12);
        u.hs = 'toRef';
        break;
      }
      case 'toRef': {
        const ref = this.byId.get(u.refId);
        if (!ref || ref.dead) { u.hs = 'return'; break; }
        if (this.distTo(u, ref) < 24) { u.path = null; u.hs = 'unload'; u.tmr = 0; u.failN = 0; break; }
        if (!u.path) {
          if (++u.failN > 3) { u.failN = 0; u.hs = 'idle'; u.tmr = 2; }
          else u.hs = 'return';
        }
        break;
      }
      case 'unload':
        u.tmr += dt;
        if (u.tmr >= 0.25) {
          u.tmr = 0;
          const take = Math.min(50, u.cargo);
          u.cargo -= take;
          T.credits += Math.round(take * T.incomeMult);
          T.stats.harvested += take;
          if (u.cargo <= 0) { u.cargo = 0; u.hs = 'seek'; }
        }
        break;
    }
  }

  moveUnit(u, dt) {
    if (!u.path) return;
    if (!u.path.length) { u.path = null; return; }
    const d = UNITS[u.type], p = u.path[0];
    const dx = p[0] - u.x, dy = p[1] - u.y, dist = Math.hypot(dx, dy);
    const last = u.path.length === 1;
    if (dist < (last ? 3 : 10)) { u.path.shift(); if (!u.path.length) u.path = null; return; }
    const want = Math.atan2(dy, dx);
    if (d.turn) {
      u.a = turnToward(u.a, want, d.turn * dt);
      if (Math.abs(angDiff(u.a, want)) > 0.6) return;
    } else u.a = want;
    let sp = d.speed * dt;
    if (sp > dist) sp = dist;
    const nx = u.x + Math.cos(want) * sp, ny = u.y + Math.sin(want) * sp;
    if (this.passableW(nx, ny)) { u.x = nx; u.y = ny; }
    else if (this.passableW(nx, u.y)) u.x = nx;
    else if (this.passableW(u.x, ny)) u.y = ny;
    u.progT -= dt;
    if (u.progT <= 0) {
      u.progT = 1.2;
      const moved = Math.hypot(u.x - u.px, u.y - u.py);
      u.px = u.x; u.py = u.y;
      if (moved < d.speed * 0.3 && u.path) {
        const f = u.path[u.path.length - 1];
        if (Math.hypot(f[0] - u.x, f[1] - u.y) < 48 || ++u.stuckN > 3) { u.path = null; u.stuckN = 0; }
        else u.path = this.findPath(u.x, u.y, f[0], f[1]);
      } else u.stuckN = 0;
    }
  }

  separate() {
    const us = [];
    for (const e of this.ents) if (e.kind === 'u' && !e.dead) us.push(e);
    const n = us.length;
    for (let i = 0; i < n; i++) {
      const a = us[i];
      for (let j = i + 1; j < n; j++) {
        const b = us[j];
        const dx = b.x - a.x, dy = b.y - a.y, min = (a.r + b.r) * 0.85;
        if (dx > min || dx < -min || dy > min || dy < -min) continue;
        let dist = Math.hypot(dx, dy);
        if (dist >= min) continue;
        let ux, uy;
        if (dist < 0.01) { const r = Math.random() * 6.283; ux = Math.cos(r); uy = Math.sin(r); dist = 0; }
        else { ux = dx / dist; uy = dy / dist; }
        const push = (min - dist) * 0.5;
        const am = a.path ? 0.3 : 1, bm = b.path ? 0.3 : 1, sum = am + bm;
        this.nudge(a, -ux * push * am / sum, -uy * push * am / sum);
        this.nudge(b, ux * push * bm / sum, uy * push * bm / sum);
      }
    }
  }

  nudge(u, dx, dy) {
    const nx = u.x + dx, ny = u.y + dy;
    if (this.passableW(nx, ny)) { u.x = nx; u.y = ny; }
  }

  updateBuilding(b, dt) {
    const d = BUILDINGS[b.type];
    if (!d.weapon) return;
    const W = WEAPONS[d.weapon];
    b.cool -= dt; b.scanT -= dt;
    let t = b.target ? this.byId.get(b.target) : null;
    if (t && (t.dead || this.distTo(b, t) > W.range * TILE)) { t = null; b.target = null; }
    if (!t && b.scanT <= 0) {
      b.scanT = 0.4;
      t = this.nearestEnemy(b, W.range * TILE, true);
      if (t) b.target = t.id;
    }
    if (t) {
      const ang = Math.atan2(t.y - b.y, t.x - b.x);
      b.ta = turnToward(b.ta, ang, 4 * dt);
      if (Math.abs(angDiff(b.ta, ang)) < 0.12 && b.cool <= 0) {
        this.fire(b, t, d.weapon);
        const T = this.teams[b.team];
        b.cool = W.cd * (T.powerUse > T.powerProd ? 2 : 1);
      }
    }
  }

  updateProduction(T, dt) {
    const pf = (T.powerUse > T.powerProd ? 0.45 : 1) * T.buildMult * BUILD_SPEED;
    const bp = T.bprod;
    if (bp && !bp.ready && T.has.hq) {
      bp.prog += dt * pf / BUILDINGS[bp.type].time;
      if (bp.prog >= 1) { bp.prog = 1; bp.ready = true; this.note(T.id, BUILDINGS[bp.type].name + ' ready — place it', 'ready'); }
    }
    for (const cat of ['inf', 'veh']) {
      const q = T.queues[cat];
      if (!q.items.length) continue;
      const from = cat === 'inf' ? 'barracks' : 'factory';
      if (!T.has[from]) continue;
      const ud = UNITS[q.items[0]];
      q.prog += dt * pf / ud.time;
      if (q.prog >= 1) {
        const prods = this.ents.filter(b => !b.dead && b.kind === 'b' && b.team === T.id && b.type === from);
        if (!prods.length) continue;
        const b = prods[(T.rr++) % prods.length];
        const u = this.spawnUnitFrom(q.items[0], b);
        if (u) { q.items.shift(); q.prog = 0; T.stats.built++; this.note(T.id, ud.name + ' ready', 'unit'); }
        else q.prog = 1;
      }
    }
  }

  update(dt) {
    this.time += dt;
    if (this.pending.length) {
      const now = this.time, due = [], keep = [];
      for (const h of this.pending) (h.at <= now ? due : keep).push(h);
      this.pending = keep;
      for (const h of due) this.applyHit(h);
    }
    this.recalcT -= dt;
    if (this.recalcT <= 0) { this.recalcT = 1; this.recalc(); }
    for (const T of this.teams) this.updateProduction(T, dt);
    for (const ai of this.ais) ai.update(dt);
    const n = this.ents.length;
    for (let i = 0; i < n; i++) {
      const e = this.ents[i];
      if (e.dead) continue;
      if (e.kind === 'u') this.updateUnit(e, dt); else this.updateBuilding(e, dt);
    }
    this.separate();
    this.oreT -= dt;
    if (this.oreT <= 0) {
      this.oreT = 3;
      const o = this.map.ore, m = this.map.oreMax;
      for (let i = 0; i < MAP_N; i++) if (m[i] && o[i] < m[i] && !this.bmap[i]) { o[i] = Math.min(m[i], o[i] + 12); this.oreDirty.add(i); }
    }
    if (this.ents.some(e => e.dead)) {
      this.ents = this.ents.filter(e => { if (e.dead) { this.byId.delete(e.id); return false; } return true; });
    }
    this.winT -= dt;
    if (this.winT <= 0 && this.winner < 0) {
      this.winT = 1;
      const alive = [0, 1].map(t => this.ents.some(e => e.team === t && e.kind === 'b'));
      if (!alive[0] && !alive[1]) this.winner = 2;
      else if (!alive[0]) this.winner = 1;
      else if (!alive[1]) this.winner = 0;
    }
  }

  computeVis(team, vis, explored) {
    vis.fill(0);
    for (const e of this.ents) {
      if (e.dead || e.team !== team) continue;
      const s = e.kind === 'b' ? BUILDINGS[e.type].sight : UNITS[e.type].sight;
      const cx = e.x / TILE, cy = e.y / TILE, r2 = s * s;
      const x0 = Math.max(0, Math.floor(cx - s)), x1 = Math.min(MAP_W - 1, Math.ceil(cx + s));
      const y0 = Math.max(0, Math.floor(cy - s)), y1 = Math.min(MAP_H - 1, Math.ceil(cy + s));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        if (dx * dx + dy * dy <= r2) { const i = y * MAP_W + x; vis[i] = 1; explored[i] = 1; }
      }
    }
  }
}

// ---------------------------------------------------------------- AI opponent
const AI_LEVELS = {
  easy:   { inc: 0.7,  build: 0.8,  wave: 5, first: 300, grow: 1, maxDef: 2, harv: 1 },
  normal: { inc: 1,    build: 1,    wave: 6, first: 200, grow: 2, maxDef: 4, harv: 1 },
  hard:   { inc: 1.35, build: 1.25, wave: 8, first: 130, grow: 2, maxDef: 6, harv: 2 },
};

class AI {
  constructor(world, team, level) {
    this.w = world; this.team = team; this.level = AI_LEVELS[level] ? level : 'normal';
    this.D = AI_LEVELS[this.level];
    const T = world.teams[team];
    T.incomeMult = this.D.inc; T.buildMult = this.D.build;
    this.t = Math.random(); this.wave = this.D.wave; this.attackers = new Set(); this.placeFail = 0;
    this.order = ['power', 'barracks', 'refinery', 'power', 'factory', 'pillbox', 'power', 'turret', 'refinery', 'power', 'turret', 'pillbox'];
  }

  update(dt) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 1;
    this.think();
  }

  think() {
    const w = this.w, me = this.team, T = w.teams[me];
    const mine = [], enemy = [];
    for (const e of w.ents) { if (e.dead) continue; (e.team === me ? mine : enemy).push(e); }
    if (!enemy.length || w.winner >= 0) return;

    // 1. Construction
    if (T.bprod && T.bprod.ready) {
      const spot = this.findSpot(T.bprod.type, mine);
      if (spot) { w.cmd(me, { t: 'place', type: T.bprod.type, tx: spot[0], ty: spot[1] }); this.placeFail = 0; }
      else if (++this.placeFail > 15) { w.cmd(me, { t: 'cancelBuild' }); this.placeFail = 0; }
    }
    let saving = 0;
    if (!T.bprod) {
      const next = this.nextBuilding(T);
      if (next && T.credits >= BUILDINGS[next].cost) w.cmd(me, { t: 'build', type: next });
      else if (next) saving = BUILDINGS[next].cost;
    }

    // 2. Units (keep money aside for the next building unless the army is tiny)
    const harvs = mine.filter(e => e.type === 'harvester').length;
    const refs = T.has.refinery || 0;
    const armySize = mine.filter(e => e.kind === 'u' && UNITS[e.type].weapon).length;
    const reserve = armySize < 4 ? 0 : Math.max(250, saving);
    if (T.has.factory) {
      const q = T.queues.veh;
      if (q.items.length < 2) {
        let pick;
        if (harvs < Math.min(refs * this.D.harv, 4) && !q.items.includes('harvester')) pick = 'harvester';
        else { const r = Math.random(); pick = r < 0.15 ? 'jeep' : r < 0.72 ? 'tank' : 'heavy'; }
        if (T.credits >= UNITS[pick].cost + (pick === 'harvester' ? 0 : reserve)) w.cmd(me, { t: 'train', type: pick });
      }
    }
    if (T.has.barracks) {
      const q = T.queues.inf;
      if (q.items.length < 2) {
        const pick = Math.random() < 0.6 ? 'rifle' : 'rocket';
        if (T.credits >= UNITS[pick].cost + reserve) w.cmd(me, { t: 'train', type: pick });
      }
    }

    // 3. Army
    for (const id of this.attackers) { const e = w.byId.get(id); if (!e || e.dead) this.attackers.delete(id); }
    const army = mine.filter(e => e.kind === 'u' && UNITS[e.type].weapon);
    const hurt = mine.find(e => (e.kind === 'b' || e.type === 'harvester') && w.time - e.lastHit < 3);
    if (hurt) {
      const def = army.filter(u => !this.attackers.has(u.id) && u.order.t === 'idle' && !u.target);
      if (def.length) w.cmd(me, { t: 'amove', ids: def.map(u => u.id), x: hurt.x, y: hurt.y });
    }
    const idle = army.filter(u => !this.attackers.has(u.id) && !u.target && u.order.t === 'idle');
    if (w.time > this.D.first && idle.length >= this.wave) {
      const tgt = this.pickTarget(enemy, idle[0]);
      idle.forEach(u => this.attackers.add(u.id));
      w.cmd(me, { t: 'amove', ids: idle.map(u => u.id), x: tgt.x, y: tgt.y });
      this.wave = Math.min(this.wave + this.D.grow, 20);
    }
    const done = army.filter(u => this.attackers.has(u.id) && u.order.t === 'idle' && !u.target);
    if (done.length) {
      const tgt = this.pickTarget(enemy, done[0]);
      w.cmd(me, { t: 'amove', ids: done.map(u => u.id), x: tgt.x, y: tgt.y });
    }
  }

  pickTarget(enemy, from) {
    const bs = enemy.filter(e => e.kind === 'b');
    const list = bs.length ? bs : enemy;
    let best = list[0], bd = 1e12;
    for (const e of list) {
      const d = (e.x - from.x) ** 2 + (e.y - from.y) ** 2;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  nextBuilding(T) {
    const w = this.w, me = this.team;
    const ok = t => w.reqMet(me, BUILDINGS[t].req);
    if (T.powerProd - T.powerUse < 20 && (T.has.power || 0) < 8) return 'power';
    const need = {};
    for (const t of this.order) {
      need[t] = (need[t] || 0) + 1;
      if ((T.has[t] || 0) < need[t]) { if (ok(t)) return t; }
    }
    const defs = (T.has.turret || 0) + (T.has.pillbox || 0);
    if (T.credits > 2500 && defs < this.D.maxDef * 2) { const t = Math.random() < 0.5 ? 'turret' : 'pillbox'; if (ok(t)) return t; }
    if (T.credits > 3500 && (T.has.refinery || 0) < 3) return 'refinery';
    if (T.credits > 4500 && (T.has.factory || 0) < 2) return 'factory';
    if (T.credits > 3000 && (T.has.barracks || 0) < 2) return 'barracks';
    return null;
  }

  findSpot(type, mine) {
    const w = this.w, me = this.team, d = BUILDINGS[type];
    const own = mine.filter(e => e.kind === 'b');
    if (!own.length) return null;
    const hq = own.find(b => b.type === 'hq') || own[0];
    const cx = MAP_W * TILE / 2, cy = MAP_H * TILE / 2;
    const dir = Math.atan2(cy - hq.y, cx - hq.x);
    const fx = hq.x / TILE + Math.cos(dir) * 7, fy = hq.y / TILE + Math.sin(dir) * 7;
    let best = null, bs = 1e9;
    for (let k = 0; k < 160; k++) {
      const a = own[(Math.random() * own.length) | 0];
      const tx = a.tx + Math.round(Math.random() * (a.w + 8)) - 4 - Math.floor(d.w / 2);
      const ty = a.ty + Math.round(Math.random() * (a.h + 8)) - 4 - Math.floor(d.h / 2);
      if (!w.canPlace(me, type, tx, ty, true)) continue;
      const s = d.weapon ? Math.hypot(tx - fx, ty - fy) : Math.hypot(tx - hq.tx, ty - hq.ty) + Math.random() * 2;
      if (s < bs) { bs = s; best = [tx, ty]; }
    }
    return best;
  }
}

const IF = {
  TILE, MAP_W, MAP_H, MAP_N, GRASS, WATER, ROCK, SAND, HARV_CAP,
  BUILDINGS, UNITS, WEAPONS, ARMOR, TYPE_LIST, TYPE_IDX, World, AI, AI_LEVELS,
  angDiff, turnToward, mulberry32, genMap,
};
if (typeof module !== 'undefined' && module.exports) module.exports = IF;
else root.IF = IF;
})(typeof window !== 'undefined' ? window : globalThis);
