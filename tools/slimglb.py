#!/usr/bin/env python3
"""Makes the pictures inside .glb models smaller, without Blender and without touching the shape.

    ~/.local/bannerfall-tools/bin/python tools/slimglb.py assets/models/cog.glb [more.glb ...] [--bump 512]

A colour picture stored as PNG becomes a JPEG when nothing in it is really see-through (the game cuts at half opacity), and bump maps
wider than --bump pixels are scaled down to that. Run tools/art.py afterwards.
"""
import io, json, struct, sys
from PIL import Image


def slim(path, bump):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); start = 20 + n + 8; views = j['bufferViews']
    data = [b[start + v.get('byteOffset', 0):start + v.get('byteOffset', 0) + v['byteLength']] for v in views]
    normal = {j['textures'][m['normalTexture']['index']]['source'] for m in j.get('materials', []) if 'normalTexture' in m}
    for i, im in enumerate(j.get('images', [])):
        k = im.get('bufferView'); p = k is not None and Image.open(io.BytesIO(data[k])); big = p and i in normal and max(p.size) > bump
        if not p or not (big or (p.format == 'PNG' and ('A' not in p.mode or p.getchannel('A').getextrema()[0] >= 128))): continue
        if big: p = p.convert('RGB').resize([max(1, round(s * bump / max(p.size))) for s in p.size], Image.LANCZOS)
        o = io.BytesIO(); p.convert('RGB').save(o, 'JPEG', quality=86, optimize=True, subsampling=0 if i in normal else 2)
        if len(o.getvalue()) < len(data[k]): data[k] = o.getvalue(); im['mimeType'] = 'image/jpeg'
    out = b''
    for v, d in zip(views, data): v['byteOffset'], v['byteLength'] = len(out), len(d); out += d + b'\0' * (-len(d) % 4)
    j['buffers'][0]['byteLength'] = len(out); t = json.dumps(j, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4)
    whole = struct.pack('<4sII', b'glTF', 2, 28 + len(t) + len(out)) + struct.pack('<I4s', len(t), b'JSON') + t + struct.pack('<I4s', len(out), b'BIN\0') + out
    print(f'{path}: {len(b) / 1e6:.2f} -> {len(whole) / 1e6:.2f} MB'); open(path, 'wb').write(whole)


if __name__ == '__main__':
    a = sys.argv[1:]; bump = 512
    if '--bump' in a: i = a.index('--bump'); bump = int(a[i + 1]); del a[i:i + 2]
    for f in a: slim(f, bump)
