# Generates the launcher icons and splash (run once locally; PNGs are committed)
from PIL import Image, ImageDraw, ImageFont
import os
def base(S, pad=0.0, bg=True):
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if bg:
        # diagonal gradient purple -> pink
        g = Image.new('RGBA', (S, S))
        gp = g.load()
        for y in range(S):
            for x in range(S):
                t = (x + y) / (2 * S)
                gp[x, y] = (int(124 + (255 - 124) * t), int(92 + (92 - 92) * t), int(255 + (138 - 255) * t), 255)
        im.paste(g, (0, 0))
    k = S * (1 - 2 * pad)
    o = S * pad
    # die
    dw = k * 0.56
    dx, dy = o + k * 0.12, o + k * 0.30
    d.rounded_rectangle([dx, dy, dx + dw, dy + dw], radius=dw * 0.2, fill=(255, 255, 255, 255))
    r = dw * 0.09
    for px, py in [(0.27, 0.27), (0.73, 0.27), (0.5, 0.5), (0.27, 0.73), (0.73, 0.73)]:
        cx, cy = dx + dw * px, dy + dw * py
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(229, 72, 77, 255) if (px, py) == (0.5, 0.5) else (30, 30, 50, 255))
    # knight
    f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', int(k * 0.46))
    d.text((o + k * 0.50, o + k * 0.12), '♞', font=f, fill=(20, 18, 40, 255), stroke_width=max(2, int(k * 0.02)), stroke_fill=(255, 255, 255, 255))
    return im
out = 'assets/android'
sizes = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
big = base(512)
mask = Image.new('L', (512, 512), 0); ImageDraw.Draw(mask).rounded_rectangle([0, 0, 511, 511], radius=110, fill=255)
sq = Image.new('RGBA', (512, 512), (0, 0, 0, 0)); sq.paste(big, (0, 0), mask)
rmask = Image.new('L', (512, 512), 0); ImageDraw.Draw(rmask).ellipse([0, 0, 511, 511], fill=255)
rnd = Image.new('RGBA', (512, 512), (0, 0, 0, 0)); rnd.paste(big, (0, 0), rmask)
fg = base(432, pad=0.2, bg=False)
for k, s in sizes.items():
    dd = f'{out}/mipmap-{k}'; os.makedirs(dd, exist_ok=True)
    sq.resize((s, s), Image.LANCZOS).save(f'{dd}/ic_launcher.png')
    rnd.resize((s, s), Image.LANCZOS).save(f'{dd}/ic_launcher_round.png')
    fg.resize((int(s * 2.25), int(s * 2.25)), Image.LANCZOS).save(f'{dd}/ic_launcher_foreground.png')
os.makedirs(f'{out}/drawable', exist_ok=True)
sp = Image.new('RGBA', (1080, 1920), (15, 18, 32, 255))
sp.paste(sq.resize((360, 360), Image.LANCZOS), (360, 700), sq.resize((360, 360), Image.LANCZOS))
sp.save(f'{out}/drawable/splash.png')
sq.save('assets/icon-512.png')
print('icons done')
