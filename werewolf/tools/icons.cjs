// 第 1 步：把用到的图标从 @iconify-json/game-icons 取出来，写成 web/ui/icons.js，并画成黑白图给 ornament.py 用
//   node tools/icons.cjs <图标包目录> <临时目录>
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const [pack, tmp] = process.argv.slice(2);
const G = require(path.join(pack, 'icons.json'));
const SCENES = 'wolf-howl moon rooster discussion pointing blindfold semi-closed-eye banging-gavel village old-lantern hourglass laurel-crown card-pick bed'.split(' ');
(async () => {
  const { ROLES } = await import(path.join(__dirname, '../web/core/roles.js'));
  const names = [...new Set([...Object.values(ROLES).map(r => r.icon), ...SCENES])];
  const out = {};
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 576, height: 576 } });
  fs.mkdirSync(tmp, { recursive: true });
  for (const n of names) {
    const d = [...G.icons[n].body.matchAll(/ d="([^"]+)"/g)].map(m => m[1]);
    if (d.length !== 1) throw new Error(n);
    out[n] = d[0];
    await p.setContent(`<body style="margin:0;background:#000"><svg width=576 height=576 viewBox="0 0 512 512" style="display:block"><path fill="#fff" d="${d[0]}"/></svg>`);
    await p.screenshot({ path: path.join(tmp, `${n}.png`) });
  }
  await b.close();
  fs.writeFileSync(path.join(__dirname, '../web/ui/icons.js'), `// 图标来自 game-icons.net（CC BY 3.0），作者见 README。由 tools/icons.cjs 生成，不要手改\nexport const ICONS = ${JSON.stringify(out, null, 0).replace(/","/g, '",\n"')};\n`);
  console.log(names.length, 'icons');
})();
