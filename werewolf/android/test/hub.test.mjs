// 用真正的 Chromium 当手机里的 hub，检查"HTTP 请求 → hub.html → 回答"整条路。
// 由 run.sh 调用：node hub.test.mjs 网页文件夹 启动服务器的命令...
import { lan, startHost } from './bridge.mjs';

const [web, ...command] = process.argv.slice(2);
const failed = [];
let passed = 0;
const ok = (what, good, detail = '') => {
  if (good) passed++;
  else { failed.push(what); console.log('  失败', what, detail); }
};

const { browser, home, friendHome, close } = await startHost(command, web, 18200, (e) => { if (!e.includes('故意')) ok(e, false); });

const ask = async (path, options) => { const r = await fetch(home + path, options); return { status: r.status, json: await r.json() }; };
const tricky = { 引号: `"'\\ </script>`, 换行: 'a\r\nb\u2028c\u2029d\u0000', 表情: '🐺', 半个: '\ud83d' };
let r = await ask('/api/echo?name=' + encodeURIComponent('一号 & "二号"\u2028') + '&x=1', { method: 'POST', body: JSON.stringify(tricky) });
ok('特殊字符原样送到', r.status === 200 && r.json.method === 'POST' && r.json.path === '/api/echo'
  && JSON.stringify(r.json.query) === JSON.stringify({ name: '一号 & "二号"\u2028', x: '1' })
  && JSON.stringify(r.json.body) === JSON.stringify(tricky), JSON.stringify(r));
r = await ask('/api/echo');
ok('没有正文时给 {}', r.json.method === 'GET' && JSON.stringify(r.json.body) === '{}' && JSON.stringify(r.json.query) === '{}', JSON.stringify(r));
r = await ask('/api/none');
ok('hub 自己的 404', r.status === 404 && r.json.err === '没有这个接口', JSON.stringify(r));
r = await ask('/api/crash');
ok('hub 出错立刻变 500', r.status === 500, JSON.stringify(r));
const t = Date.now();
const waits = await Promise.all(Array.from({ length: 40 }, () => ask('/api/wait?ms=1500')));
ok('40 个长轮询', waits.every((w) => w.json.waited) && Date.now() - t < 4000, `${Date.now() - t} ms`);

const friend = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await friend.goto(friendHome + '/');
await friend.waitForFunction(() => document.getElementById('out').textContent);
const shown = JSON.parse(await friend.textContent('#out'));
ok('朋友的浏览器能打开页面并收到回答', shown.query.name === '一号 & 二号+三号' && shown.body['表情'] === '🐺', JSON.stringify(shown));
if (lan) ok('朋友打不开 hub.html', (await friend.goto(friendHome + '/hub.html')).status() === 403);

const never = await ask('/api/never');
ok('hub 一直不回答：35 秒后 504', never.status === 504, JSON.stringify(never));

await close();
console.log(`hub.html：${passed} 项通过，${failed.length} 项失败`);
process.exit(failed.length ? 1 : 0);
