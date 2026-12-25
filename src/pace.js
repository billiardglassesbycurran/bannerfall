// Keeps the game smooth when the device cannot keep up (a big battle, a hot phone). First the picture gets a little softer, one step at a
// time; then shadows are redrawn less often and grass ends nearer by. Once all has been smooth for a while it goes back up, waiting longer
// each time that proves too much, so it never swings to and fro. Where softness does not help at all (the device holds the game at 30
// pictures a second to save its battery, or the drawing is not what takes the time) it notices, and gives the sharpness back.
const SHARP = [1, .86, .76, .66], END = SHARP.length - 1, SLOW = 21, FINE = 17.6; // milliseconds a picture: under 48 / over 57 a second

export class Pace {
  constructor() { this.on = true; this.step = 0; this.light = false; this.last = this.t0 = this.odd = 0; this.fresh(); }
  /** A new match: forget what the last one taught, and let it settle first. */
  fresh() { this.rest = 4; this.wait = 10; this.slow = this.fine = this.trial = this.base = this.n = this.ms = this.max = this.work = 0; this.raised = this.sure = this.free = false; }
  /** The switch in Settings. */
  set(on) { if (on === this.on) return; this.on = on; this.fresh(); this.step = 0; this.light = false; }
  /** How sharp to draw when `full` is as sharp as this quality goes (canvas pixels per screen pixel). */
  sharp(full) { return Math.max(full * SHARP[this.step], Math.min(full, .75)); }
  /** A frame starts; now: its time in ms. */
  begin(now) {
    const d = now - this.last; this.last = now; this.t0 = performance.now(); if (!this.on || d <= 0) return;
    if (d > 200) { if (++this.odd < 3) return; } else this.odd = 0; // one long pause (a phone call, another tab) says nothing
    this.ms += d; this.n++; if (d > this.max) this.max = d;
    if (this.ms < 1000) return; // judge second by second, leaving out the longest frame: a single hiccup is not what this can cure
    const m = this.n > 3 ? (this.ms - this.max) / (this.n - 1) : this.ms / this.n, cpu = this.work / this.ms; this.ms = this.n = this.max = this.work = 0;
    if (this.rest > 0) this.rest--; else this.judge(m, cpu);
  }
  /** The frame's own work is done. */
  end() { this.work += performance.now() - this.t0; }
  /** m: milliseconds a picture; cpu: the part of them the game itself was busy. */
  judge(m, cpu) {
    if (this.trial) { // softest was no faster than sharp, so it is sharp again: does that cost anything?
      if (m > this.trial * 1.12) { this.step = END; this.sure = true; this.rest = 1; } else { this.free = true; this.light = cpu > .7; this.base = m; }
      this.trial = 0; return;
    }
    if (m > SLOW) {
      this.fine = 0; if (this.free) { if (m < this.base * 1.3) return; this.free = false; }
      if (++this.slow < 2) return;
      if (this.raised) { this.raised = false; this.wait = Math.min(this.wait * 2, 320); }
      if (!this.light && (cpu > .7 || this.step === END)) this.light = true;
      else if (this.step < END) { if (!this.step) this.base = m; this.step++; }
      else if (!this.sure && m > this.base * .94) { this.trial = m; this.step = 0; }
      else return;
    } else {
      this.slow = 0; if (m > FINE) { this.fine = Math.max(0, this.fine - 2); return; }
      if (++this.fine < this.wait) return;
      this.fine = 0; this.free = false; if (this.light) this.light = false; else if (this.step) this.step--; else return;
      this.raised = true;
    }
    this.slow = 0; this.rest = 1;
  }
}
