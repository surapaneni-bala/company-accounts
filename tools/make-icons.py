# Draws the app icon at the sizes phones need, the wide logo (logo-wide.png): the company's "B" mark on white, cut from private/brand/logo.png,
# and the slips' watermark (watermark.png): the faint "B" cut from the letterhead
# (those files are the owner's and stay out of the public repo; only the finished pictures are published).
# Without it, a plain ledger icon is drawn instead.
# Usage: python3 tools/make-icons.py   (needs Pillow)
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'src'
LOGO = ROOT / 'private' / 'brand' / 'logo.png'
LETTERHEAD = ROOT / 'private' / 'brand' / 'letterhead-original-logo.png'
MARK_RIGHT = 0.293  # the B mark is the left part of the logo, before the words start (fraction of the width)
INK, PAPER, GREEN = '#1B2232', '#F3EFE7', '#0E7C57'
NIGHT_NAVY, NIGHT_ORANGE = (143, 152, 255), (245, 130, 53)

def mark():
    logo = Image.open(LOGO).convert('RGBA')
    part = logo.crop((0, 0, int(logo.width * MARK_RIGHT), logo.height))
    return part.crop(part.getbbox())  # just the ink

def logo_icon(size, m):
    big = size * 4
    im = Image.new('RGB', (big, big), 'white')
    k = big * 0.72 / max(m.width, m.height)  # leave room: phones round off the corners
    m2 = m.resize((round(m.width * k), round(m.height * k)), Image.LANCZOS)
    im.paste(m2, ((big - m2.width) // 2, (big - m2.height) // 2), m2)
    return im.resize((size, size), Image.LANCZOS)

def ledger_icon(size):
    big = size * 4  # draw large, then shrink for smooth edges
    s = big / 512
    im = Image.new('RGB', (big, big), INK)
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([150 * s, 110 * s, 362 * s, 402 * s], radius=30 * s, fill=PAPER)
    for y, x2 in [(175, 322), (225, 322), (275, 280)]:
        d.rounded_rectangle([190 * s, y * s, x2 * s, (y + 20) * s], radius=10 * s, fill=INK)
    cx, cy, r = 345 * s, 355 * s, 66 * s
    d.ellipse([cx - r - 12 * s, cy - r - 12 * s, cx + r + 12 * s, cy + r + 12 * s], fill=INK)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=GREEN)
    d.rounded_rectangle([cx - 32 * s, cy - 9 * s, cx + 32 * s, cy + 9 * s], radius=9 * s, fill='white')
    d.rounded_rectangle([cx - 9 * s, cy - 32 * s, cx + 9 * s, cy + 32 * s], radius=9 * s, fill='white')
    return im.resize((size, size), Image.LANCZOS)

# the logo at night (Settings, Appearance): the same two colours, only the navy lighter so that it can be read. No white in it,
# and not all of it in orange (owner, 28 and 31 Dec 2026)
def night_logo():
    im = Image.open(OUT / 'logo-wide.png').convert('RGBA')
    navy, orange = (43, 43, 124), (233, 90, 8)
    way = [o - n for n, o in zip(navy, orange)]
    length, px = sum(w * w for w in way), im.load()
    for y in range(im.height):
        for x in range(im.width):
            *c, a = px[x, y]
            t = max(0, min(1, sum((v - n) * w for v, n, w in zip(c, navy, way)) / length))  # 0 navy, 1 orange: soft edges stay soft
            px[x, y] = tuple(round(n + (o - n) * t) for n, o in zip(NIGHT_NAVY, NIGHT_ORANGE)) + (a,)
    im.save(OUT / 'logo-wide-dark.png', optimize=True)
    print('wrote logo-wide-dark.png')

m = mark() if LOGO.exists() else None
if LOGO.exists():  # the whole logo (mark and words) for the app's headings and slips without a letterhead
    full = Image.open(LOGO).convert('RGBA')
    full = full.crop(full.getbbox())
    full.resize((round(full.width * 180 / full.height), 180), Image.LANCZOS).save(OUT / 'logo-wide.png', optimize=True)
    print('wrote logo-wide.png')
    night_logo()
if LETTERHEAD.exists():  # the letterhead's faint "B", cut to its ink (between the header and the address strip)
    lh = Image.open(LETTERHEAD).convert('RGB')
    band = lh.crop((0, int(lh.height * 0.18), lh.width, int(lh.height * 0.9)))
    band.crop(band.convert('L').point(lambda v: 255 if v < 250 else 0).getbbox()).save(OUT / 'watermark.png', optimize=True)
    print('wrote watermark.png')
for name, size in [('icon-192.png', 192), ('icon-512.png', 512), ('apple-touch-icon.png', 180)]:
    (logo_icon(size, m) if m else ledger_icon(size)).save(OUT / name)
    print('wrote', name, '(company mark)' if m else '(ledger)')
