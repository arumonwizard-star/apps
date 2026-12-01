# Alien Lab アイコン生成。python3 gen_icons.py [A|B|C|D] で build/ 配下を更新（元の配色: 緑の顔＋黒い目＋暗い背景）
import subprocess, os, sys
from PIL import Image
B = os.path.join(os.path.dirname(__file__), '..', 'app', 'build')
# 顔の形: (幅, 高さ, 顎のとがり 1=丸い〜0.3=とがる, 最大幅の位置)
SHAPES = {'A': (500, 570, 1.00, .50), 'B': (495, 580, .78, .48), 'C': (490, 590, .62, .46), 'D': (510, 580, .70, .44)}
DEFS = '''<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#62e48c"/><stop offset="1" stop-color="#32a95c"/></linearGradient>
<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#222d28"/><stop offset="1" stop-color="#131a17"/></linearGradient></defs>'''
def face(key):
    w, h, c, wp = SHAPES[key]; cx, cy = 512, 512; y0 = cy - h/2; y1 = cy + h/2; yw = y0 + wp*h; r = w/2
    k = .5523; a = yw - y0; b = y1 - yw
    R = f'C{cx+k*r:.1f} {y0:.1f} {cx+r:.1f} {yw-k*a:.1f} {cx+r:.1f} {yw:.1f} C{cx+r:.1f} {yw+k*b*(1.0 if c>=1 else .95):.1f} {cx+k*r*c:.1f} {y1:.1f} {cx} {y1:.1f}'
    L = f'C{cx-k*r*c:.1f} {y1:.1f} {cx-r:.1f} {yw+k*b*(1.0 if c>=1 else .95):.1f} {cx-r:.1f} {yw:.1f} C{cx-r:.1f} {yw-k*a:.1f} {cx-k*r:.1f} {y0:.1f} {cx} {y0:.1f}'
    return f'<path d="M{cx} {y0:.1f} {R} {L} Z" fill="url(#g)"/>'
def alien(key, cx=512, cy=512, s=1.0):
    eyes = '<ellipse cx="396" cy="474" rx="72" ry="112" transform="rotate(-22 396 474)" fill="#0d1210"/><ellipse cx="628" cy="474" rx="72" ry="112" transform="rotate(22 628 474)" fill="#0d1210"/>'
    return f'<g transform="translate({cx} {cy}) scale({s}) translate(-512 -512)">{face(key)}{eyes}</g>'
def svg(body): return f'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">{DEFS}{body}</svg>'
def app(k): return svg('<rect x="100" y="100" width="824" height="824" rx="185" fill="url(#bg)"/>' + alien(k, s=.92))
def doc(k): return svg('<rect x="212" y="92" width="600" height="840" rx="30" fill="url(#bg)"/>' + alien(k, 512, 470, .62) + ''.join(f'<rect x="{x}" y="{y}" width="{w}" height="16" rx="8" fill="#62e48c" opacity=".55"/>' for x, y, w in [(312, 760, 400), (312, 810, 400), (312, 860, 250)]))
def fol(k): return svg('<path d="M110 250 C110 210 135 190 170 190 H380 C410 190 425 200 440 220 L470 262 H860 C895 262 914 285 914 320 V790 C914 830 890 850 855 850 H170 C135 850 110 830 110 790 Z" fill="url(#bg)"/>' + alien(k, 512, 560, .62))
def png(name, s, size=1024):
    p = os.path.join('/tmp', name + '.svg'); open(p, 'w').write(s); out = os.path.join('/tmp', name + '.png')
    subprocess.check_call(['rsvg-convert', '-w', str(size), '-h', str(size), p, '-o', out]); return out
def icns(src, dst): Image.open(src).convert('RGBA').save(dst, sizes=[(16,16),(32,32),(64,64),(128,128),(256,256),(512,512),(1024,1024)])
if __name__ == '__main__':
    k = sys.argv[1] if len(sys.argv) > 1 else 'D'
    Image.open(png('al_app', app(k))).save(os.path.join(B, 'icon.png'))
    d = png('al_doc', doc(k)); Image.open(d).save(os.path.join(B, 'doc.png')); icns(d, os.path.join(B, 'alienlab.icns')); icns(png('al_fol', fol(k)), os.path.join(B, 'folder.icns')); print('ok', k)
