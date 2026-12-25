// A phone held upright gets a friendly picture that asks for it to be turned. "Play upright" puts it away for good: the
// panels then stack at the bottom (the last part of hud.css). While the picture is up a game of your own waits.
import { tab } from './start.js';
const $ = id => document.getElementById(id);
const PHONE = `<svg viewBox="0 0 160 160" width="150" height="150" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
<path d="M29 52A58 58 0 0 1 80 22" stroke="#d8b45a" stroke-width="4" opacity=".85"/><path d="M69 13l12 9-10 11" stroke="#d8b45a" stroke-width="4"/><path d="M131 108a58 58 0 0 1-51 30" stroke="#d8b45a" stroke-width="4" opacity=".85"/><path d="M91 147l-12-9 10-11" stroke="#d8b45a" stroke-width="4"/>
<g class="ph"><rect x="52" y="30" width="56" height="100" rx="10" fill="#20150b" stroke="#f3d78a" stroke-width="4"/><rect x="59" y="42" width="42" height="76" rx="3" fill="#4c6f3a"/><path d="M59 118V96l12-9 11 8 19-15v38z" fill="#35521f"/>
<g transform="rotate(90 80 80)"><path d="M66 90V73h5v4h5v-7h8v7h5v-4h5v17z" fill="#d9c39a" stroke="#2b1d0f" stroke-width="2"/><path d="M80 70V58l10 4-10 4" fill="#c8402c" stroke="#2b1d0f" stroke-width="2"/></g></g></svg>`;
export class Turn {
  constructor(app, turnIt) {
    this.a = app; this.off = tab.get('upright') === '1'; $('turnpic').innerHTML = PHONE;
    const upright = matchMedia('(orientation:portrait) and (max-width:700px)');
    const look = () => { const on = upright.matches && app.isTouch && !this.off; $('turn').classList.toggle('hide', !on); app.turned = on && !app.multi; };
    upright.addEventListener('change', look); look();
    $('bTurn').addEventListener('click', () => { turnIt(); setTimeout(() => { if (upright.matches) $('turnsay').textContent = 'Now turn the phone with your hands. If the picture stays upright, the rotation lock of your phone is on.'; }, 900); });
    $('bTurnNo').addEventListener('click', () => { this.off = true; tab.set('upright', '1'); look(); }); // (remembered over the reloads between games)
  }
}
