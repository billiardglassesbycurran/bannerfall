"""Whole matches without graphics: the real rules (src/game.js, src/ai.js) against simulated people. 100 matches take about 3 minutes.
   python3 tools/matches/run.py SUITES TAG [ROOT] [how many at once]     e.g.  python3 tools/matches/run.py S0x16,K1x20,K2x20,W2x20 mine
   python3 tools/matches/run.py SUITES TAG show                          (the summary again)
Suites: strength (S = Squire, K = Knight, W = Warlord), who plays (0 = first match ever, 1 = average, 2 = good, 3 = does little, 4 = expert), xN = matches;
G8K1x10 = mission 8 of the campaign (1 to 12) on Knight with player 1; MK1x20 = Skyfall, you lead the Skyborn; FK1x20 = Skyfall, you fight against them; C10 = Castle mode on Knight with player 0, V10 = the same in Survival; R = other maps. ROOT = a copy of the game with other numbers (default: this one).
The people (when they build, train, attack) are described in people.js. Results: tools/test-output/matches/TAG/*.json"""
import sys, json, os, subprocess, concurrent.futures as cf, statistics as st
D = os.path.dirname(os.path.abspath(__file__)) + '/'; WT = os.path.dirname(os.path.dirname(D[:-1])); OUT = WT + '/tools/test-output/matches/'
C = ['franks', 'romans', 'chinese', 'norse', 'mongols']; S = ['balanced', 'rusher', 'boomer', 'raider', 'fortress']; M = ['riverlands', 'highland', 'forest', 'sea', 'random,3', 'random,11', 'random,5', 'random,8']
def suite(n):
    J = []; add = lambda **k: J.append({**dict(seed=len(J) + 1, civ=C[len(J) % 5], eciv=C[(len(J) * 2 + 1) % 5] if (len(J) * 2 + 1) % 5 != len(J) % 5 else C[(len(J) + 2) % 5], until=3000), **k})
    d = {'S': 0, 'K': 1, 'W': 2}.get(n[0]); 
    if d is not None and n[1:].split('x')[0].isdigit():   # e.g. S0, K2, W4, K2x20 (matches)
        b, k = (n[1:].split('x') + ['8' if d == 0 else '20'])[:2]
        for i in range(int(k)): add(diff=d, bot='human' + b, map=M[i % 4], style=None if d == 0 else S[(i + i // 5) % 5])
    if n[0] in 'MF' and n[1] in 'SKW':   # Skyfall. MK1x20 = you are the Skyborn (Knight, average player), FK1x20 = they are your foe
        b, k = n[2:].split('x'); d = 'SKW'.index(n[1])
        for i in range(int(k)): add(diff=d, bot='human' + b, map=['riverlands', 'highland', 'forest', 'random,3', 'random,11'][i % 5], style=S[(i + i // 5) % 5] if d and n[0] == 'M' else None); J[-1]['civ' if n[0] == 'M' else 'eciv'] = 'skyborn'
    if n[0] == 'G':   # a mission of the campaign
        import re; mi, d, b, k = re.match(r'G(\d+)([SKW])(\d)x(\d+)', n).groups(); mp = re.findall(r"map: '(\w+)'", open(WT + '/src/campaign.js').read() + open(WT + '/src/skymissions.js').read())[int(mi) - 1]
        for i in range(int(k)): add(diff='SKW'.index(d), bot='human' + b, map=mp, mission=int(mi) - 1, style=None, until=2400)
    if n[:2] == 'SN': [add(diff=int(n[2:] or 0), bot='none', map=M[i % 4], until=2700) for i in range(4)]
    if n[:1] == 'P': [add(diff=int(n[1]), bot='human' + n[2], map=M[i % 4], opt={'passive': 1}, until=2700, style='balanced') for i in range(4)]
    if n == 'R': [add(diff=d_, bot=b, map=m, style=None if d_ == 0 else S[(i + d_) % 5]) for i, m in enumerate(M[4:]) for d_, b in ((0, 'human1'), (1, 'human2'), (2, 'human2'))]
    if n[0] == 'C' and n[1:].isdigit(): [add(diff=int(n[1]), bot='human' + n[2], map=M[i % 4], mode='castle', style=None if n[1] == '0' else S[i % 5]) for i in range(8)]
    if n[0] == 'V' and n[1:].isdigit(): [add(diff=int(n[1]), bot='human' + n[2], map=M[i % 4], mode='survival', opt={'passive': 1}, until=2400) for i in range(8)]
    if n[0] == 'T' and n[1:].isdigit(): [add(diff=int(n[1]), bot='human' + n[2], map=m, style=s, civ='franks', eciv='romans') for s in S for m in M[:3]]
    if os.environ.get('STYLE'): J = [{**j, 'style': os.environ['STYLE']} for j in J]
    if os.environ.get('ECIV'): J = [{**j, 'eciv': os.environ['ECIV'], 'civ': j['civ'] if j['civ'] != os.environ['ECIV'] else 'franks'} for j in J]
    if os.environ.get('MAPS'): J = [j for j in J if j['map'] in os.environ['MAPS'].split('+')]
    return J
def one(a):
    n, i, kw, tag, root = a; out = f'{OUT}{tag}/{n}_{i:02d}.json'; os.makedirs(os.path.dirname(out), exist_ok=True)
    try: r = subprocess.run(['nice', '-n', '5', 'node', D + 'sim.mjs', json.dumps({**kw, 'out': out})], env={**os.environ, 'BF_ROOT': root}, capture_output=True, text=True, timeout=900)
    except subprocess.TimeoutExpired: json.dump({'fail': 'TIMEOUT', 'kw': kw}, open(out, 'w')); return n, i
    if r.returncode: json.dump({'fail': (r.stderr or r.stdout)[-600:], 'kw': kw}, open(out, 'w'))
    return n, i
def load(tag, n): return [json.load(open(f'{OUT}{tag}/{f}')) for f in sorted(os.listdir(f'{OUT}{tag}')) if f.startswith(n + '_')]
def at(r, T):
    for s in r['samples']:
        if s['t'] >= T: return s
def row(r):
    if 'fail' in r: return 'FAIL ' + r['fail'][-400:] + str(r['kw'])
    k = r['kw']; f = lambda t: ' '.join(f"{x['t']}({x['max']})" for x in r['fights'][t][:9])
    ec = lambda w: ' '.join(f"{at(r, T)[w]['p']}/{at(r, T)[w]['m']}" for T in (180, 300, 420, 600, 900, 1200, 1800, 2400) if at(r, T))
    return f"{k['diff']} {k['bot'][:8]:8s} {k['map'][:10]:10s} {(r['style'] or '')[:8]:8s} {k['civ'][:3]}v{k['eciv'][:3]} {r['heroKind'][0][:3]}/{r['heroKind'][1][:3]} | {str({'win': 'HUMAN', 'lose': 'AI', None: 'open'}[r['over']]):5s} {r['t'] // 60:2d}:{r['t'] % 60:02d} | ages {r['ages'][1][1:]} / {r['ages'][0][1:]} | AI {ec('e')} | HU {ec('h')} | at us [{f(1)}] at ai [{f(0)}] | kills h{r['kills'][0]} a{r['kills'][1]} peas- h{r['lostP'][0]} a{r['lostP'][1]} heroes- h{len(r['heroDead'][0])} a{len(r['heroDead'][1])} | {r['cpu']} {(r['worst'][:1] or [''])[0]} {r['err'] or ''}"
def summ(tag, n, full=True):
    R = load(tag, n); ok = [r for r in R if 'fail' not in r]
    if full: [print(' ', row(r)) for r in R]
    if not ok: return
    w = sum(r['over'] == 'win' for r in ok); l = sum(r['over'] == 'lose' for r in ok); o = len(ok) - w - l
    avg = lambda f: round(st.mean(f), 1) if f else None; med = lambda f: round(st.median(f)) if f else None
    a = lambda i: med([r['ages'][1][i] for r in ok if len(r['ages'][1]) > i and r['ages'][1][i]])
    first = [r['fights'][1][0]['t'] for r in ok if r['fights'][1]]
    p = lambda T, k, w='e': avg([at(r, T)[w][k] for r in ok if at(r, T)])
    idle = avg([sum(s['e'][x] for x in 'fwgs') for r in ok for s in r['samples'] if s['t'] >= 420])
    midle = avg([s['e']['midle'] / max(1, s['e']['m']) for r in ok for s in r['samples'] if s['t'] >= 420 and s['e']['m'] >= 5])
    late = sum(r['t'] >= 2400 for r in ok); wt = [r['t'] / 60 for r in ok if r['over'] == 'win']; lt = [r['t'] / 60 for r in ok if r['over'] == 'lose']
    print(f"## {tag}/{n}: human {w} ai {l} open {o} (of {len(ok)}, over 40 min: {late}) | won at {med(wt)} [{round(min(wt)) if wt else '-'}-{round(max(wt)) if wt else '-'}] lost at {med(lt)} [{round(min(lt)) if lt else '-'}-{round(max(lt)) if lt else '-'}] min | AI ages {a(1)} {a(2)} {a(3)} | AI p/m 5m {p(300,'p')}/{p(300,'m')} 10m {p(600,'p')}/{p(600,'m')} 15m {p(900,'p')}/{p(900,'m')} | HU 5m {p(300,'p','h')}/{p(300,'m','h')} 10m {p(600,'p','h')}/{p(600,'m','h')} 15m {p(900,'p','h')}/{p(900,'m','h')} | first raid med {med(first)} min {min(first) if first else None}, raids/match {avg([len(r['fights'][1]) for r in ok])} | res lying {idle} | army idle {midle} | step game {avg([r['cpu'][0] for r in ok])} ai {avg([r['cpu'][1] for r in ok])} worst {max([max(x[0], x[1]) for r in ok for x in r['worst'][:1]] or [0])} ai worst {max([x[1] for r in ok for x in r['worst']] or [0])}")
if __name__ == '__main__':
    names, tag = sys.argv[1].split(','), sys.argv[2]
    if len(sys.argv) > 3 and sys.argv[3] == 'show': [summ(tag, n) for n in names]; sys.exit()
    root = os.path.abspath(sys.argv[3]) if len(sys.argv) > 3 else WT; par = int(sys.argv[4]) if len(sys.argv) > 4 else 8
    J = [(n, i, kw, tag, root) for n in names for i, kw in enumerate(suite(n))]
    for n in names:
        if os.path.isdir(f'{OUT}{tag}'): [os.remove(f'{OUT}{tag}/{f}') for f in os.listdir(f'{OUT}{tag}') if f.startswith(n + '_')]
    with cf.ThreadPoolExecutor(par) as ex: list(ex.map(one, J))
    for n in names: summ(tag, n)
