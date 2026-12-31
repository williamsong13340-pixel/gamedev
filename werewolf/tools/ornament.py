# 第 2 步：给剪影图标加蓝印花布的镂空花纹：沿边一圈小圆点，里面按最大的空位放花。
#   python tools/ornament.py <icons.cjs 的临时目录>      需要 numpy scipy pillow contourpy
import json, math, os, sys
from concurrent.futures import ProcessPoolExecutor
import contourpy
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

SRC = sys.argv[1]
K = 512 / 576  # 图片像素 → 图标坐标
DOTS = [6.2, 9, 13, 18]  # 圆点直径分几档，每档用一条线画（零长度线段 + 圆头）


def leaf(cx, cy, a, r0, r1, w):
    ca, sa, L = math.cos(a), math.sin(a), r1 - r0
    P = lambda t, s: (cx + ca * (r0 + L * t) - sa * s, cy + sa * (r0 + L * t) + ca * s)
    p0 = tuple(round(v) for v in P(0, 0))
    out, cur = f'M{p0[0]} {p0[1]}', p0
    for pts in ((P(.25, w * .55), P(.7, w * .72), P(1, 0)), (P(.7, -w * .72), P(.25, -w * .55), p0)):
        n = [round(v) for p in pts for v in p]
        out += 'c' + ' '.join(str(v - cur[i % 2]) for i, v in enumerate(n))
        cur = (n[4], n[5])
    return out.replace(' -', '-') + 'z'


def flower(cx, cy, R, k, dots, leaves):
    dot = lambda x, y, d: dots.append((x, y, d))
    ring = lambda n, f: [f(2 * math.pi * i / n + k, math.pi / n) for i in range(n)]
    if R >= 34:
        n = 8 if R < 52 else 10
        dot(cx, cy, R * .3)
        ring(n, lambda a, h: leaves.append(leaf(cx, cy, a, R * .27, R * .82, R * .27)))
        ring(n, lambda a, h: dot(cx + math.cos(a + h) * R * .88, cy + math.sin(a + h) * R * .88, R * .15))
    elif R >= 20:
        dot(cx, cy, R * .34)
        ring(6, lambda a, h: leaves.append(leaf(cx, cy, a, R * .32, R * .98, R * .36)))
    elif R >= 12.5:
        ring(4, lambda a, h: leaves.append(leaf(cx, cy, a, R * .12, R * .98, R * .42)))
    else:
        dot(cx, cy, max(5.2, R))


def work(name):
    m = np.pad(np.asarray(Image.open(f'{SRC}/{name}.png').convert('L')) > 127, 4)
    D = ndi.distance_transform_edt(m) * K
    off, beads = 4 * K, []
    for ln in sorted(contourpy.contour_generator(z=D).lines(10.5), key=lambda l: -len(l)):
        seg = np.hypot(*np.diff(ln, axis=0).T) * K
        T = np.r_[0, seg.cumsum()]
        if T[-1] < 60:
            continue
        for t in np.linspace(0, T[-1], max(3, round(T[-1] / 16.5)), endpoint=False):
            i = min(len(ln) - 2, np.searchsorted(T, t, 'right') - 1)
            f = (t - T[i]) / max(1e-6, seg[i])
            x, y = (ln[i] * (1 - f) + ln[i + 1] * f) * K - off
            if all((x - a) ** 2 + (y - b) ** 2 > 13.2 ** 2 for a, b in beads):
                beads.append((x, y))
    dots, leaves = [(x, y, DOTS[0]) for x, y in beads], []
    yy, xx = np.mgrid[0:m.shape[0], 0:m.shape[1]].astype('float32')
    X, Y, F = xx * K - off, yy * K - off, D.astype('float32')
    for x, y in beads:
        F = np.minimum(F, np.hypot(X - x, Y - y))
    for it in range(40):
        i = int(F.argmax())
        v = F.flat[i] - 5.5
        if v < 5.4:
            break
        cx, cy, R = float(X.flat[i]), float(Y.flat[i]), min(float(v), 74)
        flower(cx, cy, R, (it * 1.7) % 1.3, dots, leaves)
        F = np.minimum(F, np.hypot(X - cx, Y - cy) - R - (1 if R > 12 else 0))
    rows = [''] * len(DOTS)
    for x, y, d in dots:
        rows[min(range(len(DOTS)), key=lambda j: abs(DOTS[j] - d))] += f'M{round(x)} {round(y)}h0'
    return name, [''.join(leaves), *rows]


if __name__ == '__main__':
    names = sorted(f[:-4] for f in os.listdir(SRC) if f.endswith('.png'))
    with ProcessPoolExecutor(4) as ex:
        res = dict(ex.map(work, names))
    out = os.path.join(os.path.dirname(__file__), '../web/ui/deco.js')
    with open(out, 'w') as f:
        f.write('// 图标上的镂空花纹：[叶形刀口, 四档圆点]。由 tools/ornament.py 生成，不要手改\n')
        f.write(f'export const DOTS = {json.dumps(DOTS)};\nexport const DECO = {{\n')
        for k, v in res.items():
            f.write(f'{json.dumps(k)}:{json.dumps(v, separators=(",", ":"))},\n')
        f.write('};\n')
    print(len(res), 'icons', os.path.getsize(out) // 1024, 'KB')
