#!/usr/bin/env python3
"""标题用的“刻字”：把思源宋体 Black 的字重新刻一遍，横画加粗、弯的地方切成直的、往右微微上扬，像木版上刻出来的。

  python3 tools/font.py <@fontsource/noto-serif-sc 的文件夹>     → web/kezi.woff2

只做界面上会用到的字：自动从 web/ 的代码里找（注释不算）。界面上加了新的标题字，就要重新跑一遍，
不然那个字会用手机自带的字体，看起来不一样。检查有没有漏字：python3 tools/font.py --check
需要 fonttools、brotli、shapely。字体来源：npm pack @fontsource/noto-serif-sc，许可证是 OFL（web/kezi-LICENSE.txt）。
"""
import glob
import os
import random
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(HERE, '..', 'web')
OUT = os.path.join(WEB, 'kezi.woff2')
# 会用到刻字的文件（主持人的台词用手机自带的字体，不用刻）
FILES = ['app.js', 'index.html', 'core/cards.js', 'core/engine.js'] + [f'ui/{f}' for f in ('art.js', 'bar.js', 'draw.js', 'lib.js', 'lobby.js', 'over.js', 'practice.js', 'setup.js', 'solo.js', 'table.js', 'words.js')]
UPM = 1000


def wanted():
    text = ''
    for f in FILES:
        for line in open(os.path.join(WEB, f), encoding='utf8'):
            line = re.sub(r'^\s*(//|\*|/\*).*', '', line)       # 整行注释
            text += re.sub(r'(?<![:\'"`])//\s.*$', '', line)    # 行尾注释
    chars = set(re.findall(r'[\u2018-\u201d\u2026\u3001-\u3011\u4e00-\u9fff\uff01-\uff1f]', text))
    return ''.join(sorted(chars | set('0123456789:/+-.%ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz')))


if sys.argv[1:] == ['--check']:
    from fontTools.ttLib import TTFont
    have = TTFont(OUT).getBestCmap()
    miss = [c for c in wanted() if ord(c) not in have]
    print(f'{len(have)} 个字；' + (f'还缺 {len(miss)} 个：{"".join(miss)}' if miss else '不缺字'))
    sys.exit(1 if miss else 0)

from fontTools.fontBuilder import FontBuilder  # noqa: E402
from fontTools.pens.recordingPen import DecomposingRecordingPen  # noqa: E402
from fontTools.pens.ttGlyphPen import TTGlyphPen  # noqa: E402
from fontTools.ttLib import TTFont  # noqa: E402
from shapely import affinity  # noqa: E402
from shapely.geometry import Polygon  # noqa: E402
from shapely.ops import unary_union  # noqa: E402

SRC = sys.argv[1]


# ---------- 从分成很多片的网页字体里找到一个字，取出它的轮廓 ----------
def slices():
    out = []
    for m in re.finditer(r'@font-face\s*{(.*?)}', open(f'{SRC}/900.css').read(), re.S):
        f = re.search(r'url\(\./files/([^)]+\.woff2)\)', m[1])[1]
        u = re.search(r'unicode-range:\s*([^;]+);', m[1])
        rs = [tuple(int(x, 16) for x in (r.strip()[2:].split('-') * 2)[:2]) for r in u[1].split(',')] if u else []
        out.append((f, rs))
    return out


SLICES, fonts = slices(), {}


def font_for(c):
    for f, rs in SLICES:
        if any(a <= c <= z for a, z in rs):
            p = f'{SRC}/files/{f}'
            fonts.setdefault(p, TTFont(p))
            if c in fonts[p].getBestCmap():
                return fonts[p]
    return None


def contours(rec, n=14):
    out, cur = [], []
    for op, a in rec:
        if op == 'moveTo':
            cur = [a[0]]
        elif op == 'lineTo':
            cur.append(a[0])
        elif op == 'qCurveTo':
            p0, offs = cur[-1], list(a[:-1])
            for i, o in enumerate(offs):
                on = ((o[0] + offs[i + 1][0]) / 2, (o[1] + offs[i + 1][1]) / 2) if i < len(offs) - 1 else a[-1]
                cur += [tuple((1 - t) ** 2 * p0[j] + 2 * (1 - t) * t * o[j] + t * t * on[j] for j in (0, 1)) for t in (k / n for k in range(1, n + 1))]
                p0 = on
        elif op == 'curveTo':
            p0, (c1, c2, p3) = cur[-1], a
            cur += [tuple((1 - t) ** 3 * p0[j] + 3 * (1 - t) ** 2 * t * c1[j] + 3 * (1 - t) * t * t * c2[j] + t ** 3 * p3[j] for j in (0, 1)) for t in (k / n for k in range(1, n + 1))]
        elif op in ('closePath', 'endPath'):
            if len(cur) > 2:
                out.append(cur)
            cur = []
    return out


area = lambda c: sum(c[i][0] * c[(i + 1) % len(c)][1] - c[(i + 1) % len(c)][0] * c[i][1] for i in range(len(c))) / 2


def outline(ch):
    ft = font_for(ord(ch))
    if not ft:
        raise KeyError(ch)
    gs, g = ft.getGlyphSet(), ft.getBestCmap()[ord(ch)]
    pen = DecomposingRecordingPen(gs)
    gs[g].draw(pen)
    cs = contours(pen.value)
    sg = 1 if area(max(cs, key=lambda c: abs(area(c)))) > 0 else -1
    shape = unary_union([Polygon(c).buffer(0) for c in cs if area(c) * sg > 0])
    holes = [Polygon(c).buffer(0) for c in cs if area(c) * sg < 0]
    k = UPM / ft['head'].unitsPerEm
    return affinity.scale(shape.difference(unary_union(holes)) if holes else shape, k, k, origin=(0, 0)), gs[g].width * k


# ---------- 重新刻 ----------
parts = lambda p: [] if p.is_empty else [p] if p.geom_type == 'Polygon' else [g for g in p.geoms if g.geom_type == 'Polygon']
holes_in = lambda q: sum(len([h for h in g.interiors if Polygon(h).area > 420]) for g in parts(q))


def knife(ring, seed, amt=3.0):
    """每个角挪一点点，没有两刀是完全平行的"""
    r = random.Random(seed)
    return [(x + r.uniform(-amt, amt), y + r.uniform(-amt, amt)) for x, y in list(ring.coords)[:-1]]


def recut(ch, shape, adv, vy, vx, tol=7, rise=.028):
    k = vy / vx
    q = affinity.scale(affinity.scale(shape, k, 1, origin=(0, 0)).buffer(vy, join_style=2, mitre_limit=1.6), 1 / k, 1, origin=(0, 0)).simplify(tol)
    out = [Polygon(knife(g.exterior, f'{ch}{i}'), [knife(h, f'{ch}{i}h{j}') for j, h in enumerate(g.interiors) if Polygon(h).area > 420]).buffer(0) for i, g in enumerate(parts(q)) if g.area >= 260]
    return affinity.affine_transform(unary_union(out), [1, 0, rise, 1, 0, -rise * adv / 2])


def best(ch):
    """笔画多的字少加粗一点，免得糊在一起"""
    shape, adv = outline(ch)
    if ch in '0123456789':  # 数字再重一点、大一点，和汉字放在一起才压得住
        return affinity.translate(affinity.scale(recut(ch, shape, adv, 22, 15), 1.08, 1.08, origin=(0, 0)), 12, 0), adv * 1.08 + 24
    for vy, vx in ((17, 5), (14, 4), (11, 3), (8, 2), (5, 1)):
        q = recut(ch, shape, adv, vy, vx)
        if holes_in(q) >= holes_in(shape) and len(parts(q)) >= len(parts(shape)) - 1:
            break
    return q, adv


empty = TTGlyphPen(None).glyph()
order, cmap, glyphs, width = ['.notdef', 'space'], {32: 'space'}, {'.notdef': empty, 'space': empty}, {'.notdef': 1000, 'space': 300}
for ch in wanted():
    try:
        q, adv = best(ch)
    except KeyError:
        print('字体里没有', ch)
        continue
    pen = TTGlyphPen(None)
    for g in parts(q):
        for ring, outer in [(g.exterior, True)] + [(h, False) for h in g.interiors]:
            pts = list(ring.coords)[:-1]
            if (area(pts) > 0) == outer:
                pts = pts[::-1]
            pen.moveTo((round(pts[0][0]), round(pts[0][1])))
            for x, y in pts[1:]:
                pen.lineTo((round(x), round(y)))
            pen.closePath()
    n = f'uni{ord(ch):04X}'
    order.append(n)
    cmap[ord(ch)], glyphs[n], width[n] = n, pen.glyph(), round(adv)
fb = FontBuilder(UPM, isTTF=True)
fb.setupGlyphOrder(order)
fb.setupCharacterMap(cmap)
fb.setupGlyf(glyphs)
g = fb.font['glyf']
fb.setupHorizontalMetrics({n: (width[n], getattr(g[n], 'xMin', 0) if g[n].numberOfContours else 0) for n in order})
fb.setupHorizontalHeader(ascent=880, descent=-120)
fb.setupNameTable({'familyName': 'Kezi', 'styleName': 'Black', 'copyright': 'Re-cut from Noto Serif SC Black, Copyright 2012 Google Inc.', 'licenseDescription': 'SIL Open Font License 1.1', 'licenseInfoURL': 'https://openfontlicense.org'})
fb.setupOS2(sTypoAscender=880, sTypoDescender=-120, sTypoLineGap=0, usWinAscent=1000, usWinDescent=200, usWeightClass=900)
fb.setupPost()
fb.font.flavor = 'woff2'
fb.save(OUT)
print(len(order) - 2, '个字', os.path.getsize(OUT) // 1024, 'KB')
