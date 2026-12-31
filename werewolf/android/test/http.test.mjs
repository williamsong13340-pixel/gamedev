// 用真实的网络连接检查 HttpServer。由 run.sh 调用：node http.test.mjs 启动服务器的命令...
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const command = process.argv.slice(2);
let passed = 0;
const failed = [];
const ok = (what, good, detail = '') => {
  if (good) passed++;
  else { failed.push(what); console.log('  失败', what, detail); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- 准备一个网页文件夹，旁边放一个不该被读到的秘密文件 ----
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'werewolf-http-'));
const web = path.join(dir, 'web');
fs.mkdirSync(path.join(web, 'core'), { recursive: true });
fs.writeFileSync(path.join(dir, 'secret.txt'), 'TOP-SECRET');
const big = crypto.randomBytes(8 * 1024 * 1024 + 13);
const files = {
  'index.html': '<h1>首页</h1>', 'hub.html': 'HUB', 'app.js': '1', 'mod.mjs': '2', 'style.css': '3', 'voice.json': '{}',
  'moon.svg': '<svg/>', 'pic.png': 'p', 'pic.webp': 'w', 'say.mp3': '0123456789', 'font.woff2': 'f', 'a.wasm': 'w',
  'note.txt': 't', 'odd.xyz': 'x', 'empty.txt': '', 'core/engine.js': '4', '声音 一.mp3': 'voice', 'big.bin': big,
};
for (const [name, data] of Object.entries(files)) fs.writeFileSync(path.join(web, name), data);

function startServer(port) {
  return new Promise((resolve, reject) => {
    const child = spawn(command[0], [...command.slice(1), web, String(port), 'fake'], { stdio: ['pipe', 'pipe', 'inherit'] });
    child.stdout.on('data', (d) => { const m = /PORT (\d+)/.exec(d); if (m) resolve({ child, port: Number(m[1]) }); });
    child.on('exit', (code) => reject(new Error('服务器退出了 ' + code)));
  });
}

/** 原样发送一段数据，收完整个回答。 */
function raw(data, { host = '127.0.0.1', port = main.port, wait = 40000, end = false } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const chunks = [];
    const socket = net.connect(port, host, () => { if (data != null) end ? socket.end(data) : socket.write(data); });
    const finish = () => {
      clearTimeout(timer);
      socket.destroy();
      const all = Buffer.concat(chunks);
      const split = all.indexOf('\r\n\r\n');
      const head = split < 0 ? '' : all.subarray(0, split).toString('latin1');
      const headers = Object.fromEntries(head.split('\r\n').slice(1).map((l) => [l.slice(0, l.indexOf(':')).toLowerCase(), l.slice(l.indexOf(':') + 2)]));
      resolve({ status: Number(head.split(' ')[1]) || 0, head, headers, body: split < 0 ? all : all.subarray(split + 4), ms: Date.now() - started });
    };
    const timer = setTimeout(finish, wait);
    socket.on('data', (d) => chunks.push(d));
    socket.on('end', finish);
    socket.on('error', finish);
  });
}
const get = (target, extra = '', opts) => raw(`GET ${target} HTTP/1.1\r\nHost: x\r\n${extra}\r\n`, opts);
const post = (target, body, extra = '', opts) => {
  const b = Buffer.from(body);
  return raw(Buffer.concat([Buffer.from(`POST ${target} HTTP/1.1\r\nHost: x\r\nContent-Length: ${b.length}\r\n${extra}\r\n`), b]), opts);
};
const text = (r) => r.body.toString('utf8');
const unb64 = (s) => Buffer.from(s, 'base64').toString('utf8');

const main = await startServer(18080);
const lan = Object.values(os.networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal)?.address;

// ---- 网页文件 ----
let r = await get('/');
ok('首页', r.status === 200 && text(r) === files['index.html'], r.head);
ok('首页的头', r.headers['content-type'] === 'text/html; charset=utf-8' && r.headers['cache-control'] === 'no-cache'
  && r.headers.connection === 'close' && Number(r.headers['content-length']) === r.body.length, r.head);
const types = {
  'app.js': 'text/javascript; charset=utf-8', 'mod.mjs': 'text/javascript; charset=utf-8', 'core/engine.js': 'text/javascript; charset=utf-8',
  'style.css': 'text/css; charset=utf-8', 'voice.json': 'application/json; charset=utf-8', 'moon.svg': 'image/svg+xml', 'pic.png': 'image/png',
  'pic.webp': 'image/webp', 'say.mp3': 'audio/mpeg', 'font.woff2': 'font/woff2', 'a.wasm': 'application/wasm',
  'note.txt': 'text/plain; charset=utf-8', 'odd.xyz': 'application/octet-stream', 'empty.txt': 'text/plain; charset=utf-8',
};
for (const [name, type] of Object.entries(types)) {
  r = await get('/' + name);
  ok('类型 ' + name, r.status === 200 && r.headers['content-type'] === type && text(r) === files[name], r.head);
}
r = await get('/app.js?v=3&x');
ok('文件带参数', r.status === 200 && text(r) === '1');
r = await get('/' + encodeURIComponent('声音 一.mp3'));
ok('中文文件名', r.status === 200 && text(r) === 'voice', r.head);
r = await get('/big.bin');
ok('8 MB 文件完整', r.body.equals(big), r.body.length);
r = await raw('HEAD /big.bin HTTP/1.1\r\n\r\n');
ok('HEAD 只有头', r.status === 200 && r.body.length === 0 && Number(r.headers['content-length']) === big.length, r.head);
r = await raw('HEAD /nothing HTTP/1.1\r\n\r\n');
ok('HEAD 404', r.status === 404 && r.body.length === 0, r.head);
for (const p of ['/nothing', '/core', '/index.htm', '/api', '/HUB.html']) ok('404 ' + p, (await get(p)).status === 404);
r = await post('/index.html', 'x');
ok('不许 POST 文件', r.status === 405 && r.headers.allow === 'GET, HEAD', r.head);

// ---- 缓存和分段 ----
r = await get('/say.mp3', 'If-None-Match: "v1"\r\n');
ok('没变就 304', r.status === 304 && r.body.length === 0 && r.headers.etag === '"v1"', r.head);
ok('变了就重发', (await get('/say.mp3', 'If-None-Match: "v0"\r\n')).status === 200);
for (const [range, status, body, contentRange] of [
  ['bytes=0-1', 206, '01', 'bytes 0-1/10'], ['bytes=4-', 206, '456789', 'bytes 4-9/10'], ['bytes=-3', 206, '789', 'bytes 7-9/10'],
  ['bytes=8-99', 206, '89', 'bytes 8-9/10'], ['bytes=-99', 206, '0123456789', 'bytes 0-9/10'], ['bytes=10-', 416, '', 'bytes */10'],
  ['bytes=5-2', 200, '0123456789'], ['bytes=0-1,4-5', 200, '0123456789'], ['lines=1-2', 200, '0123456789'], ['bytes=-', 200, '0123456789'],
]) {
  r = await get('/say.mp3', `Range: ${range}\r\n`);
  ok('分段 ' + range, r.status === status && text(r) === body && r.headers['content-range'] === contentRange, r.head);
}
r = await get('/big.bin', 'Range: bytes=5000000-5999999\r\n');
ok('大文件中间一段', r.body.equals(big.subarray(5000000, 6000000)));
ok('If-Range 不符就发全部', (await get('/say.mp3', 'Range: bytes=0-1\r\nIf-Range: "old"\r\n')).status === 200);

// ---- 越界访问 ----
for (const p of ['/../secret.txt', '/..%2fsecret.txt', '/%2e%2e/secret.txt', '/%2E%2E%2Fsecret.txt', '/core/../../secret.txt',
  '/core/%2e%2e/%2e%2e/secret.txt', '/..\\secret.txt', '/..%5csecret.txt', '/%5c..%5csecret.txt', '/%252e%252e/secret.txt', '/.%2e/secret.txt',
  '//etc/passwd', '/./index.html', '/core//engine.js', '/%2Fetc/passwd', '/%00', '/index.html%00.js', 'http://x/../secret.txt', '../secret.txt',
  '/..;/secret.txt', '/%c0%ae%c0%ae/secret.txt', '/api/../hub.html', '/api/%2e%2e/hub.html']) {
  r = await get(p, '', { host: lan ?? '127.0.0.1' });
  ok('越界 ' + p, [400, 404].includes(r.status) && !text(r).includes('SECRET') && !text(r).includes('root:') && !text(r).includes('HUB'), r.head + text(r));
}

// ---- hub.html 只给本机 ----
ok('本机打开 hub', text(await get('/hub.html')) === 'HUB');
if (lan) {
  for (const p of ['/hub.html', '/hub%2Ehtml', '/%68ub.html?x=1', 'http://127.0.0.1/hub.html']) {
    r = await get(p, 'Host: 127.0.0.1\r\nX-Forwarded-For: 127.0.0.1\r\n', { host: lan });
    ok('别人不能打开 ' + p, r.status === 403 && !text(r).includes('HUB'), r.head);
  }
  ok('别人能打开首页', (await get('/', '', { host: lan })).status === 200);
  ok('local 标记', JSON.parse(text(await get('/api/x', '', { host: lan }))).local === false && JSON.parse(text(await get('/api/x'))).local === true);
} else console.log('  （这台电脑没有局域网地址，跳过"别人"的测试）');

// ---- 接口 ----
r = await get('/api/a%20b/' + encodeURIComponent('狼') + '?name=' + encodeURIComponent('小明&=') + '&word=a+b%2B&flag&=1&a=1&a=2');
let j = JSON.parse(text(r));
ok('解码路径', unb64(j.path) === '/api/a b/狼', unb64(j.path));
ok('解码参数', unb64(j.query) === '{name=小明&=, word=a b+, flag=, =1, a=2}', unb64(j.query));
ok('接口的头', r.headers['content-type'] === 'application/json; charset=utf-8' && r.headers['cache-control'] === 'no-store', r.head);
const words = JSON.stringify({ 说: '狼人请睁眼 🐺\u2028 "引号" \\', n: 1 });
ok('UTF-8 正文', text(await post('/api/body', words)) === words);
ok('正文分两次到', await new Promise((resolve) => {
  const b = Buffer.from(words);
  const s = net.connect(main.port, '127.0.0.1', async () => {
    s.write(`POST /api/body HTTP/1.1\r\nContent-Le`); await sleep(100);
    s.write(`ngth: ${b.length}\r\n\r\n`); s.write(b.subarray(0, 8)); await sleep(100); s.write(b.subarray(8));
  });
  let got = ''; s.setEncoding('utf8'); s.on('data', (d) => (got += d)); s.on('end', () => resolve(got.endsWith(words)));
}));
const full = 'x'.repeat(64 * 1024);
ok('64 KB 刚好可以', text(await post('/api/body', full)) === full);
r = await post('/api/body', full + 'x');
ok('多一个字节就拒绝', r.status === 413 && JSON.parse(text(r)).err === 'Payload Too Large', r.head);
r = await post('/api/body', Buffer.alloc(900 * 1024));
ok('很大的正文也能收到 413', r.status === 413, r.head);
r = await raw('POST /api/body HTTP/1.1\r\nContent-Length: 99999999999\r\n\r\n');
ok('吹牛的长度', r.status === 413, r.head);
r = await raw('POST /api/body HTTP/1.1\r\nTransfer-Encoding: chunked\r\n\r\n2\r\n{}\r\n0\r\n\r\n');
ok('不收 chunked', r.status === 411, r.head);
for (const h of ['Content-Length: abc', 'Content-Length: -5', 'Content-Length: +5', 'Content-Length: 1, 1', 'Content-Length: 2\r\nContent-Length: 3', 'Content-Length:']) {
  ok('坏长度 ' + h, (await raw(`POST /api/body HTTP/1.1\r\n${h}\r\n\r\nabcdef`)).status === 400);
}
r = await raw('POST /api/body HTTP/1.1\r\nExpect: 100-continue\r\nContent-Length: 2\r\n\r\n{}');
ok('100-continue', r.head === 'HTTP/1.1 100 Continue' && text(r).startsWith('HTTP/1.1 200 OK') && text(r).endsWith('{}'), r.head + text(r));
for (const m of ['HEAD', 'OPTIONS']) ok('接口不收 ' + m, (await raw(`${m} /api/x HTTP/1.1\r\n\r\n`)).status === 405);
r = await get('/api/boom');
ok('接口出错变 500', r.status === 500 && JSON.parse(text(r)).err, r.head);
j = JSON.parse(text(await get('/api/net')));
ok('/api/net', j.app === true && j.port === main.port && Array.isArray(j.urls) && j.urls.length === j.names.length, JSON.stringify(j));
for (const url of j.urls) ok(`/api/net 给出的地址真的能打开 ${url}`, (await fetch(url).catch((e) => e)).status === 200);
if (Object.values(os.networkInterfaces()).flat().some((a) => a.family === 'IPv4' && !a.internal)) ok('/api/net 不是空的', j.urls.length > 0, JSON.stringify(j));

// ---- 乱七八糟的请求 ----
const garbage = {
  'GET /\r\n\r\n': 400, 'GET / HTTP/2.0\r\n\r\n': 505, 'get / HTTP/1.1\r\n\r\n': 400, 'GET  / HTTP/1.1\r\n\r\n': 400, 'GET /a b HTTP/1.1\r\n\r\n': 400,
  'GET index.html HTTP/1.1\r\n\r\n': 400, 'GET * HTTP/1.1\r\n\r\n': 400, 'GET /%zz HTTP/1.1\r\n\r\n': 400, 'GET /% HTTP/1.1\r\n\r\n': 400, 'GET /a%2 HTTP/1.1\r\n\r\n': 400,
  'GET /api/x?a=%g1 HTTP/1.1\r\n\r\n': 400, 'GET / HTTP/1.1\r\nNoColon\r\n\r\n': 400, 'GET / HTTP/1.1\r\nBad Name: 1\r\n\r\n': 400, 'GET / HTTP/1.1\r\n: x\r\n\r\n': 400,
  'GET / HTTP/1.1\r\nA: 1\r\n folded: 2\r\n\r\n': 400, 'hello there\r\n\r\n': 400, '\x16\x03\x01\x02\x00\x01\x00\x01\xfc\x03\x03\n\n': 400, 'PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n': 505,
  [`GET /${'a'.repeat(9000)} HTTP/1.1\r\n\r\n`]: 414, [`GET / HTTP/1.1\r\nA: ${'b'.repeat(17000)}\r\n\r\n`]: 431, [`GET / HTTP/1.1\r\n${'A: b\r\n'.repeat(4000)}\r\n`]: 431,
  'GET / HTTP/1.1\nHost: x\n\n': 200, '\r\nGET / HTTP/1.1\r\n\r\n': 200, 'GET / HTTP/1.0\r\n\r\n': 200, 'GET http://192.168.43.1:8080 HTTP/1.1\r\n\r\n': 200,
};
for (const [data, status] of Object.entries(garbage)) {
  r = await raw(Buffer.from(data, 'latin1'));
  ok('怪请求 ' + JSON.stringify(data.slice(0, 50)), r.status === status, `应为 ${status}，实际 ${r.head}`);
}
ok('发完就半关闭的客户端', (await raw('GET / HTTP/1.1\r\n\r\n', { end: true })).status === 200);
ok('只发一半就关闭', (await raw('GET / HT', { end: true })).status === 0);
for (let i = 0; i < 50; i++) { const s = net.connect(main.port, '127.0.0.1', () => { s.write('GET /big.bin HTTP/1.1\r\n\r\n'); setTimeout(() => s.destroy(), 5); }); s.on('error', () => {}); }
await sleep(300);
ok('很多人半路离开后仍正常', (await get('/')).status === 200);

// ---- 同时很多人 ----
let t = Date.now();
const polls = Promise.all(Array.from({ length: 60 }, () => get('/api/slow?ms=2500')));
await sleep(400);
const quick = await get('/');
ok('长轮询时别人照样快', quick.status === 200 && quick.ms < 300, quick.ms + ' ms');
const answers = await polls;
ok('60 个长轮询同时完成', answers.every((a) => a.status === 200) && Date.now() - t < 5000, `${Date.now() - t} ms`);
t = Date.now();
const many = await Promise.all(Array.from({ length: 400 }, (_, i) => sleep(i * 2).then(() => get('/core/engine.js'))));
ok('短时间 400 个小请求', many.every((a) => a.status === 200), many.filter((a) => a.status !== 200).length + ' 个失败');
if (lan) {
  const idle = Array.from({ length: 180 }, () => { const s = net.connect(main.port, lan); s.on('error', () => {}); return s; });
  await sleep(800);
  ok('外面占满连接时，外面的人收到 503', (await get('/', '', { host: lan })).status === 503);
  ok('外面占满连接时，本机照样能用', (await get('/')).status === 200);
  idle.forEach((s) => s.destroy());
  await sleep(500);
  ok('那些连接走后恢复正常', (await get('/', '', { host: lan })).status === 200);
}

// ---- 慢吞吞的客户端（要等一会儿）、端口被占用 ----
const drip = new Promise((resolve) => {
  const started = Date.now(); let got = '';
  const s = net.connect(main.port, '127.0.0.1', () => { const timer = setInterval(() => s.write('x'), 500); s.on('close', () => clearInterval(timer)); });
  s.on('data', (d) => (got += d)); s.on('error', () => {}); s.on('close', () => resolve({ got, ms: Date.now() - started }));
});
const deaf = new Promise((resolve) => { // 要了大文件却不收
  const started = Date.now();
  const s = net.connect(main.port, '127.0.0.1', () => { s.write('GET /big.bin HTTP/1.1\r\n\r\n'); s.pause(); });
  s.on('error', () => {});
  setTimeout(() => { let n = 0; s.on('data', (d) => (n += d.length)); s.on('close', () => resolve({ n, ms: Date.now() - started })); s.resume(); }, 36000);
});
const [silent, half, dripped, second, lazy] = await Promise.all([raw(null), raw('GET / HTTP/1.1\r\nHos'), drip, startServer(main.port), deaf]);
ok('连上不说话：约 15 秒后安静断开', silent.status === 0 && silent.body.length === 0 && silent.ms > 13000 && silent.ms < 18000, silent.ms);
ok('说一半停住：408', half.status === 408 && half.ms < 18000, half.head + half.ms);
ok('一个字一个字地发：约 20 秒后 408', dripped.got.startsWith('HTTP/1.1 408') && dripped.ms < 24000, dripped.got + dripped.ms);
ok('要了大文件不收：约 30 秒后断开', lazy.n < big.length, lazy.n);
ok('端口被占用就用下一个', second.port === main.port + 1, second.port);

for (const s of [main, second]) { s.child.removeAllListeners('exit'); s.child.kill(); }
fs.rmSync(dir, { recursive: true });
console.log(`HttpServer：${passed} 项通过，${failed.length} 项失败`);
process.exit(failed.length ? 1 : 0);
