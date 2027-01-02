// 给所有画面拍照，顺便检查排版：node tools/gallery/shots.cjs <输出文件夹> [--size 390x844,360x640] [--scale 1] [名字 …]
// 名字可以写开头几个字，比如 deal。查出来的问题（字被切掉、按钮太小、画面超出屏幕）写在最后。
const http = require('http'); const fs = require('fs'); const path = require('path'); const { chromium } = require('playwright');
const args = process.argv.slice(2); const opt = (k, d) => { const i = args.indexOf(k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const SIZES = opt('--size', '390x844,360x640').split(','); const SCALE = +opt('--scale', 1); const JOBS = +opt('--jobs', 3); const OUT = args.shift() || 'shots'; const WANT = args;
const WEB = path.join(__dirname, '../../web'); const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', webp: 'image/webp', woff2: 'font/woff2', svg: 'image/svg+xml' };
const server = http.createServer((q, r) => { const p = decodeURIComponent(q.url.split('?')[0]); const f = p === '/' || p === '/gallery/' ? path.join(__dirname, 'index.html') : p.startsWith('/gallery/') ? path.join(__dirname, p.slice(9)) : path.join(WEB, p); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TYPES[f.split('.').pop()] || 'application/octet-stream' }); r.end(d); }); });
// 在网页里跑：找排版问题
const CHECK = () => {
  const out = []; const W = innerWidth; const say = (k, el) => out.push(`${k}: <${el.tagName.toLowerCase()} class="${el.className.baseVal ?? el.className}"> ${(el.textContent || '').trim().slice(0, 18)}`);
  const seen = el => { const r = el.getBoundingClientRect(); const c = getComputedStyle(el); return r.width > 1 && r.height > 1 && c.visibility !== 'hidden' && +c.opacity > 0.05; };
  if (document.documentElement.scrollWidth > W + 1) out.push(`整页太宽 ${document.documentElement.scrollWidth}`);
  for (const el of document.querySelectorAll('#app *')) {
    if (el.closest('svg') && el.tagName !== 'svg') continue; if (!seen(el)) continue; const r = el.getBoundingClientRect(); const c = getComputedStyle(el);
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.data.trim());
    if (el.matches('button, [role=button], input:not([type=checkbox]), label.switch') && (r.height < 43.5 || r.width < 40)) say(`按钮小 ${Math.round(r.width)}x${Math.round(r.height)}`, el);
    if (own && parseFloat(c.fontSize) < 13) say(`字小 ${c.fontSize}`, el);
    if (own && (r.left < -1 || r.right > W + 1)) say('出了屏幕', el);
    if (own && (el.scrollWidth > el.clientWidth + 1 && el.clientWidth && ['hidden', 'clip'].includes(c.overflowX))) say(`字被切 ${el.scrollWidth}>${el.clientWidth}`, el);
    if (own) { const g = document.createRange(); g.selectNodeContents(el); const t = g.getBoundingClientRect(); for (let p = el; p && p.id !== 'app'; p = p.parentElement) { const pc = getComputedStyle(p); if (pc.overflowX !== 'visible' || pc.overflowY !== 'visible') { const b = p.getBoundingClientRect(); const scroll = /auto|scroll/.test(pc.overflowY); if (t.right > b.right + 1.5 || t.left < b.left - 1.5 || (!scroll && (t.bottom > b.bottom + 1.5 || t.top < b.top - 1.5))) { say('字露在框外', el); break; } if (scroll) break; } } }
  }
  const box = [...document.querySelectorAll('#app .btn, #app .choice, #app .tool')].filter(seen).filter(e => !document.querySelector('.sheet') || e.closest('.sheet'));
  const tall = Math.round(document.documentElement.scrollHeight - innerHeight);
  return { out: [...new Set(out)], tall: tall > 1 ? tall : 0, hidden: box.filter(e => e.getBoundingClientRect().bottom > innerHeight + 1).length };
};
(async () => {
  await new Promise(f => server.listen(0, '127.0.0.1', f)); const base = `http://127.0.0.1:${server.address().port}`; fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch(); const first = await b.newPage(); const errs = []; first.on('pageerror', e => errs.push(e.message)); await first.goto(`${base}/`); await first.waitForFunction(() => window.NAMES_OF_STATES, null, { timeout: 8000 }).catch(() => {}); const all = (await first.evaluate(() => window.NAMES_OF_STATES)) || []; await first.close(); if (!all.length) { console.log('打不开', errs); process.exit(1); }
  const names = all.filter(n => !WANT.length || WANT.some(w => n.startsWith(w))); const jobs = SIZES.flatMap(z => names.map(n => [z, n])); const bad = []; const t0 = Date.now();
  await Promise.all(Array.from({ length: JOBS }, async () => { while (jobs.length) { const [z, n] = jobs.shift(); const [w, h] = z.split('x').map(Number); const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: SCALE, hasTouch: true }); const p = await c.newPage(); p.on('pageerror', e => bad.push(`${n} ${z} 报错 ${e.message}`));
    try { await p.goto(`${base}/?s=${n}`); await p.waitForFunction(() => document.documentElement.dataset.ready, null, { timeout: 9000 }); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(450); const r = await p.evaluate(CHECK); for (const x of r.out) bad.push(`${n} ${z} ${x}`); if (r.tall) bad.push(`${n} ${z} 要滚动 ${r.tall}px${r.hidden ? `，${r.hidden} 个按钮在屏幕下面` : ''}`); await p.screenshot({ path: path.join(OUT, `${n}-${z}.png`) }); } catch (e) { bad.push(`${n} ${z} 失败 ${e.message.split('\n')[0]}`); } await c.close(); } }));
  await b.close(); server.close(); console.log(`${names.length} 个画面 × ${SIZES.length} 种屏幕，${Math.round((Date.now() - t0) / 1000)} 秒，${bad.length} 个问题`); for (const x of bad) console.log(x);
})();
