# 手织棉布的纹理（可以无缝平铺的灰度图，界面里用 soft-light 叠在底色上）
#   python tools/cloth.py      需要 numpy scipy pillow
import os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

rng = np.random.default_rng(7)
N, P = 480, 5  # 图片大小、每根线占几个像素
wrap = lambda a, s: gaussian_filter(a, s, mode='wrap')
norm = lambda a: (a - a.mean()) / a.std()
y, x = np.mgrid[0:N, 0:N]
warp = np.cos((x % P) / P * 2 * np.pi)
weft = np.cos((y % P) / P * 2 * np.pi)
over = ((x // P + y // P) % 2) * 2 - 1  # 平纹：经线纬线交替在上
thread = np.where(over > 0, -warp, -weft)
slub_h = norm(wrap(rng.normal(size=(N, N)), (1.6, 34)))  # 线有粗有细
slub_v = norm(wrap(rng.normal(size=(N, N)), (34, 1.6)))
grain = norm(wrap(rng.normal(size=(N, N)), .7))
dye = norm(wrap(rng.normal(size=(N, N)), 46)) + .6 * norm(wrap(rng.normal(size=(N, N)), 14))  # 染得不匀
v = .5 + .05 * thread * (1 + .35 * slub_h) + .035 * slub_h + .03 * slub_v + .02 * grain + .045 * dye
img = Image.fromarray((np.clip(v, 0, 1) * 255).astype('uint8'), 'L')
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../web/ui/cloth.webp')
img.save(out, quality=46, method=6)
print(os.path.getsize(out) // 1024, 'KB')
