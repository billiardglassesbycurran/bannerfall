// Everything round a game rather than in it: going back into a saved game, the question before one is replaced, full screen, the phone's Back
// gesture, and making sure that odd data from an older version can never stop the menu.
import { MODES, CIVS, CIV_LIST } from './data.js';
import { MAP, MAP_LIST } from './world.js';
import { MISSIONS } from './campaign.js';
import { HERO_KINDS } from './game.js';
import { saveGame, savedGames, loadSave, applySave, clearSave, badSave } from './save.js';
import { START, tab, setHash } from './start.js';

const $ = id => document.getElementById(id), own = (o, k) => Object.prototype.hasOwnProperty.call(o, k), shown = id => !$(id).classList.contains('hide'), show = (id, on) => $(id).classList.toggle('hide', !on);

// ---------------- what this device remembers, checked field by field ----------------
/** The choices of the setup page: every value that isn't one of today's choices is replaced by the usual one. */
export function cleanCfg(c) {
  const o = c && typeof c === 'object' ? c : {}, pick = (v, list, d) => (typeof v === 'string' && own(list, v) ? v : d);
  const r = { mode: pick(o.mode, MODES, 'skirmish'), diff: [0, 1, 2].includes(o.diff) ? o.diff : 1, civ: CIV_LIST.includes(o.civ) ? o.civ : 'franks', sky: o.sky !== false, osky: o.osky === true, map: pick(o.map, MAP_LIST, 'riverlands'), hero: HERO_KINDS.includes(o.hero) && (o.own || o.hero !== 'hero') ? o.hero : 'own', own: true, god: o.god === true }; // (own: chosen since every people has its own hero; before that the Commander was simply everybody's)
  if (Number.isInteger(o.mission) && MISSIONS[o.mission]) r.mission = o.mission; return r;
}
const RANGE = { look: [.4, 2], cam: [.4, 2], vol: [0, 1], mus: [0, 1], bright: [.7, 1.4], sat: [.6, 1.5], haze: [.3, 2.5], bloom: [0, 3], mist: [0, 2] };
/** The settings: each keeps the kind of value its default has, numbers stay on their slider. */
export function cleanSettings(raw, defaults) {
  const r = { ...defaults }; let s = {}; try { s = JSON.parse(raw || '{}') || {}; } catch { /* unreadable: the defaults */ }
  for (const k of Object.keys(s)) { const v = s[k], d = defaults[k]; if (k === '__proto__' || (d !== undefined && typeof v !== typeof d)) continue; if (typeof v === 'number') { if (!Number.isFinite(v)) continue; const R = RANGE[k]; r[k] = R ? Math.min(R[1], Math.max(R[0], v)) : v; } else if (typeof v === 'boolean' || d === undefined) r[k] = v; }
  return r;
}

const clock = s => `${s / 60 | 0}:${String(s % 60 | 0).padStart(2, '0')}`;
const gameName = i => (i.slot === 'mission' ? MISSIONS[i.mission]?.name || 'Mission' : i.slot === 'tut' ? 'Tutorial' : i.slot === 'online' ? 'Online game' : i.civs?.includes?.('skyborn') ? MODES.sky.name : own(MODES, i.mode) ? MODES[i.mode].name : 'Game');
const label = i => [gameName(i), i.slot === 'tut' ? null : i.civs?.[0] && own(CIVS, i.civs[0]) ? CIVS[i.civs[0]].name : null, clock(i.time)].filter(Boolean).join(' · ');

/** ui: what main.js lends us (setupGame, showHome, setPause, exitPOV, applySettings). */
export function initSession(app, ui) {
  // ---------- a question in the middle of the screen ----------
  let askNo = null;
  /** buttons: [text, what it does, 'go' = the main one]. Back, Esc and a button without an action just close it. */
  const ask = (title, text, buttons, onClose) => {
    $('askT').textContent = title; $('askS').textContent = text; const box = $('askB'); box.replaceChildren(); askNo = onClose || null;
    for (const [t, fn, cls] of buttons) { const b = document.createElement('button'); b.className = 'btn ' + (cls || ''); b.textContent = t; b.addEventListener('click', e => { e.stopPropagation(); askNo = null; show('ask', false); if (fn) fn(); else onClose?.(); }); box.appendChild(b); }
    show('ask', true); if (!app.isTouch) box.querySelector('.go, .btn')?.focus();
  };
  const closeAsk = () => { show('ask', false); const f = askNo; askNo = null; f?.(); };
  app.ask = ask;

  // ---------- going from page to page ----------
  const go = hash => { setHash(hash); location.reload(); };
  const keep = () => { const r = saveGame(app); if (r === null && !app.noStore) { app.noStore = true; app.toast('This browser won\'t store saved games (private window, or no space left).', 5); } return r; };
  const toMenu = () => { keep(); tab.set('live'); go(''); };
  /** A new game has begun (or a saved one was opened): from now on it is kept in its slot, and a reload comes back to it. */
  const begun = slot => { app.slot = slot; tab.set('live', slot); closeAsk(); if (slot) keep(); };
  /** It is over: nothing to come back to. */
  const ended = () => { if (app.slot) clearSave(app.slot); app.slot = null; tab.set('live'); };

  /** Online, two friends with different versions can't play together: whoever has the older one gets a button for the new one, which comes straight
   *  back to the friend (`back`: the address part after the #). */
  app.otherVersion = (theirs, back) => {
    const n = v => String(v ?? '').split('.').reduce((s, p) => s * 1000 + (parseInt(p, 10) || 0), 0), old = n(theirs) < n(window.BF_VERSION); // (0.58.0 and older don't say what they are)
    ask('Different versions', old ? 'Your friend still has an older version of the game. Ask them to reload the page, then try again.' : 'Your friend has a newer version of the game.', old ? [['OK', null, 'go']] : [['Get the new version', () => go(back), 'go'], ['Cancel']]);
  };

  // ---------- saved games ----------
  const broken = (slot, e) => { console.error('This saved game can\'t be opened', e); badSave(slot); tab.set('live'); tab.set('try'); tab.set('note', 'bad'); go(''); };
  /** Opens a saved game on the page as it is now (the right map is loaded). */
  const open = (slot, paused) => {
    try {
      tab.set('try', slot); const d = loadSave(slot), S = app.settings, was = [S.fog, S.cycle]; app.opening = true; S.fog = d.fog ?? !!d.fow; app.missionId = d.mission ?? 0; app.cfg = cleanCfg({ ...app.cfg, map: MAP.id, civ: CIV_LIST.includes(d.civs[0]) ? d.civs[0] : app.cfg.civ, diff: d.diff });
      try { ui.setupGame(slot === 'tut' ? 'tutorial' : slot === 'mission' ? 'campaign' : d.mode, d.diff, d.civs[0], d.civs[1], !!d.god, d.heroKind); } finally { [S.fog, S.cycle] = was; app.opening = false; $('toasts').replaceChildren(); } // (without the words that open a new game)
      applySave(app, d); ui.godShow?.(d.god); // (nothing is written over the save until it has been read well)
      app.game.update(.05); app.ai.update(.05); app.game.syncVisuals(.05, -1); // a trial step: whatever is wrong with it shows now
      begun(slot); if (paused) ui.setPause(true); app.toast('Welcome back! Your game has been restored.', 3);
      const ran = () => tab.set('try'); setTimeout(ran, 6000); addEventListener('pagehide', ran, { once: true }); // it runs (and a page that is left in good order hasn't crashed)
    } catch (e) { broken(slot, e); }
  };
  /** Continue: at once when this page already shows the right map, otherwise by loading it. */
  const resume = i => { if (!app.game && i.map === MAP.id && (i.map !== 'random' || i.seed === MAP.seed)) { full(); app.withTown(() => open(i.slot, false), !!i.civs?.includes?.('skyborn')); } else go(`resume=${i.slot}&map=${own(MAP_LIST, i.map) ? i.map : 'riverlands'},${i.seed}`); };
  const refreshContinue = () => {
    const L = savedGames(); show('bContinue', L.length > 0); if (L.length) $('contInfo').textContent = label(L[0]) + (L.length > 1 ? ` (and ${L.length - 1} more)` : '');
  };
  const continueGame = () => {
    const L = savedGames(); if (L.length < 2) { if (L[0]) resume(L[0]); return; }
    ask('Saved games', 'Which one would you like to continue?', [...L.map((i, k) => [label(i), () => resume(i), k ? '' : 'go']), ['Cancel']]);
  };
  /** Before a new game takes the place of a saved one (a minute's play isn't worth the question). */
  const replace = (slot, start) => {
    const i = savedGames().find(s => s.slot === slot); if (!i || i.time < 60) { start(); return; }
    ask('You have a saved game', `${label(i)}. A new game takes its place.`, [['Continue the saved game', () => resume(i), 'go'], ['Start a new game', start], ['Cancel']]);
  };
  /** A button that asks for a second tap (like Demolish); `need`: only when this says so. */
  const sure = (id, fn, need) => {
    const b = $(id); let was = null, t = 0; const calm = () => { clearTimeout(t); if (was !== null) b.textContent = was; was = null; b.classList.remove('ask'); };
    b.addEventListener('click', e => { e.stopPropagation(); if (was === null && (!need || need())) { was = b.textContent; b.textContent = `Sure? ${app.isTouch ? 'Tap' : 'Click'} again`; b.classList.add('ask'); t = setTimeout(calm, 3000); } else { calm(); fn(); } });
  };

  // ---------- full screen ----------
  // A browser only allows it on a tap, and every reload ends it. So on a phone the first tap in a game brings it back, unless the player switched it off.
  let ours = false, refused = 0; const root = document.documentElement;
  const full = (force = false) => {
    if (!root.requestFullscreen || document.fullscreenElement || (!force && (!app.isTouch || app.settings.full === false || refused > 2 || matchMedia('(display-mode: fullscreen)').matches))) return;
    root.requestFullscreen({ navigationUI: 'hide' }).then(() => { refused = 0; screen.orientation?.lock?.('landscape').catch(() => {}); }).catch(() => { refused++; });
  };
  const toggleFull = () => { const on = !document.fullscreenElement; app.settings.full = on; ui.applySettings(); if (on) { refused = 0; full(true); } else { ours = true; document.exitFullscreen?.().catch?.(() => {}); } };
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement) return; const mine = ours; ours = false;
    if (!mine && app.isTouch && !document.hidden && app.game && !app.game.over && !app.multi) ui.setPause(true); // the Back gesture ends full screen first: pause, so nothing happens meanwhile
  });
  show('bFs', !!root.requestFullscreen);

  // ---------- Back (the phone's gesture, or the browser's button) ----------
  // One step back at a time: a question, a page on top, the hero view, a build page or a selection, then pause. Only from there, or from the main
  // menu, does it leave the page. For this there is one extra step in the browser's history while there is something to go back from.
  const playing = () => app.game && !app.paused && !shown('end');
  const steps = [
    [() => shown('ask'), closeAsk],
    [() => shown('settings'), () => show('settings', false)], [() => shown('help'), () => show('help', false)],
    [() => shown('end'), () => go('')],
    [() => playing() && app.story?.on, () => app.story.stop()],
    [() => playing() && shown('godp'), () => show('godp', false)],
    [() => playing() && app.mode === 'pov' && shown('povord'), () => app.pvh.orders(false)], [() => playing() && app.mode === 'pov', () => ui.exitPOV()],
    [() => playing() && app.mode === 'rts' && (app.pending || app.hud.page || app.sel.length), () => { app.back(); app.hud.updateSel(); }],
    [() => playing() && app.multi, () => ask('Leave this online game?', 'It can\'t be continued later.', [['Stay', null, 'go'], ['Leave', () => (app.online?.leave ? app.online.leave() : toMenu())]])],
    [() => playing() && !app.game.over, () => ui.setPause(true)],
    [() => shown('title'), () => $('bBack').click()], // (like the button: it also stops waiting for a friend)
  ];
  const next = () => steps.find(([is]) => is()); let depth = history.state?.bf | 0; // how many of these extra steps there are now: one more after each touch, up to three, so that several Back gestures in a row work
  const arm = () => { if (depth < 3 && next()) { try { history.pushState({ bf: depth + 1 }, ''); depth++; } catch { /* not allowed here */ } } };
  addEventListener('popstate', () => { const was = depth; depth = history.state?.bf | 0; if (depth > was || /^#join=/.test(location.hash)) return; /* (an invite link opened in this page: online.js takes it) */ const s = next(); if (s) s[1](); else history.go(-depth || -1); }); // (nothing left to go back from: past the extra steps, then away)
  // (browsers skip steps that were added without the player touching the page, so it is put there right after a tap or a key)
  for (const ev of ['pointerup', 'keyup']) addEventListener(ev, () => { if (app.game && playing()) full(); setTimeout(arm, 0); }, true);
  addEventListener('keydown', e => { const s = e.code === 'Escape' && steps.slice(0, 3).find(([is]) => is()); if (s) { e.stopImmediatePropagation(); e.preventDefault(); s[1](); } }, true); // Esc closes a question, Settings and Help too

  // ---------- keep the game whenever the page may be going away ----------
  setInterval(() => { if (app.game && !app.paused) keep(); }, 20000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveGame(app); });
  addEventListener('pagehide', () => saveGame(app));

  /** After loading: a word about what went wrong the last time, if anything did. */
  const notes = () => {
    if (START.bad) { badSave(START.bad); tab.set('note', 'bad'); START.bad = null; }
    const n = tab.take('note'), c = START.crashed && savedGames().find(i => i.slot === START.crashed);
    if (n === 'bad') ask('That game can\'t be opened', 'The saved game is damaged or comes from a much older version, so it was put aside. Everything else is still there.', [['OK', null, 'go']]);
    else if (c) ask('Your game is still here', `The page closed while it was opening ${label(c)}. Try again, or go to the menu. (Lower graphics in Settings help a phone that runs out of memory.)`, [['Try again', () => resume(c), 'go'], ['Main menu']]);
  };
  return { go, toMenu, begun, ended, open, refreshContinue, continueGame, replace, sure, full, toggleFull, notes, keep, any: () => savedGames().length > 0 };
}
