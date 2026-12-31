// 在电脑上拼出法官手机里的那一套：真正的 HttpServer（Java）+ 真正的 Chromium 里的 hub.html。
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import os from 'node:os';
import readline from 'node:readline';

export const { chromium } = createRequire(import.meta.url)('playwright');

/** 这台电脑的局域网地址。从它连进来的，在服务器看来就是"朋友的手机"。 */
export const lan = Object.values(os.networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal)?.address;

/** onError(说明) 在 hub.html 报错时调用；version 相当于安装包的版本。 */
export async function startHost(command, web, firstPort, onError, version = 'v1') {
  const server = spawn(command[0], [...command.slice(1), web, String(firstPort), 'bridge', version], { stdio: ['pipe', 'pipe', 'inherit'] });
  const browser = await chromium.launch();
  const hub = await (await browser.newContext()).newPage();
  hub.on('pageerror', (e) => onError('hub.html 报错：' + e.message));
  hub.on('console', (m) => { if (m.type() === 'error') onError('hub.html 报错：' + m.text()); });
  let hubReady;
  const ready = new Promise((r) => (hubReady = r));
  // 和 Hub.java 里的 Native 一样的两个方法
  await hub.exposeFunction('nativeReady', () => hubReady());
  await hub.exposeFunction('nativeReply', (id, status, json) =>
    server.stdin.write(`${id} ${status} ${Buffer.from(json).toString('base64')}\n`));
  await hub.addInitScript(() => {
    window.Native = { ready: () => window.nativeReady(), reply: (id, status, json) => window.nativeReply(id, status, json) };
  });

  let port;
  await new Promise((resolve) => readline.createInterface({ input: server.stdout }).on('line', (line) => {
    const [kind, data] = line.split(' ');
    if (kind === 'PORT') { port = Number(data); resolve(); }
    if (kind === 'JS') hub.evaluate(Buffer.from(data, 'base64').toString('utf8')).catch((e) => onError('执行请求代码：' + e.message));
  }));
  const home = `http://127.0.0.1:${port}`;
  await hub.goto(home + '/hub.html');
  await Promise.race([ready, new Promise((_, no) => setTimeout(() => no(new Error('hub.html 15 秒内没有调用 Native.ready()')), 15000))]);
  const ticking = setInterval(() => hub.evaluate('window.hubTick()').catch(() => {}), 200);
  return {
    browser,
    home, // 法官自己的手机
    friendHome: `http://${lan ?? '127.0.0.1'}:${port}`,
    async close() {
      clearInterval(ticking);
      await browser.close();
      const gone = new Promise((r) => server.on('exit', r));
      server.stdin.end();
      await gone; // 端口要真的空出来，下一个服务器才能接着用
    },
  };
}
