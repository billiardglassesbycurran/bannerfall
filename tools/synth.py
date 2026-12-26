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
