// 真浏览器里用手指点界面，打完一整局。改过界面以后跑一遍，三种玩法可以同时跑：
//   node tools/tap.cjs phones 6     六部手机，每部都是一个真的浏览器
//   node tools/tap.cjs solo 6       一部手机轮流用
//   node tools/tap.cjs try 6        自己先试一局，其他人是电脑大臣
// 选项：--seed 3   --size 390x664   --shots 文件夹（每种画面第一次出现时拍一张）   --limit 秒   --speed 倍（solo 和 try 里主持人说话走得多快）
// 最后打印一行结果：谁赢了、点了多少下、有没有点不动或者报错的地方；有问题就以失败结束。
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const os = require('os');
const path = require('path');
const fs = require('fs');

const [mode = 'phones', count = '6', ...rest] = process.argv.slice(2);
const opt = (k, d) => { const i = rest.indexOf(`--${k}`); return i < 0 ? d : rest[i + 1]; };
const N = +count;
const SEED = +opt('seed', 1);
const SHOTS = opt('shots', '');
const LIMIT = +opt('limit', 100) * 1000;
const SPEED = +opt('speed', 8);
const [W, H] = opt('size', '390x664').split('x').map(Number);
const PORT = 20000 + ((process.pid * 7 + N) % 20000);
const BASE = `http://127.0.0.1:${PORT}`;
const NAMES = ['阿明', '小红', '老王', '阿强', '丽丽', '大伟', '小周', '阿珍', '欧阳小美', '大刘'];

let a = SEED * 7919;
const rnd = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = l => l[Math.floor(rnd() * l.length)];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errs = [];
const seen = new Set();
const PAUSE = 500; // 界面会挡掉连点两下，也不接受画面刚换时的点击

(async () => {
  const save = path.join(os.tmpdir(), `court-tap-${PORT}.json`);
  const server = spawn('node', [path.join(__dirname, '../server.mjs')], { env: { ...process.env, PORT, SAVE_FILE: save }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE); break; } catch (e) { await sleep(100); } }
  const browser = await chromium.launch();
  const open = async who => {
    const c = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: true });
    const p = await c.newPage();
    p.on('pageerror', e => errs.push(`${who} 页面报错：${e.message}`));
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(`${who} ${m.text()}`); });
    return p;
  };
  const shot = async (p, name, wait = 250) => { if (seen.has(name)) return; seen.add(name); if (SHOTS) { await sleep(wait); await p.screenshot({ path: `${SHOTS}/${mode}-${name}.png` }); } };
  const tapOn = (p, sel, nth = 0) => p.locator(sel).nth(nth).click({ timeout: 3000 });
  const seat = (p, s) => p.locator('.seat', { has: p.locator(`.who b:text-is("${s}")`) }).first().click({ timeout: 3000 });

  // 一个画面上该做什么，就做什么
  async function hold(p, tag) { // 按住看身份，松手，再点“我记住了”
    await p.waitForSelector('.hold', { timeout: 4000 });
    await shot(p, 'deal-closed');
    const x = await p.locator('.hold').boundingBox();
    await p.mouse.move(x.x + x.width / 2, x.y + x.height * 0.6);
    await p.mouse.down();
    await sleep(550);
    await shot(p, `role-${tag}`);
    await p.mouse.up();
    await sleep(100);
    await tapOn(p, '.deal .acts .btn');
  }
  async function secret(p, k, askMore) { // 翻开奏折，选一道
    await p.waitForSelector('.private', { timeout: 4000 });
    await shot(p, `${k}-closed`);
    await sleep(PAUSE);
    if (await p.$('.private.closed')) await tapOn(p, '.private.closed .acts .btn');
    await sleep(PAUSE);
    const papers = await p.locator('.papers .paper:not(:disabled)').count();
    if (papers && !(askMore && rnd() < 0.7)) {
      await tapOn(p, '.papers .paper', Math.floor(rnd() * papers));
      await shot(p, `${k}-open`);
      await sleep(PAUSE);
      await tapOn(p, '.private .acts .btn');
    } else { await shot(p, `${k}-open`); await p.locator('.private .acts .btn').last().click({ timeout: 3000 }); }
  }
  async function choose(p, k, s) { // 点一个人的座位，再点按钮
    await p.waitForSelector('.seat.can', { timeout: 4000 });
    await shot(p, `ask-${k}`);
    if (s) await seat(p, s); else await tapOn(p, '.seat.can', Math.floor(rnd() * (await p.locator('.seat.can').count())));
    await sleep(PAUSE);
    await shot(p, `ask-${k}-sel`);
    await tapOn(p, '.prompt .btn');
  }
  const either = async (p, k) => { await p.waitForSelector('.prompt .btn', { timeout: 4000 }); await shot(p, `ask-${k}`); await sleep(PAUSE); await tapOn(p, '.prompt .btn', rnd() < 0.5 ? 0 : 1); };
  const vote = async (p, yes) => { await p.waitForSelector('.prompt.vote', { timeout: 4000 }); await shot(p, 'vote'); await sleep(PAUSE); await tapOn(p, `.vs.${rnd() < yes ? 'yes' : 'no'}`); await shot(p, 'voted'); };

  const t0 = Date.now();
  let steps = 0;
  let extra = {};
  let last;
  if (mode === 'phones') {
    const pages = [];
    for (let i = 0; i < N; i++) pages.push(await open(`${i + 1} 号`));
    const host = pages[0];
    last = host;
    await host.goto(BASE);
    await host.click('text=开房间，每人一部手机');
    await host.fill('.sheet input', NAMES[0]);
    await sleep(PAUSE);
    await host.click('.sheet .btn');
    await host.waitForSelector('.lobby');
    const id = p => p.evaluate(() => JSON.parse(localStorage.getItem('ct.room')));
    const { r } = await id(host);
    for (let i = 1; i < N; i++) { await pages[i].goto(`${BASE}/?r=${r}`); await pages[i].fill('input', NAMES[i]); await sleep(120); if (i === 1) await shot(pages[1], 'join'); await pages[i].click('.form .btn'); await pages[i].waitForSelector('.lobby'); }
    await sleep(700);
    await shot(host, 'lobby-host');
    await shot(pages[1], 'lobby-friend');
    await host.click(`text=${N} 个人，开始`);
    const tok = await Promise.all(pages.map(async p => (await id(p)).t));
    const poll = async i => (await fetch(`${BASE}/api/poll?r=${r}&t=${tok[i]}&v=-1`)).json();
    for (let over = null; !over && Date.now() - t0 < LIMIT;) {
      const all = await Promise.all(pages.map((_, i) => poll(i)));
      const g = all[0].game;
      if (!g) { await sleep(200); continue; }
      if (g.over) { over = g.over; extra.over = over; break; }
      if (!g.no) { // 主持人在说话：拍一张，然后跳过
        await sleep(350);
        await shot(pages[1], `say-${g.stage}${g.stage === 'laid' ? `-${g.fresh.kind}` : ''}`);
        await fetch(`${BASE}/api/do`, { method: 'POST', body: JSON.stringify({ r, t: tok[0], a: 'skip', at: g.at }) });
        await sleep(120);
        continue;
      }
      await Promise.all(all.map(async ({ game }, i) => {
        const p = pages[i];
        const q = game.ask;
        if (!q) { if (i === g.chair % N) await shot(p, `idle-${g.stage}`); return; }
        steps++;
        try {
          if (q.hold) await hold(p, game.me.role);
          else if (q.cards || q.show) await secret(p, q.k, q.btns.length > 1);
          else if (q.k === 'vote') await vote(p, 0.62);
          else if (q.from) await choose(p, q.k, pick(q.from));
          else await either(p, q.k);
        } catch (e) {
          const x = (await poll(i)).game;
          if (x && x.ask && x.ask.id === q.id && x.ask.k === q.k) { errs.push(`${i + 1} 号 ${q.k} 点不动：${e.message.split('\n')[0]}`); await shot(p, `bad-${q.k}-${i + 1}`); }
        }
      }));
      await sleep(120);
    }
  } else {
    const p = await open(mode);
    last = p;
    // 让主持人说话的时间走得快一点：只影响计时，动画不受影响
    await p.addInitScript(k => { const start = Date.now(); const real = Date.now.bind(Date); Date.now = () => start + (real() - start) * k; }, SPEED);
    await p.goto(BASE);
    await sleep(600);
    await shot(p, 'home');
    await p.click(mode === 'try' ? 'text=自己先试一局，和电脑玩' : 'text=只用一部手机玩');
    await sleep(PAUSE);
    await p.click(`.chip:text-is("${N}")`);
    await shot(p, 'setup');
    await sleep(PAUSE);
    await p.click(mode === 'try' ? '.sheet .btn' : 'text=发身份，开始');
    await p.waitForSelector(mode === 'try' ? '.deal' : '.gate');
    const key = `ct.${mode}.game`;
    const tips = new Set();
    let gate = '';
    while (Date.now() - t0 < LIMIT && !(await p.$('.over'))) {
      const s = await p.evaluate(k => {
        const g = JSON.parse(localStorage.getItem(k)); const q = x => !!document.querySelector(x);
        return { stage: g.stage, no: g.no, tip: (document.querySelector('.coach') || {}).textContent, talk: document.querySelectorAll('.talk li').length, gate: q('.gate') && document.querySelector('.gate h1').textContent + ((document.querySelector('.gate .name b') || {}).textContent || ''), deal: q('.deal'), priv: q('.private'), k: q('.private') && document.querySelector('.private').className.split(' ')[1], more: document.querySelectorAll('.private .acts .btn').length > 1, vote: q('.prompt.vote') && !q('.vs.mine'), can: q('.seat.can'), prompt: q('.prompt:not(.vote) .btn') };
      }, key);
      if (s.tip) tips.add(s.tip);
      if (s.talk) { extra.talk = (extra.talk || 0) + 1; await shot(p, 'talk'); }
      await shot(p, `st-${s.stage}${s.gate ? '-gate' : ''}`, 100);
      try {
        if (s.gate) { gate = s.gate; await sleep(PAUSE); await tapOn(p, '.gate .btn'); steps++; } else if (s.deal || s.priv) {
          if (mode === 'solo' && !gate) errs.push(`${s.stage}：没有先确认是谁拿着手机`);
          if (s.deal) await hold(p, 'any'); else await secret(p, s.k, s.more);
          gate = ''; steps++;
        } else if (s.vote) { await vote(p, 0.7); steps++; } else if (mode === 'solo' && s.stage === 'vote' && s.can) { // 一部手机：点赞成的人的座位
          const all = await p.locator('.seat.can').count();
          const yes = Array.from({ length: all }, (_, i) => i).filter(() => rnd() < 0.65);
          for (const i of yes) { await tapOn(p, '.seat.can', i); await sleep(60); }
          await shot(p, 'hands');
          await sleep(PAUSE);
          await tapOn(p, '.prompt .btn');
          steps++;
        } else if (s.can) { await choose(p, s.stage); steps++; } else if (s.prompt) { await either(p, s.stage); steps++; } else await sleep(60);
      } catch (e) {
        const no = await p.evaluate(k => JSON.parse(localStorage.getItem(k)).no, key);
        if (no === s.no) { errs.push(`${s.stage} 点不动：${e.message.split('\n')[0]}`); await shot(p, `bad-${s.stage}`); }
      }
    }
    if (mode === 'try') extra.tips = tips.size;
  }
  await sleep(700);
  await shot(last, 'over');
  const end = await last.evaluate(() => (document.querySelector('.over h1') || {}).textContent || '');
  if (!end) errs.push(`${LIMIT / 1000} 秒内没有打完`);
  if (SHOTS && end) await last.screenshot({ path: `${SHOTS}/${mode}-over-full.png`, fullPage: true });
  console.log(JSON.stringify({ mode, N, seed: SEED, end, steps, ...extra, sec: Math.round((Date.now() - t0) / 1000), screens: seen.size, problems: errs.length, errs: errs.slice(0, 8) }));
  await browser.close();
  server.kill();
  await new Promise(r => server.on('exit', r));
  fs.rmSync(save, { force: true });
  process.exit(errs.length ? 1 : 0);
})();
