// 生成应用图标和通知小图标，写进 android/res/。改了图案才需要重跑：node android/tools/make-icons.cjs [只画预览图的路径]
// 图案就是游戏里的奸相（web/ui/draw.js），不用另外画。
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const RES = path.join(__dirname, '..', 'res');
const ALL = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const LARGEST = { xxxhdpi: 4 }; // Android 8 起的图层只要最大的一份，系统会缩小

(async () => {
  const draw = await import(pathToFileURL(path.join(__dirname, '../../web/ui/draw.js')).href);
  const { COLOR: C } = draw;
  // 把一幅画放到画布上：x、y、边长
  const put = (svg, x, y, w, h = w) => svg.replace('<svg', `<svg x="${x}" y="${y}" width="${w}" height="${h}"`);
  // 画布是 108×108（Android 8 起的规格），各家桌面只露出中间 72×72，再裁成圆形、方圆形等
  const rays = Array.from({ length: 12 }, (_, i) => { const a = (i * 30 - 4) * Math.PI / 180, b = (i * 30 + 11) * Math.PI / 180; const p = t => `${54 + 90 * Math.cos(t)} ${58 + 90 * Math.sin(t)}`; return `M54 58L${p(a)}L${p(b)}Z`; }).join('');
  const background = `<rect width="108" height="108" fill="${C.r}"/><path d="${rays}" fill="${C.y}"/>`;
  const foreground = put(draw.figure('xiang').replace(/ preserveAspectRatio="[^"]*"/, ''), 8, 20.5, 92, 92 * 420 / 360);
  // 单色的：只留墨线。墨当白、别的颜色当黑，拿来做蒙版
  const line = (id, svg, color) => `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="108" height="108"><g style="--mo:#fff;--zhi:#000;--huang:#000;--hong:#000;--lv:#000;--zi:#000">${svg}</g></mask><rect width="108" height="108" fill="${color}" mask="url(#${id})"/>`;
  const mono = color => line('mono', put(draw.bust('xiang'), 24, 23, 60), color);
  const stat = line('stat', put(draw.hat(), 0, 6, 24, 24 * 136 / 284), '#fff');
  const layers = {
    // 名字: [文件夹前缀, 尺寸, 边长 dp, 视野, 图案]
    ic_launcher_bg: ['mipmap', LARGEST, 108, '0 0 108 108', background],
    ic_launcher_fg: ['mipmap', LARGEST, 108, '0 0 108 108', foreground],
    ic_launcher_mono: ['mipmap', LARGEST, 108, '0 0 108 108', mono('#fff')],
    // Android 6、7 用的普通图标：自己带圆角
    ic_launcher: ['mipmap', ALL, 48, '0 0 48 48', `<clipPath id="r"><rect x="2" y="2" width="44" height="44" rx="10"/></clipPath>
      <g clip-path="url(#r)"><g transform="translate(2 2) scale(${44 / 72}) translate(-18 -18)">${background}${foreground}</g></g>`],
    ic_stat: ['drawable', ALL, 24, '0 0 24 24', stat],
  };
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const html = (px, view, art) => `<style>*{margin:0;background:none}body>svg{display:block}</style><svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="${view}">${art}</svg>`;
  const look = process.argv[2];
  if (look) { // 预览：桌面上会看到的样子
    await page.setViewportSize({ width: 980, height: 260 });
    const box = (clip, size, body, bg = '') => `<div style="width:${size}px;height:${size}px;${clip};overflow:hidden;background:${bg}">${body}</div>`;
    const icon = (size, art = background + foreground, view = '18 18 72 72') => `<svg width="${size}" height="${size}" viewBox="${view}" style="display:block">${art}</svg>`;
    await page.setContent(`<body style="margin:0;padding:20px;background:#9db4c8;display:flex;gap:20px;align-items:center">${box('border-radius:50%', 200, icon(200))}${box('border-radius:24%', 200, icon(200))}${box('border-radius:50%', 96, icon(96))}${box('border-radius:50%', 48, icon(48))}${box('border-radius:50%', 120, icon(120, mono('#1d3557')), '#cfe3f5')}${box('', 96, icon(96, stat, '0 0 24 24'), '#333')}${box('', 24, icon(24, stat, '0 0 24 24'), '#333')}</body>`);
    await page.screenshot({ path: look });
  } else for (const [name, [folder, sizes, dp, view, art]] of Object.entries(layers)) {
    for (const [density, scale] of Object.entries(sizes)) {
      const px = dp * scale;
      await page.setViewportSize({ width: px, height: px });
      await page.setContent(html(px, view, art));
      const dir = path.join(RES, `${folder}-${density}`);
      fs.mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, name + '.png'), omitBackground: true });
    }
  }
  await browser.close();
  console.log(look ? `预览：${look}` : `图标已写入 ${RES}`);
})();
