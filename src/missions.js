// The campaign page: two chapters to choose from; every mission is a card with its number on a picture of the land, what it teaches, and a lock
// or the stars won so far.
import { MISSIONS, CHAPTERS, chapterOf, progress, isOpen, nextIn, stars } from './campaign.js';
import { symbolHtml } from './icons.js';

const $ = id => document.getElementById(id), el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
const LOCK = '<svg class="lock" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M4 7V5a4 4 0 0 1 8 0v2h1v8H3V7zm2 0h4V5a2 2 0 0 0-4 0z"/></svg>';

/** art = the painted maps of the setup page; pick(i) = this mission is chosen (main.js). */
export function missionCards(app, art, pick) {
  CHAPTERS.forEach((c, ch) => { const b = el('button', 'btn'); b.dataset.ch = ch; b.innerHTML = symbolHtml(c.sym); b.append(el('span', '', c.name)); b.addEventListener('click', () => { if (ch !== chapterOf(app.cfg.mission | 0)) pick(nextIn(ch)); }); $('chaps').append(b); });
  MISSIONS.forEach((m, i) => {
    const [num, name] = m.name.split('. '), b = el('button', 'btn mcard'), pic = el('span', 'mnum'); pic.innerHTML = art[m.map] + LOCK; pic.append(el('b', '', num), el('i'));
    b.dataset.mis = i; b.classList.toggle('star', m.sky); b.append(pic, el('span', 'mtxt', el('b', '', name), el('small', '', m.learn))); $('missions').append(b);
    b.addEventListener('click', () => { if (isOpen(i)) return pick(i); const n = MISSIONS[nextIn(chapterOf(i))].name.split('. '); app.refuse?.(); app.toast(`Win mission ${n[0]} first: ${n[1]}.`, 2.5); });
  });
  $('missions').append(el('div', 'mall', el('b'), el('small', '', 'One for winning, one if your hero never falls, one more for doing it well.')));
}
/** Which one is chosen, which are won, which are still locked; only the cards of its chapter are shown. */
export function showMissions(chosen) {
  const ch = chapterOf(chosen), C = CHAPTERS[ch], p = progress(ch), S = stars().slice(C.from, C.from + C.n).map((n, i) => (i < p ? Math.max(1, n) : 0)); // (won before there were stars: one)
  for (const b of document.querySelectorAll('[data-ch]')) { const on = +b.dataset.ch === ch; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
  for (const b of document.querySelectorAll('[data-mis]')) {
    const i = +b.dataset.mis, k = i - C.from, here = chapterOf(i) === ch, won = here && k < p, m = MISSIONS[i]; b.classList.toggle('hide', !here); if (!here) continue; b.classList.toggle('on', i === chosen); b.classList.toggle('locked', k > p); b.querySelector('i').textContent = won ? '★'.repeat(S[k]) + '☆'.repeat(3 - S[k]) : '';
    b.setAttribute('aria-label', `${m.name}. ${m.learn}. ${k > p ? 'Locked' : won ? `Won, ${S[k]} of 3 stars` : 'Not won yet'}`); b.setAttribute('aria-pressed', i === chosen);
  }
  $('missions').querySelector('.mall b').textContent = `★ ${S.reduce((a, n) => a + n, 0)} of ${C.n * 3}`;
}
