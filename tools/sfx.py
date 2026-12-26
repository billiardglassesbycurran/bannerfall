"""Cut free recordings (assets/incoming/sfx, see assets/CREDITS.md) into the game's sound effects and ambience loops.

  ~/.local/bannerfall-tools/bin/python tools/sfx.py              cut only the names that have no clips yet
  ~/.local/bannerfall-tools/bin/python tools/sfx.py swing fall   cut these names again
  ~/.local/bannerfall-tools/bin/python tools/sfx.py --all        cut everything again
  ~/.local/bannerfall-tools/bin/python tools/sfx.py --music      cut the battle music again

Writes assets/sfx/<name>_<n>.m4a (mono AAC) and assets/sfx/sfx.json ({name: count}); bought sounds go to assets/paid/sfx.
audio.js plays a random clip for a name and falls back to its own generated sound when a name has no clips (or the files
fail to load); it also measures every clip and evens out the loudness, so gains here only matter between layers.
Short effects are trimmed to their loud part and peak-normalised; `amb_*` loops get a crossfaded seam.
Source files that are missing are skipped (Wikimedia downloads are rate limited), so it can be re-run later.
"""
import glob, json, os, subprocess, sys, tempfile
import numpy as np
import soundfile as sf
import synth
from synth import band

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'incoming', 'sfx')
OUT = os.path.join(ROOT, 'assets', 'sfx')
RATE = 32000
P80, P100, KEN, COM = '80-CC0-RPG-SFX_0/', '100-CC0-SFX_0/', 'RPGsounds_Kenney/OGG/', 'commons/'
GS = lambda n: f'{COM}{n}_(Gravity_Sound).mp3'

# name: [clip, clip, ...]; a clip = (file, start s, end s or None = to the end, gain, speed[, extras]); speed > 1 = higher and shorter.
# A LIST of such recordings instead of one = laid over each other into one clip. Extras: at = start later (s), rev = backwards,
# hp / lp = cut the lows / highs (Hz), fi / fo = fade in / out (s), sq = squash loud peaks towards the quiet parts (0..1),
# voice = (lo, hi): keep only an animal's voice of that pitch.
# A file name that starts with '=' is a sound made up by tools/synth.py: ('=air', its arguments, its options or None, gain, speed).
CLIPS = {
    'clang': [(GS('Sword_Clash'), 0, None, 1, 1), (GS('Sword_Clash_2'), 0, None, 1, 1), (GS('Sword_Clash_3'), 0, None, 1, 1),
              (GS('Sword_Clash_4'), 0, None, 1, 1), (GS('Sword_Clash_5'), 0, None, 1, 1), (P80 + 'blade_02.ogg', 0, None, .8, 1),
              (GS('Block'), 0, None, .9, 1), (GS('Block_1'), 0, None, .9, 1)],
    'thud': [(GS('Punch_Flesh'), 0, None, .9, 1), (GS('Hard_Punch_Flesh'), 0, None, .9, 1), (GS('Punch_Flesh_Damage'), 0, None, .9, 1),
             (GS('Punch_Gut_Damage'), 0, None, .9, 1)],
    'arrow': [(GS('Sword_Swipe'), 0, None, .6, 1.5), (GS('Sword_Swipe_2'), 0, None, .6, 1.5), (GS('Slice'), 0, None, .5, 1.3)],
    'knock': [(P100 + 'wooden_01.ogg', 0, None, .8, 1), (P100 + 'wooden_02.ogg', 0, None, .8, 1), (P100 + 'wooden_03.ogg', 0, None, .8, 1),
              (COM + 'Hollow_stick_hit_(Gravity_Sound).wav', .39, None, .8, 1)],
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
    'gold': [(P80 + 'item_coins_01.ogg', 0, None, .7, 1), (P80 + 'item_coins_03.ogg', 0, None, .7, 1)],
    # ambience loops (crossfaded); played quietly under everything
    'amb_wind': [(COM + 'Wind_in_forest_(Gravity_Sound).wav', 0, 24, 1, 1)],
    'amb_forest': [(COM + 'Forest_ambience_(Gravity_Sound).wav', 0, 24, 1, 1)],
    'amb_rain': [(COM + 'Rain_on_leaves_(Gravity_Sound).wav', 0, 16, 1, 1)],
    'thunder': [(COM + 'Rhumphries_-_rbh-thunder-storm.ogg', None, None, 1, 1)],
    # hero view: a boot on grass = a soft footstep + a rustle
    'step': [[(KEN + f'footstep0{n}.ogg', 0, .3, 1, sp, {'lp': 2600}), ('=grass', (n, .22), None, .4, 1, {'at': .015})]
             for n, sp in ((0, .85), (2, .9), (4, .85), (5, .9), (6, .85), (7, .9))],
    # riding: a hoof on turf = a deep soft thump, a touch of hard edge, and the grass
    'hoof': [[(KEN + f'footstep0{n}.ogg', 0, b, 1, .62, {'lp': 1500, 'fo': .04}), (P100 + f'wooden_0{w}.ogg', .03, .2, .35, .7, {'lp': 1100}), ('=grass', (20 + n, .18), None, .22, 1, {'at': .02})]
             for n, w, b in ((1, 1, .11), (6, 2, .2), (7, 1, .2), (8, 2, .2))],
    # the Ironclad (God mode): his cannon, where it strikes, his motors, his tread
    'pulse': [[('=pulse', (n, 1.0, f), None, 1, 1)] for n, f in ((1, 1500), (2, 1350), (3, 1650))],
    'surge': [[('=surge', (n,), None, 1, 1)] for n in (4, 5, 6)],
    'servo': [[('=servo', (n,), None, 1, 1)] for n in (7, 8, 9)],
    'stomp': [[('=stomp', (n,), None, 1, 1)] for n in (10, 11, 12, 13)],
    # the Skyborn (Skyfall): rifles, ships coming down, the strike from orbit, flames, rockets, the Stasis Field, robots and radios, the cutting beam
    'rifle': [[('=rifle', (n, 3, f), None, 1, 1)] for n, f in ((21, 2100), (22, 1900), (23, 2350))],
    'drop': [[('=descent', (24,), None, 1, 1)]], 'touchdown': [[('=touchdown', (n,), None, 1, 1)] for n in (25, 26)],
    'charge': [[('=charge', (27,), None, 1, 1)]], 'strike': [[('=strike', (28,), None, 1, 1)]], 'missile': [[('=missile', (29,), None, 1, 1)]], 'stasis': [[('=stasis', (30,), None, 1, 1)]],
    'jet': [[('=jet', (n,), None, 1, 1)] for n in (31, 32, 33)], 'beam': [[('=cutter', (n,), None, 1, 1)] for n in (34, 35, 36)],
    'chirp': [[('=chirp', (n, s), None, 1, 1)] for n, s in ((37, ((900, 1300), (1500, 1100))), (38, ((1200, 1250), (900, 1700))), (39, ((1500, 1000), (1000, 1050), (1300, 1900))))],
    'radio': [[('=radio', (n, s), None, 1, 1)] for n, s in ((40, (1180, 1570)), (41, (1570, 1180)), (42, (1320, 1320)))],
    # our own horns: danger = low and long; good news = a short bright call; the end = a full fanfare or a slow falling lament
    'horn': [[('=horns', ((-10, 0, .22), (-10, .3, 1.05), (-3, .32, 1.02, .8)), {'bright': .8, 'seed': 3}, 1, 1)],
             [('=horns', ((-12, 0, .22), (-12, .3, 1.1), (-5, .32, 1.07, .8)), {'bright': .8, 'seed': 4}, 1, 1)]],
    'fanfare': [[('=horns', ((0, 0, .1), (0, .14, .1), (7, .28, .62), (4, .29, .6, .7), (0, .29, .6, .6)), {'bright': 1.15, 'seed': 5}, 1, 1)],
                [('=horns', ((2, 0, .1), (2, .14, .1), (9, .28, .62), (6, .29, .6, .7), (2, .29, .6, .6)), {'bright': 1.15, 'seed': 6}, 1, 1)]],
    'victory': [[('=horns', ((0, 0, .2), (0, .26, .1), (0, .39, .1), (4, .52, .24), (7, .8, .24), (12, 1.08, .62), (7, 1.08, .6, .7), (4, 1.08, .6, .6),
                             (9, 1.76, .26), (5, 1.76, .26, .7), (11, 2.06, .26), (7, 2.06, .26, .7), (12, 2.36, 1.5), (7, 2.37, 1.48, .8), (4, 2.37, 1.48, .7), (0, 2.37, 1.48, .8)),
                  {'bright': 1.2, 'seed': 7, 'tail': 1.2}, 1, 1)]],
    'defeat': [[('=horns', ((0, 0, .55, .8), (-4, .62, .55, .7), (-7, 1.24, 1.7, .6), (-12, 1.26, 1.7, .5)), {'bright': .5, 'seed': 8, 'tail': 1.3, 'room': .35}, 1, 1)]],
}


# Bought sounds (Humble Bundle "GameDev Market: Epic RPG Audio Bundle": Fusehive RPG SFX Library + Combat Sounds Lite).
# Their licence allows use inside the game but not sharing the raw files, so these clips go to the PRIVATE repo
# (assets/paid/sfx, published only inside the website by pages.yml). A name found here replaces the free clips of that name.
# A path with '*' takes the first N matches ('pattern|N'). Paths are relative to assets/incoming/humble.
PAID_SRC = os.path.join(ROOT, 'assets', 'incoming', 'humble')
PAID_OUT = os.path.join(ROOT, 'assets', 'paid', 'sfx')
FH = 'medieval/Fusehive-RPG_Role_Playing_Game_Sound_Effects_Library-GDM/Fusehive - RPG Role Playing Game Sound Effects Library [HQ MP3]/'
CB = 'combat/Combat Sounds - Lite/'
MO = 'monster/Creatures, Monsters, Beasts, Dragons & Dinosaurus - Fusehive [HD WAV]/*/'
# "METALLIC - 50 Impact Sound Effects" (Dark Fantasy Studio, bought on Fab): long film-like rings with the strikes somewhere inside; ML(number, second of the strike).
ML = lambda n, t, long, g=1, **o: (f'../fab/METALLIC_{n:02d}.wav', t - .004, t + long, g, 1, {'hp': 260, 'fo': long * .75, **o})
PAID = {
    'clang': [(CB + 'Weapons & Shield/Metal Weapon Clash *|8', 0, 1.2, 1, 1), (CB + 'Weapons & Shield/Shield Metal *|3', 0, 1.2, .9, 1),
              (FH + 'Sword Attack Clash*|2', 0, 1.5, 1, 1)]
             # the same blades with weight behind them: a real clash, and under it the strike and ring of heavy metal
             + [[(CB + f'Weapons & Shield/{f}', 0, 1.2, 1, sp), ML(n, t, .5, g)] for f, sp, n, t, g in (
                 ('Metal Weapon Clash *', .92, 30, 2.227, .6), ('Shield Metal *', .95, 45, 3.093, .55), ('Metal Weapon Clash *', 1.06, 17, 2.442, .6), ('Shield Metal *', 1.05, 43, 3.755, .6),
                 ('Metal Weapon Clash *', .98, 46, 2.075, .55), ('Shield Metal *', .9, 16, 1.991, .55), ('Metal Weapon Clash *', 1.1, 4, 3.36, .6))],
    # a great blow on plate armour (hero's finishers, charges): the thump you feel, the strike, and a long ring after it
    'crash': [[ML(n, t, 1.15, 1, fo=1), (CB + 'Weapons & Shield/Shield Metal *', 0, .8, .7, sp), (CB + f'Combat/Punch {p}.wav', 0, .3, .6, .8, {'hp': 120})]
              for n, t, sp, p in ((43, 3.755, .8, '1_1'), (42, .726, .85, '2_1'), (37, 2.259, .75, '1_2'), (34, 3.017, .8, '2_2'), (30, 2.227, .72, '1_1'))],
    # teeth, a hound's growl, and great wings (the creatures of God mode)
    'bite': [(MO + 'Animal BITE*|4', 0, .7, 1, 1)],
    'growl': [(FH + 'Creature Monster Voice - Rawrr*|3', 0, 1.6, 1, .9), (FH + 'Creature Monster Voice - Hurrggh*|2', 0, 1.6, 1, .9)],
    'wing': [(FH + 'Dragon Wing Flap*|4', 0, 1.1, 1, 1)],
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
    # ---- the hero's own fight (duel.js), falling, defeat, night and fire (v0.59) ----
    # a blade through the air: a rush of air with a short sword swipe in it, two of them with the ring of the steel
    'swing': [[('=air', (n, .26, 650, hi), None, .8, 1), (FH + f'Sword Attack Swipe - 0{n} *', 0, None, .8, sp, {'at': .06, 'hp': 200})]
              for n, sp, hi in ((1, .8, 2400), (2, .75, 2000), (4, .8, 2700), (5, .85, 2200), (7, .75, 2500))]
             + [[('=air', (n, .26, 650, 2300), None, .8, 1), (CB + f'Weapons & Shield/Whoosh Metal 1_{n - 10}.wav', 0, .7, .9, .9, {'at': .05, 'hp': 250})] for n in (11, 12)],
    # the big blows (last of the combo, leap, whirlwind): a broad, longer rush of air
    'heavy': [[(MO + f'Fast THROW or SWING Movement*0{n}.wav', a, a + .5, 1, 1, {'hp': 140}), ('=air', (n, .34, 350, 1300, .6), None, .7, 1)]
              for n, a in ((4, .12), (5, .22), (6, .01))],
    # steel turned aside at the right moment: the clash itself and a long bright ring
    'parry': [[(FH + f'Knife Attack Swipe*{n} *', .1, None, 1, .8, {'hp': 500}), (FH + f'Sword Attack Swipe Clash*{m} *', .09, .7, .6, 1, {'hp': 300}), ('=ring', (int(n), .95, f), None, .3, 1, {'at': .006})]
              for n, m, f in (('01', '03', 2100), ('06', '08', 1900), ('09', '03', 2300))]
             + [[(FH + f'Knife Attack Swipe*{n} *', .1, None, 1, .8, {'hp': 500}), ML(k, t, 1, .6, hp=500, fo=.9)] for n, k, t in (('01', 10, .706), ('06', 24, 1.696))],
    # a boot in the chest: a dull thump you feel, starting at once
    'kick': [[(CB + f'Combat/Punch {a}.wav', 0, .35, 1, .85, {'hp': 160}), (CB + f'Combat/Punch {b}.wav', 0, .35, .8, .8, {'hp': 300}), (MO + f'Body or Object HITTING*0{n}.wav', 0, .3, .5, .9, {'hp': 70})]
             for n, a, b in ((1, '1_2', '3_1'), (2, '3_2', '5_2'), (3, '5_1', '1_1'))],
    # a leap aside: cloth and gear
    'dodge': [[(MO + f'Fast JUMP or LEAP*0{n}.wav', 0, .7, 1, 1, {'hp': 120}), (CB + 'Weapons & Shield/Armor Foley 1_4.wav', 0, .5, .3, 1.05, {'at': .03, 'hp': 300})]
              for n in (1, 4, 5)],
    # magic gathering in the hand: a swell (played backwards) that is loudest when the spell leaves
    'cast': [[(FH + pat, a, a + .6, .8, 1, {'rev': 1, 'hp': 200, 'lp': 7000, 'fi': .6}), ('=glow', (n, .6, lo, hi), None, .7, 1)]
             for n, pat, a, lo, hi in ((1, 'MAGIC SPELL - Metal Elemental*02 *', .05, 330, 990), (2, 'Herb*Magic Noise*01 *', .2, 294, 880), (3, 'Herb*Magic Noise*02 *', .2, 370, 1110))],
    # a body in armour going down
    'fall': [[(CB + f'Combat/Body Fall {n}.wav', 0, .9, 1, .95), (m, 0, .6, .35, 1, {'at': .04, 'hp': 250})]
             for n, m in (('1_1', CB + 'Weapons & Shield/Armor Foley 1_3.wav'), ('1_3', FH + 'Sword Drop - 01 *'), ('2_4', CB + 'Weapons & Shield/Armor Foley 1_4.wav'), ('2_5', FH + 'Sword Drop - 02 *'))],
    # an arrow striking home
    'thunk': [(CB + f'{n}.wav', 0, .5, 1, .85) for n in ('Weapons & Shield/Arrow Hit 1_1', 'Weapons & Shield/Arrow Hit 1_9', 'Combat/Stab 3_1', 'Combat/Stab 3_7')],
    # one deep stroke of a bell: defeat, and quietly at nightfall; church bells ringing: victory
    'toll': [(FH + 'Bell Ring - Creepy Old Clock Gong Ding*', 0, 4.2, 1, .85, {'fo': 1.2})],
    'bells': [(FH + 'Bell Tower Rings*', 0, 7, 1, 1, {'fo': 2.5})],
    # small signs: a special attack is ready again, a wound closes / that cannot be done now
    'ready': [(FH + 'Bell Ring - Small Handheld Single Glass Twinkle - 01 *', 0, 1.1, 1, .85, {'fo': .6})],
    'deny': [(FH + 'User Interface Thud - Wood Button Clunk*', 0, .3, 1, .9, {'hp': 120}), (FH + 'User Interface Thud - Wood Button Clunk*', 0, .3, 1, .8, {'hp': 120})],
    # loops: a fire's crackle, crickets at night (the low hum is left out: a phone cannot play it anyway)
    'amb_fire': [[(FH + 'Dragon Fireball Hum*Loop*', 2, 14, .5, 1, {'hp': 500}), (FH + 'Fire Torch Hum*Loop*', 0, None, 1, 1, {'hp': 900, 'sq': .4}),
                  (FH + 'Fire Torch Hum*Loop*', 0, None, 1, .93, {'hp': 900, 'sq': .4, 'at': 5.6})]],
    'amb_night': [[(FH + 'Grassland Night Ambience*Loop 04*', 0, 14, 1, 1, {'hp': 1000, 'sq': .45}), (FH + 'Grassland Night Ambience*Loop 04*', 5, 18.2, .6, .94, {'hp': 1000, 'sq': .45, 'at': .55}),
                   (FH + 'Grassland Night Ambience*Loop 04*', 14, 28, .4, 1.07, {'hp': 1000, 'sq': .45, 'at': .9})]],
    # a real cow's calm moo out of a busy farm recording, and a second cow's longer call slowed to a relaxed pitch
    'cow': [(FH + 'Environment Select or Enter - Farm*', 1.36, 2.62, 1, 1, {'voice': (95, 150), 'fi': .12, 'fo': .12}),
            (FH + 'Environment Select or Enter - Farm*', 1.36, 2.62, 1, .87, {'voice': (95, 150), 'fi': .22, 'fo': .18}),
            (FH + 'Hot Metal on Cow*03 *', 0, 1.42, 1, .6, {'voice': (150, 480), 'fi': .12, 'fo': .12})],
}


def find(path, src):
    """The files a recipe line means: a plain path, or a pattern with '*' ('pattern|N' = the first N matches)."""
    pat, _, k = path.partition('|'); full = os.path.join(src, pat)
    return [full] if os.path.exists(full) else sorted(glob.glob(glob.escape(full).replace('[*]', '*')))[:int(k or 1)]


def voice(x, lo, hi):
    """Keep only one animal's voice (pitch between lo and hi Hz): follow its pitch and pick out the overtones, drop the rest."""
    n = int(.09 * RATE); w = np.hanning(n); at = range(0, len(x) - n, RATE // 100); f, last = [], None; k = np.arange(int(RATE / hi), int(RATE / lo))
    wr = np.fft.irfft(np.abs(np.fft.rfft(w, 8 * n)) ** 2)[:n]
    for a in at:
        r = np.fft.irfft(np.abs(np.fft.rfft(x[a:a + n] * w, 8 * n)) ** 2)[:n]; r = r / (r[0] + 1e-12) / (wr / wr[0] + .05)
        j = k[np.argmax(r[k] - (0 if last is None else .6 * np.abs(np.log2(RATE / k / last))))]; last = RATE / j if r[j] > .4 else (last or RATE / j); f.append(last)
    t = np.arange(len(x)); f = np.convolve(np.pad(np.interp(t, np.array(at) + n / 2, f), 800, 'edge'), np.ones(1601) / 1601, 'valid')
    ph = 2 * np.pi * np.cumsum(f) / RATE; N = len(x) + RATE // 2; H = 1 / np.sqrt(1 + (np.fft.fftfreq(N, 1 / RATE) / (f.mean() * .14)) ** 4); out = np.zeros(len(x))
    for h in range(1, 17):
        if h * f.max() > 4500: break
        out += 2 * np.real(np.fft.ifft(np.fft.fft(x * np.exp(-1j * h * ph), N) * H)[:len(x)] * np.exp(1j * h * ph))
    return out + .15 * band(x, 300, 1800)  # a little of the original for the breath in it


def load(path, a, b, speed, src=None):
    x, sr = sf.read(os.path.join(src or SRC, path), always_2d=True)
    x = x.mean(1)
    if a is None:  # find the loudest 4 s (a thunder clap)
        w = int(sr * .05); e = np.array([np.abs(x[i:i + w]).max() for i in range(0, len(x) - w, w)])
        k = int(e.argmax()); a = max(0, k * .05 - .3); b = a + 4
    x = x[int(a * sr):int(b * sr) if b else len(x)]
    n = int(len(x) * RATE / sr / speed)  # resample (also shifts pitch by `speed`)
    return np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x)


def layers(parts, src):
    """One recording, or several laid over each other (see CLIPS for the extras)."""
    out = np.zeros(1)
    for path, a, b, g, sp, *o in parts:
        o = o[0] if o else {}
        if path[0] == '=': x = getattr(synth, path[1:])(*a, **(b or {})); x = np.interp(np.linspace(0, len(x) - 1, int(len(x) / sp)), np.arange(len(x)), x)
        else:
            full = find(path, src)
            if not full or os.path.getsize(full[0]) == 0: print('  skip (missing)', path); return None
            if 'voice' in o:
                x = voice(load(full[0], a, b, 1), *o['voice']); n = int(len(x) / sp); x = np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x)
            else: x = load(full[0], a, b, sp)
        if o.get('hp') or o.get('lp'): x = band(x, o.get('hp'), o.get('lp'))
        if o.get('sq'): e = np.sqrt(np.convolve(x ** 2, np.ones(960) / 960, 'same')); x = x * (e / e.max() + .01) ** -o['sq']
        if o.get('rev'): x = x[::-1]
        for k, r in (('fi', 1), ('fo', -1)):
            if o.get(k): n = min(len(x), int(o[k] * RATE)); x = x.copy(); x[::r][:n] *= np.linspace(0, 1, n) ** 1.5
        x = x / (np.abs(x).max() or 1) * g; at = int(o.get('at', 0) * RATE)
        if len(out) < at + len(x): out = np.pad(out, (0, at + len(x) - len(out)))
        out[at:at + len(x)] += x
    return out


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


def takes(table, name, src):
    """Every finished clip of a name."""
    loop = name.startswith('amb_')
    for p in table[name]:
        if isinstance(p, list) or len(p) > 5: x = layers(p if isinstance(p, list) else [p], src); g = 1; got = [] if x is None else [x]
        else:
            path, a, b, g, sp = p; files = find(path, src); got = [load(f, a, b, sp) for f in files if os.path.getsize(f)]
            if not got: print('  skip (missing)', path)
        for x in got: yield finish(x, g, loop)


def cut(table, src, out, names, again):
    os.makedirs(out, exist_ok=True)
    for name in table:
        if names and name not in names: continue
        old = glob.glob(os.path.join(out, name + '_[0-9]*.m4a'))
        if old and not again: continue
        for f in old: os.unlink(f)
        for n, x in enumerate(takes(table, name, src)):
            with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as tmp:
                sf.write(tmp.name, x, RATE, subtype='PCM_16')
            dst = os.path.join(out, f'{name}_{n}.m4a')
            subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', '64000' if name.startswith('amb_') and out == OUT else '48000', tmp.name, dst], check=True)
            os.unlink(tmp.name); print(f'{dst[len(ROOT) + 1:]}: {len(x) / RATE:.2f}s {os.path.getsize(dst) // 1024} KB')
    return {n: k for n in table if (k := len(glob.glob(os.path.join(out, n + '_[0-9]*.m4a'))))}


# The battle tracks start where the drums come in: their openings are almost silent (up to a minute and a half), so a battle made
# the music quieter than peace. Kevin MacLeod, CC BY 4.0, originals in assets/incoming/music: (file, first second).
MUSIC = {'war_0': ('Five_Armies.mp3', 14.17), 'war_1': ('Heroic_Age.mp3', 4.12), 'war_2': ('Crusade.mp3', 91.93)}


def music():
    for name, (path, a) in MUSIC.items():
        x, sr = sf.read(os.path.join(ROOT, 'assets', 'incoming', 'music', path), always_2d=True); x = x[int(a * sr):]
        n = int(.04 * sr); x[:n] *= np.linspace(0, 1, n)[:, None]; dst = os.path.join(ROOT, 'assets', 'music', name + '.m4a')
        with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as tmp: sf.write(tmp.name, x, sr, subtype='PCM_16')
        subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac@32000', '-b', '64000', tmp.name, dst], check=True); os.unlink(tmp.name)
        print(f'{dst}: {len(x) / sr:.0f}s, {os.path.getsize(dst) // 1024} KB')


def main(names=(), again=False, write_list=True):
    for table, src, out in ((CLIPS, SRC, OUT), (PAID, PAID_SRC, PAID_OUT)):
        if not os.path.isdir(src) or not os.path.isdir(os.path.dirname(out)): continue
        index = cut(table, src, out, names, again)
        if write_list: json.dump(index, open(os.path.join(out, 'sfx.json'), 'w'))
        print(out[len(ROOT) + 1:] + '/sfx.json', json.dumps(index))


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if a != '--all']
    music() if '--music' in args else main(args, again=bool(sys.argv[1:]))
