"""Sounds made from scratch for tools/sfx.py: nothing recorded, so nothing to credit.
Air past a blade, a rustle of grass, the ring of steel, a glow of magic, and horns (played like real brass: the louder, the brighter)."""
import numpy as np

RATE = 32000


def band(x, hp=None, lp=None):
    """Cut the lows below hp and / or the highs above lp (Hz)."""
    n = len(x) + RATE // 4; f = np.fft.rfftfreq(n, 1 / RATE); X = np.fft.rfft(x, n)
    if hp: X = X * (f / hp) ** 2 / np.sqrt(1 + (f / hp) ** 4)
    if lp: X = X / np.sqrt(1 + (f / lp) ** 4)
    return np.fft.irfft(X, n)[:len(x)]


def air(seed, sec, lo, hi, width=.45):
    """A whoosh: noise whose pitch rises from lo to hi Hz and falls back, loudest a bit after the middle."""
    r = np.random.default_rng(seed); n = int(sec * RATE); N, H = 512, 128; x = r.normal(size=n + N); out = np.zeros(n + N); w = np.hanning(N); f = np.fft.rfftfreq(N, 1 / RATE) + 1
    for i in range(0, n, H):
        k = i / n; c = lo * (hi / lo) ** np.sin(np.pi * min(1, k * 1.05)); g = np.sin(np.pi * k ** .8) ** 2
        out[i:i + N] += np.fft.irfft(np.fft.rfft(x[i:i + N] * w) * np.exp(-(np.log2(f / c) / width) ** 2)) * g * (c / 1000) ** .3
    return out[:n]


def grass(seed, sec):
    """A short rustle of dry grass: a few soft crackles of high noise."""
    r = np.random.default_rng(seed); n = int(sec * RATE); e = np.zeros(n); t = np.arange(n) / RATE
    for at in r.uniform(0, sec * .6, 5): e += (t >= at) * np.exp(-(t - at).clip(0) * r.uniform(30, 60)) * r.uniform(.4, 1)
    return band(r.normal(size=n) * e, 1800, 7000)


def ring(seed, sec, f=2100):
    """A struck blade singing on: tones that do not fit together like a bell's, the high ones dying first."""
    r = np.random.default_rng(seed); t = np.arange(int(sec * RATE)) / RATE; x = np.zeros(len(t))
    for k, a in ((1, .7), (1.63, 1), (2.31, .8), (2.94, .55), (3.87, .35), (4.9, .2)):
        v = f * k * r.uniform(.985, 1.015); d = sec * .34 / k ** .5
        x += a * np.exp(-t / d) * (np.sin(2 * np.pi * v * t + r.uniform(0, 6)) + .5 * np.sin(2 * np.pi * v * 1.004 * t))
    return x * np.minimum(1, t / .002)


def glow(seed, sec, lo=330, hi=990):
    """Magic gathering: a cluster of soft tones sliding up, glittering faster and faster, loudest at the very end."""
    r = np.random.default_rng(seed); n = int(sec * RATE); t = np.arange(n) / RATE; k = t / sec; x = np.zeros(n)
    for m in (1, 1.5, 2, 3.01, 4.02):
        f = lo * m * (hi / lo) ** (k ** 1.6) * (1 + .004 * np.sin(2 * np.pi * r.uniform(4, 7) * t)); x += np.sin(2 * np.pi * np.cumsum(f) / RATE + r.uniform(0, 6)) / m * (.65 + .35 * np.sin(2 * np.pi * (8 + 14 * k) * t + r.uniform(0, 6)))
    return x * k ** 2.2


def horns(*notes, bright=1., players=3, room=.2, tail=.9, seed=1):
    """Horns or trumpets. notes = (pitch in half tones above C4, start s, length s, loudness 0..1)."""
    r = np.random.default_rng(seed); end = max(a + b for _, a, b, *_ in notes) + tail; out = np.zeros(int(end * RATE))
    for semi, at, sec, *lv in notes:
        lv = lv[0] if lv else 1; f0 = 261.63 * 2 ** (semi / 12)
        for p in range(players):
            n = int((sec + .16) * RATE); t = np.arange(n) / RATE; up = .045 + .02 * r.random()
            e = np.minimum(1, t / up) ** 1.4 * (.86 + .14 * np.exp(-t / .12)) * np.clip((sec + .15 - t) / .15, 0, 1) ** 1.5  # the breath: attack, hold, let go
            drift = np.interp(t, np.linspace(0, t[-1], 12), r.normal(size=12)) * .0012
            f = f0 * (1 + r.uniform(-.0022, .0022) + drift - .022 * np.exp(-t / .03) + .0035 * np.sin(2 * np.pi * 5.1 * t + r.uniform(0, 6)) * np.clip((t - .25) / .3, 0, 1))
            ph = 2 * np.pi * np.cumsum(f) / RATE; x = np.zeros(n); H = 1.1 + 5.2 * bright * lv * e ** 2  # overtones come with loudness
            for h in range(1, int(min(26, 9000 / f0)) + 1):
                hf = h * f0; x += np.exp(-(h - 1) / H) * (1 + .9 * np.exp(-((hf - 620) / 380) ** 2)) / (1 + (hf / 4200) ** 4) * np.sin(h * ph + .3 * h * p)
            x = x * e * lv + band(r.normal(size=n), 700, 3500) * e * (.012 + .1 * np.exp(-t / .03))
            i = int((at + .014 * r.random() * p) * RATE); out[i:i + n] += x[:len(out) - i]
    k = int(1.3 * RATE); t = np.arange(k) / RATE; ir = band(r.normal(size=k) * np.exp(-t / .28), 150, 3200) * np.minimum(1, t / .02)  # the valley answers
    N = len(out) + k; wet = np.fft.irfft(np.fft.rfft(out, N) * np.fft.rfft(ir, N), N)[:len(out)]
    return out / np.abs(out).max() + room * wet / np.abs(wet).max()


# ---- the Ironclad of God mode: machinery and stored lightning ----
def _drop(sec, f0, f1, fall):
    """A tone that falls from f0 to f1 Hz (fall = how quickly, s)."""
    t = np.arange(int(sec * RATE)) / RATE; return np.sin(2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t / fall)) / RATE), t


def _crackle(seed, sec, rate, fade):
    """Sparks: short snaps of high noise at random moments, fewer and fewer of them."""
    r = np.random.default_rng(seed); n = int(sec * RATE); e = np.zeros(n); t = np.arange(n) / RATE
    for at in r.exponential(fade, rate): e += (t >= at) * np.exp(-(t - at).clip(0) * r.uniform(150, 500)) * r.uniform(.3, 1)
    return band(r.normal(size=n) * e, 1500, 7500)


def pulse(seed, sec=1.0, top=1500):
    """The coil cannon: a crack, a tone that dives, a thump you feel, and the coils singing on."""
    r = np.random.default_rng(seed); x, t = _drop(sec, top, 95, .045); y, _ = _drop(sec, top * 1.51, 140, .05); low, _ = _drop(sec, 210, 58, .09); n = r.normal(size=len(t))
    body = np.tanh(2.2 * (x + .6 * y)) * np.exp(-t / .11) * .8 + np.tanh(1.8 * low) * np.exp(-t / .2) * 1.0
    crack = band(n, 900, 6500) * np.exp(-t / .022) * .9 + band(n, 120, 900) * np.exp(-t / .1) * .8
    sing = sum(np.sin(2 * np.pi * f * (1 - .12 * t / sec) * t + r.uniform(0, 6)) * a for f, a in ((236, 1), (354, .6), (711, .35), (1180, .2))) * np.exp(-t / .26) * (.7 + .3 * np.sin(2 * np.pi * 31 * t)) * .16
    return (body + crack + sing + _crackle(seed + 50, sec, 7, .16) * .25) * np.minimum(1, t / .0015)


def surge(seed, sec=1.3):
    """Where its shell bursts: a deep blow, earth thrown about, and lightning running into the ground."""
    r = np.random.default_rng(seed); low, t = _drop(sec, 170, 46, .12); x, _ = _drop(sec, 900, 120, .06); n = r.normal(size=len(t))
    return (np.tanh(2.4 * low) * np.exp(-t / .26) * 1.0 + x * np.exp(-t / .07) * .5 + band(n, 60, 1100) * np.exp(-t / .22) * 1.2 + band(n, 1000, 5000) * np.exp(-t / .05) * .6 + _crackle(seed + 60, sec, 22, .24) * .55) * np.minimum(1, t / .002)


def servo(seed, sec=.62):
    """Selected, or given an order: a motor winds up and stops with a clack of steel."""
    r = np.random.default_rng(seed); n = int(sec * RATE); t = np.arange(n) / RATE; k = t / sec; f = r.uniform(120, 150) * (1 + 1.1 * np.sin(np.pi * np.minimum(1, k * 1.25)) ** .8) * (1 + .01 * np.sin(2 * np.pi * 23 * t)); ph = 2 * np.pi * np.cumsum(f) / RATE
    whir = band(sum(np.sin(ph * h + h) / h ** .8 for h in range(1, 14)) + .5 * r.normal(size=n), 240, 2600) * np.clip(np.sin(np.pi * np.minimum(1, k * 1.3)), 0, 1) ** .7 * .5
    clack = np.zeros(n); at = int(.72 * n); c = ring(seed + 3, .25, 430) * .55 + band(r.normal(size=int(.25 * RATE)), 200, 3000) * np.exp(-np.arange(int(.25 * RATE)) / RATE / .012) * 1.2; m = min(len(c), n - at); clack[at:at + m] = c[:m] * np.linspace(1, 0, m)
    return whir + clack


def stomp(seed, sec=.42):
    """Half a ton of steel sets its foot down: a dull thump, plates that knock together, grit."""
    r = np.random.default_rng(seed); low, t = _drop(sec, 300, 105, .035); n = r.normal(size=len(t))
    return (np.tanh(2 * low) * np.exp(-t / .07) * .8 + band(n, 90, 700) * np.exp(-t / .05) * .9 + ring(seed, sec, r.uniform(310, 380)) * np.exp(-t / .06) * .42 + band(n, 1200, 5000) * np.exp(-(t - .03).clip(0) / .05) * (t > .02) * .12) * np.minimum(1, t / .003)


# ---------------- the Skyborn (Skyfall mode) ----------------
def rifle(seed, shots=3, top=2100):
    """A short burst from a coil rifle: three small dry cracks, one after the other."""
    r = np.random.default_rng(seed); step = int(.075 * RATE); out = np.zeros(step * shots + int(.3 * RATE))
    for i in range(shots):
        x, t = _drop(.3, top * r.uniform(.94, 1.06), 190, .016); low, _ = _drop(.3, 330, 105, .03); n = r.normal(size=len(t))
        s = np.tanh(2 * x) * np.exp(-t / .03) * .55 + np.tanh(1.6 * low) * np.exp(-t / .05) * .8 + band(n, 1100, 7000) * np.exp(-t / .012) * .9 + band(n, 250, 1400) * np.exp(-t / .05) * .55
        out[i * step:i * step + len(s)] += s * np.minimum(1, t / .001) * (1 - .12 * i)
    return out


def descent(seed, sec=3.7):
    """A ship falls out of the clouds: a far whistle that grows into the roar of four engines, and catches itself at the end."""
    r = np.random.default_rng(seed); n = int(sec * RATE); t = np.arange(n) / RATE; k = t / sec; x = r.normal(size=n); g = k ** 1.8
    f = 1500 * (1 - .72 * k); whistle = np.sin(2 * np.pi * np.cumsum(f * (1 + .006 * np.sin(2 * np.pi * 7 * t))) / RATE) * np.sin(np.pi * k) ** 1.5 * .10
    roar = band(x, 70, 480) * g * (1 + .25 * band(r.normal(size=n), 2, 14) / .03 * .05) * 2.6 + band(x, 480, 1900) * g ** 1.4 * .95 + band(x, 1900, 7000) * np.clip((k - .55) / .45, 0, 1) ** 1.5 * .5
    hum = np.tanh(3 * np.sin(2 * np.pi * np.cumsum(62 + 55 * k) / RATE)) * g * .22
    return (whistle + roar + hum) * np.minimum(1, (sec - t) / .12) * np.minimum(1, t / .3)


def touchdown(seed, sec=1.7):
    """It stands: a heavy blow through the ground, steel legs that give and lock, steam."""
    r = np.random.default_rng(seed); low, t = _drop(sec, 150, 44, .10); n = r.normal(size=len(t))
    x = np.tanh(2.6 * low) * np.exp(-t / .22) + band(n, 70, 700) * np.exp(-t / .14) * 1.3 + ring(seed, sec, 262) * np.exp(-t / .3) * .4
    for at, f in ((.17, 330), (.27, 410)): m = int(at * RATE); c = ring(seed + int(f), sec - at, f)[:len(t) - m]; x[m:m + len(c)] += c * np.exp(-np.arange(len(c)) / RATE / .07) * .4
    return (x + band(n, 1800, 8000) * np.clip((t - .28) / .12, 0, 1) * np.exp(-(t - .28).clip(0) / .38) * .33) * np.minimum(1, t / .002)


def charge(seed, sec=1.3):
    """Something above the clouds takes aim: a tone that climbs and trembles faster and faster."""
    n = int(sec * RATE); t = np.arange(n) / RATE; k = t / sec; ph = 2 * np.pi * np.cumsum(170 * 7 ** (k ** 1.4)) / RATE; trem = .62 + .38 * np.sin(2 * np.pi * np.cumsum(6 + 26 * k) / RATE)
    return (np.sin(ph) + .5 * np.sin(ph * 1.5) + .3 * np.sin(ph * 2.01)) * trem * (.15 + .85 * k) * np.minimum(1, (sec - t) / .02) * np.minimum(1, t / .05)


def strike(seed, sec=2.1):
    """The beam from orbit: the sky tears, the ground answers, and it burns on for a moment."""
    r = np.random.default_rng(seed); low, t = _drop(sec, 190, 38, .16); y, _ = _drop(sec, 3200, 160, .06); n = r.normal(size=len(t)); on = np.exp(-(t - .55).clip(0) / .18)
    buzz = np.tanh(3 * np.sin(2 * np.pi * 88 * t) + 1.5 * np.sin(2 * np.pi * 132.5 * t)) * on * .38
    return (np.tanh(2.6 * low) * np.exp(-t / .42) * 1.1 + y * np.exp(-t / .08) * .6 + buzz + band(n, 60, 900) * np.exp(-t / .4) * 1.4 + band(n, 1500, 8000) * on * np.exp(-t / .5) * .6 + _crackle(seed + 9, sec, 26, .5) * .5) * np.minimum(1, t / .002)


def jet(seed, sec=.62):
    """A tongue of burning gas: a rush of air that flutters."""
    r = np.random.default_rng(seed); n = int(sec * RATE); t = np.arange(n) / RATE; x = r.normal(size=n); w = band(r.normal(size=n), 4, 38); w = 1 + .75 * w / (np.abs(w).max() + 1e-9)
    return (band(x, 110, 800) * 1.5 + band(x, 800, 3600) * .75 * np.exp(-t / .3)) * w * np.minimum(1, t / .035) * np.clip((sec - t) / (sec * .55), 0, 1) ** 1.2


def missile(seed, sec=1.0):
    """A rocket leaves its tube: a cough, and a hiss that runs away."""
    r = np.random.default_rng(seed); low, t = _drop(sec, 260, 80, .05); n = r.normal(size=len(t))
    return np.tanh(2 * low) * np.exp(-t / .08) * .8 + band(n, 300, 2200) * np.exp(-t / .16) * 1.1 + band(n, 1400, 6500) * np.exp(-t / .34) * .75 * np.minimum(1, t / .02)


def stasis(seed, sec=1.7):
    """Time stops: glass tones that sink and stand still."""
    r = np.random.default_rng(seed); n = int(sec * RATE); t = np.arange(n) / RATE; x = np.zeros(n)
    for f, a in ((523, 1), (784, .8), (1175, .6), (1760, .45), (2637, .25)): x += np.sin(2 * np.pi * np.cumsum(f * (1 + .55 * np.exp(-t / .13))) / RATE + r.uniform(0, 6)) * a * (.72 + .28 * np.sin(2 * np.pi * r.uniform(5, 8) * t))
    low, _ = _drop(sec, 240, 60, .1); return (x * np.exp(-t / .55) * .4 + np.tanh(2 * low) * np.exp(-t / .2) * .7 + band(r.normal(size=n), 2500, 8000) * np.exp(-t / .09) * .3) * np.minimum(1, t / .004)


def chirp(seed, notes=((900, 1300), (1500, 1100))):
    """A robot answers: two or three quick little tones."""
    r = np.random.default_rng(seed); out = []
    for a, b in notes: n = int(r.uniform(.055, .085) * RATE); k = np.arange(n) / n; ph = 2 * np.pi * np.cumsum(a * (b / a) ** k) / RATE; out += [np.sin(ph + .9 * np.sin(2.01 * ph)) * np.sin(np.pi * k) ** .6, np.zeros(int(.022 * RATE))]
    return np.concatenate(out)


def radio(seed, notes=(1180, 1570)):
    """A helmet radio opens and closes: a short hiss, two tones, a click."""
    r = np.random.default_rng(seed); n = int(.36 * RATE); t = np.arange(n) / RATE; x = band(r.normal(size=n), 700, 3400) * (np.exp(-t / .03) * .7 + .13) * np.minimum(1, (.3 - t).clip(0) / .01); w = np.zeros(n)
    for i, f in enumerate(notes): m = (t > .07 + .075 * i) & (t < .135 + .075 * i); w += np.sin(2 * np.pi * f * t) * m * .5
    c = np.exp(-(t - .3).clip(0) / .008) * (t > .3) * band(r.normal(size=n), 900, 5000) * .7; return band(x + w + c, 400, 5000)


def cutter(seed, sec=.55):
    """A robot's cutting beam bites into the rock: a hum with sizzling sparks."""
    r = np.random.default_rng(seed); n = int(sec * RATE); t = np.arange(n) / RATE; f = r.uniform(205, 235); e = np.minimum(1, t / .03) * np.clip((sec - t) / .25, 0, 1)
    return (np.tanh(2 * np.sin(2 * np.pi * f * t) + np.sin(2 * np.pi * f * 2.01 * t)) * .22 * (.8 + .2 * np.sin(2 * np.pi * 47 * t)) + _crackle(seed + 4, sec, 60, .4) * .8 + band(r.normal(size=n), 2500, 8000) * .12) * e
