// 真正的游戏（../web）放在真正的服务器后面：每个文件都对、很多手机同时连、打完一整局。
// 由 run.sh 调用：node web.test.mjs 网页文件夹 启动服务器的命令...
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomAnswer, rng } from '../../test/bots.js';
import { chromium, startHost } from './bridge.mjs';

const [web, ...command] = process.argv.slice(2);
const failed = [];
let passed = 0;
const ok = (what, good, detail = '') => {
  if (good) passed++;
  else { failed.push(what); console.log('  失败', what, detail); }
};
const { home, friendHome, close } = await startHost(command, web, 18400, (e) => ok(e, false));
const post = async (p, body) => { const r = await fetch(friendHome + p, { method: 'POST', body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };

// ---- 每个文件 ----
const TYPES = {
  js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', html: 'text/html; charset=utf-8',
  webp: 'image/webp', woff2: 'font/woff2', svg: 'image/svg+xml', png: 'image/png', json: 'application/json; charset=utf-8', mp3: 'audio/mpeg',
};
const files = fs.readdirSync(web, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => path.relative(web, path.join(f.parentPath ?? f.path, f.name))).sort();
for (const name of files) {
  const r = await fetch(`${name === 'hub.html' ? home : friendHome}/${name}`);
  const body = Buffer.from(await r.arrayBuffer());
  ok(name, r.status === 200 && body.equals(fs.readFileSync(path.join(web, name))) && Number(r.headers.get('content-length')) === body.length
    && r.headers.get('content-type') === TYPES[path.extname(name).slice(1)] && r.headers.get('cache-control') === 'no-cache',
  `${r.status} ${r.headers.get('content-type')} ${body.length}`);
  const again = await fetch(`${home}/${name}`, { headers: { 'If-None-Match': r.headers.get('etag') }, cache: 'no-store' });
  ok('没变就不用重发 ' + name, again.status === 304);
}

// ---- 12 部手机：每部都挂着一个长轮询，同时把所有文件下载一遍 ----
const host = await post('/api/new', { name: '法官' });
const phones = [host.t];
for (let i = 2; i <= 12; i++) phones.push((await post('/api/join', { r: host.r, name: `朋友${i}` })).t);
ok('12 部手机都进了房间', phones.every(Boolean), JSON.stringify(phones));
const poll = async (t, v) => (await fetch(`${friendHome}/api/poll?r=${host.r}&t=${t}&v=${v}`)).json();
const seen = await Promise.all(phones.map(async (t) => (await poll(t, 0)).v));
const waiting = phones.map((t, i) => poll(t, seen[i]).then((j) => ({ v: j.v, at: Date.now() })));
const page = files.filter((f) => f !== 'hub.html');
let t0 = Date.now();
const loads = await Promise.all(phones.map(async () => {
  let good = 0;
  const queue = [...page];
  await Promise.all(Array.from({ length: 6 }, async () => { // 浏览器对一个网站最多同时开 6 个连接
    for (let f; (f = queue.pop());) if ((await (await fetch(`${friendHome}/${f}`)).arrayBuffer()).byteLength === fs.statSync(path.join(web, f)).size) good++;
  }));
  return good;
}));
ok(`12 部手机同时下载 ${page.length} 个文件`, loads.every((n) => n === page.length), loads.join());
const loadMs = Date.now() - t0;
t0 = Date.now();
await post('/api/do', { r: host.r, t: host.t, a: 'setup', rules: { talkSec: 45 } });
const news = await Promise.all(waiting);
ok('房间一变，12 部手机马上都知道', news.every((n, i) => n.v !== seen[i] && n.at - t0 < 1000), news.map((n) => n.at - t0).join());

// ---- 6 个人打完一整局 ----
const random = rng(7);
const game = await post('/api/new', { name: '阿明' });
const players = [game.t];
for (const name of ['小红', '老王', '阿强', '丽丽', '大伟']) players.push((await post('/api/join', { r: game.r, name })).t);
ok('不是法官不能开始', (await post('/api/do', { r: game.r, t: players[1], a: 'start' })).status === 403);
await post('/api/do', { r: game.r, t: game.t, a: 'setup', rules: { talkSec: 2, wordsSec: 2, nightSec: 5, voteSec: 5, pace: 'fast' } });
ok('法官能开始', (await post('/api/do', { r: game.r, t: game.t, a: 'start' })).status === 200);
let over = null;
const giveUp = Date.now() + 180000;
await Promise.all(players.map(async (t, i) => {
  for (let v = 0; !over && Date.now() < giveUp;) {
    const r = await fetch(`${friendHome}/api/poll?r=${game.r}&t=${t}&v=${v}`);
    const j = await r.json();
    if (r.status !== 200) { ok('长轮询', false, `${r.status} ${JSON.stringify(j)}`); return; }
    v = j.v;
    if (!j.game) continue;
    if (j.game.over) over = j.game.over;
    else if (j.game.ask) {
      const a = await post('/api/do', { r: game.r, t, a: 'ans', id: j.game.ask.id, k: j.game.ask.k, ...randomAnswer(j.game.ask, random) });
      if (a.status !== 200 && !/过去|不用你|刚刚换了/.test(a.err)) ok('回答', false, JSON.stringify(a));
    } else if (i === 0 && j.game.say && random() < 0.6) await post('/api/do', { r: game.r, t, a: 'skip' });
  }
}));
ok('打完一整局', over && over.win, JSON.stringify(over));

await close();

// ---- 安装包更新以后，朋友的浏览器不会还用旧网页 ----
const copy = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'werewolf-web-')), 'web');
fs.cpSync(web, copy, { recursive: true });
const browser = await chromium.launch();
const friend = await browser.newPage();
friend.on('pageerror', (e) => ok('页面报错：' + e.message, false));
async function visit(version) {
  const server = await startHost(command, copy, 18450, (e) => ok(e, false), version);
  await friend.goto(server.friendHome + '/');
  await friend.waitForFunction(() => !document.querySelector('.boot'));
  const result = await friend.evaluate(() => ({
    kb: Math.round(performance.getEntriesByType('resource').reduce((sum, r) => sum + r.transferSize, 0) / 1024),
    version: document.documentElement.dataset.version,
    origin: location.origin,
  }));
  await server.close();
  return result;
}
const first = await visit('v1');
const second = await visit('v1');
ok('再次打开只问一下变没变', first.origin === second.origin && first.kb > 100 && second.kb < first.kb / 10, JSON.stringify([first, second]));
fs.appendFileSync(path.join(copy, 'app.js'), "\ndocument.documentElement.dataset.version = '2';\n");
const updated = await visit('v2');
ok('更新以后马上用新网页', updated.origin === first.origin && updated.version === '2' && updated.kb > first.kb / 2, JSON.stringify(updated));
await browser.close();
fs.rmSync(path.dirname(copy), { recursive: true });

console.log(`真正的游戏：${passed} 项通过，${failed.length} 项失败（12 部手机同时下载用了 ${loadMs} 毫秒）`);
process.exit(failed.length ? 1 : 0);
