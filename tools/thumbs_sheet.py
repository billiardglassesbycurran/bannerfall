"""Tile the pictures from tools/blender/thumbs.py into one contact sheet with names (and size/triangles from index.json).

  ~/.local/bannerfall-tools/bin/python tools/thumbs_sheet.py <thumbs folder> <out.png> [index.json] [columns]
"""
import json, os, sys
from PIL import Image, ImageDraw

src, out = sys.argv[1], sys.argv[2]
index = json.load(open(sys.argv[3])) if len(sys.argv) > 3 and os.path.exists(sys.argv[3]) else {}
cols = int(sys.argv[4]) if len(sys.argv) > 4 else 8
names = sorted(f[:-4] for f in os.listdir(src) if f.endswith('.png'))
T, H = 256, 34
rows = (len(names) + cols - 1) // cols
sheet = Image.new('RGB', (cols * T, rows * (T + H)), (30, 30, 30))
d = ImageDraw.Draw(sheet)
for i, n in enumerate(names):
    x, y = i % cols * T, i // cols * (T + H)
    sheet.paste(Image.open(os.path.join(src, n + '.png')).convert('RGB').resize((T, T)), (x, y))
    info = index.get(n, {})
    d.text((x + 4, y + T + 2), n[:40], fill=(255, 255, 255))
    if info:
        s = info['size']
        d.text((x + 4, y + T + 17), f"{s[0]:.0f}x{s[2]:.0f}m h{s[1]:.0f}  {info['tris'] // 1000}k tris", fill=(200, 200, 120))
sheet.save(out)
print(out, len(names))
