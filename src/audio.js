// Sound with the Web Audio API. Effects are recorded clips (assets/sfx, made by tools/sfx.py from free recordings, see
// assets/CREDITS.md) with the old generated sounds as the fallback; music is recorded tracks by Kevin MacLeod (assets/music,
// CC BY 4.0) that cross-fade between calm and battle, with the old generated music as the fallback. Starts on the first tap.
import { file, fileJson } from './util.js';
const MUSIC = { menu: ['menu'], calm: ['calm_0', 'calm_1', 'calm_2'], war: ['war_0', 'war_1', 'war_2'] };
// How much every track is turned up or down (measured: the peaceful ones were up to 8 dB louder than the battle ones).
const TRACK = { menu: 2.2, calm_0: .6, calm_1: .27, calm_2: .42, war_0: 1.05, war_1: 1.3, war_2: 1.15 };
const LAYER = { cannon: 1, boom: 1, collapse: 1 }; // recorded clip + the generated low rumble underneath
const SFX_RATE = { arrow: [.9, 1.15], clang: [.92, 1.1], thud: [.9, 1.1], chop: [.9, 1.12], knock: [.9, 1.12], stone: [.9, 1.1], step: [.9, 1.12], hoof: [.92, 1.1], stomp: [.9, 1.08], pulse: [.95, 1.06], surge: [.92, 1.08], servo: [.94, 1.1], drop: [.97, 1.03], charge: [1, 1], strike: [.98, 1.02], stasis: [1, 1], rifle: [.94, 1.07], fall: [.88, 1.08], thunk: [.88, 1.15], swing: [.93, 1.08], victory: [1, 1], defeat: [1, 1], bells: [1, 1], toll: [1, 1] };
// How loud each sound should be (dB; the rest: -19), and the least time between two of the same name (s; the rest: .15).
const LOUD = { clang: -18, crash: -15, bite: -19, growl: -17, wing: -21, thud: -18, fall: -17, thunk: -20, arrow: -21, chop: -20, knock: -20, stone: -20, click: -26, gold: -22, heavy: -17, parry: -14, kick: -15, dodge: -20, cast: -17, step: -20,
  horn: -15, fanfare: -14, victory: -13, defeat: -14, toll: -15, bells: -17, ready: -20, deny: -22, thunder: -13, cannon: -13, boom: -13, collapse: -14, breath: -15, whoosh: -16, zap: -17, pulse: -14, surge: -14, rifle: -20, drop: -17, touchdown: -14, charge: -19, strike: -12, missile: -17, stasis: -17, jet: -20, beam: -27, chirp: -25, radio: -24, stomp: -19, servo: -21, splash: -18, animal: -24, voice: -14 };
const DUCK = { horn: 1.2, fanfare: 1.3, victory: 4.2, defeat: 3.4, toll: 2, bells: 5, thunder: 1.5 }; // the music steps back for these (s)
const GAP = { thunder: 3, crash: .25, bite: .1, growl: .8, wing: .5, zap: .06, pulse: .06, surge: .07, rifle: .07, drop: .8, touchdown: .3, jet: .12, beam: .3, chirp: .4, radio: .5, stomp: .11, servo: .4, clang: .05, thud: .05, arrow: .07, knock: .09, chop: .09, click: .02, swing: .06, heavy: .1, step: .09, hoof: .07, fall: .12, thunk: .06, horn: 1.5, fanfare: 1.5, ready: .4, deny: .12 };
/** Evens out a clip once, when it is loaded: buf.g brings its loudest fifth of a second to the loudness its name should have
 *  (rumble below 200 Hz left out: a phone cannot play it, and the ear hardly counts it). */
function even(buf, name) {
  const d = buf.getChannelData(0), B = buf.sampleRate / 20 | 0, a = 1 / (1 + 1257 / buf.sampleRate), E = [0, 0, 0, 0]; let y = 0, was = 0, e = 0, pk = 1e-6, best = 1e-9;
  for (let i = 0; i < d.length; i++) {
    const x = d[i]; y = a * (y + x - was); was = x; e += y * y; if (x > pk) pk = x; else if (-x > pk) pk = -x;
    if (i % B === B - 1 || i === d.length - 1) { E.shift(); E.push(e); e = 0; best = Math.max(best, E[0] + E[1] + E[2] + E[3]); }
  }
  buf.g = Math.min(1.4 / pk, Math.max(.2, Math.min(3.5, 10 ** ((LOUD[name] ?? -19) / 20) / Math.sqrt(best / (B * 4))))); return buf;
}
export class Sound {
  constructor() {
    this.ctx = null; this.last = {}; this.lastV = {}; this.lastI = {};
    try { this.on = localStorage.getItem('bf.sound') !== 'off'; } catch { this.on = true; }
  }
  /** Starts the sound. Called on every touch, click and key: a phone only allows sound once the finger LIFTS, so whatever was refused before is tried again. */
  init() {
    if (this.ctx) {
      if (this.asleep) this.wake(); else if (this.ctx.state !== 'running') this.ctx.resume(); // ('interrupted' on iPhones)
      if (this.musicBlocked) { this.musicBlocked = false; this.mixMusic(); } return;
    }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC(), bus = (v, to) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    const comp = this.comp = c.createDynamicsCompressor(); comp.threshold.value = -12; comp.knee.value = 8; comp.ratio.value = 10; comp.release.value = .18; comp.connect(c.destination); // only the loudest moments are held back
    this.master = bus(this.on ? (this.vol ?? .7) : 0, comp);
    this.fxb = bus(1.35, this.master); this.amb = bus(1, this.master); this.duckG = bus(1, this.master); // effects and voices | wind, rain, fire, crickets | music
    const len = c.sampleRate; this.noise = c.createBuffer(1, len, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.ambience(); this.startMusic(); this.loadSfx();
    this.voxLoad().then(V => setTimeout(() => { for (const r of ['commander', 'villager']) for (let i = 0; i < (V.list[r]?.select || 0); i++) this.voxBuf(`${r}_select_${i}`).catch(() => {}); }, 2000)); // the first reply comes at once
  }
  /** The game is in the background (another app, screen off): everything stops at once, or a phone plays the music on. wake() picks up where it was. */
  sleep() {
    if (!this.ctx || this.asleep) return; this.asleep = true; this.ctx.suspend(); try { speechSynthesis.cancel(); } catch { /* ignore */ }
    if (this.lanes) for (const L of Object.values(this.lanes)) { clearTimeout(L.stop); L.on = false; L.el.pause(); }
  }
  wake() { if (!this.asleep) return; this.asleep = false; this.ctx.resume().catch(() => {}); this.mixMusic(); }
  /** While the game is paused the world falls silent and the music steps back. */
  setPaused(v) { this.paused = v; if (!this.ctx) return; const t = this.ctx.currentTime; this.amb.gain.setTargetAtTime(v ? 0 : 1, t, .15); this.mus?.gain.setTargetAtTime(this.musLevel(), t, .2); }
  musLevel() { return this.musicOn === false ? 0 : (this.paused ? .32 : .8) * (this.musVol ?? .7); }
  /** The music makes room while something important is heard (a voice, a horn). */
  duck(sec, k = .5) { const t = this.ctx.currentTime, g = this.duckG.gain; if (t + sec < (this.duckT || 0)) return; this.duckT = t + sec; g.cancelScheduledValues(t); g.setTargetAtTime(k, t, .06); g.setTargetAtTime(1, t + sec, .5); }
  // ---------- recorded effects ----------
  loadSfx() {
    const v = window.BF_VERSION || '', get = d => fileJson(`assets/${d}/sfx.json?v=${v}`).catch(() => ({}));
    this.smp = {};
    // bought clips (assets/paid/sfx, private repo, see tools/sfx.py) replace the free ones of the same name
    Promise.all([get('paid/sfx'), get('sfx')]).then(([paid, free]) => {
      const load = (d, name, n) => { for (let i = 0; i < Math.min(n, 24); i++)
        file(`assets/${d}/${name}_${i}.m4a?v=${v}`).then(b => this.ctx.decodeAudioData(b)).then(buf => {
          (this.smp[name] || (this.smp[name] = [])).push(name.startsWith('amb_') ? buf : even(buf, name === 'cow' ? 'animal' : name)); if (name.startsWith('amb_')) this.ambLoops();
        }).catch(() => { /* keep the generated sound */ }); };
      for (const [name, n] of Object.entries(paid || {})) load('paid/sfx', name, n);
      for (const [name, n] of Object.entries(free || {})) if (!paid?.[name]) load('sfx', name, n);
    });
  }
  clip(buf, out, rate = 1, loop = false) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate; s.loop = loop; s.connect(out); s.start(); return s; }
  /** An input to a bus with its own volume and place between left (-1) and right (1). */
  chan(vol, pan, bus) {
    const c = this.ctx, g = c.createGain(); g.gain.value = vol; if (!c.createStereoPanner || Math.abs(pan) < .05) { g.connect(bus); return g; }
    const p = c.createStereoPanner(); p.pan.value = Math.max(-.8, Math.min(.8, pan)); g.connect(p); p.connect(bus); return g;
  }
  // ---------- music: calm in peace, drums and brass in battle ----------
  setMusic(v) { this.musicOn = v > 0; this.musVol = v; if (this.mus) this.mus.gain.setTargetAtTime(this.musLevel(), this.ctx.currentTime, .05); this.mixMusic(); }
  startMusic() {
    if (!this.ctx || this.mus) return; const c = this.ctx;
    this.mus = c.createGain(); this.mus.gain.value = this.musLevel(); this.mus.connect(this.duckG);
    this.scene = this.scene || 'menu'; this.lanes = {};
    try {
      for (const k of Object.keys(MUSIC)) {
        const el = new Audio(), g = c.createGain(), L = this.lanes[k] = { el, g, list: MUSIC[k], i: Math.random() * MUSIC[k].length | 0, on: false };
        el.preload = 'none'; c.createMediaElementSource(el).connect(g); g.gain.value = 0; g.connect(this.mus);
        el.addEventListener('ended', () => { this.tune(L, 1); if (L.on) { L.on = false; this.mixMusic(); } });
        el.addEventListener('error', () => this.musicFail());
      }
      this.mixMusic(); return;
    } catch { this.lanes = null; }
    this.genMusic();
  }
  /** A track could not load (offline, old browser): switch to the generated music for the rest of the session. */
  musicFail() { if (!this.lanes) return; for (const L of Object.values(this.lanes)) { L.on = false; L.el.pause(); L.g.disconnect(); } this.lanes = null; this.genMusic(); }
  /** 'menu' on the title screens, 'game' while playing, 'end' on the victory or defeat screen. */
  setScene(s) { if (s === this.scene) return; this.scene = s; this.mixMusic(); }
  /** Puts a lane's (next) track in the player. */
  tune(L, step = 0) { L.i = (L.i + step) % L.list.length; L.el.src = `assets/music/${L.list[L.i]}.m4a`; }
  mixMusic() {
    if (!this.lanes || this.asleep) return;
    const t = this.ctx.currentTime, k = this.fight || 0, play = this.on && this.musicOn !== false;
    const want = this.scene !== 'game' ? { menu: 1, calm: 0, war: 0 } : { menu: 0, calm: k ? 0 : 1, war: k }; // (one piece at a time: a skirmish plays the battle music at half strength)
    for (const [n, L] of Object.entries(this.lanes)) {
      const v = play ? want[n] * TRACK[L.list[L.i]] : 0;
      L.g.gain.cancelScheduledValues(t); L.g.gain.setTargetAtTime(v, t, n === 'war' ? .8 : 1.6);
      clearTimeout(L.stop);
      if (v > .01 && !L.on) {
        L.on = true; if (!L.el.src) this.tune(L);
        L.el.play().catch(() => { L.on = false; this.musicBlocked = true; }); // not allowed yet: the next tap tries again (init)
      } else if (v <= .01 && L.on) L.stop = setTimeout(() => { L.on = false; L.el.pause(); if (n === 'war') { L.i = (L.i + 1) % L.list.length; L.el.src = ''; L.el.removeAttribute('src'); } }, 6000);
    }
  }
  genMusic() {
    const c = this.ctx; if (this.calm) return;
    this.calm = c.createGain(); this.war = c.createGain(); this.calm.gain.value = 1; this.war.gain.value = 0; this.calm.connect(this.mus); this.war.connect(this.mus);
    const rev = c.createDelay(); rev.delayTime.value = .23; const fb = c.createGain(); fb.gain.value = .28; const wet = c.createGain(); wet.gain.value = .25; // a little echo for space
    this.calm.connect(rev); rev.connect(fb); fb.connect(rev); rev.connect(wet); wet.connect(this.mus);
    this.next = c.currentTime + .2; this.step = 0; this.fight = 0; this.deg = 0;
    const drone = (f, g) => { const o = c.createOscillator(), gn = c.createGain(), lp = c.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = 260; gn.gain.value = g; o.connect(lp); lp.connect(gn); gn.connect(this.calm); o.start(); };
    drone(73.4, .05); drone(110, .03);
    setInterval(() => this.schedule(), 90);
  }
  /** 0 = peace, .55 = a skirmish, 1 = battle; the music follows smoothly. */
  setIntensity(k) { this.fight = k; if (!this.ctx) return; if (this.lanes) { this.mixMusic(); return; } if (!this.mus || !this.calm) return; const t = this.ctx.currentTime; this.calm.gain.setTargetAtTime(1 - k * .85, t, 1.5); this.war.gain.setTargetAtTime(k, t, 1.2); }
  pluck(f, t, dur, out, vol = .14) { const c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter(); o.type = 'triangle'; o2.type = 'sawtooth'; o.frequency.value = f; o2.frequency.value = f * 1.003; lp.type = 'lowpass'; lp.frequency.setValueAtTime(f * 6, t); lp.frequency.exponentialRampToValueAtTime(f * 1.5, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + dur); const g2 = c.createGain(); g2.gain.value = .25; o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(out); o.start(t); o2.start(t); o.stop(t + dur + .05); o2.stop(t + dur + .05); }
  drum(t, big, out) { this.tone('sine', big ? 110 : 190, t, big ? .5 : .18, big ? .35 : .12, out, big ? 45 : 90); this.burst(t, big ? .12 : .1, big ? .12 : .07, 'bandpass', big ? 300 : 1400, .8, out); }
  schedule() {
    const c = this.ctx; if (this.lanes) return; if (!c || c.state !== 'running' || !this.on) { if (c) this.next = c.currentTime + .1; return; }
    const SC = [146.8, 164.8, 174.6, 196, 220, 246.9, 261.6, 293.7, 329.6, 349.2]; // D dorian, two octaves
    const war = this.fight > .5, beat = 60 / (war ? 116 : 76) / 2; // eighth notes
    while (this.next < c.currentTime + .35) {
      const t = this.next, st = this.step++, bar = st % 16;
      if (war) {
        if (bar % 4 === 0) this.drum(t, true, this.war); else if (bar % 2 === 0 || Math.random() < .3) this.drum(t, false, this.war);
        if (bar % 4 === 0) { const f = [73.4, 73.4, 65.4, 82.4][(st >> 4) % 4]; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; lp.connect(this.war); this.tone('sawtooth', f * 2, t, .07, beat * 3.6, lp); this.tone('sawtooth', f * 3, t, .04, beat * 3.6, lp); }
        if (bar % 2 === 0 && Math.random() < .7) { this.deg = Math.max(0, Math.min(7, this.deg + [-1, 1, 2, -2, 0][Math.random() * 5 | 0])); this.pluck(SC[this.deg] * 2, t, beat * 1.6, this.war, .09); }
      } else {
        const rest = Math.random() < (bar % 4 === 3 ? .7 : .25);
        if (!rest) { this.deg = Math.max(0, Math.min(9, this.deg + [-1, 1, -2, 2, 0, 1, -1, 3][Math.random() * 8 | 0])); if (bar === 0) this.deg = [0, 4, 3, 2][(st >> 4) % 4]; this.pluck(SC[this.deg], t, beat * 3, this.calm); }
        if (bar === 0 || bar === 8) this.pluck(SC[this.deg % 5] / 2, t, beat * 6, this.calm, .1);
      }
      this.next += beat;
    }
  }
  // ---------- unit voices: recorded lines per role (assets/voices, made by tools/voices.py) ----------
  /** Play a random recorded line for a role ('commander', 'soldier', 'knight', 'archer', 'villager', 'troll', 'demon') and kind
   *  ('select', 'move', 'attack', 'gather', 'build'). Returns false if there is no recording (then the caller can fall back to say()). */
  voice(role, kind, pan = 0) {
    if (!this.on || this.voiceOn === false || !this.ctx) return true;
    const V = this.vox, asked = performance.now();
    if (!V?.list) { this.voxLoad().then(() => { if (performance.now() - asked < 1500) this.voice(role, kind, pan); }); return true; } // the list is still on its way: answer as soon as it is here
    const n = V.list[role]?.[kind] ?? V.list[role]?.select; if (!n) return false;
    if (this.ctx.state !== 'running') return true;
    if (asked - (this.lastSay || 0) < 900) return true; this.lastSay = asked;
    const k = V.list[role]?.[kind] ? kind : 'select';
    this.voxBuf(`${role}_${k}_${Math.random() * n | 0}`).then(buf => {
      if (performance.now() - asked > 1500) return; // too late, the moment has passed
      const s = this.ctx.createBufferSource(); s.buffer = buf; s.connect(this.chan(buf.g, Math.max(-.6, Math.min(.6, pan)), this.fxb));
      this.voiceSrc?.stop?.(); this.voiceSrc = s; s.start(); this.duck(buf.duration, .6);
    }).catch(() => { V.list[role] = null; });
    return true;
  }
  /** A line of the story (lines.js), said in full: other voices wait. ahead = only fetch it. Resolves to its length in seconds, 0 = it can't be heard. */
  line(id, ahead) {
    if (!this.on || this.voiceOn === false || !this.ctx) return Promise.resolve(0); const n = this.lineN = (this.lineN || 0) + (ahead ? 0 : 1), asked = performance.now();
    return this.voxLoad().then(V => (V.list?.story?.[id] ? this.voxBuf('story_' + id) : null)).then(buf => {
      if (!buf || ahead) return 0; if (n !== this.lineN || performance.now() - asked > 2500 || this.ctx.state !== 'running') return 0;
      const s = this.ctx.createBufferSource(); s.buffer = buf; s.connect(this.chan(buf.g * 1.15, 0, this.fxb)); this.voiceSrc?.stop?.(); this.voiceSrc = s; s.start(); this.duck(buf.duration + .3, .45); this.lastSay = performance.now() + buf.duration * 1000; return buf.duration;
    }).catch(() => 0);
  }
  /** Whoever is speaking the story stops. */
  hush() { this.lineN = (this.lineN || 0) + 1; if (performance.now() < (this.lastSay || 0)) { this.voiceSrc?.stop?.(); this.lastSay = 0; } }
  voxLoad() {
    const V = this.vox || (this.vox = { list: null, bufs: {}, loading: null });
    return V.loading || (V.loading = fetch(`assets/voices/voices.json?v=${window.BF_VERSION || ''}`).then(r => r.ok ? r.json() : {}).catch(() => ({})).then(j => { V.list = j; return V; }));
  }
  /** One recorded line, loaded the first time it is asked for. */
  voxBuf(key) { const B = this.vox.bufs; return B[key] || (B[key] = fetch(`assets/voices/${key}.m4a?v=${window.BF_VERSION || ''}`).then(r => r.arrayBuffer()).then(b => this.ctx.decodeAudioData(b)).then(buf => even(buf, 'voice'))); }
  // ---------- animal calls: recorded clips (assets/sounds, made by tools/animal_sounds.py from free recordings) ----------
  /** Play a random call for 'cow', 'sheep', 'bear', 'elk' or 'eagle'. vol 0..1 (callers scale it by distance), pan -1..1. */
  animal(name, vol = 1, pan = 0) {
    if (!this.ctx || !this.on || this.ctx.state !== 'running' || vol < .03) return;
    const go = buf => { // a long call (the elk's is 5 s) fades out after 2.5 s
      const g = this.chan(Math.min(1.3, vol * 1.1) * buf.g, pan, this.fxb), s = this.clip(buf, g, .93 + Math.random() * .14), t = this.ctx.currentTime;
      if (buf.duration > 3) { g.gain.setValueAtTime(g.gain.value, t + 2.1); g.gain.linearRampToValueAtTime(0, t + 2.5); s.stop(t + 2.6); }
    };
    if (this.smp?.[name]?.length) { go(this.smp[name][Math.random() * this.smp[name].length | 0]); return; } // the cow is a bought recording: it comes with the effects
    const A = this.calls || (this.calls = { list: null, bufs: {}, loading: null });
    if (!A.list) { if (!A.loading) A.loading = fetch(`assets/sounds/sounds.json?v=${window.BF_VERSION || ''}`).then(r => r.ok ? r.json() : {}).then(j => { A.list = j; }).catch(() => { A.list = {}; }); return; }
    const n = A.list[name]; if (!n) return;
    const key = `${name}_${Math.random() * n | 0}`;
    if (A.bufs[key]) { go(A.bufs[key]); return; }
    if (A.bufs[key] === 0) return; A.bufs[key] = 0; // loading
    fetch(`assets/sounds/${key}.m4a?v=${window.BF_VERSION || ''}`).then(r => r.arrayBuffer()).then(b => this.ctx.decodeAudioData(b)).then(buf => { A.bufs[key] = even(buf, 'animal'); go(buf); }).catch(() => { delete A.bufs[key]; });
  }
  // ---------- fallback voices (the device's built-in speech) ----------
  say(text, { pitch = 1, rate = 1.05, lang } = {}) {
    if (!this.on || this.voiceOn === false || !window.speechSynthesis) return;
    const now = performance.now(); if (now - (this.lastSay || 0) < 1100) return; this.lastSay = now;
    try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.pitch = pitch; u.rate = rate; u.volume = Math.min(1, (this.vol ?? .7) * 1.3);
      const vs = speechSynthesis.getVoices(), v = (lang && vs.find(v => v.lang?.startsWith(lang))) || vs.find(v => v.lang?.startsWith('en')); if (v) u.voice = v; speechSynthesis.speak(u); } catch { /* ignore */ }
  }
  /** Rain hiss, 0..1. */
  setRain(k) { if (!this.ctx) return; this.rainK = k; if (this.rainL) { this.rainL.gain.value = k * .5; if (this.rainG) this.rainG.gain.value = 0; return; } if (!this.rainG) { const s = this.ctx.createBufferSource(), hp = this.ctx.createBiquadFilter(); this.rainG = this.ctx.createGain(); s.buffer = this.noise; s.loop = true; hp.type = 'highpass'; hp.frequency.value = 1800; s.connect(hp); hp.connect(this.rainG); this.rainG.connect(this.amb); this.rainG.gain.value = 0; s.start(); } this.rainG.gain.value = k * .09; }
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.value = this.on ? v : 0; }
  toggle() { this.on = !this.on; try { localStorage.setItem('bf.sound', this.on ? 'on' : 'off'); } catch { /* ignore */ } if (this.master) this.master.gain.value = this.on ? (this.vol ?? .7) : 0; this.mixMusic(); return this.on; }
  // ---- building blocks ----
  env(g, t, a, peak, dec) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + dec); }
  tone(type, f, t, peak, dec, out, f2) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dec); this.env(g, t, .004, peak, dec); o.connect(g); g.connect(out); o.start(t); o.stop(t + dec + .05); }
  burst(t, peak, dec, ftype, f, q, out, f2) { const c = this.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.playbackRate.value = .8 + Math.random() * .4; fl.type = ftype; fl.frequency.setValueAtTime(f, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dec); fl.Q.value = q; this.env(g, t, .003, peak, dec); s.connect(fl); fl.connect(g); g.connect(out); s.start(t, Math.random() * .5); s.stop(t + dec + .05); }
  /** Play a named effect. vol 0..1 (callers scale it by distance), pan -1 (left) .. 1 (right). */
  play(name, vol = 1, pan = 0) {
    if (!this.ctx || !this.on || this.ctx.state !== 'running' || vol < .03) return; // (a sound asked for while the phone still refuses would burst out later)
    const now = this.ctx.currentTime; if (now - (this.last[name] ?? -9) < (GAP[name] ?? .15) && vol < (this.lastV[name] || 0) * 1.5) return; // too soon after the same sound, unless this one is clearly nearer
    this.last[name] = now; this.lastV[name] = vol; if (name === 'clang' || name === 'thud') vol *= .7 + Math.random() * .4; // no two blows alike
    const S = this.smp?.[name], t = now + .005, r = .9 + Math.random() * .2; let out;
    if (DUCK[name]) this.duck(DUCK[name]);
    if (S?.length) {
      const [lo, hi] = SFX_RATE[name] || [.96, 1.04]; let i = Math.random() * S.length | 0; if (i === this.lastI[name]) i = (i + 1) % S.length; this.lastI[name] = i; // never the same recording twice in a row
      this.clip(S[i], this.chan(vol * S[i].g, pan, this.fxb), lo + Math.random() * (hi - lo));
      if (!LAYER[name]) return; vol *= .5;
    }
    out = this.chan(vol, pan, this.fxb);
    switch (name) {
      case 'click': this.tone('sine', 880, t, .12, .05, out); break;
      case 'crash': case 'clang': for (const [f, a] of [[1150, .14], [2650, .08], [4100, .05]]) this.tone('sine', f * r, t, a, .25, out); this.burst(t, .12, .06, 'highpass', 3000, .7, out); break;
      case 'bite': case 'thud': this.burst(t, .25, .12, 'lowpass', 600 * r, .8, out); this.tone('sine', 110 * r, t, .15, .1, out); break;
      case 'arrow': this.burst(t, .07, .18, 'bandpass', 3500, 2, out, 900); break;
      case 'knock': this.tone('sine', 190 * r, t, .22, .09, out); this.burst(t, .08, .03, 'bandpass', 1800, 1, out); break;
      case 'chop': this.tone('triangle', 240 * r, t, .18, .07, out); this.burst(t, .12, .05, 'bandpass', 900, 1.5, out); break;
      case 'stone': this.burst(t, .35, .35, 'lowpass', 900, .7, out, 200); this.tone('sine', 70, t, .3, .3, out); break;
      case 'breath': case 'collapse': this.burst(t, .45, 1.6, 'lowpass', 1200, .5, out, 120); this.tone('sine', 50, t, .35, 1.2, out); break;
      case 'splash': this.burst(t, .25, .4, 'bandpass', 900, .8, out, 400); break;
      case 'gold': case 'chime': this.tone('sine', 880, t, .12, .5, out); this.tone('sine', 1320, t + .08, .08, .5, out); break;
      case 'horn': for (const [f, dt] of [[196, 0], [233, .35]]) { const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.connect(out); this.tone('sawtooth', f, t + dt, .12, .5, lp); } break;
      case 'cannon': this.burst(t, .7, .9, 'lowpass', 1800, .6, out, 90); this.tone('sine', 62, t, .55, .7, out, 34); this.burst(t + .02, .3, .12, 'highpass', 2500, .5, out); break;
      case 'thunder': this.burst(t, .6, 2.6, 'lowpass', 500, .4, out, 60); this.tone('sine', 40, t + .05, .4, 2, out); break;
      case 'pulse': case 'zap': this.tone('sine', 1400 * r, t, .1, .14, out, 420); this.burst(t, .08, .12, 'bandpass', 2600, 2, out, 1200); break; // a magic bolt
      case 'rifle': for (const d of [0, .075, .15]) { this.tone('sine', 1900 * r, t + d, .09, .06, out, 240); this.burst(t + d, .16, .05, 'highpass', 1500, .7, out); } break; // (the Skyborn, Skyfall)
      case 'drop': this.burst(t, .3, 3.2, 'lowpass', 300, .6, out, 1600); this.tone('sine', 1300, t, .03, 3, out, 420); break;
      case 'touchdown': this.burst(t, .7, .5, 'lowpass', 900, .6, out, 90); this.tone('sine', 90, t, .5, .5, out, 40); this.burst(t + .3, .12, .5, 'highpass', 2500, .6, out); break;
      case 'charge': this.tone('sine', 180, t, .14, 1.25, out, 1150); this.tone('triangle', 270, t, .06, 1.25, out, 1700); break;
      case 'strike': this.burst(t, .7, 1.2, 'lowpass', 2400, .6, out, 90); this.tone('sine', 120, t, .5, 1, out, 36); this.tone('sawtooth', 88, t, .1, .6, out); break;
      case 'missile': this.burst(t, .35, .8, 'bandpass', 900, .8, out, 3200); this.tone('sine', 200, t, .2, .15, out, 80); break;
      case 'stasis': for (const f of [523, 784, 1175, 1760]) this.tone('sine', f * 1.4, t, .06, 1.2, out, f); break;
      case 'jet': this.burst(t, .28, .5, 'bandpass', 700, .6, out, 300); break;
      case 'beam': this.tone('sawtooth', 220 * r, t, .03, .3, out); this.burst(t, .05, .3, 'highpass', 3500, .7, out); break;
      case 'chirp': this.tone('sine', 950 * r, t, .07, .07, out, 1350 * r); this.tone('sine', 1500 * r, t + .09, .07, .07, out, 1150 * r); break;
      case 'radio': this.burst(t, .08, .05, 'bandpass', 1800, .8, out); this.tone('sine', 1180, t + .06, .05, .06, out); this.tone('sine', 1570, t + .14, .05, .06, out); break;
      case 'whoosh': this.burst(t, .3, .55, 'bandpass', 500, 1.2, out, 1800); this.tone('sine', 140, t, .12, .5, out, 260); break; // a fireball on its way
      case 'surge': case 'boom': this.burst(t, .55, .8, 'lowpass', 1400, .6, out, 110); this.tone('sine', 75, t, .4, .6, out, 40); break; // the fireball bursts
      case 'freeze': for (const [f, a] of [[2100, .07], [3150, .05], [4700, .04]]) this.tone('sine', f * r, t, a, .6, out, f * .7); this.burst(t, .22, .5, 'highpass', 4000, .7, out); break; // ice cracking outward
      case 'crack': this.burst(t, .6, .35, 'highpass', 1800, .5, out, 500); this.burst(t + .03, .35, .9, 'lowpass', 700, .5, out, 80); break; // a lightning strike
      case 'swing': case 'heavy': { const h = name === 'heavy'; this.burst(t, h ? .4 : .3, h ? .3 : .2, 'bandpass', h ? 420 : 750, 1.1, out, h ? 1300 : 2300); break; } // a blade through the air
      case 'parry': for (const [f, a] of [[2100, .1], [3420, .13], [4850, .1], [6170, .06]]) this.tone('sine', f * r, t, a, .55, out); this.burst(t, .25, .05, 'highpass', 2500, .7, out); break; // steel turned aside, ringing on
      case 'kick': this.burst(t, .4, .1, 'lowpass', 420, .8, out); this.tone('sine', 120, t, .35, .13, out, 60); break;
      case 'dodge': this.burst(t, .16, .22, 'bandpass', 1600, .8, out, 700); break;
      case 'cast': this.tone('sine', 330 * r, t, .1, .5, out, 990); this.tone('sine', 495 * r, t, .06, .5, out, 1480); this.burst(t, .08, .45, 'bandpass', 900, 1.5, out, 3200); break; // magic gathering
      case 'stomp': case 'step': this.burst(t, .25, .07, 'lowpass', 700 * r, .7, out); break;
      case 'hoof': this.burst(t, .3, .08, 'lowpass', 500 * r, .9, out); this.tone('sine', 130 * r, t, .2, .06, out, 75); break;
      case 'fall': this.burst(t, .4, .2, 'lowpass', 420 * r, .8, out); this.tone('sine', 90, t, .25, .15, out, 50); this.burst(t + .06, .06, .1, 'highpass', 3000, .7, out); break; // a body in armour
      case 'thunk': this.tone('triangle', 330 * r, t, .2, .05, out, 170); this.burst(t, .14, .04, 'bandpass', 1500, 1, out); break; // an arrow strikes home
      case 'heart': for (const [d, a] of [[0, 1], [.26, .7]]) { this.tone('sine', 82, t + d, .5 * a, .12, out, 50); this.tone('triangle', 150, t + d, .12 * a, .07, out, 80); } break;
      case 'ready': this.tone('sine', 1320, t, .12, .8, out); this.tone('sine', 2640, t, .05, .5, out); break;
      case 'deny': this.tone('triangle', 196, t, .2, .08, out); this.tone('triangle', 147, t + .1, .2, .12, out); break;
      case 'toll': case 'defeat': for (const [k, a] of [[1, .3], [2, .16], [2.4, .12], [3, .1], [4.2, .05]]) this.tone('sine', 165 * k, t, a, 3.2 / k ** .5, out); break; // a deep bell
      case 'bells': for (let i = 0; i < 8; i++) for (const [k, a] of [[1, .14], [2, .1], [2.4, .08], [3, .06]]) this.tone('sine', [392, 330, 294, 262][i % 4] * k, t + i * .42, a, 1.6 / k ** .5, out); break;
      case 'victory': case 'fanfare': [261.6, 329.6, 392, 523.2].forEach((f, i) => { const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1600; lp.connect(out); this.tone('sawtooth', f, t + i * .16, .12, i === 3 ? .9 : .25, lp); }); break;
    }
  }
  ambience() {
    const c = this.ctx, s = c.createBufferSource(), lp = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
    s.buffer = this.noise; s.loop = true; lp.type = 'lowpass'; lp.frequency.value = 420; g.gain.value = .035; lfo.frequency.value = .08; lg.gain.value = .02;
    lfo.connect(lg); lg.connect(g.gain); s.connect(lp); lp.connect(g); g.connect(this.amb); s.start(); lfo.start(); this.windG = g;
    const bird = () => {
      if (this.on && !this.smp?.amb_forest && this.ctx.state === 'running') { const t = c.currentTime, out = c.createGain(); out.gain.value = .05; out.connect(this.amb); const f = 2400 + Math.random() * 1800, n = 2 + (Math.random() * 3 | 0); for (let i = 0; i < n; i++) this.tone('sine', f, t + i * .13, .5, .09, out, f * 1.35); }
      setTimeout(bird, 3000 + Math.random() * 7000);
    };
    setTimeout(bird, 2500);
  }
  /** Recorded ambience arrived: wind + forest loops replace the generated wind and birds; rain, a fire's crackle and the crickets have loops of their own (level). */
  ambLoops() {
    const c = this.ctx, A = this.smp, L = this.loops || (this.loops = {});
    const loop = (name, vol) => { if (L[name] || !A[name]) return null; const g = c.createGain(); g.gain.value = vol; g.connect(this.amb); this.clip(A[name][0], g, 1, true); return (L[name] = g); };
    if (loop('amb_wind', .22) && this.windG) { this.windG.disconnect(); }
    loop('amb_forest', .2); loop('amb_fire', 0); loop('amb_night', 0);
    const r = loop('amb_rain', 0); if (r) { this.rainL = r; this.setRain(this.rainK || 0); }
  }
  /** How loud a loop is right now ('amb_fire', 'amb_night', 'amb_forest'); it glides there. */
  level(name, v) { const g = this.loops?.[name]; if (!g || Math.abs((g.lv ?? -1) - v) < .01) return; g.lv = v; g.gain.setTargetAtTime(v, this.ctx.currentTime, .7); }
}
