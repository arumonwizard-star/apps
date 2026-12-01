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
print('ok')
