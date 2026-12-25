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
