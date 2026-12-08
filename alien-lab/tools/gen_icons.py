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
print('ok')
