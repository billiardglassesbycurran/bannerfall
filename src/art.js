// The paintings of the menus (assets/menu): behind the pages, on the buttons, and the two heroes of the title page. All of them are scenes from
// the game's own world, set up, lit and painted over by the tools in tools/paintings. They come when a page needs them (the setup page's quietly
// ahead of time) and nothing waits for them: until one is here, and if it never comes, the button shows its name on plain wood.
const $ = id => document.getElementById(id), BF = window.BF_VERSION || 'dev', here = new Map();
const at = name => new URL(`assets/menu/${name}.webp?v=${BF}`, document.baseURI).href;
/** Fetch a painting, once; a dropped signal gets a second try. Promise: is it here? */
export function fetchArt(name) {
  if (!here.has(name)) here.set(name, new Promise(ok => {
    const go = again => { const im = new Image(); im.onload = () => ok(true); im.onerror = () => { if (again) setTimeout(go, 1500, false); else { here.delete(name); ok(false); } }; im.src = at(name); }; go(true);
  }));
  return here.get(name);
}
/** Hang a painting on a button (style.css: .tile, .side, .mbtn). */
export function hang(el, name) {
  if (el.dataset.art === name) return; el.dataset.art = name;
  fetchArt(name).then(ok => { if (ok && el.dataset.art === name) { el.style.setProperty('--art', `url("${at(name)}")`); el.classList.add('hung'); } else if (!ok) delete el.dataset.art; });
}
/** The big painting behind the setup page; a new one fades in over the old one. */
export function backdrop(name) {
  const box = $('back'); if (box.dataset.art === name) return; box.dataset.art = name;
  fetchArt('back_' + name).then(ok => {
    if (!ok || box.dataset.art !== name) return; const [a, b] = box.children, top = a.classList.contains('on') ? b : a;
    top.style.backgroundImage = `url("${at('back_' + name)}")`; for (const l of [a, b]) l.classList.toggle('on', l === top); setTimeout(() => { full = true; }, 900);
  });
}
/** Does the painting hide the whole living town behind it? Then main.js need not draw that. */
let full = false; export const covers = () => full && !$('title').classList.contains('hide');
/** The title page: on the left the power hero of the people you play with (or the Commander, if you chose him), on the right the Wizard. */
export function stands(civ, hero) {
  for (const k of ['hero', 'wizard']) { const im = $('stand_' + k), n = `stand_${k === 'hero' && hero !== 'hero' ? 'own' : k}_${civ}`; im.classList.toggle('own', /_own_/.test(n)); if (im.dataset.art === n) continue; im.dataset.art = n; fetchArt(n).then(ok => { if (ok && im.dataset.art === n) { im.src = at(n); im.classList.add('on'); } }); }
}
/** Fetch the setup page's paintings while the player looks at the title (not when he asked his phone to save data). */
export function ahead(names) { if (navigator.connection?.saveData) return; const l = [...names], next = () => { const n = l.shift(); if (n) fetchArt(n).then(() => setTimeout(next, 40)); }; next(); next(); }
