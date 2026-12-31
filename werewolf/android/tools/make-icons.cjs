// 生成应用图标和通知小图标，写进 android/res/。改了图案才需要重跑：node android/tools/make-icons.cjs
// 狼头来自 game-icons.net（作者 Lorc，CC BY 3.0）。
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const WOLF = 'M179.3 38.94C154.7 77.7 142.7 139.7 168.4 185.9l-16.3 9.2c-6.7-11.9-11.2-24.4-13.9-37.2c-34.5-6.3-69.42-7.5-104.98-2.1c34.07 10.1 52.77 23.7 76.68 46.7c-26.82 9.7-60.25 30.2-92.93 70.2c35.47-8.8 64.83-11.5 89.43-6.3c-36.94 22.5-64.06 56.1-88.34 114.1c35.9-17.2 64.89-18.8 102.94-18.8c-23.07 32.7-35.27 77.2-36.31 112.8c24.51-26 57.61-60.2 87.21-79c3 29.9 15 58.3 35.9 85.3c-.2-43.9 10.3-88.3 31.6-133.4c-18.8 9-32.4 18.1-49.9 29.3c6.2-27.9 12.4-55.8 18.7-83.7c-23.3 2.4-39 10-60.5 18.5c16.3-33.1 32.7-66.1 49.1-99.2l16.8 8.3l-28.4 57.4c18.4-4.4 28.7-4.1 45.7-1.3c-4.5 20.4-9 40.7-13.6 61c65.3-36.2 148.3-45.9 226.7-50c7.6-12.9 13.8-24.2 18.8-34.8l-6.3-24.4l-24.4 30.8l-7.8-27.5l-22.5 29.2l-7.5-26.1l-23.9 31.5l-7.7-28.2l-23.8 31.4l1.2-41.1l22.6-42.7l7.6 28.3l23.9-31.5l7.6 28.2l23.5-30l6.5 26.9l24.5-30.8l7.8 27.5l24.6-32c2.3-10.8 4.6-22.4 7.4-35.7c-55.5-3.7-106.3 4.8-154 9.8c-38-20.8-80.8-26.8-121.9-18.5c-13.6-29.69-27.2-59.38-40.9-89.06M325.5 158.3c-4.5 14.2-13 18.3-24.7 20.6c-16.1-4.4-28.3-15.5-34.4-30.2c20.4-3.8 42.4 3.4 59.1 9.6';
const RES = path.join(__dirname, '..', 'res');
const ALL = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const LARGEST = { xxxhdpi: 4 }; // Android 8 起的图层只要最大的一份，系统会缩小

// 画布是 108×108（Android 8 起的规格），各家桌面只露出中间 72×72，再裁成圆形、方圆形等
const wolf = (x, y, size, fill, outline = 0) =>
  `<path transform="translate(${x} ${y}) scale(${size / 512})" d="${WOLF}" fill="${fill}"
    stroke="#17336b" stroke-width="${outline}" stroke-linejoin="round" paint-order="stroke"/>`;
const background = `
  <radialGradient id="sky" cx="50%" cy="38%" r="75%">
    <stop offset="0" stop-color="#2a4f97"/><stop offset=".55" stop-color="#17336b"/><stop offset="1" stop-color="#0f2147"/>
  </radialGradient>
  <rect width="108" height="108" fill="url(#sky)"/>
  <g fill="#efe6d0"><circle cx="30" cy="31" r=".9"/><circle cx="38" cy="24" r=".6"/><circle cx="25" cy="47" r=".6"/>
    <circle cx="82" cy="72" r=".8"/><circle cx="74" cy="81" r=".6"/></g>`;
const foreground = `
  <circle cx="63" cy="45" r="22.5" fill="#efe6d0"/>
  <g fill="#d9cdb0"><circle cx="71" cy="37" r="3.3"/><circle cx="77" cy="47" r="2.2"/><circle cx="64" cy="29.5" r="1.8"/></g>
  ${wolf(24, 32, 52, '#fff', 36)}`;

const layers = {
  // 名字: [文件夹前缀, 尺寸, 边长 dp, 视野, 图案]
  ic_launcher_bg: ['mipmap', LARGEST, 108, '0 0 108 108', background],
  ic_launcher_fg: ['mipmap', LARGEST, 108, '0 0 108 108', foreground],
  ic_launcher_mono: ['mipmap', LARGEST, 108, '0 0 108 108', wolf(26, 28, 56, '#fff')],
  // Android 6、7 用的普通图标：自己带圆角
  ic_launcher: ['mipmap', ALL, 48, '0 0 48 48', `<clipPath id="r"><rect x="2" y="2" width="44" height="44" rx="10"/></clipPath>
    <g clip-path="url(#r)"><g transform="translate(2 2) scale(${44 / 72}) translate(-18 -18)">${background}${foreground}</g></g>`],
  ic_stat_wolf: ['drawable', ALL, 24, '0 0 24 24', wolf(0.8, 0.8, 22.4, '#fff')],
};

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [name, [folder, sizes, dp, view, art]] of Object.entries(layers)) {
    for (const [density, scale] of Object.entries(sizes)) {
      const px = dp * scale;
      await page.setViewportSize({ width: px, height: px });
      await page.setContent(`<style>*{margin:0;background:none}svg{display:block}</style>
        <svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="${view}">${art}</svg>`);
      const dir = path.join(RES, `${folder}-${density}`);
      fs.mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, name + '.png'), omitBackground: true });
    }
  }
  await browser.close();
  console.log('图标已写入', RES);
})();
