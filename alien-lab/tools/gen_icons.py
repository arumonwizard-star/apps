<<<<<<< HEAD
# Alien Lab 書類・フォルダ・バックアップ用アイコンの生成。顔は build/icon.png から切り出して全部同じものにする
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
B = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app', 'build')
S = 1024
app = Image.open(os.path.join(B, 'icon.png')).convert('RGBA')
a = np.array(app).astype(int)
g = (a[:, :, 1] - a[:, :, 0] > 50) & (a[:, :, 1] > 120)
ys, xs = np.where(g)
x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
cx, cy, rx, ry = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2 + 1, (y1 - y0) / 2 + 1
SS = 4
m = Image.new('L', (S * SS, S * SS), 0)
ImageDraw.Draw(m).ellipse([(cx - rx) * SS, (cy - ry) * SS, (cx + rx) * SS, (cy + ry) * SS], fill=255)
m = m.resize((S, S), Image.LANCZOS)
face = Image.new('RGBA', (S, S), (0, 0, 0, 0)); face.paste(app, (0, 0), m)
face = face.crop((int(x0 - 2), int(y0 - 2), int(x1 + 3), int(y1 + 3)))
def put_face(canvas, center, width, gray=False):
    f = face.resize((width, int(width * face.height / face.width)), Image.LANCZOS)
    if gray:
        px = np.array(f).astype(float); l = px[:, :, :3].mean(axis=2, keepdims=True); px[:, :, :3] = l * 0.8 + 20; f = Image.fromarray(px.astype('uint8'), 'RGBA')
    canvas.alpha_composite(f, (int(center[0] - f.width / 2), int(center[1] - f.height / 2)))
def grad(w, h, c1, c2):
    t = np.linspace(0, 1, h)[:, None, None]; c1 = np.array(c1)[None, None, :]; c2 = np.array(c2)[None, None, :]
    return Image.fromarray(np.repeat((c1 * (1 - t) + c2 * t), w, axis=1).astype('uint8'), 'RGB').convert('RGBA')
def shape(draw_fn, size=(S, S)):
    m = Image.new('L', (size[0] * SS, size[1] * SS), 0); draw_fn(ImageDraw.Draw(m), SS); return m.resize(size, Image.LANCZOS)
BG1, BG2 = (0x1f, 0x2a, 0x25), (0x0e, 0x15, 0x12)
def doc(backup=False):
    c = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    edge = (0xe0, 0xa8, 0x40) if backup else (0x7d, 0xff, 0xa8)
    edge2 = (0xb8, 0x80, 0x28) if backup else (0x3f, 0xcf, 0x7a)
    outer = shape(lambda d, s: d.rounded_rectangle([212 * s, 92 * s, 812 * s, 932 * s], 34 * s, fill=255))
    inner = shape(lambda d, s: d.rounded_rectangle([224 * s, 104 * s, 800 * s, 920 * s], 24 * s, fill=255))
    c.paste(grad(S, S, edge, edge2), (0, 0), outer)
    c.paste(grad(S, S, BG1, BG2), (0, 0), inner)
    put_face(c, (512, 400), 300, gray=backup)
    lines = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ld = ImageDraw.Draw(lines)
    for x, y, w in [(312, 700, 400), (312, 760, 400), (312, 820, 250)]: ld.rounded_rectangle([x, y, x + w, y + 14], 7, fill=edge + (190,))
    c.alpha_composite(lines)
    if backup:  # 右下に「戻る」矢印の丸バッジ
        d = ImageDraw.Draw(c)
        bx, by, r = 760, 840, 120
        d.ellipse([bx - r, by - r, bx + r, by + r], fill=(0xe0, 0xa8, 0x40, 255), outline=(0x0e, 0x15, 0x12, 255), width=10)
        d.arc([bx - 62, by - 62, bx + 62, by + 62], start=40, end=330, fill=(0x0e, 0x15, 0x12, 255), width=20)
        d.polygon([(bx + 62 - 8, by - 20), (bx + 62 + 32, by - 12), (bx + 62 + 6, by - 62)], fill=(0x0e, 0x15, 0x12, 255))
    return c
def folder():
    c = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    def fn(d, s):
        pts = lambda l: [(x * s, y * s) for x, y in l]
        d.rounded_rectangle([110 * s, 262 * s, 914 * s, 850 * s], 60 * s, fill=255)
        d.rounded_rectangle([110 * s, 190 * s, 330 * s, 400 * s], 60 * s, fill=255)
        d.polygon(pts([(200, 190), (385, 190), (415, 198), (432, 214), (470, 262), (200, 262)]), fill=255)
    c.paste(grad(S, S, (0x22, 0x2d, 0x28), (0x12, 0x19, 0x16)), (0, 0), shape(fn))
    put_face(c, (512, 566), 340)
    return c
def icns(im, dst):
    im.save(dst, sizes=[(16, 16), (32, 32), (64, 64), (128, 128), (256, 256), (512, 512), (1024, 1024)])
d, b, f = doc(), doc(True), folder()
d.save(os.path.join(B, 'doc.png')); b.save(os.path.join(B, 'backup.png'))
icns(d, os.path.join(B, 'alienlab.icns')); icns(b, os.path.join(B, 'backup.icns')); icns(f, os.path.join(B, 'folder.icns'))
=======
# Alien Lab アイコン生成（細い線画のエイリアン）。python3 gen_icons.py で build/ 配下を更新する
import subprocess, os
from PIL import Image
B = os.path.join(os.path.dirname(__file__), '..', 'app', 'build')
G1, G2 = '#7dffa8', '#3fcf7a'
def alien(cx, cy, s, sw=13):
    # 顔: 縦長で顎が細い。目: 細くつり上がった切れ長
    t = f'translate({cx} {cy}) scale({s}) translate(-512 -520)'
    return f'''<g transform="{t}" fill="none" stroke="url(#g)" stroke-linecap="round" stroke-linejoin="round">
<path d="M512 200 C650 200 735 330 718 480 C706 610 610 790 512 850 C414 790 318 610 306 480 C289 330 374 200 512 200 Z" stroke-width="{sw}"/>
<path d="M352 452 C392 432 468 478 486 548 C436 560 372 516 352 452 Z" fill="url(#g)" stroke-width="4"/>
<path d="M672 452 C632 432 556 478 538 548 C588 560 652 516 672 452 Z" fill="url(#g)" stroke-width="4"/>
<path d="M492 640 L496 650 M532 640 L528 650" stroke-width="7"/>
<path d="M486 726 C504 736 520 736 538 726" stroke-width="7"/></g>'''
DEFS = f'<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{G1}"/><stop offset="1" stop-color="{G2}"/></linearGradient><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f2a25"/><stop offset="1" stop-color="#0e1512"/></linearGradient></defs>'
def svg(body): return f'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">{DEFS}{body}</svg>'
app = svg('<rect x="100" y="100" width="824" height="824" rx="185" fill="url(#bg)"/>' + alien(512, 512, 0.98))
# 書類: 角の折れていない縦長の紙
doc = svg('<rect x="212" y="92" width="600" height="840" rx="34" fill="url(#bg)" stroke="url(#g)" stroke-width="12"/>' + alien(512, 430, 0.5, 20) +
          ''.join(f'<rect x="{x}" y="{y}" width="{w}" height="14" rx="7" fill="url(#g)" opacity=".75"/>' for x, y, w in [(312, 700, 400), (312, 760, 400), (312, 820, 250)]))
# フォルダ
fol = svg('<path d="M110 250 C110 210 135 190 170 190 H380 C410 190 425 200 440 220 L470 262 H860 C895 262 914 285 914 320 V790 C914 830 890 850 855 850 H170 C135 850 110 830 110 790 Z" fill="url(#bg)" stroke="url(#g)" stroke-width="10"/>' + alien(512, 580, 0.5, 20))
def png(name, s):
    p = os.path.join('/tmp', name + '.svg'); open(p, 'w').write(s)
    out = os.path.join('/tmp', name + '.png'); subprocess.check_call(['rsvg-convert', '-w', '1024', '-h', '1024', p, '-o', out]); return out
def icns(png_path, dst):
    im = Image.open(png_path).convert('RGBA'); im.save(dst, sizes=[(16, 16), (32, 32), (64, 64), (128, 128), (256, 256), (512, 512), (1024, 1024)])
a = png('al_app', app); d = png('al_doc', doc); f = png('al_fol', fol)
Image.open(a).save(os.path.join(B, 'icon.png'))
Image.open(d).save(os.path.join(B, 'doc.png')); icns(d, os.path.join(B, 'alienlab.icns')); icns(f, os.path.join(B, 'folder.icns'))
>>>>>>> d35afd2 (プレビュー下の台本/聞き取り切替ボタンを削除)
print('ok')
