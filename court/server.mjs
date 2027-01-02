#!/usr/bin/env node
// 谁是奸相的服务器：在电脑上运行（同一个 WiFi 的手机都能玩），也可以放到网上。
// 不需要安装任何东西，只要有 Node.js 18 以上：  node server.mjs
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createHub } from './web/core/hub.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'web');
const PORT = +(process.env.PORT || 8180);
const ONLINE = !!(process.env.RENDER || process.env.ONLINE);
const SAVE = process.env.SAVE_FILE || path.join(os.tmpdir(), 'court-rooms.json');
const MAX_BODY = 64 * 1024;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp',
  '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

const hub = createHub();
try { hub.load(JSON.parse(fs.readFileSync(SAVE, 'utf8'))); } catch { /* 第一次运行没有存档 */ }

function lanUrls(port) {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (/^(docker|br-|veth|vmnet|vboxnet|utun|tailscale|zt)/i.test(name) || /virtual|vmware|hyper-v|wsl/i.test(name)) continue;
    for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      out.push({ url: `http://${a.address}:${port}`, score: /^192\.168\./.test(a.address) ? 0 : /^10\./.test(a.address) ? 1 : 2 });
    }
  }
  return out.sort((a, b) => a.score - b.score).map(x => x.url);
}

const HEAD = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
function json(res, status, data) {
  if (res.writableEnded || res.destroyed) return;
  res.writeHead(status, { ...HEAD, 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function file(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return json(res, 400, { err: '地址不对' }); }
  if (rel === '/') rel = '/index.html';
  const full = path.normalize(path.join(ROOT, rel));
  if (!full.startsWith(ROOT + path.sep) || rel.includes('\0') || rel === '/hub.html') return json(res, 404, { err: '没有这个文件' });
  fs.stat(full, (e, st) => {
    if (e || !st.isFile()) return json(res, 404, { err: '没有这个文件' });
    const tag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
    const head = { ...HEAD, 'Content-Type': TYPES[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: tag };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, head); return res.end(); }
    res.writeHead(200, { ...head, 'Content-Length': st.size });
    if (req.method === 'HEAD') return res.end();
    pipeline(fs.createReadStream(full), res, () => {}); // 手机下载到一半断开时，文件也会跟着关上
  });
}

const server = http.createServer((req, res) => {
  let url;
  try { url = new URL(`http://x/${req.url.replace(/^\/+/, '')}`); } catch { return json(res, 400, { err: '地址不对' }); }
  if (!url.pathname.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { err: '请求方式不对' });
    return file(req, res, url.pathname);
  }
  if (url.pathname === '/api/net') return json(res, 200, { app: false, port: PORT, urls: ONLINE ? [] : lanUrls(PORT) });
  const go = body => {
    const drop = hub.handle({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), body }, (s, d) => json(res, s, d));
    if (drop) res.on('close', drop);
  };
  if (req.method !== 'POST') return go({});
  let size = 0;
  const parts = [];
  req.on('data', c => { size += c.length; if (size > MAX_BODY) { json(res, 413, { err: '内容太长' }); req.destroy(); } else parts.push(c); });
  req.on('end', () => {
    if (size > MAX_BODY) return;
    let body;
    try { body = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); } catch { return json(res, 400, { err: '格式不对' }); }
    go(body);
  });
  return undefined;
});
server.headersTimeout = 15000;
server.requestTimeout = 30000;
server.keepAliveTimeout = 65000;

setInterval(() => hub.tick(), 200);
let last = '';
setInterval(() => {
  const now = JSON.stringify(hub.dump());
  if (now !== last) { last = now; fs.writeFile(SAVE, now, () => {}); }
}, 2000).unref();

server.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `端口 ${PORT} 被占用了。可能已经开着一个，直接打开 http://localhost:${PORT} 试试。` : e);
  process.exit(1);
});
server.listen(PORT, '0.0.0.0', () => {
  const urls = lanUrls(PORT);
  console.log('\n  “谁是奸相”已经启动，别关这个窗口。\n');
  if (ONLINE) return;
  console.log(`  这台电脑上打开：  http://localhost:${PORT}`);
  for (const u of urls) console.log(`  手机上打开：      ${u}`);
  console.log('\n  手机要和电脑连同一个 WiFi（或同一个热点）。');
  if (process.platform === 'win32') console.log('  如果弹出防火墙提示，请点“允许”，不然手机打不开。');
  console.log('');
});
