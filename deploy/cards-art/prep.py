"""Turn the ChatGPT pictures (P1.png …) into public/bd/cards/<code>.webp.

Usage: python3 -I prep.py <in-dir> <out-dir>
- a picture without transparency gets its white/flat background removed (flood fill from the edges,
  so white inside the drawing stays)
- trimmed to the drawing, longest side 768 px, WebP q85 with alpha
"""
import sys, pathlib
from collections import deque
from PIL import Image

src, dst = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
dst.mkdir(parents=True, exist_ok=True)
TOL = 26

def cut_background(im):
    im = im.convert("RGBA")
    w, h = im.size
    px = im.load()
    corners = [px[0, 0], px[w - 1, 0], px[0, h - 1], px[w - 1, h - 1]]
    if min(c[3] for c in corners) < 250:
        return im  # already transparent
    bg = tuple(sorted(c[i] for c in corners)[1] for i in range(3))
    near = lambda c: abs(c[0] - bg[0]) + abs(c[1] - bg[1]) + abs(c[2] - bg[2]) < TOL * 3
    seen = bytearray(w * h)
    q = deque([(x, y) for x in range(w) for y in (0, h - 1)] + [(x, y) for y in range(h) for x in (0, w - 1)])
    while q:
        x, y = q.popleft()
        i = y * w + x
        if seen[i] or not near(px[x, y]):
            continue
        seen[i] = 1
        r, g, b, _ = px[x, y]
        px[x, y] = (r, g, b, 0)
        if x > 0: q.append((x - 1, y))
        if x < w - 1: q.append((x + 1, y))
        if y > 0: q.append((x, y - 1))
        if y < h - 1: q.append((x, y + 1))
    return im

# pictures that replace each other in place keep one shared frame
GROUPS = [("F1", "F2", "F3"), ("B1", "B2")]
pics = {}
for f in sorted(src.iterdir()):
    if f.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp"):
        continue
    code = f.stem.upper().split()[0].split("_")[0].split("-")[0]
    pics[code] = cut_background(Image.open(f))
boxes = {c: im.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox() for c, im in pics.items()}
for g in GROUPS:
    have = [c for c in g if boxes.get(c)]
    if len(have) > 1 and len({pics[c].size for c in have}) == 1:
        u = (min(boxes[c][0] for c in have), min(boxes[c][1] for c in have), max(boxes[c][2] for c in have), max(boxes[c][3] for c in have))
        for c in have:
            boxes[c] = u
for code, im in pics.items():
    if boxes[code]:
        im = im.crop(boxes[code])
    im.thumbnail((768, 768), Image.LANCZOS)
    out = dst / f"{code}.webp"
    im.save(out, "WEBP", quality=85, method=6)
    print(code, im.size, out.stat().st_size // 1024, "KB")
