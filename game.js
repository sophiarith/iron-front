/* Iron Front — client: rendering, input (mouse/touch/keys), UI, audio, online play */
(function () {
'use strict';
const { TILE, MAP_W, MAP_H, MAP_N, GRASS, WATER, ROCK, SAND, HARV_CAP, BUILDINGS, UNITS, TYPE_LIST, TYPE_IDX, World, AI, angDiff, mulberry32, MAPS, genMap } = window.IF;
const $ = id => document.getElementById(id);
const TEAM_COL = ['#3d8bff', '#ff4d3d'], TEAM_DARK = ['#1d4c99', '#992a1f'];
const STEP = 1 / 30, ZMIN = 0.45, ZMAX = 3;
const NET_PREFIX = 'ironfront-rts-v1-';
const IS_TOUCH = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const TABS = {
  base: ['power', 'barracks', 'refinery', 'factory', 'radar', 'pillbox', 'turret', 'sam', 'airfield', 'navalyard', 'silo'],
  inf: ['rifle', 'rocket', 'spy', 'thief'], veh: ['jeep', 'tank', 'heavy', 'mlauncher', 'harvester'], air: ['heli', 'jet'], sea: ['gunboat', 'destroyer'],
};

const S = {
  world: null, mode: null, myTeam: 0, diff: 'normal', animals: true, tod: 'day', weatherOn: true, mapType: 'river', mapSeed: (Math.random() * 2147483647) | 0, running: false, paused: false, over: false,
  cam: { x: 0, y: 0, z: 1 }, sel: new Set(), placing: null, amove: false, boxMode: false, box: null,
  groups: {}, vis: new Uint8Array(MAP_N), explored: new Uint8Array(MAP_N),
  netFx: [], netNotes: [],
  acc: 0, last: 0, now: 0, visT: 0, uiT: 0, miniT: 0, snapT: 0, shake: 0,
  mouse: null, mouseIn: false, keys: {}, tab: 'base', selKey: '',
};
let view, ctx, mini, mctx, VW = 1, VH = 1, DPR = 1;
let miniCv, miniCtx, miniImg;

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
      this.loadClips();
    } catch (e) { this.ac = null; }
  },
  // Real recorded animal sounds (CC0, see sfx/credits.json): clip, playback rate (pitch), max length, gain.
  CLIPS: {
    wolf_call: ['wolf_howl', 1, 3.2, 1], wolf_bite: ['wolf_growl', 1, 1.1, 1], wolf_die: ['wolf_cry', 1.05, 1.6, 0.9],
    awolf_call: ['wolf_howl', 1.12, 3, 1], awolf_bite: ['wolf_growl', 1.1, 1.1, 1], awolf_die: ['wolf_cry', 1.15, 1.5, 0.9],
    bear_call: ['bear_growl', 1, 2.6, 1.1], bear_bite: ['bear_short', 1, 1.3, 1], bear_die: ['bear_short', 0.78, 1.6, 0.9],
    pbear_call: ['bear_growl', 0.86, 2.8, 1.1], pbear_bite: ['bear_short', 0.86, 1.4, 1], pbear_die: ['bear_short', 0.7, 1.7, 0.9],
    tiger_call: ['tiger_roar', 1, 1.3, 1.1], tiger_bite: ['lion_grunt', 1.05, 1.2, 1], tiger_die: ['lion_grunt', 0.8, 1.6, 0.9],
    hyena_call: ['hyena_laugh', 1, 2.4, 1], hyena_bite: ['dog_growl', 0.9, 1.2, 1], hyena_die: ['dog_yelp', 1.1, 1.2, 0.8],
    croc_call: ['croc_growl', 1, 2.6, 1.1], croc_bite: ['bite', 0.7, 0.5, 1], croc_die: ['croc_growl', 0.8, 1.8, 0.9],
    scorpion_call: ['rattle', 1, 1.3, 0.9], scorpion_bite: ['hiss', 1.1, 0.6, 0.9], scorpion_die: ['beetle', 0.9, 0.6, 0.9],
    boar_call: ['pig_grunt', 0.9, 1.4, 1], boar_bite: ['pig_snort', 0.9, 0.7, 1], boar_die: ['pig_scream', 0.95, 1.2, 0.8],
  },
  buf: {}, loading: false,
  loadClips() {
    if (this.loading || !this.ac) return;
    this.loading = true;
    const files = [...new Set(Object.values(this.CLIPS).map(c => c[0]))];
    for (const f of files) {
      fetch('sfx/' + f + '.mp3').then(r => r.arrayBuffer()).then(a => new Promise((ok, no) => this.ac.decodeAudioData(a, ok, no))).then(b => {
        let peak = 0.001; const d = b.getChannelData(0);
        for (let i = 0; i < d.length; i += 4) peak = Math.max(peak, Math.abs(d[i]));
        this.buf[f] = { b, norm: Math.min(4, 0.8 / peak) }; // even out loud and quiet recordings
      }).catch(() => { /* keep the synthesised fallback */ });
    }
  },
  clip(n, out, now) {
    const c = this.CLIPS[n], B = c && this.buf[c[0]];
    if (!B) return false;
    const ac = this.ac, src = ac.createBufferSource(), g = ac.createGain();
    src.buffer = B.b; src.playbackRate.value = c[1] * (0.96 + Math.random() * 0.08);
    const len = Math.min(c[2], B.b.duration / src.playbackRate.value), v = B.norm * c[3] * 0.55;
    g.gain.setValueAtTime(v, now); g.gain.setValueAtTime(v, now + Math.max(0, len - 0.25)); g.gain.linearRampToValueAtTime(0.0001, now + len);
    src.connect(g); g.connect(out); src.start(now); src.stop(now + len + 0.05);
    return true;
  },
  // Looping weather ambience (rain hiss / wind), level follows the weather.
  amb: null,
  ambient(kind, level) {
    if (!this.ac || !this.noise) return;
    if (!this.amb || this.amb.kind !== kind) {
      if (this.amb) { try { this.amb.src.stop(); } catch (e) { /* ignore */ } }
      const ac = this.ac, src = ac.createBufferSource(); src.buffer = this.noise; src.loop = true;
      const f1 = ac.createBiquadFilter(), f2 = ac.createBiquadFilter(), g = ac.createGain();
      const wind = kind === 'sand' || kind === 'snow' || kind === 'leaves';
      f1.type = wind ? 'bandpass' : 'highpass'; f1.frequency.value = wind ? (kind === 'sand' ? 700 : 420) : 900; f1.Q.value = wind ? 0.7 : 0.5;
      f2.type = 'lowpass'; f2.frequency.value = wind ? 1800 : kind === 'storm' ? 6000 : 7000;
      g.gain.value = 0;
      src.connect(f1); f1.connect(f2); f2.connect(g); g.connect(this.master); src.start();
      this.amb = { kind, src, g, f1, wind };
    }
    const a = this.amb, t = this.ac.currentTime;
    const v = this.on ? level * (a.wind ? 0.32 : kind === 'storm' ? 0.5 : 0.34) : 0;
    a.g.gain.setTargetAtTime(v, t, 0.4);
    if (a.wind) a.f1.frequency.setTargetAtTime((kind === 'sand' ? 600 : 380) + Math.sin(t * 0.7) * 160 + Math.sin(t * 1.9) * 60, t, 0.3);
  },
  // Synthesised animal voices (fallback until the recordings have loaded). One flexible voice: pitch glide, vibrato, tremolo ("growl"), filter.
  voice(out, now, o) {
    const ac = this.ac, d = o.d, t0 = now + (o.at || 0);
    const osc = ac.createOscillator(); osc.type = o.w || 'sawtooth';
    osc.frequency.setValueAtTime(o.f0, t0);
    if (o.fm) osc.frequency.linearRampToValueAtTime(o.fm, t0 + d * (o.fmAt || 0.4));
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1 || o.f0), t0 + d);
    if (o.vib) { const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = o.vib; lg.gain.value = o.vibD || o.f0 * 0.03; l.connect(lg); lg.connect(osc.frequency); l.start(t0); l.stop(t0 + d + 0.05); }
    const g = ac.createGain(), env = ac.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(o.g || 0.3, t0 + (o.atk || 0.04));
    env.gain.setValueAtTime(o.g || 0.3, t0 + d * (o.hold || 0.6));
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    if (o.am) { const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = o.am; lg.gain.value = o.amD || 0.5; g.gain.value = 1 - (o.amD || 0.5) / 2; l.connect(lg); lg.connect(g.gain); l.start(t0); l.stop(t0 + d + 0.05); }
    let node = osc;
    if (o.lp || o.bp) { const f = ac.createBiquadFilter(); f.type = o.bp ? 'bandpass' : 'lowpass'; f.frequency.value = o.bp || o.lp; f.Q.value = o.q || (o.bp ? 2 : 0.8); node.connect(f); node = f; }
    node.connect(g); g.connect(env); env.connect(out);
    osc.start(t0); osc.stop(t0 + d + 0.05);
  },
  hiss(out, now, d, f0, f1, g, at = 0, type = 'bandpass', am = 0) {
    const ac = this.ac, t0 = now + at, src = ac.createBufferSource(); src.buffer = this.noise;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(f1, t0 + d); f.Q.value = 1.2;
    const e = ac.createGain(); e.gain.setValueAtTime(0.0001, t0); e.gain.exponentialRampToValueAtTime(g, t0 + 0.02); e.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    src.connect(f); f.connect(e);
    if (am) { const a = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = am; lg.gain.value = 0.5; a.gain.value = 0.5; l.connect(lg); lg.connect(a.gain); e.connect(a); a.connect(out); l.start(t0); l.stop(t0 + d + 0.05); }
    else e.connect(out);
    src.start(t0, Math.random() * 0.4); src.stop(t0 + d + 0.05);
  },
  animal(n, out, now) {
    const V = o => this.voice(out, now, o), N = (...a) => this.hiss(out, now, ...a);
    switch (n) {
      // wolves: long rising-falling howl, snarl, yelp (arctic wolves a little higher)
      case 'wolf_call': case 'awolf_call': {
        const k = n[0] === 'a' ? 1.15 : 1;
        V({ w: 'triangle', f0: 330 * k, fm: 620 * k, fmAt: 0.35, f1: 470 * k, d: 2.2, g: 0.22, atk: 0.25, hold: 0.7, vib: 5.5, vibD: 9, lp: 1400 });
        V({ w: 'sine', f0: 660 * k, fm: 1240 * k, fmAt: 0.35, f1: 940 * k, d: 2.2, g: 0.05, atk: 0.3, hold: 0.7, vib: 5.5, vibD: 18 });
        break;
      }
      case 'wolf_bite': case 'awolf_bite': case 'hyena_bite':
        V({ w: 'sawtooth', f0: 120, f1: 95, d: 0.45, g: 0.3, am: 32, amD: 0.9, lp: 900 }); N(0.35, 700, 400, 0.18, 0, 'bandpass', 30); break;
      case 'wolf_die': case 'awolf_die': case 'hyena_die':
        V({ w: 'triangle', f0: 1100, f1: 520, d: 0.22, g: 0.22 }); V({ w: 'triangle', f0: 950, f1: 430, d: 0.3, g: 0.16, at: 0.24 }); break;
      // bears: throaty roar, polar bears deeper
      case 'bear_call': case 'pbear_call': case 'bear_bite': case 'pbear_bite': {
        const deep = n[0] === 'p' ? 0.78 : 1, short = n.endsWith('bite') ? 0.45 : 1;
        V({ w: 'sawtooth', f0: 105 * deep, fm: 125 * deep, f1: 70 * deep, d: 1.3 * short, g: 0.38, atk: 0.06, am: 27, amD: 0.7, bp: 520 * deep, q: 0.9 });
        V({ w: 'square', f0: 52 * deep, f1: 40 * deep, d: 1.3 * short, g: 0.16, am: 27, amD: 0.6, lp: 300 });
        N(1.2 * short, 900 * deep, 380, 0.16, 0.02, 'bandpass', 27); break;
      }
      case 'bear_die': case 'pbear_die': case 'tiger_die': case 'croc_die':
        V({ w: 'sawtooth', f0: 90, f1: 45, d: 0.9, g: 0.26, am: 14, amD: 0.6, lp: 500 }); break;
      // tiger: deep chesty roar that falls away, snarl on attack
      case 'tiger_call':
        V({ w: 'sawtooth', f0: 150, fm: 170, fmAt: 0.15, f1: 62, d: 1.6, g: 0.42, atk: 0.05, hold: 0.3, am: 22, amD: 0.55, bp: 650, q: 0.8 });
        V({ w: 'sawtooth', f0: 75, f1: 38, d: 1.6, g: 0.2, atk: 0.05, hold: 0.3, lp: 260 });
        N(1.1, 1600, 300, 0.12, 0, 'bandpass'); break;
      case 'tiger_bite':
        V({ w: 'sawtooth', f0: 180, f1: 110, d: 0.5, g: 0.34, am: 38, amD: 0.8, bp: 800 }); N(0.4, 2400, 900, 0.14); break;
      // scorpion: dry clicking chitter + hiss, sharp sting, crunch on death
      case 'scorpion_call':
        for (let i = 0; i < 9; i++) N(0.04, 4200, 3000, 0.6, i * 0.07 + Math.random() * 0.03, 'highpass');
        N(0.6, 3000, 5200, 0.22, 0.15, 'highpass'); break;
      case 'scorpion_bite':
        N(0.06, 4500, 3000, 0.7, 0, 'highpass'); N(0.06, 4000, 3000, 0.6, 0.06, 'highpass'); V({ w: 'square', f0: 1800, f1: 600, d: 0.14, g: 0.12, at: 0.05 }); break;
      case 'scorpion_die':
        N(0.16, 1200, 300, 0.8, 0, 'lowpass'); N(0.1, 3000, 1500, 0.5, 0.05, 'bandpass'); break;
      // hyena: the "laugh" — quick rising whoops
      case 'hyena_call':
        for (let i = 0; i < 7; i++) V({ w: 'triangle', f0: 520 + i * 25, fm: 950 + i * 20, fmAt: 0.6, f1: 700, d: 0.14, g: 0.14, atk: 0.01, hold: 0.5, at: i * 0.15 });
        break;
      // crocodile: long throaty hiss, jaw snap
      case 'croc_call':
        N(1.4, 1800, 900, 0.22, 0, 'bandpass', 9); V({ w: 'sawtooth', f0: 48, f1: 40, d: 1.4, g: 0.12, am: 9, amD: 0.8, lp: 200 }); break;
      case 'croc_bite':
        N(0.06, 2500, 1200, 0.5, 0, 'bandpass'); V({ w: 'sine', f0: 120, f1: 45, d: 0.25, g: 0.4, atk: 0.005 }); break;
      // boar: grunts, squeal on death
      case 'boar_call': case 'boar_bite':
        for (let i = 0; i < (n.endsWith('bite') ? 2 : 4); i++) V({ w: 'square', f0: 140 - i * 6, f1: 95, d: 0.16, g: 0.2, atk: 0.01, hold: 0.3, am: 40, amD: 0.7, lp: 600, at: i * 0.22 + Math.random() * 0.05 });
        break;
      case 'boar_die':
        V({ w: 'sawtooth', f0: 1100, fm: 1700, fmAt: 0.3, f1: 900, d: 0.55, g: 0.4, vib: 18, vibD: 60, bp: 1800, q: 1.2 }); break;
    }
  },
  play(name, vol = 1) {
    if (S.demo) return;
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
      case 'missile': noise(0.6, 'bandpass', 900, 2400, 0.3); break;
      case 'launch': noise(2.5, 'lowpass', 300, 1200, 0.8); tone(2.5, 'sawtooth', 60, 140, 0.15); break;
      case 'nuke': noise(2.4, 'lowpass', 400, 30, 1); tone(1.6, 'sine', 50, 20, 0.9); break;
      case 'thunder': noise(0.25, 'lowpass', 2500, 600, 0.7); noise(3.2, 'lowpass', 500, 60, 0.9); tone(2.5, 'sine', 48, 28, 0.5); break;
      default: if (name.startsWith('an_') && !this.clip(name.slice(3), out, now)) this.animal(name.slice(3), out, now);
    }
  },
};

/* ============================================================ helpers */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const tileOf = (x, y) => clamp(Math.floor(y / TILE), 0, MAP_H - 1) * MAP_W + clamp(Math.floor(x / TILE), 0, MAP_W - 1);
const myT = () => S.world.teams[S.myTeam];
const screenToWorld = (sx, sy) => R3D.groundAt(sx, sy, 0);
function isVisAt(x, y) { return S.over || S.reveal || S.vis[tileOf(x, y)] === 1; }
function visibleEnt(e) {
  if (e.team === S.myTeam || S.over || S.reveal) return true;
  if (e.kind === 'b') return S.explored[tileOf(e.x, e.y)] === 1;
  return S.vis[tileOf(e.x, e.y)] === 1;
}
function volAt(x, y) {
  const cx = S.cam.x, cy = S.cam.y;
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
  const ic = document.createElement('span'); ic.className = 'ic'; ic.textContent = kind === 'bad' ? '⚠️' : kind === 'good' ? '✅' : 'ℹ️';
  const tx = document.createElement('span'); tx.textContent = text;
  d.appendChild(ic); d.appendChild(tx);
  el.appendChild(d);
  while (el.children.length > 3) el.removeChild(el.firstChild);
  setTimeout(() => d.classList.add('fade'), 2200);
  setTimeout(() => d.remove(), 2800);
}
/* ============================================================ effects (drawn in 3D by render3d.js) */
function spawnFx(f) {
  if (f.k === 'nuke') { R3D.fx(f); Snd.play('launch', 0.9); return; }
  if (f.k === 'fix') { if (isVisAt(f.x, f.y)) R3D.fx(f); return; }
  if (f.k === 'promote') { if (isVisAt(f.x, f.y)) { R3D.fx(f); if (f.team === S.myTeam) Snd.play('ready', 0.6); } return; }
  if (f.k === 'bite') { if (isVisAt(f.x2, f.y2)) { R3D.fx(f); if (f.a) Snd.play('an_' + f.a + '_bite', volAt(f.x2, f.y2) * 1.1); } return; }
  if (f.k === 'call') { Snd.play('an_' + f.a + '_call', Math.max(0.35, volAt(f.x, f.y))); return; }
  if (f.k === 'boom' || f.k === 'die' || f.k === 'sell') {
    if (!isVisAt(f.x, f.y) && !(f.s >= 4)) return;
    const vol = f.s >= 4 ? 1 : volAt(f.x, f.y);
    R3D.fx(f);
    if (f.k === 'boom') { Snd.play(f.s >= 4 ? 'nuke' : 'boom', vol); if ((f.s || 1) > 1.5 && vol > 0.5) S.shake = Math.max(S.shake, Math.min(30, f.s * 2.5 * (f.s >= 4 ? 2 : 1))); }
    else if (f.k === 'die') Snd.play(f.a ? 'an_' + f.a + '_die' : 'die', vol);
    else Snd.play('sell', 0.7);
    return;
  }
  if (!isVisAt(f.x2, f.y2) && !isVisAt(f.x1, f.y1)) return;
  R3D.fx(f);
  Snd.play(f.k === 'bullet' ? 'shot' : f.k === 'shell' ? 'cannon' : f.k === 'missile' ? 'missile' : 'rocket', volAt(f.x2, f.y2));
}
function marker(x, y, c) { R3D.marker(x, y, c); }

/* ============================================================ view / camera (S.cam.x/y = ground point at screen centre) */
function resize() {
  const r = view.parentElement.getBoundingClientRect();
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  VW = Math.max(1, r.width); VH = Math.max(1, r.height);
  view.width = Math.round(VW * DPR); view.height = Math.round(VH * DPR);
  R3D.resize(VW, VH);
  const mr = mini.getBoundingClientRect();
  mini.width = Math.max(1, Math.round(mr.width * DPR)); mini.height = Math.max(1, Math.round(mr.height * DPR));
  if (S.world) clampCam();
}
function clampCam() { S.cam.x = clamp(S.cam.x, 0, MAP_W * TILE); S.cam.y = clamp(S.cam.y, 0, MAP_H * TILE); }
function centerOn(x, y) { S.cam.x = x; S.cam.y = y; clampCam(); }
function zoomAt(sx, sy, nz) {
  const a = screenToWorld(sx, sy);
  S.cam.z = clamp(nz, ZMIN, ZMAX);
  const b = screenToWorld(sx, sy);
  S.cam.x += a.x - b.x; S.cam.y += a.y - b.y; clampCam();
}
function updateFog() {
  if (S.over || S.reveal) { S.vis.fill(1); S.explored.fill(1); }
  else S.world.computeVis(S.myTeam, S.vis, S.explored);
  R3D.setFog(S.vis, S.explored, S.over || S.reveal);
}
function unitTop(e) { return R3D.baseY(e) + (R3D.UH[e.type] || 12) * (e.type === 'heavy' ? 1.18 : 1); }

function render(dt) {
  R3D.render(dt);
  const g = ctx, w = S.world, z = S.cam.z;
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.clearRect(0, 0, VW, VH);
  if (S.demo) return;
  // planned path of selected units
  g.setLineDash([4, 5]); g.lineWidth = 1.5;
  for (const id of S.sel) {
    const u = w.byId.get(id);
    if (!u || u.kind !== 'u' || S.mode === 'client' || !u.path || !u.path.length) continue;
    g.strokeStyle = u.order.t === 'amove' ? 'rgba(255,120,90,.6)' : 'rgba(120,255,140,.55)';
    g.beginPath();
    let p = R3D.toScreen(u.x, u.y, R3D.heightAt(u.x, u.y) + 1); g.moveTo(p.x, p.y);
    for (const q of u.path) { p = R3D.toScreen(q[0], q[1], R3D.heightAt(q[0], q[1]) + 1); g.lineTo(p.x, p.y); }
    g.stroke();
  }
  g.setLineDash([]);
  // health bars
  for (const e of w.ents) {
    if (e.dead || !visibleEnt(e)) continue;
    const sel = S.sel.has(e.id);
    if (!sel && !(e.hp < e.maxHp && (e.team === S.myTeam || S.hoverId === e.id))) continue;
    let p, bw;
    if (e.kind === 'b') { p = R3D.toScreen(e.x, e.y, (R3D.BH[e.type] || 20) + 8); bw = Math.max(26, e.w * TILE * 0.7 * z); }
    else { p = R3D.toScreen(e.x, e.y, unitTop(e) + 5); bw = Math.max(16, (e.r * 2 + 6) * z); }
    if (p.z > 1 || p.x < -60 || p.x > VW + 60 || p.y < -20 || p.y > VH + 20) continue;
    const hp = clamp(e.hp / e.maxHp, 0, 1), x = Math.round(p.x - bw / 2), y = Math.round(p.y);
    e._trail = e._trail === undefined || e._trail < hp ? hp : Math.max(hp, e._trail - dt * 0.45);
    g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(x - 1, y - 1, bw + 2, 6);
    if (e._trail > hp) { g.fillStyle = 'rgba(255,240,200,.85)'; g.fillRect(x + bw * hp, y, bw * (e._trail - hp), 4); }
    g.fillStyle = hp > 0.6 ? '#4be06a' : hp > 0.3 ? '#f0c43a' : '#f0503a';
    g.fillRect(x, y, bw * hp, 4);
    g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(x, y, bw * hp, 1);
  }
  g.font = 'bold 11px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const k in S.groups) for (const e of groupUnits(k)) {
    const p = R3D.toScreen(e.x, e.y, R3D.baseY(e));
    if (p.z > 1 || p.x < -20 || p.x > VW + 20 || p.y < -20 || p.y > VH + 20) continue;
    g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(p.x + e.r * z * 0.6 - 1, p.y + 3, 11, 12);
    g.fillStyle = '#e8f0ff'; g.fillText(k, p.x + e.r * z * 0.6 + 4.5, p.y + 9.5);
  }
  g.fillStyle = '#ffd34a'; g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 1;
  for (const e of w.ents) {
    if (e.dead || e.kind !== 'u' || !e.rank || !visibleEnt(e)) continue;
    const p = R3D.toScreen(e.x, e.y, unitTop(e) + 5);
    if (p.z > 1 || p.x < -20 || p.x > VW + 20 || p.y < -20 || p.y > VH + 20) continue;
    const sz = Math.max(3.2, Math.min(6, 3.4 * z)), y0 = p.y - 7;
    for (let k = 0; k < e.rank; k++) star(g, p.x + (k - (e.rank - 1) / 2) * sz * 2.3, y0, sz);
  }
  if (S.box) {
    const x = Math.min(S.box.x0, S.box.x1), y = Math.min(S.box.y0, S.box.y1);
    g.strokeStyle = '#6dff8a'; g.lineWidth = 1; g.fillStyle = 'rgba(109,255,138,.08)';
    g.fillRect(x, y, Math.abs(S.box.x1 - S.box.x0), Math.abs(S.box.y1 - S.box.y0));
    g.strokeRect(x + 0.5, y + 0.5, Math.abs(S.box.x1 - S.box.x0), Math.abs(S.box.y1 - S.box.y0));
  }
}
function star(g, x, y, r) {
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath(); g.fill(); g.stroke();
}
function ghostPos() {
  if (!S.placing || !S.ghost) return null;
  const d = BUILDINGS[S.placing];
  return { tx: Math.round(S.ghost.x / TILE - d.w / 2), ty: Math.round(S.ghost.y / TILE - d.h / 2), d };
}
function ghostInfo() {
  const gp = ghostPos();
  if (!gp) return null;
  const spot = snapPlace(S.placing, gp.tx, gp.ty);
  return spot ? { type: S.placing, tx: spot[0], ty: spot[1], ok: true } : { type: S.placing, tx: gp.tx, ty: gp.ty, ok: false };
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
  const cols = [[90, 160, 255], [255, 90, 70], [255, 200, 40]];
  // a Radar Station shows enemy and animal units ("blips") within its range even outside your vision
  const radars = S.over ? [] : w.ents.filter(e => !e.dead && e.team === S.myTeam && e.type === 'radar');
  const blip = e => radars.some(r => Math.hypot(r.x - e.x, r.y - e.y) < BUILDINGS.radar.radar * TILE);
  for (const e of w.ents) {
    if (e.dead) continue;
    if (!visibleEnt(e) && !(e.kind === 'u' && radars.length && blip(e))) continue;
    const c = cols[e.team] || cols[2];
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
  mctx.beginPath();
  [[0, 0], [VW, 0], [VW, VH], [0, VH]].forEach(([x, y], i) => { const p = screenToWorld(x, y); mctx[i ? 'lineTo' : 'moveTo'](p.x * sx, p.y * sy); });
  mctx.closePath(); mctx.stroke();
}

/* ============================================================ input */
function pick(sx, sy) {
  const g0 = screenToWorld(sx, sy);
  let best = null, bd = 1e9;
  const slop = IS_TOUCH ? 16 : 6;
  for (const e of S.world.ents) {
    if (e.dead || e.kind !== 'u' || !visibleEnt(e)) continue;
    const p = R3D.toScreen(e.x, e.y, (R3D.baseY(e) + unitTop(e)) / 2);
    const d = Math.hypot(p.x - sx, p.y - sy);
    if (d < e.r * 1.15 * S.cam.z + slop && d < bd) { bd = d; best = e; }
  }
  if (best) return best;
  const inside = (e, g) => g.x >= e.tx * TILE && g.x < (e.tx + e.w) * TILE && g.y >= e.ty * TILE && g.y < (e.ty + e.h) * TILE;
  for (const e of S.world.ents) {
    if (e.dead || e.kind !== 'b' || !visibleEnt(e)) continue;
    if (inside(e, g0) || inside(e, R3D.groundAt(sx, sy, (R3D.BH[e.type] || 20) * 0.6))) return e;
  }
  return null;
}
function onScreen(e, x0 = 0, y0 = 0, x1 = VW, y1 = VH) {
  const p = R3D.toScreen(e.x, e.y, R3D.baseY(e) + 4);
  return p.z < 1 && p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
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
  screenToWorld(0, 0);
  S.sel.clear();
  for (const e of S.world.ents) if (!e.dead && e.kind === 'u' && e.team === S.myTeam && e.type === type && onScreen(e)) S.sel.add(e.id);
  Snd.play('select');
}
function command(hit, x, y) {
  const units = selUnits(), ids = units.map(u => u.id);
  if (!ids.length) return;
  if (hit && hit.team !== S.myTeam) {
    const covert = units.filter(u => UNITS[u.type].infil), fighters = units.filter(u => !UNITS[u.type].infil);
    if (covert.length && hit.kind === 'b') {
      const ok = covert.filter(u => UNITS[u.type].infil === 'spy' || hit.type === 'refinery' || hit.type === 'hq');
      if (ok.length) { issue({ t: 'infiltrate', ids: ok.map(u => u.id), target: hit.id }); toast(ok.length + ' agent(s) heading for the enemy ' + BUILDINGS[hit.type].name, 'good'); }
      else toast('A Thief can only rob a Refinery or HQ', 'bad');
    }
    if (fighters.length) issue({ t: 'attack', ids: fighters.map(u => u.id), target: hit.id });
    marker(hit.x, hit.y, '#ff4030');
  }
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
  if (S.nukeMode) {
    S.nukeMode = false;
    if (btn === 2) return;
    issue({ t: 'nuke', x: w.x, y: w.y }); marker(w.x, w.y, '#ff3020');
    return;
  }
  if (S.placing) {
    if (btn === 2) { cancelPlacing(); return; }
    S.ghost = { x: w.x, y: w.y };
    tryPlace();
    return;
  }
  const hit = pick(sx, sy);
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
  const x0 = Math.min(S.box.x0, S.box.x1), x1 = Math.max(S.box.x0, S.box.x1), y0 = Math.min(S.box.y0, S.box.y1), y1 = Math.max(S.box.y0, S.box.y1);
  screenToWorld(0, 0);
  const found = [];
  for (const e of S.world.ents) if (!e.dead && e.kind === 'u' && e.team === S.myTeam && onScreen(e, x0, y0, x1, y1)) found.push(e);
  const combat = found.filter(e => UNITS[e.type].weapon);
  const pickList = combat.length ? combat : found;
  if (!shift) S.sel.clear();
  for (const e of pickList) S.sel.add(e.id);
  if (pickList.length) Snd.play('select');
}
// nearest legal spot within a few tiles of where the player tapped (forgiving placement on phones)
function snapPlace(type, tx, ty) {
  if (S.world.canPlace(S.myTeam, type, tx, ty)) return [tx, ty];
  for (let r = 1; r <= 3; r++) {
    let best = null, bd = 1e9;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !S.world.canPlace(S.myTeam, type, tx + dx, ty + dy)) continue;
      const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = [tx + dx, ty + dy]; }
    }
    if (best) return best;
  }
  return null;
}
function tryPlace() {
  const gp = ghostPos();
  if (!gp) return;
  const spot = snapPlace(S.placing, gp.tx, gp.ty);
  if (!spot) {
    toast(BUILDINGS[S.placing].water ? 'A Naval Yard must touch water — build it at the harbour next to your base' : "Can't build there — must be clear ground near your base", 'bad');
    Snd.play('error'); return;
  }
  gp.tx = spot[0]; gp.ty = spot[1];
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
  if (BUILDINGS[type].water) {
    toast('Place it touching the water at the harbour beside your base', 'good');
    const b = S.world.map.bases[S.myTeam], sgn = S.myTeam === 0 ? 1 : -1;
    // point the camera and the ghost at this base's harbour
    const hx = (b.x + 1.5 + sgn * 6.5) * TILE, hy = (b.y + 1.5 + sgn * 6.8) * TILE;
    centerOn(hx, hy); S.ghost = { x: hx - sgn * 2 * TILE, y: hy - sgn * 2 * TILE };
  }
}

function setupInput() {
  const ptrs = new Map();
  let drag = null, pinch = null;
  const rel = e => { const r = view.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  view.addEventListener('contextmenu', e => e.preventDefault());
  view.addEventListener('pointerdown', e => {
    Snd.unlock();
    S.fling = null; S.zoomTo = null;
    try { view.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    const p = rel(e);
    ptrs.set(e.pointerId, { x: p.x, y: p.y });
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: S.cam.z, cx: S.cam.x, cy: S.cam.y, g: screenToWorld(mx, my) };
      drag = null; S.box = null; return;
    }
    if (ptrs.size > 2) return;
    drag = { id: e.pointerId, mode: null, btn: e.button, type: e.pointerType, sx: p.x, sy: p.y, cx: S.cam.x, cy: S.cam.y, g0: screenToWorld(p.x, p.y), shift: e.shiftKey || e.ctrlKey || e.metaKey };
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
      const g = R3D.groundAt(mx, my, 0, { x: pinch.cx, y: pinch.cy, z: nz });
      S.cam.z = nz; S.cam.x = pinch.cx + pinch.g.x - g.x; S.cam.y = pinch.cy + pinch.g.y - g.y; clampCam();
      return;
    }
    if (!drag || drag.id !== e.pointerId) return;
    const dx = p.x - drag.sx, dy = p.y - drag.sy;
    if (!drag.mode && Math.hypot(dx, dy) > (drag.type === 'mouse' ? 6 : 12)) {
      if (drag.type === 'mouse') drag.mode = drag.btn === 0 ? (S.placing ? 'none' : 'box') : 'pan';
      else if (S.placing) { drag.mode = 'ghost'; }
      else drag.mode = S.boxMode ? 'box' : 'pan';
    }
    if (drag.mode === 'pan') {
      const g = R3D.groundAt(p.x, p.y, 0, { x: drag.cx, y: drag.cy, z: S.cam.z });
      S.cam.x = drag.cx + drag.g0.x - g.x; S.cam.y = drag.cy + drag.g0.y - g.y; clampCam();
      const now = performance.now();
      if (drag.lt) {
        const k = (now - drag.lt) / 1000;
        if (k > 0.004) { drag.vx = 0.6 * (drag.vx || 0) + 0.4 * (S.cam.x - drag.lcx) / k; drag.vy = 0.6 * (drag.vy || 0) + 0.4 * (S.cam.y - drag.lcy) / k; }
      }
      drag.lcx = S.cam.x; drag.lcy = S.cam.y; drag.lt = now;
    }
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
    if (d.mode === 'pan' && d.lt && performance.now() - d.lt < 90 && Math.hypot(d.vx || 0, d.vy || 0) > 80) S.fling = { vx: d.vx, vy: d.vy };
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
    const p = rel(e);
    const base = S.zoomTo ? S.zoomTo.z : S.cam.z;
    S.zoomTo = { z: clamp(base * (e.deltaY < 0 ? 1.15 : 1 / 1.15), ZMIN, ZMAX), x: p.x, y: p.y };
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
    if (!S.running || S.demo || (e.target && e.target.tagName === 'INPUT')) return;
    S.keys[e.key] = true;
    const k = e.key.toLowerCase();
    if (k === 'n') armNuke();
    if (k === 'r') repairSelected();
    if (k === 'escape') {
      if (S.nukeMode) S.nukeMode = false; else if (S.placing) cancelPlacing(); else if (S.amove) S.amove = false; else if (S.sel.size) S.sel.clear(); else togglePause();
    } else if (k === 'a' && !e.ctrlKey && !e.metaKey) { if (selUnits().length) S.amove = true; }
    else if (k === 's') { const ids = selUnits().map(u => u.id); if (ids.length) issue({ t: 'stop', ids }); }
    else if (k === 'h' || k === ' ') { e.preventDefault(); centerOnBase(); }
    else if (k === 'q' || (k === 'a' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); selectArmy(); }
    else if (k === 'delete' || k === 'backspace') sellSelected();
    else if (/^[1-9]$/.test(e.key)) {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); setGroup(e.key); }
      else recallGroup(e.key);
    }
  });
  window.addEventListener('keyup', e => { delete S.keys[e.key]; });
  window.addEventListener('blur', () => { S.keys = {}; });
}
/* ---- army groups: hold a button (or Ctrl+number) to save the selection, tap to select, double-tap to jump to it */
function groupUnits(k) { return (S.groups[k] || []).map(id => S.world.byId.get(id)).filter(e => e && !e.dead && e.team === S.myTeam); }
function setGroup(k) {
  const ids = selUnits().map(u => u.id);
  for (const g in S.groups) S.groups[g] = S.groups[g].filter(id => !ids.includes(id)); // a unit belongs to one group
  if (ids.length) { S.groups[k] = ids; toast('Group ' + k + ': ' + ids.length + ' unit' + (ids.length > 1 ? 's' : '') + ' assigned', 'good'); Snd.play('ready', 0.5); }
  else { delete S.groups[k]; toast('Group ' + k + ' cleared'); }
  updateGroupBar();
}
function recallGroup(k) {
  const us = groupUnits(k);
  if (!us.length) { toast(IS_TOUCH ? 'Hold ' + k + ' to save the selected units as group ' + k : 'Ctrl+' + k + ' saves the selected units as group ' + k); return; }
  const again = S.lastGroup === k && performance.now() - S.lastGroupT < 450;
  S.sel = new Set(us.map(u => u.id)); S.lastGroup = k; S.lastGroupT = performance.now();
  if (again) { let x = 0, y = 0; for (const u of us) { x += u.x; y += u.y; } centerOn(x / us.length, y / us.length); }
  Snd.play('select');
}
function updateGroupBar() {
  for (const b of document.querySelectorAll('#groupbar button')) {
    const n = groupUnits(b.dataset.g).length;
    b.querySelector('span').textContent = n || '';
    b.classList.toggle('has', n > 0);
    b.classList.toggle('on', n > 0 && groupUnits(b.dataset.g).every(u => S.sel.has(u.id)));
  }
}
function setupGroupBar() {
  for (const b of document.querySelectorAll('#groupbar button')) {
    let timer = null, held = false;
    b.addEventListener('pointerdown', e => { e.preventDefault(); Snd.unlock(); held = false; timer = setTimeout(() => { held = true; setGroup(b.dataset.g); }, 450); });
    const up = () => { if (timer) clearTimeout(timer); timer = null; if (!held) recallGroup(b.dataset.g); held = true; };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointerleave', () => { if (timer) clearTimeout(timer); timer = null; held = true; });
    b.addEventListener('contextmenu', e => e.preventDefault());
  }
}
function centerOnBase() {
  const hq = S.world.ents.find(e => e.team === S.myTeam && e.type === 'hq') || S.world.ents.find(e => e.team === S.myTeam);
  if (hq) centerOn(hq.x, hq.y);
}
function repairSelected() {
  let n = 0;
  for (const id of S.sel) { const e = S.world.byId.get(id); if (e && e.kind === 'b' && e.team === S.myTeam && (e.hp < e.maxHp || e.rep)) { issue({ t: 'repair', id }); n++; } }
  if (n) { Snd.play('click'); S.selKey = ''; } else toast('Select a damaged building to repair');
}
function sellSelected() {
  for (const id of S.sel) { const e = S.world.byId.get(id); if (e && e.kind === 'b' && e.team === S.myTeam && e.type !== 'hq') issue({ t: 'sell', id }); }
  S.sel.clear();
}
function updateCamera(dt) {
  if (S.zoomTo) {
    const nz = S.cam.z + (S.zoomTo.z - S.cam.z) * Math.min(1, dt * 12);
    zoomAt(S.zoomTo.x, S.zoomTo.y, Math.abs(nz - S.zoomTo.z) < 0.002 ? S.zoomTo.z : nz);
    if (S.cam.z === S.zoomTo.z) S.zoomTo = null;
  }
  if (S.fling) {
    S.cam.x += S.fling.vx * dt; S.cam.y += S.fling.vy * dt; clampCam();
    const k = Math.exp(-dt * 4.5); S.fling.vx *= k; S.fling.vy *= k;
    if (Math.hypot(S.fling.vx, S.fling.vy) < 15) S.fling = null;
  }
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
function iconFor(type, team) { return R3D.icon(type, team); }
function buildSidebar() {
  const grid = $('grid');
  grid.innerHTML = '';
  for (const tab of Object.keys(TABS)) for (const type of TABS[tab]) {
    if (!S.world.allowed(S.myTeam, type)) continue;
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
  // money counter glides to the real value and flashes on income / spending
  const real = Math.floor(T.credits);
  if (S.dispCr === undefined || Math.abs(real - S.dispCr) > 20000) S.dispCr = real;
  if (S.lastCr !== undefined && real !== S.lastCr) {
    const c = $('credits'); c.classList.remove('up', 'down'); c.classList.add(real > S.lastCr ? 'up' : 'down');
    clearTimeout(S.crT); S.crT = setTimeout(() => c.classList.remove('up', 'down'), 450);
  }
  S.lastCr = real;
  const low = T.powerUse > T.powerProd;
  $('powerTxt').textContent = `⚡ ${T.powerProd}/${T.powerUse}`;
  // power meter = spare capacity: full green with plenty, shrinks/yellows near the limit, red when overloaded
  { const spare = T.powerProd ? 1 - T.powerUse / T.powerProd : 0, bar = $('power').querySelector('.pbar i');
    bar.style.width = (low ? 100 : Math.max(4, Math.min(100, spare * 100))) + '%';
    $('power').classList.toggle('warn', !low && spare < 0.2); }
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
    b.style.setProperty('--p', (active ? (ready ? 100 : prog * 100) : 0) + '%');
    const badge = b.querySelector('.badge');
    badge.textContent = ready ? 'READY' : count > 1 ? count : count === 1 ? '1' : '';
    badge.style.display = (ready || count) ? '' : 'none';
  }
  const tabsReady = { base: !!(T.bprod && T.bprod.ready) };
  for (const tb of document.querySelectorAll('#tabs button')) tb.classList.toggle('alert', !!tabsReady[tb.dataset.tab]);
  updateSelInfo();
  $('bAmove').classList.toggle('on', S.amove);
  $('bAutoRep').classList.toggle('on', T.autoRep !== false);
  updateGroupBar();
  const nb = $('bNuke');
  nb.classList.toggle('hidden', !T.has.silo);
  if (T.has.silo) {
    const ready = T.silo >= 1;
    $('nukeLbl').textContent = ready ? (S.nukeMode ? 'Target!' : 'Launch') : Math.floor(T.silo * 100) + '%';
    nb.classList.toggle('ready', ready); nb.classList.toggle('on', !!S.nukeMode);
  }
  $('bBox').classList.toggle('on', S.boxMode);
}
function armNuke() {
  const T = myT();
  if (!T.has.silo) return;
  if (T.silo < 1) { toast('Missile charging: ' + Math.floor(T.silo * 100) + '%'); return; }
  S.nukeMode = !S.nukeMode; S.placing = null; S.amove = false;
  if (S.nukeMode) { toast(IS_TOUCH ? 'Tap where the missile should strike' : 'Click where the missile should strike', 'bad'); Snd.play('alert'); }
}
function updateSelInfo() {
  const w = S.world, items = [];
  for (const id of S.sel) { const e = w.byId.get(id); if (e && !e.dead) items.push(e); else S.sel.delete(id); }
  let key = items.length ? items.map(e => e.id + ':' + (e.rank || 0)).join(',') + '|' + items.reduce((s, e) => s + Math.ceil(e.hp / e.maxHp * 20), 0) : 'none';
  if (items.length === 1 && items[0].type === 'harvester') key += '|' + Math.round(items[0].cargo / 60);
  if (items.length === 1 && items[0].kind === 'b') key += '|' + (items[0].rep ? 'r' : '') + (items[0].hp < items[0].maxHp ? 'd' : '');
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
    if (e.team === S.myTeam && e.type === 'spy') extra = '<div class="dim">Hidden from enemy units unless very close. Tap an enemy building to infiltrate it: reveals enemy forces (Radar: longer, Power Plant: also cuts power).</div>';
    if (e.team === S.myTeam && e.type === 'thief') extra = '<div class="dim">Tap an enemy Ore Refinery (steals 50% of their credits) or HQ (30%).</div>';
    const sell = e.kind === 'b' && e.team === S.myTeam && e.type !== 'hq' ? `<button class="sm" id="bSell">Sell +$${Math.round(def.cost * 0.5 * e.hp / e.maxHp)}</button>` : '';
    const fix = e.kind === 'b' && e.team === S.myTeam && (e.hp < e.maxHp || e.rep) ? `<button class="sm${e.rep ? ' on' : ''}" id="bRepair">🔧 ${e.rep ? 'Repairing…' : 'Repair'}</button>` : '';
    const rk = e.rank ? ' <span style="color:#ffd34a">' + '★'.repeat(e.rank) + ' ' + window.IF.RANKS[e.rank] + '</span>' : '';
    el.innerHTML = `<div class="selrow"><span class="pic"></span><div class="sx"><div class="sname">${def.name}${rk}${e.team !== S.myTeam ? ' <span class="bad">(enemy)</span>' : ''}</div><div class="hpbar ${p < 30 ? 'low' : p < 60 ? 'mid' : ''}"><i style="width:${p}%"></i></div></div></div>${extra}<div class="btns">${fix}${sell}</div>`;
    try { el.querySelector('.pic').replaceWith(R3D.icon(e.type, e.team === 2 ? 1 : e.team)); } catch (err) { /* no icon */ }
    const sb = $('bSell'); if (sb) sb.onclick = () => { sellSelected(); };
    const rb = $('bRepair'); if (rb) rb.onclick = () => { repairSelected(); };
    return;
  }
  const counts = {};
  for (const e of items) counts[e.type] = (counts[e.type] || 0) + 1;
  el.innerHTML = `<div class="sname">${items.length} selected</div><div class="dim">${Object.entries(counts).map(([t, n]) => `${(UNITS[t] || BUILDINGS[t]).name} ×${n}`).join('<br>')}</div><div class="selmini"></div>`;
  const mini = el.querySelector('.selmini');
  for (const t of Object.keys(counts).slice(0, 8)) { try { mini.appendChild(R3D.icon(t, S.myTeam)); } catch (err) { /* no icon */ } }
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
        const seed = S.mapSeed, map = S.mapType;
        conn.send({ k: 'start', seed, map, animals: S.animals });
        startGame({ mode: 'host', seed, map, animals: S.animals, myTeam: 0 });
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
  if (m.k === 'start' && (!S.running || S.demo)) startGame({ mode: 'client', seed: m.seed, map: m.map, animals: m.animals, myTeam: 1 });
  else if (m.k === 's' && S.mode === 'client' && S.running) applySnap(m);
  else if (m.k === 'c' && S.mode === 'host' && S.running) { try { S.world.cmd(1, m.c); } catch (e) { /* ignore bad input */ } }
  else if (m.k === 'full') { $('netStatus').textContent = 'That game is already full.'; }
}
function onNetClose() {
  if (!S.running || S.over || S.demo) return;
  if (S.mode === 'host') {
    toast('Opponent disconnected — the AI takes over their side', 'bad');
    S.world.ais.push(new AI(S.world, 1, 'normal'));
    S.mode = 'offline';
  } else if (S.mode === 'client') {
    showOver('Connection lost', 'The host left the game.', null);
  }
}
function teamState(T) { return { c: Math.floor(T.credits), pp: T.powerProd, pu: T.powerUse, b: T.bprod, q: T.queues, s: T.silo, ar: T.autoRep }; }
function sendSnap() {
  const w = S.world, e = [];
  for (const x of w.ents) {
    if (x.dead) continue;
    if (x.kind === 'u') e.push([x.id, TYPE_IDX[x.type], x.team, Math.round(x.x), Math.round(x.y), Math.ceil(x.hp), Math.round(x.a * 100), Math.round(x.ta * 100), x.cargo | 0, x.rank | 0]);
    else e.push([x.id, TYPE_IDX[x.type], x.team, x.tx, x.ty, Math.ceil(x.hp), 0, Math.round(x.ta * 100), x.rep ? 1 : 0]);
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
    const [id, ti, team, x, y, hp, an, ta, ex, rk] = a;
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
        e = { id, kind: 'u', type, team, x, y, nx: x, ny: y, a: an / 100, ta: ta / 100, na: an / 100, nta: ta / 100, hp, maxHp: d.hp, r: d.r, cargo: ex, L: d.move || 'land' };
      }
      w.byId.set(id, e); w.ents.push(e);
    }
    e.hp = hp;
    if (e.kind === 'u') { e.nx = x; e.ny = y; e.na = an / 100; e.nta = ta / 100; e.cargo = ex; e.rank = rk | 0; }
    else { e.nta = ta / 100; e.rep = !!ex; }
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
  T.credits = m.tm.c; T.powerProd = m.tm.pp; T.powerUse = m.tm.pu; T.bprod = m.tm.b; T.queues = m.tm.q; T.silo = m.tm.s || 0; T.autoRep = m.tm.ar !== false;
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
  if (S.demo) return;
  toast(n.text, n.snd === 'alert' || n.snd === 'error' ? 'bad' : n.snd === 'ready' ? 'good' : '');
  if (n.snd) Snd.play(n.snd, 0.9);
}
function showScreen(id) {
  for (const s of document.querySelectorAll('.screen')) s.classList.add('hidden');
  if (id) $(id).classList.remove('hidden');
}
function applyAtmosphere() {
  const tod = S.tod === 'random' ? ['day', 'day', 'sunset', 'night'][(Math.random() * 4) | 0] : S.tod;
  R3D.setAtmosphere({ tod, weather: S.weatherOn });
}
function startDemo() {
  if (S.running && !S.demo) return;
  const maps = Object.keys(MAPS);
  S.tod0 = S.tod; S.tod = ['day', 'day', 'sunset', 'night'][(Math.random() * 4) | 0];
  try { startGame({ mode: 'demo', seed: (Math.random() * 2147483647) | 0, map: maps[(Math.random() * maps.length) | 0], myTeam: 0 }); } catch (e) { S.running = false; }
  S.tod = S.tod0;
}
function startGame(opts) {
  applyAtmosphere();
  S.demo = opts.mode === 'demo'; S.reveal = S.demo;
  document.body.classList.toggle('demo', S.demo);
  S.mode = opts.mode; S.myTeam = opts.myTeam; S.diff = opts.diff || S.diff;
  const save = opts.restore;
  const mdef = opts.mission ? missionById(opts.mission) : save && save.mission ? missionById(save.mission.id) : null;
  S.mission = null;
  if (mdef) R3D.setAtmosphere({ tod: mdef.tod, weather: mdef.weather && S.weatherOn });
  if (save) {
    S.diff = save.diff || S.diff;
    S.world = World.restore(save.world);
    if (mdef) S.mission = { def: mdef, st: save.mission.st };
  } else if (mdef) {
    S.world = new World(mdef.seed, mdef.map, { animals: mdef.animals && S.animals, noAutoWin: true, tech: [mdef.tech, null] });
    S.world.setupMission(mdef);
    S.world.ais = mdef.ai ? [new AI(S.world, 1, mdef.ai.level, mdef.ai)] : [];
    const st = { done: {}, fired: {}, wave: 0, start: {} };
    for (const t of mdef.track || []) st.start[t] = S.world.ents.filter(e => e.team === 1 && e.type === t).map(e => e.id);
    S.mission = { def: mdef, st };
  } else {
    S.world = new World(opts.seed, opts.map, { animals: opts.animals !== false });
    S.world.ais = [];
    if (S.mode !== 'client') S.world.setupStart(4000);
    if (S.mode === 'offline') S.world.ais.push(new AI(S.world, 1, S.diff));
    if (S.demo) {
      S.world.ais.push(new AI(S.world, 0, 'hard'), new AI(S.world, 1, 'hard'));
      for (let i = 0; i < 30 * 75; i++) { S.world.update(1 / 30); S.world.fxOut.length = 0; S.world.notes.length = 0; } // skip the slow opening
    }
    if (S.mode === 'offline' && S.diff !== 'hard') S.world.teams[0].credits += S.diff === 'easy' ? 1500 : 500; // head start vs easier AI
  }
  S.saveT = 20; S.recorded = false; S.dispCr = undefined; S.lastCr = undefined; S.crTxt = '';
  S.sel.clear(); S.groups = {}; S.netFx = []; S.netNotes = [];
  S.vis.fill(0); S.explored.fill(0);
  if (save && save.explored) { try { const bin = atob(save.explored); for (let i = 0; i < MAP_N && i < bin.length; i++) S.explored[i] = bin.charCodeAt(i); } catch (e) { /* ignore */ } }
  S.placing = null; S.amove = false; S.nukeMode = false; S.over = false; S.paused = false;
  S.firstSnap = false; S.acc = 0; S.selKey = ''; S.box = null;
  R3D.setWorld(S.world);
  $('placebar').classList.add('hidden');
  $('toast').innerHTML = '';
  if (!S.demo) showScreen(null);
  $('game').classList.remove('hidden');
  $('bPauseLbl').textContent = S.mode === 'offline' ? 'Paused' : 'Menu';
  resize();
  S.cam.z = clamp(Math.min(VW, VH) / (8 * TILE), 0.9, 1.7);
  const b = S.world.map.bases[S.myTeam];
  centerOn((b.x + 1.5) * TILE, (b.y + 1.5) * TILE);
  if (save && save.cam) { S.cam.z = clamp(save.cam.z, ZMIN, ZMAX); centerOn(save.cam.x, save.cam.y); }
  if (save && save.groups) S.groups = save.groups;
  buildSidebar();
  updateFog(); updateMini();
  S.running = true;
  S.last = S.simLast = performance.now();
  if (S.demo) { S.dirT = 0; S.cam.z = 1.2; return; }
  renderObjectives();
  if (save) { toast('Saved game restored', 'good'); return; }
  if (S.mission) { toast(S.mission.def.name + ' — check your objectives (top left)', 'good'); return; }
  toast(S.mode === 'offline' ? 'Build a Power Plant, then a Refinery to start earning.' : 'Online match started — you are ' + (S.myTeam === 0 ? 'Blue' : 'Red') + '. Good luck!', 'good');
}
/* ============================================================ saving & match history */
const SAVE_KEY = 'if-save-v1', HIST_KEY = 'if-history-v1';
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
function saveGame() {
  if (!S.running || S.mode !== 'offline' || S.over || !S.world || S.world.winner >= 0) return;
  let ex = ''; for (let i = 0; i < MAP_N; i++) ex += String.fromCharCode(S.explored[i]);
  lsSet(SAVE_KEY, JSON.stringify({ when: Date.now(), diff: S.diff, map: S.world.map.type, t: S.world.time, world: S.world.serialize(),
    explored: btoa(ex), cam: { x: S.cam.x, y: S.cam.y, z: S.cam.z }, groups: S.groups, mission: S.mission ? { id: S.mission.def.id, st: S.mission.st } : null }));
  refreshContinue();
}
function loadSave() { try { return JSON.parse(lsGet(SAVE_KEY)); } catch (e) { return null; } }
function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } refreshContinue(); }
const fmtTime = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
function refreshContinue() {
  const sv = loadSave(), b = $('bContinue');
  if (!b) return;
  b.classList.toggle('hidden', !sv);
  if (sv) b.textContent = sv.mission && missionById(sv.mission.id) ? '↻ Continue — Mission: ' + missionById(sv.mission.id).name + ' · ' + fmtTime(sv.t || 0)
    : '↻ Continue — ' + ((MAPS[sv.map] || {}).name || 'Skirmish') + ' · ' + fmtTime(sv.t || 0) + ' · ' + (sv.diff || '');
}
function recordMatch(result) {
  if (!S.world || S.recorded) return;
  S.recorded = true;
  let list = []; try { list = JSON.parse(lsGet(HIST_KEY)) || []; } catch (e) { list = []; }
  const st = S.world.teams[S.myTeam].stats;
  list.unshift({ when: Date.now(), map: S.world.map.type, diff: S.mission ? 'campaign: ' + S.mission.def.name : S.mode === 'offline' ? S.diff : 'online', mode: S.mode, result, dur: Math.round(S.world.time),
    built: st.built, killed: st.killed, lost: st.lost, harvested: st.harvested });
  lsSet(HIST_KEY, JSON.stringify(list.slice(0, 60)));
}
function showHistory() {
  let list = []; try { list = JSON.parse(lsGet(HIST_KEY)) || []; } catch (e) { list = []; }
  const w = list.filter(m => m.result === 'win').length, l = list.filter(m => m.result === 'loss').length, d = list.length - w - l;
  $('histTotals').innerHTML = list.length ? `<b class="good">${w} won</b> · <b class="bad">${l} lost</b>${d ? ' · ' + d + ' other' : ''} · ${list.length} game${list.length === 1 ? "" : "s"}` : 'No finished games yet.';
  const label = { win: '<b class="good">Victory</b>', loss: '<b class="bad">Defeat</b>', draw: 'Draw', left: 'Left' };
  $('histList').innerHTML = list.map(m => `<div class="hrow"><div>${label[m.result] || m.result}<span class="dim"> · ${(MAPS[m.map] || {}).name || m.map} · ${m.diff}</span></div>
    <div class="dim">${new Date(m.when).toLocaleString()} · ${fmtTime(m.dur)} · built ${m.built} · destroyed ${m.killed} · lost ${m.lost} · $${m.harvested}</div></div>`).join('');
  showScreen('history');
}
/* ============================================================ campaign */
const CAMP_KEY = 'if-campaign-v1';
const MISSIONS = () => (window.CAMPAIGN && window.CAMPAIGN.MISSIONS) || [];
function missionById(id) { return MISSIONS().find(m => m.id === id) || null; }
function campProgress() { try { return JSON.parse(lsGet(CAMP_KEY)) || { done: {} }; } catch (e) { return { done: {} }; } }
function missionUnlocked(i) { return i === 0 || !!campProgress().done[MISSIONS()[i - 1].id]; }
const MAP_ICON = { temperate: '🌲', tropical: '🏝️', desert: '🏜️', snow: '❄️', autumn: '🍂' }, TOD_ICON = { day: '☀️', sunset: '🌅', night: '🌙' };
function showCampaign() {
  const P = campProgress(), list = MISSIONS();
  const n = list.filter(m => P.done[m.id] !== undefined).length;
  $('campProg').textContent = n + ' of ' + list.length + ' missions complete';
  $('campList').innerHTML = list.map((m, i) => {
    const open = missionUnlocked(i), done = P.done[m.id] !== undefined;
    return `<button class="mrow${open ? '' : ' locked'}${done ? ' done' : ''}" data-i="${i}" ${open ? '' : 'disabled'}>
      <span class="mnum">${done ? '✓' : open ? i + 1 : '🔒'}</span>
      <span class="minfo"><b>${m.name}</b><span class="dim">${MAP_ICON[(MAPS[m.map] || {}).theme] || ''} ${(MAPS[m.map] || {}).name} · ${TOD_ICON[m.tod] || ''} ${m.tod}${done ? ' · best ' + fmtTime(P.done[m.id]) : ''}</span></span></button>`;
  }).join('');
  for (const b of document.querySelectorAll('#campList .mrow')) b.onclick = () => showBrief(MISSIONS()[+b.dataset.i]);
  showScreen('campaign');
}
function showBrief(m) {
  const i = MISSIONS().indexOf(m);
  $('briefTitle').textContent = 'Mission ' + (i + 1) + ': ' + m.name;
  $('briefMeta').textContent = (MAPS[m.map] || {}).name + ' · ' + m.tod + (m.weather ? ' · weather' : '');
  $('briefText').textContent = m.brief;
  $('briefObj').innerHTML = m.objectives.map(o => '<li>' + o.text + '</li>').join('') + (m.fail || []).map(f => '<li class="bad">Fail if: ' + f.text + '</li>').join('');
  $('briefTips').innerHTML = (m.tips || []).map(t => '<li>' + t + '</li>').join('');
  $('bBriefStart').onclick = () => { Snd.unlock(); startGame({ mode: 'offline', myTeam: 0, mission: m.id }); };
  showScreen('brief');
}
function missionCtx() {
  const w = S.world, st = S.mission.st;
  const live = f => w.ents.filter(e => !e.dead && f(e));
  return {
    t: w.time,
    have: (type, team = 0) => live(e => e.team === team && e.type === type).length,
    enemyBuildings: () => live(e => e.team === 1 && e.kind === 'b').length,
    myUnits: () => live(e => e.team === 0 && e.kind === 'u').length,
    stolen: () => w.teams[0].stats.stolen || 0,
    destroyedStart: type => (st.start[type] || []).every(id => { const e = w.byId.get(id); return !e || e.dead; }),
    keepRich: amt => { w.teams[1].credits = Math.max(w.teams[1].credits, amt); },
    harvested: () => w.teams[0].stats.harvested || 0,
    hunted: () => w.teams[0].stats.hunted || 0,
    spawnAnimals: () => w.spawnAnimals(),
    // point [dx, dy] tiles from a side's HQ (mirrored for the enemy) -> world pixels on passable ground
    at: (side, dx, dy) => {
      const b = w.map.bases[side], sg = side === 0 ? 1 : -1, tx = Math.round(b.x + 1.5 + sg * dx), ty = Math.round(b.y + 1.5 + sg * dy);
      const p = w.nearestPassable(tx, ty, 12, tx, ty);
      return p >= 0 ? { x: (p % MAP_W + 0.5) * TILE, y: (((p / MAP_W) | 0) + 0.5) * TILE } : { x: tx * TILE, y: ty * TILE };
    },
    // escort: spawn a convoy beside the player's base and send it to a destination
    convoy: (type, n, dest) => {
      const b = w.map.bases[0], ids = [];
      for (let i = 0; i < n; i++) { const p = w.nearestPassable(b.x + 5 + i * 2, b.y + 5, 8, b.x + 5, b.y + 5); if (p >= 0) ids.push(w.addUnit(type, 0, (p % MAP_W + 0.5) * TILE, (((p / MAP_W) | 0) + 0.5) * TILE).id); }
      st.start.convoy = ids; st.dest = dest; st.arrived = {};
      w.cmd(0, { t: 'move', ids, x: dest.x, y: dest.y });
      for (const id of ids) { const u = w.byId.get(id); if (u) u.hs = 'manual'; }
    },
    arrived: () => {
      for (const id of st.start.convoy || []) { const u = w.byId.get(id); if (u && !u.dead && st.dest && Math.hypot(u.x - st.dest.x, u.y - st.dest.y) < 3.5 * TILE) st.arrived[id] = 1; }
      return Object.keys(st.arrived || {}).length;
    },
    convoyLost: () => (st.start.convoy || []).filter(id => { const u = w.byId.get(id); return (!u || u.dead) && !(st.arrived || {})[id]; }).length,
    ping: p => { if (p) marker(p.x, p.y, '#ffd34a'); },
    ambush: (list, p) => {
      let k = 0;
      for (const [type, n] of list) for (let i = 0; i < n; i++, k++) {
        const tx = Math.floor(p.x / TILE) + (k % 3) - 1, ty = Math.floor(p.y / TILE) + ((k / 3) | 0) - 1, q = w.nearestPassable(tx, ty, 6, tx, ty);
        if (q >= 0) w.addUnit(type, 1, (q % MAP_W + 0.5) * TILE, (((q / MAP_W) | 0) + 0.5) * TILE);
      }
    },
    // a single tough named enemy unit to hunt down
    hero: (type, dx, dy, hpMul) => {
      const p = missionCtx().at(1, dx, dy), u = w.addUnit(type, 1, p.x, p.y);
      u.maxHp *= hpMul; u.hp = u.maxHp; u.rank = 3; u.xp = 9;
      st.start.hero = [u.id];
    },
    enemyNuke: () => {
      const hq = w.ents.find(e => !e.dead && e.team === 0 && e.type === 'hq') || w.ents.find(e => !e.dead && e.team === 0 && e.kind === 'b');
      if (!hq) return;
      w.teams[1].silo = 1; w.cmd(1, { t: 'nuke', x: hq.x, y: hq.y });
    },
    reinforce: (list, msg) => {
      const b = w.map.bases[0];
      for (const [type, n] of list) for (let i = 0; i < n; i++) {
        const tx = b.x + 1 + (i % 4), ty = b.y + 6 + ((i / 4) | 0), p = w.nearestPassable(tx, ty, 10, tx, ty);
        if (p >= 0) w.addUnit(type, 0, (p % MAP_W + 0.5) * TILE, (((p / MAP_W) | 0) + 0.5) * TILE);
      }
      toast(msg, 'good'); Snd.play('unit');
    },
    wave: list => {
      const b = w.map.bases[0], hq = w.ents.find(e => !e.dead && e.team === 0 && e.type === 'hq');
      const spots = [[b.x + 30, b.y + 4], [b.x + 4, b.y + 30], [b.x + 24, b.y + 24]], ids = [];
      const [sx, sy] = spots[(Math.random() * spots.length) | 0];
      for (const [type, n] of list) for (let i = 0; i < n; i++) {
        const L = UNITS[type].move || 'land', tx = sx + (i % 5), ty = sy + ((i / 5) | 0), p = w.nearestPassable(tx, ty, 12, tx, ty, L);
        if (p >= 0) ids.push(w.addUnit(type, 1, (p % MAP_W + 0.5) * TILE, (((p / MAP_W) | 0) + 0.5) * TILE).id);
      }
      const tgt = hq || w.ents.find(e => !e.dead && e.team === 0);
      if (tgt && ids.length) w.cmd(1, { t: 'amove', ids, x: tgt.x, y: tgt.y });
    },
  };
}
function missionTick() {
  const M = S.mission;
  if (!M || S.over || S.paused) return;
  const c = missionCtx(), d = M.def, st = M.st;
  (d.events || []).forEach((ev, i) => {
    if (ev.at !== undefined && !st.fired[i] && c.t >= ev.at) { st.fired[i] = 1; ev.run(c); }
    if (ev.every && c.t >= (st.fired[i] || 0)) { st.fired[i] = c.t + ev.every; ev.run(c); }
  });
  if (d.waves) {
    const W = d.waves;
    while (st.wave < W.count && c.t >= W.start + st.wave * W.every) {
      st.wave++; c.wave(W.make(st.wave).filter(x => x[1] > 0));
      toast('Enemy wave ' + st.wave + ' of ' + W.count + ' incoming!', 'bad'); Snd.play('alert');
    }
  }
  d.objectives.forEach((o, i) => { if (!st.done[i] && o.done(c)) { st.done[i] = 1; toast('✓ Objective complete: ' + o.text, 'good'); Snd.play('ready'); } });
  renderObjectives(c);
  if (d.objectives.every((o, i) => st.done[i])) { missionOver(true); return; }
  for (const f of d.fail || []) if (f.when(c)) { missionOver(false, f.text); return; }
}
function renderObjectives(c) {
  const box = $('objpanel');
  if (!S.mission || S.demo) { box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  const d = S.mission.def, st = S.mission.st;
  c = c || missionCtx();
  const n = d.objectives.filter((o, i) => st.done[i]).length;
  $('objHead').textContent = '🎯 ' + d.name + ' · ' + n + '/' + d.objectives.length;
  $('objList').innerHTML = d.objectives.map((o, i) => {
    let extra = '';
    if (o.timer && !st.done[i]) extra = ' — ' + fmtTime(Math.max(0, o.timer - c.t)) + ' left';
    if (o.progress && !st.done[i]) extra = ' — ' + o.progress(c);
    return `<li class="${st.done[i] ? 'ok' : ''}">${st.done[i] ? '✓' : '○'} ${o.text}${extra}</li>`;
  }).join('') + (d.waves ? `<li class="dim">Waves: ${st.wave} / ${d.waves.count}</li>` : '');
}
function missionOver(win, reason) {
  const d = S.mission.def, t = S.world.time;
  if (win) {
    const P = campProgress();
    P.done[d.id] = P.done[d.id] === undefined ? t : Math.min(P.done[d.id], t);
    lsSet(CAMP_KEY, JSON.stringify(P));
  }
  S.world.winner = win ? 0 : 1;
  showOver(win ? 'Mission complete!' : 'Mission failed', win ? d.name + ' — completed in ' + fmtTime(t) : reason, win);
}
function stopGame() {
  saveGame();
  if (S.mode !== 'offline' && S.mode !== 'demo' && S.running && !S.over) recordMatch('left');
  S.running = false;
  Net.close();
  $('game').classList.add('hidden');
  showScreen('menu');
  refreshNetUI();
  setTimeout(startDemo, 50);
}
function showOver(title, sub, win) {
  S.over = true;
  recordMatch(win === true ? 'win' : win === false ? 'loss' : S.world.winner === 2 ? 'draw' : 'left');
  if (S.mode === 'offline') clearSave();
  updateFog();
  const st = S.world.teams[S.myTeam].stats;
  $('overTitle').textContent = title;
  $('overTitle').className = win === true ? 'good' : win === false ? 'bad' : '';
  $('overSub').textContent = sub;
  const old = document.querySelector('#over .burst'); if (old) old.remove();
  if (win === true) {
    const bu = document.createElement('div'); bu.className = 'burst';
    const cols = ['#f2b233', '#3fd36b', '#3d8bff', '#ffffff', '#ff8a4a'];
    for (let i = 0; i < 46; i++) {
      const p = document.createElement('i'), a = Math.random() * Math.PI * 2, r = 90 + Math.random() * 190;
      p.style.setProperty('--dx', Math.cos(a) * r + 'px'); p.style.setProperty('--dy', Math.sin(a) * r * 0.7 + 60 + 'px');
      p.style.background = cols[i % cols.length]; p.style.animationDelay = Math.random() * 0.25 + 's';
      bu.appendChild(p);
    }
    document.querySelector('#over .card').appendChild(bu);
  }
  setTimeout(() => {
    for (const b of document.querySelectorAll('#overStats b')) {
      const pre = b.textContent.startsWith('$') ? '$' : '', end = +b.textContent.replace('$', '') || 0, t0 = performance.now();
      const step = now => { const k = Math.min(1, (now - t0) / 900); b.textContent = pre + Math.round(end * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
      b.textContent = pre + '0'; requestAnimationFrame(step);
    }
  }, 0);
  $('overStats').innerHTML = `<div><b>${st.built}</b><span>built</span></div><div><b>${st.killed}</b><span>destroyed</span></div><div><b>${st.lost}</b><span>lost</span></div><div><b>$${st.harvested}</b><span>harvested</span></div>`;
  $('bAgain').classList.toggle('hidden', S.mode !== 'offline' || !!S.mission);
  const mi = S.mission ? MISSIONS().indexOf(S.mission.def) : -1, next = mi >= 0 && win === true ? MISSIONS()[mi + 1] : null;
  $('bNextMission').classList.toggle('hidden', !next);
  if (next) $('bNextMission').onclick = () => showBrief(next);
  $('bRetry').classList.toggle('hidden', !S.mission);
  if (S.mission) { const id = S.mission.def.id; $('bRetry').onclick = () => startGame({ mode: 'offline', myTeam: 0, mission: id }); }
  $('bCampaignBack').classList.toggle('hidden', !S.mission);
  showScreen('over');
  Snd.play(win ? 'ready' : 'alert');
}
function togglePause() {
  if (!S.running || S.over || S.demo) return;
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
  const dt = Math.max(0, Math.min(0.1, (ts - S.last) / 1000)); // frames that started before a reset must not run time backwards
  S.last = ts;
  const w = S.world;
  if (S.mode === 'client') interpClient(dt);
  if (!S.paused) S.now += dt;
  updateCamera(dt);
  S.visT -= dt;
  if (S.visT <= 0) { S.visT = 0.2; updateFog(); }
  if (S.mouse && S.mouseIn && !IS_TOUCH) {
    const h = pick(S.mouse.x, S.mouse.y);
    S.hoverId = h ? h.id : 0;
    view.style.cursor = S.placing ? 'copy' : S.amove || S.nukeMode ? 'crosshair' : h && h.team !== S.myTeam && selUnits().length ? 'crosshair' : h && h.team === S.myTeam ? 'pointer' : 'default';
  }
  render(dt);
  S.miniT -= dt;
  if (S.miniT <= 0) { S.miniT = 0.25; updateMini(); }
  drawMini();
  { const wx = R3D.weather(); Snd.ambient(wx.kind, S.paused || S.demo ? 0 : wx.I); }
  S.ambT = (S.ambT === undefined ? 8 : S.ambT) - dt;
  if (S.ambT <= 0) {
    S.ambT = 9 + Math.random() * 10;
    const near = w.ents.filter(e => !e.dead && e.team === 2 && visibleEnt(e) && volAt(e.x, e.y) > 0.25);
    if (near.length) { const e = near[(Math.random() * near.length) | 0]; Snd.play('an_' + e.type + '_call', volAt(e.x, e.y) * 0.8); }
  }
  S.missT = (S.missT || 0) - dt;
  if (S.missT <= 0 && S.mission) { S.missT = 0.5; missionTick(); }
  if (S.dispCr !== undefined && !S.demo) {
    const real = Math.floor(myT().credits);
    S.dispCr += (real - S.dispCr) * Math.min(1, dt * 8);
    if (Math.abs(real - S.dispCr) < 1) S.dispCr = real;
    const txt = '$' + Math.round(S.dispCr);
    if (txt !== S.crTxt) { S.crTxt = txt; $('credits').textContent = txt; }
  }
  S.saveT -= dt;
  if (S.saveT <= 0) { S.saveT = 20; saveGame(); }
  S.uiT -= dt;
  if (S.uiT <= 0) { S.uiT = 0.15; updateSidebar(); }
  if (S.demo) {
    S.dirT -= dt;
    if (S.dirT <= 0) {
      S.dirT = 7 + Math.random() * 5;
      const fight = w.ents.filter(e => !e.dead && e.kind === 'u' && e.target && e.team !== 2);
      const any = fight.length ? fight : w.ents.filter(e => !e.dead && e.kind === 'b');
      const t = any[(Math.random() * any.length) | 0];
      if (t) S.dirTo = { x: t.x, y: t.y, z: 1.05 + Math.random() * 0.5 };
    }
    if (S.dirTo) { const k = Math.min(1, dt * 0.35); S.cam.x += (S.dirTo.x - S.cam.x) * k; S.cam.y += (S.dirTo.y - S.cam.y) * k; S.cam.z += (S.dirTo.z - S.cam.z) * k * 0.5; clampCam(); }
    if (w.winner >= 0 && !S.demoEnd) { S.demoEnd = true; setTimeout(() => { S.demoEnd = false; if (S.demo) startDemo(); }, 4000); }
  } else if (w.winner >= 0 && !S.over) {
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
/* map picker: small previews of each map type for the current random layout */
const PREV_COL = {
  temperate: { g: [70, 110, 48], s: [176, 156, 110], r: [110, 104, 96], w: [34, 92, 130] },
  tropical: { g: [62, 128, 50], s: [228, 214, 168], r: [118, 112, 98], w: [24, 150, 168] },
  desert: { g: [200, 160, 105], s: [228, 200, 145], r: [150, 92, 62], w: [40, 130, 136] },
  snow: { g: [226, 232, 240], s: [140, 140, 140], r: [100, 108, 120], w: [40, 72, 96] },
  autumn: { g: [126, 112, 52], s: [176, 154, 108], r: [110, 102, 94], w: [42, 84, 110] },
};
function drawPreview(cv, map) {
  const g = cv.getContext('2d'), img = g.createImageData(MAP_W, MAP_H), P = PREV_COL[map.theme] || PREV_COL.temperate;
  for (let i = 0; i < MAP_N; i++) {
    const t = map.terrain[i];
    let c = t === WATER ? P.w : t === ROCK ? P.r : t === SAND ? P.s : P.g;
    if (map.ore[i]) c = [222, 176, 46];
    const k = 0.92 + (map.deco[i] / 255) * 0.16;
    img.data[i * 4] = c[0] * k; img.data[i * 4 + 1] = c[1] * k; img.data[i * 4 + 2] = c[2] * k; img.data[i * 4 + 3] = 255;
  }
  for (const [b, col] of [[map.bases[0], [70, 140, 255]], [map.bases[1], [255, 80, 60]]])
    for (let y = b.y; y < b.y + 3; y++) for (let x = b.x; x < b.x + 3; x++) { const i = (y * MAP_W + x) * 4; img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; }
  g.putImageData(img, 0, 0);
}
function refreshPreviews() {
  for (const b of document.querySelectorAll('#maps button')) {
    try { drawPreview(b.querySelector('canvas'), genMap(S.mapSeed, b.dataset.m)); } catch (e) { /* ignore */ }
  }
  $('mapDesc').textContent = MAPS[S.mapType].desc;
}
function newSeed() { S.mapSeed = (Math.random() * 2147483647) | 0; refreshPreviews(); }
function setupMapPicker() {
  try { const m = localStorage.getItem('if-map'); if (m && MAPS[m]) S.mapType = m; } catch (e) { /* ignore */ }
  const box = $('maps');
  for (const k of Object.keys(MAPS)) {
    const b = document.createElement('button');
    b.dataset.m = k; b.title = MAPS[k].name;
    const cv = document.createElement('canvas'); cv.width = MAP_W; cv.height = MAP_H;
    b.appendChild(cv);
    const sp = document.createElement('span'); sp.textContent = MAPS[k].name; b.appendChild(sp);
    b.classList.toggle('on', k === S.mapType);
    b.onclick = () => {
      S.mapType = k;
      for (const x of box.children) x.classList.toggle('on', x === b);
      $('mapDesc').textContent = MAPS[k].desc;
      try { localStorage.setItem('if-map', k); } catch (e) { /* ignore */ }
    };
    box.appendChild(b);
  }
  $('bShuffle').onclick = () => newSeed();
  refreshPreviews();
}

function setupMenus() {
  for (const b of document.querySelectorAll('#diff button')) b.addEventListener('click', () => {
    S.diff = b.dataset.d;
    for (const x of document.querySelectorAll('#diff button')) x.classList.toggle('on', x === b);
    try { localStorage.setItem('if-diff', S.diff); } catch (e) { /* ignore */ }
  });
  try { const d = localStorage.getItem('if-diff'); if (d) { const b = document.querySelector(`#diff button[data-d="${d}"]`); if (b) b.click(); } } catch (e) { /* ignore */ }
  $('bPlay').onclick = () => { Snd.unlock(); startGame({ mode: 'offline', seed: S.mapSeed, map: S.mapType, animals: S.animals, myTeam: 0 }); newSeed(); };
  const seg = (id, key, apply) => {
    for (const b of document.querySelectorAll('#' + id + ' button')) b.addEventListener('click', () => {
      for (const x of document.querySelectorAll('#' + id + ' button')) x.classList.toggle('on', x === b);
      apply(b.dataset.v); try { localStorage.setItem(key, b.dataset.v); } catch (e) { /* ignore */ }
    });
    let v = null; try { v = localStorage.getItem(key); } catch (e) { /* ignore */ }
    if (v) { const b = document.querySelector('#' + id + ' button[data-v="' + v + '"]'); if (b) b.click(); }
  };
  seg('todSel', 'if-tod', v => { S.tod = v; });
  seg('wxSel', 'if-wx', v => { S.weatherOn = v === 'on'; });
  for (const b of document.querySelectorAll('#wild button')) b.addEventListener('click', () => {
    S.animals = b.dataset.w === 'on';
    for (const x of document.querySelectorAll('#wild button')) x.classList.toggle('on', x === b);
    try { localStorage.setItem('if-wild', b.dataset.w); } catch (e) { /* ignore */ }
  });
  { let v = null; try { v = localStorage.getItem('if-wild'); } catch (e) { /* ignore */ }
    if (v) { S.animals = v === 'on'; for (const x of document.querySelectorAll('#wild button')) x.classList.toggle('on', x.dataset.w === v); } }
  setupMapPicker();
  for (const b of document.querySelectorAll('#gfx button')) b.addEventListener('click', () => {
    for (const x of document.querySelectorAll('#gfx button')) x.classList.toggle('on', x === b);
    R3D.setQuality(b.dataset.q);
    try { localStorage.setItem('if-gfx', b.dataset.q); } catch (e) { /* ignore */ }
  });
  { const q = (() => { try { return localStorage.getItem('if-gfx'); } catch (e) { return null; } })();
    if (q) for (const x of document.querySelectorAll('#gfx button')) x.classList.toggle('on', x.dataset.q === q); }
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
  $('bHistory').onclick = () => showHistory();
  $('bCampaign').onclick = () => { Snd.unlock(); showCampaign(); };
  $('bCampBack').onclick = () => showScreen('menu');
  $('bBriefBack').onclick = () => showCampaign();
  $('bCampaignBack').onclick = () => { stopGame(); showCampaign(); };
  $('objHead').onclick = () => $('objpanel').classList.toggle('closed');
  $('bHistBack').onclick = () => showScreen('menu');
  $('bHistClear').onclick = () => { if (confirm('Clear all match history?')) { try { localStorage.removeItem(HIST_KEY); } catch (e) { /* ignore */ } showHistory(); } };
  $('bContinue').onclick = () => {
    Snd.unlock();
    const sv = loadSave();
    if (!sv) { refreshContinue(); return; }
    try { startGame({ mode: 'offline', myTeam: 0, restore: sv }); }
    catch (e) { toast('That save could not be loaded', 'bad'); clearSave(); stopGame(); }
  };
  refreshContinue();
  setTimeout(startDemo, 300); // live AI battle behind the menu
  $('bHelpBack').onclick = () => showScreen('menu');
  $('bResume').onclick = () => togglePause();
  $('bSurrender').onclick = () => { showScreen(null); S.paused = false; issue({ t: 'surrender' }); if (S.mode === 'offline') S.world.winner = 1; };
  $('bQuit').onclick = () => stopGame();
  $('bAgain').onclick = () => { startGame({ mode: 'offline', seed: S.mapSeed, map: S.mapType, animals: S.animals, myTeam: 0 }); newSeed(); };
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
  $('bDesel').onclick = () => { S.sel.clear(); S.amove = false; S.nukeMode = false; };
  $('bNuke').onclick = () => { Snd.unlock(); armNuke(); };
  setupGroupBar();
  $('bAutoRep').onclick = () => {
    const on = myT().autoRep === false;
    issue({ t: 'autorep', on });
    if (S.mode === 'client') myT().autoRep = on;
    toast(on ? 'Auto-repair ON — damaged buildings repair themselves (costs credits)' : 'Auto-repair OFF', on ? 'good' : '');
    Snd.play('click');
  };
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
  try {
    const q = (() => { try { return localStorage.getItem('if-gfx'); } catch (e) { return null; } })();
    if (q) R3D.setQuality(q);
    R3D.init($('view3d'), { S, visibleEnt, ghost: ghostInfo, onModels: () => { if (S.running) buildSidebar(); }, onThunder: () => { if (S.running) Snd.play('thunder', 0.8); } });
  }
  catch (err) {
    $('bPlay').disabled = $('bHost').disabled = $('bJoin').disabled = true;
    $('netStatus').dataset.keep = '1';
    $('netStatus').textContent = 'This device or browser cannot show 3D graphics (WebGL is off or unsupported). Try updating Chrome or enabling hardware acceleration.';
    return;
  }
  miniCv = document.createElement('canvas'); miniCv.width = MAP_W; miniCv.height = MAP_H;
  miniCtx = miniCv.getContext('2d'); miniImg = miniCtx.createImageData(MAP_W, MAP_H);
  setupInput(); setupMenus();
  window.addEventListener('resize', resize);
  if (window.ResizeObserver) new ResizeObserver(resize).observe(view.parentElement);
  document.addEventListener('visibilitychange', () => { S.last = performance.now(); if (document.hidden) saveGame(); });
  window.addEventListener('pagehide', () => saveGame());
  requestAnimationFrame(frame);
  setInterval(simTick, 1000 / 30);
  if (/[?&]debug\b/.test(location.search)) window.__IF = { S, AI, startGame, centerOn, Snd };
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  // let the online module load (deferred script) then refresh the buttons
  window.addEventListener('load', refreshNetUI);
}
init();
})();
