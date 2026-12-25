#!/usr/bin/env python3
"""Fingerprints of the art, so that an update only downloads the files that have changed.

    python3 tools/art.py           writes assets/files.json: one line per file in assets/ (and assets/paid) with a short fingerprint of its contents
    python3 tools/art.py --check   says whether that file is up to date (exit code 1 when it isn't); tools/sweep.py does this too

Run it after changing anything in assets/. The website is published with a fresh one anyway (.github/workflows/pages.yml), so a forgotten run can't
hurt players. sw.js (the offline helper) keeps every file on the phone under its fingerprint and fetches it again only when that changes.
"""
import hashlib, json, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
ART, LIST = ROOT / 'assets', ROOT / 'assets/files.json'
# not part of the game (raw downloads, texts), always fetched fresh (turn.json), or streamed by the browser itself (music)
SKIP = {'incoming', 'music', 'files.json', 'turn.json'}


def fingerprints():
    out, todo = {}, [ART]
    while todo:
        for p in sorted(todo.pop().iterdir()):
            if p.name in SKIP or p.name.startswith('.') or p.suffix == '.md': continue
            if p.is_dir(): todo.append(p)  # (assets/paid may be a link to a folder)
            else: out[p.relative_to(ART).as_posix()] = hashlib.sha256(p.read_bytes()).hexdigest()[:12]
    return dict(sorted(out.items()))


def stale():
    """The files whose fingerprint is missing or wrong. Files of the private folder count only when it is here."""
    try: old = json.loads(LIST.read_text())
    except (OSError, ValueError): return ['assets/files.json is missing or unreadable']
    new, paid = fingerprints(), (ART / 'paid').is_dir()
    return sorted(k for k in {*old, *new} if old.get(k) != new.get(k) and (paid or not k.startswith('paid/')))


if __name__ == '__main__':
    if '--check' in sys.argv:
        bad = stale()
        if bad: print(f'assets/files.json is out of date ({len(bad)}: {", ".join(bad[:4])}{"..." if len(bad) > 4 else ""}). Run: python3 tools/art.py'); sys.exit(1)
        print('assets/files.json is up to date.')
    else:
        F = fingerprints(); LIST.write_text('{\n' + ',\n'.join(f'{json.dumps(k)}:{json.dumps(v)}' for k, v in F.items()) + '\n}\n')
        print(f'{len(F)} files, {LIST.stat().st_size / 1000:.1f} kB list')
