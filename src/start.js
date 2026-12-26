// What this page load is for. It runs before everything else, because the world is built for the right map while the other files load:
//  - the address asks for something: #play=…, #mission=…, #host, #join=…, #resume=<which saved game>&map=<its map>
//  - or a game was running when the page went away (a reload, or a phone call that made Android drop the page): go straight back into it.
// Imports nothing. The games themselves are written and read by save.js.

/** Each kind of game is kept in its own place, so a mission or an online game never takes the place of your own game. */
export const SLOTS = { solo: 'bf.save3', mission: 'bf.save3.mission', tut: 'bf.save3.tutorial', online: 'bf.save3.online' };
const isSlot = s => Object.prototype.hasOwnProperty.call(SLOTS, s);

/** Notes that belong to this tab: still there after a reload, or when Android brings a dropped page back, but not in a new tab.
 *  live = the slot of the game being played, try = the slot being opened right now, note = a message to show on the next page. */
export const tab = {
  get(k) { try { return sessionStorage.getItem('bf.' + k); } catch { return null; } },
  set(k, v) { try { if (v) sessionStorage.setItem('bf.' + k, v); else sessionStorage.removeItem('bf.' + k); } catch { /* storage blocked */ } },
  take(k) { const v = tab.get(k); tab.set(k); return v; },
};
/** A saved game as it was written, null when there is none, undefined when it can't be read. */
export function readSlot(slot) { let s = null; try { s = localStorage.getItem(SLOTS[slot]); } catch { /* storage blocked */ } if (!s) return null; try { const d = JSON.parse(s); return d && typeof d.mode === 'string' ? d : undefined; } catch { return undefined; } }
/** Changes the part after the # without loading anything and without a new step in the browser's history. */
export const setHash = hash => history.replaceState(history.state, '', location.pathname + location.search + (hash ? '#' + hash : ''));

/** resume: the saved game to open now; auto: nobody asked for it, the page just came back; crashed: opening it broke the page the last time; bad: it can't be read; sky: the Skyborn play in it. */
export const START = { resume: null, sky: false, auto: false, crashed: null, bad: null };
{
  const asked = /^#resume(?:=(\w+))?/.exec(location.hash), live = tab.get('live'), tried = tab.take('try');
  let slot = asked ? (isSlot(asked[1]) ? asked[1] : 'solo') : !location.hash && live && isSlot(live) ? live : null;
  if (slot && !asked) { START.auto = true; if (tried === slot) { START.crashed = slot; slot = null; } } // it went wrong the last time: don't try again by itself
  const d = slot && readSlot(slot);
  if (d) { START.resume = slot; START.sky = Array.isArray(d.civs) && d.civs.includes('skyborn'); setHash(`resume=${slot}&map=${/^\w+$/.test(d.map) ? d.map : 'riverlands'},${d.seed | 0 || 1}`); } // (world.js reads the map from the address)
  else { if (d === undefined) START.bad = slot; if (asked) setHash(''); if (!location.hash) tab.set('live'); }
}
