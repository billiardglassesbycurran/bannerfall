"""Cut free recordings (assets/incoming/sfx, see assets/CREDITS.md) into the game's sound effects and ambience loops.

  ~/.local/bannerfall-tools/bin/python tools/sfx.py

Writes assets/sfx/<name>_<n>.m4a (mono AAC) and assets/sfx/sfx.json ({name: count}). audio.js plays a random clip
for a name and falls back to its own generated sound when a name has no clips (or the files fail to load).
Short effects are trimmed to their loud part and peak-normalised; `amb_*` loops get a crossfaded seam.
Source files that are missing are skipped (Wikimedia downloads are rate limited), so it can be re-run later.
"""
import json, os, subprocess, tempfile
import numpy as np
import soundfile as sf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'incoming', 'sfx')
OUT = os.path.join(ROOT, 'assets', 'sfx')
RATE = 32000
P80, P100, KEN, COM = '80-CC0-RPG-SFX_0/', '100-CC0-SFX_0/', 'RPGsounds_Kenney/OGG/', 'commons/'
GS = lambda n: f'{COM}{n}_(Gravity_Sound).mp3'

# name: [(file, start s, end s or None = to the end, gain, speed)]; speed > 1 = higher and shorter
CLIPS = {
    'clang': [(GS('Sword_Clash'), 0, None, 1, 1), (GS('Sword_Clash_2'), 0, None, 1, 1), (GS('Sword_Clash_3'), 0, None, 1, 1),
              (GS('Sword_Clash_4'), 0, None, 1, 1), (GS('Sword_Clash_5'), 0, None, 1, 1), (P80 + 'blade_02.ogg', 0, None, .8, 1),
              (GS('Block'), 0, None, .9, 1), (GS('Block_1'), 0, None, .9, 1)],
    'thud': [(GS('Punch_Flesh'), 0, None, .9, 1), (GS('Hard_Punch_Flesh'), 0, None, .9, 1), (GS('Punch_Flesh_Damage'), 0, None, .9, 1),
             (GS('Punch_Gut_Damage'), 0, None, .9, 1)],
    'arrow': [(GS('Sword_Swipe'), 0, None, .6, 1.5), (GS('Sword_Swipe_2'), 0, None, .6, 1.5), (GS('Slice'), 0, None, .5, 1.3)],
    'knock': [(P100 + 'wooden_01.ogg', 0, None, .8, 1), (P100 + 'wooden_02.ogg', 0, None, .8, 1), (P100 + 'wooden_03.ogg', 0, None, .8, 1),
              (COM + 'Hollow_stick_hit_(Gravity_Sound).wav', 0, None, .8, 1)],
    'chop': [(KEN + 'chop.ogg', 0, None, .9, 1), (P80 + 'wood_01.ogg', 0, None, .8, .9), (P80 + 'wood_03.ogg', 0, None, .8, .9),
             (P80 + 'item_wood_03.ogg', 0, None, .8, 1)],
    'stone': [(P80 + 'stones_01.ogg', 0, None, .8, 1), (P80 + 'stones_04.ogg', 0, None, .8, 1), (P80 + 'item_stone_03.ogg', 0, None, .8, 1)],
    'splash': [(P100 + 'splash_01.ogg', 0, None, 1, 1), (P100 + 'splash_02.ogg', 0, None, 1, 1), (GS('Jump_into_Water'), 0, 1.4, 1, 1)],
    'collapse': [(COM + 'Dropping_rocks_on_ground_(Gravity_Sound).wav', 0, 3, 1, .8), (COM + 'Crash_hit_(Gravity_Sound).wav', 0, None, 1, .75),
                 (COM + 'Crash_hit_2_(Gravity_Sound).wav', 0, None, 1, .75)],
    'cannon': [(P100 + 'explosion.ogg', 0, None, 1, .8), (P100 + 'explosion.ogg', 0, None, 1, .7)],
    'boom': [(P100 + 'explosion.ogg', 0, None, 1, .9)],
    'whoosh': [(P80 + 'spell_fire_03.ogg', 0, None, 1, 1), (P80 + 'spell_fire_04.ogg', 0, None, 1, 1)],
    'zap': [(GS('Spell_Attack_1'), 0, None, .8, 1), (GS('Spell_Attack_2'), 0, None, .8, 1), (P80 + 'spell_01.ogg', 0, None, .7, 1.1)],
    'horn': [(COM + 'Alphorn-Fa.ogg', 0, 2.6, 1, 1)],
    'gold': [(P80 + 'item_coins_01.ogg', 0, None, .7, 1), (P80 + 'item_coins_03.ogg', 0, None, .7, 1)],
    # ambience loops (crossfaded); played quietly under everything
    'amb_wind': [(COM + 'Wind_in_forest_(Gravity_Sound).wav', 0, 24, 1, 1)],
    'amb_forest': [(COM + 'Forest_ambience_(Gravity_Sound).wav', 0, 24, 1, 1)],
    'amb_rain': [(COM + 'Rain_on_leaves_(Gravity_Sound).wav', 0, 16, 1, 1)],
    'thunder': [(COM + 'Rhumphries_-_rbh-thunder-storm.ogg', None, None, 1, 1)],
}


# Bought sounds (Humble Bundle "GameDev Market: Epic RPG Audio Bundle": Fusehive RPG SFX Library + Combat Sounds Lite).
# Their licence allows use inside the game but not sharing the raw files, so these clips go to the PRIVATE repo
# (assets/paid/sfx, published only inside the website by pages.yml). A name found here replaces the free clips of that name.
# A path with '*' takes the first N matches ('pattern|N'). Paths are relative to assets/incoming/humble.
PAID_SRC = os.path.join(ROOT, 'assets', 'incoming', 'humble')
PAID_OUT = os.path.join(ROOT, 'assets', 'paid', 'sfx')
FH = 'medieval/Fusehive-RPG_Role_Playing_Game_Sound_Effects_Library-GDM/Fusehive - RPG Role Playing Game Sound Effects Library [HQ MP3]/'
CB = 'combat/Combat Sounds - Lite/'
PAID = {
    'clang': [(CB + 'Weapons & Shield/Metal Weapon Clash *|8', 0, 1.2, 1, 1), (CB + 'Weapons & Shield/Shield Metal *|3', 0, 1.2, .9, 1),
              (FH + 'Sword Attack Clash*|2', 0, 1.5, 1, 1)],
    'thud': [(CB + 'Combat/Generic Hit *|6', 0, 1, .9, 1), (CB + 'Combat/Stab *|3', 0, 1, .9, 1)],
    'arrow': [(CB + 'Weapons & Shield/Arrow Shot *|6', 0, 1.2, .8, 1)],
    'cannon': [(CB + 'BONUS GUNS & EXPLOSIONS/Large Explosion *|3', 0, 3, 1, 1)],
    'boom': [(FH + 'Dragon Fireball Hit*|2', 0, 3, 1, 1)],
    'whoosh': [(FH + 'Black Magic Spell Whoosh*|2', 0, 2, 1, 1)],
    'breath': [(FH + 'Dragon Fire - Fire Breathing Monster Short Breath*|2', 0, 3, 1, 1), (FH + 'Dragon Fire - Fire Breathing Monster Medium Breath*|1', 0, 3, 1, 1)],
    'collapse': [(FH + 'Wooden Object Demolition Explosion*|3', 0, 3.5, 1, 1)],
    'gold': [(FH + 'Gold Money Coins Bag - Pour Coins*|2', 0, 1.5, .7, 1)],
    'zap': [(FH + 'MAGIC SPELL - Metal Elemental Throw*|3', 0, 1.5, .8, 1)],
    'click': [(FH + 'User Interface Hit - Wooden Button Impact*|2', 0, .5, .5, 1)],
}


def load(path, a, b, speed, src=None):
    x, sr = sf.read(os.path.join(src or SRC, path), always_2d=True)
    x = x.mean(1)
    if a is None:  # find the loudest 4 s (a thunder clap)
        w = int(sr * .05); e = np.array([np.abs(x[i:i + w]).max() for i in range(0, len(x) - w, w)])
        k = int(e.argmax()); a = max(0, k * .05 - .3); b = a + 4
    x = x[int(a * sr):int(b * sr) if b else len(x)]
    n = int(len(x) * RATE / sr / speed)  # resample (also shifts pitch by `speed`)
    return np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x)


def trim(x):
    e = np.abs(x); th = e.max() * .02
    on = np.where(e > th)[0]
    a, b = max(0, on[0] - int(.005 * RATE)), min(len(x), on[-1] + int(.04 * RATE))
    return x[a:b]


def finish(x, gain, loop):
    x = x - x.mean()
    if loop:  # crossfade the last second into the start so it repeats without a click
        f = RATE
        x[:f] = x[:f] * np.linspace(0, 1, f) + x[-f:] * np.linspace(1, 0, f); x = x[:-f]
        rms = np.sqrt(np.mean(x ** 2)) or 1
        return np.clip(x * min(.12 / rms, .9 / np.abs(x).max()) * gain, -1, 1)
    x = trim(x)
    fi, fo = int(.003 * RATE), min(len(x) // 3, int(.06 * RATE))
    x[:fi] *= np.linspace(0, 1, fi); x[-fo:] *= np.linspace(1, 0, fo)
    return np.clip(x * (.9 / (np.abs(x).max() or 1)) * gain, -1, 1)


def main():
    os.makedirs(OUT, exist_ok=True); index = {}; total = 0
    for f in os.listdir(OUT):
        if f.endswith('.m4a'): os.unlink(os.path.join(OUT, f))
    for name, parts in CLIPS.items():
        n = 0
        for path, a, b, g, sp in parts:
            full = os.path.join(SRC, path)
            if not os.path.exists(full) or os.path.getsize(full) == 0: print('  skip (missing)', path); continue
            x = finish(load(path, a, b, sp), g, name.startswith('amb_'))
            with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as tmp:
                sf.write(tmp.name, x, RATE, subtype='PCM_16')
            dst = os.path.join(OUT, f'{name}_{n}.m4a')
            subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', '64000' if name.startswith('amb_') else '48000', tmp.name, dst], check=True)
            os.unlink(tmp.name); total += os.path.getsize(dst); n += 1
            print(f'{dst[len(ROOT) + 1:]}: {len(x) / RATE:.2f}s {os.path.getsize(dst) // 1024} KB')
        if n: index[name] = n
    json.dump(index, open(os.path.join(OUT, 'sfx.json'), 'w'))
    print('sfx.json', index, f'{total // 1024} KB in all')
    if os.path.isdir(PAID_SRC) and os.path.isdir(os.path.dirname(PAID_OUT)): paid()


def paid():
    import glob
    os.makedirs(PAID_OUT, exist_ok=True); index = {}; total = 0
    for f in os.listdir(PAID_OUT):
        if f.endswith('.m4a'): os.unlink(os.path.join(PAID_OUT, f))
    for name, parts in PAID.items():
        n = 0
        for pat, a, b, g, sp in parts:
            pat, _, k = pat.partition('|')
            files = sorted(glob.glob(glob.escape(os.path.join(PAID_SRC, pat)).replace('[*]', '*')))[:int(k or 1)]
            if not files: print('  skip (missing)', pat); continue
            for full in files:
                x = finish(load(full, a, b, sp, PAID_SRC), g, False)
                with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as tmp:
                    sf.write(tmp.name, x, RATE, subtype='PCM_16')
                dst = os.path.join(PAID_OUT, f'{name}_{n}.m4a')
                subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', '48000', tmp.name, dst], check=True)
                os.unlink(tmp.name); total += os.path.getsize(dst); n += 1
        if n: index[name] = n; print(f'paid {name}: {n} clips')
    json.dump(index, open(os.path.join(PAID_OUT, 'sfx.json'), 'w'))
    print('paid sfx.json', index, f'{total // 1024} KB in all')


if __name__ == '__main__':
    main()
