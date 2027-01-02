// 所有画面一览：每个画面都用真的规则引擎走到那一步，再用真的界面画出来。改样式的时候看这里最快。
// 网址加 ?s=名字 看一张；不加就列出全部名字。用法见 shots.cjs。
import { html, render } from '/ui/lib.js';
import { Table, phaseName } from '/ui/table.js';
import { TopBar } from '/ui/bar.js';
import { Over } from '/ui/over.js';
import { HowTo, Rules, Help } from '/ui/setup.js';
import { Home, Join, Lobby, NameSheet } from '/ui/lobby.js';
import { SoloSetup, Solo, Forgot, TrySheet } from '/ui/solo.js';
import { coach } from '/ui/practice.js';
import { newGame, answer, skip, tick, view, waiting, pause, barred, RULES } from '/core/engine.js';
import { claims } from '/core/bots.js';
import { frames } from '/ui/art.js';

const NAMES = ['阿明', '小红', '老王', '阿强', '丽丽', '大伟', '小周', '阿珍', '欧阳小美', '大刘'];
const ROLES = { 5: 'zzczx', 6: 'zczzxz', 7: 'zczzxzc', 8: 'zczzxzcz', 9: 'zczzxzczc', 10: 'zczzxzczcz' };
const FULL = { z: 'zhong', c: 'chen', x: 'xiang' };
const T = 1000000; // 画面上的“现在”
const now = () => T;
const still = async () => {};

// 一局：身份、奏折都排好，想走到哪一步就走到哪一步
class Play {
  constructor(n = 6, rules = {}, deck = 'gbbgbbgbbbgbbgbgb') {
    this.g = newGame({ names: NAMES.slice(0, n), rules, seed: [1, 2, 3, 4], now: T });
    this.g.order.forEach((s, i) => { this.g.p[s].role = FULL[ROLES[n][i]]; });
    this.g.deck = [...deck].map(c => (c === 'g' ? 'good' : 'bad'));
    this.g.titles = { good: [0, 1, 2, 3, 4, 5], bad: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] };
  }
  quiet() { const { g } = this; for (let i = 0; i < 20 && g.cur && (g.cur.t === 'say' || g.cur.id === 'ready') && !(g.over && g.stage === 'over'); i++) { if (g.over) tick(g, T + 1e6); else skip(g, T); } return this; } // 主持人说完
  put(s, btn, ...pick) { answer(this.g, s, { id: this.g.no, btn, pick }, T); return this; }
  deal() { for (const s of waiting(this.g)) this.put(s, 'ok'); this.g.line = 2; return this.quiet(); } // 3 号第一个掌印
  name(s) { return this.put(this.g.chair, 'ok', s); }
  vote(no = []) { for (const s of waiting(this.g)) this.put(s, no.includes(s) ? 'no' : 'yes'); return this; }
  // 一整轮：提名 s，压下第 a 道，颁布第 b 道；停在“颁布”那一刻
  round(s, a = 1, b = 1, no = []) { this.name(s).vote(no).quiet(); this.put(this.g.chair, 'ok', a); this.put(this.g.aide, 'ok', b); if (this.g.stage === 'ready') skip(this.g, T); return this; }
  see(s) { return view(this.g, s); }
}
// 能被提名的人里，先挑想要的，再挑不是奸相的
const pick = (g, ...want) => { const ok = s => s !== g.chair && g.p[s] && g.p[s].alive && !barred(g).includes(s); return want.find(ok) || g.order.find(s => ok(s) && g.p[s].role !== 'xiang') || g.order.find(ok); };
// 走到第四轮：良策 2、奸计 n
function later(n = 6, rules = {}, bad = 2) {
  const p = new Play(n, rules, 'gbbgbb'.repeat(0) + 'ggb' + 'gbb' + 'gbb' + 'gbb' + 'bbg' + 'bb').deal();
  let good = 2;
  for (let i = 0; i < 40; i++) {
    const { g } = p;
    if (g.stage !== 'name') { // 用本事：随便用掉，只看结果
      if (g.stage === 'peek' || g.stage === 'told') p.put(g.chair, 'ok'); else p.put(g.chair, 'ok', p.see(g.chair).ask.from.find(s => g.p[s].role === 'zhong'));
      p.quiet();
      continue;
    }
    const wantGood = good > 0 && (g.laid.bad.length >= 1 || bad === 0);
    if (!wantGood && g.laid.bad.length >= bad) break;
    g.deck.splice(0, 3, ...(wantGood ? ['good', 'bad', 'bad'] : ['bad', 'good', 'bad']));
    const aide = pick(g, 5, 2, 4, 6, 1, 3);
    p.round(g.laid.bad.length >= 3 && g.p[aide].role === 'xiang' ? pick(g, 4, 6, 1, 2, 3, 7) : aide, 2, 1, [4]);
    if (wantGood) good--;
    p.quiet();
  }
  return p;
}

const app = (p, seat, { host = false, act = still, kids = null, over = null, ...more } = {}) => {
  const g = p.g ? p.see(seat) : p;
  return html`<div class="app"><${TopBar} title=${phaseName(g)} g=${g} run=${host ? () => {} : null} onMenu=${() => {}} />${more.alert}
    ${over ? html`<${Over} g=${g}>${over}</${Over}>` : html`<${Table} g=${g} now=${now} act=${act} ...${more}>${kids}</${Table}>`}</div>`;
};
// 一部手机
const solo = p => html`<div class="app"><${TopBar} title=${phaseName(p.see(0))} g=${p.see(0)} run=${() => {}} noskip onMenu=${() => {}} /><${Solo} g=${p.g} touch=${() => {}} onAgain=${() => {}} onSetup=${() => {}} /></div>`;
const room = (n, host, more = {}) => ({ room: { code: '3827', n: Math.max(5, n), me: { id: host ? 1 : 2, name: NAMES[host ? 0 : 1], seat: host ? 1 : 2 }, host, hostName: '阿明', hostOn: true, rules: { ...RULES }, claims: [], members: NAMES.slice(0, n).map((name, i) => ({ id: i + 1, name, seat: i + 1, host: i === 0, on: i !== 3 })), ...more } });
const lobby = s => html`<div class="app"><${TopBar} title=${`房间 ${s.room.code}`} onMenu=${() => {}} /><${Lobby} s=${s} run=${() => {}} start=${() => {}} /></div>`;
const two = t => html`<button class="btn">${t[0]}</button><button class="btn line">${t[1]}</button>`;
const sheet = (body, back = () => app(later(), 1)) => html`${back()}${body}`;

// 打开以后要做的事：按住、点一下
const hold = sel => r => r.querySelector(sel).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
const tap = (...list) => async r => { for (const s of list) { await new Promise(f => setTimeout(f, 520)); const el = typeof s === 'function' ? s(r) : r.querySelector(s); if (el) el.click(); } };
const words = (r, sel, t) => [...r.querySelectorAll(sel)].find(x => x.textContent.includes(t));
const net = data => { window.fetch = async () => ({ ok: true, status: 200, json: async () => data }); };
const NET = { app: true, port: 8180, urls: ['http://192.168.43.1:8180', 'http://10.0.0.5:8180'] };
const none = () => {};
const homeProps = { onNew: none, onJoin: none, onSolo: none, onTry: none, onResume: none, onBook: none, onHelp: none };

const danger = () => later(6, {}, 3);
const veto = () => { const p = later(6, {}, 5); p.g.deck.splice(0, 3, 'bad', 'bad', 'good'); return p; };
const asked = (fails = 0) => { const p = veto(); p.name(pick(p.g, 4, 6, 1)).vote().quiet(); p.put(p.g.chair, 'ok', 3).put(p.g.aide, 'veto'); p.g.fails = fails; return p; }; // 宰相请求都压下
const coached = (p, s, more) => app(p, s, { tip: coach(p.see(s)), ...more }); // 练习：带提示
const drawn = (cards, p = later()) => { p.name(pick(p.g, 4, 6, 1)).vote().quiet(); p.g.past.at(-1).secret.cards = cards; return p; };
const laidBad = (n, bad) => { const p = later(n, {}, bad); p.g.deck.unshift('bad', 'good', 'bad'); return p.round(pick(p.g, 4, 6, 1), 2, 1).quiet(); }; // 刚颁布一道奸计，轮到用本事
const rename = (p, list) => { for (const s in list) p.g.p[s].name = list[s]; return p; };

// 名字: [场合, 画面, 打开以后]
export const STATES = {
  'home': ['home', () => html`<${Home} mode="server" ...${homeProps} />`],
  'home-saved': ['home', () => html`<${Home} mode="server" saved=${[1]} ...${homeProps} />`],
  'home-web': ['home', () => html`<${Home} mode="solo" ...${homeProps} />`],
  'home-name': ['home', () => html`<${Home} mode="server" ...${homeProps} /><${NameSheet} title="开房间" ok="开房间" onOk=${none} onClose=${none} />`],
  'home-try': ['home', () => html`<${Home} mode="server" ...${homeProps} /><${TrySheet} onStart=${none} onClose=${none} />`],
  'join': ['home', () => html`<${Join} code="3827" onIn=${none} onBack=${none} />`],
  'join-code': ['home', () => html`<${Join} onIn=${none} onBack=${none} />`],
  'join-busy': ['home', () => { localStorage.setItem('ct.name', '"小红"'); net({ busy: true, seats: NAMES.slice(0, 6).map((name, i) => ({ s: i + 1, name, on: i !== 1 })) }); return html`<${Join} code="3827" onIn=${none} onBack=${none} />`; }, tap('.form .btn')],
  'join-same': ['home', () => { localStorage.setItem('ct.name', '"小红"'); net({ same: true, seat: 2 }); return html`<${Join} code="3827" onIn=${none} onBack=${none} />`; }, tap('.form .btn')],
  'lobby-host': ['room', () => { net(NET); return lobby(room(6, true)); }],
  'lobby-one': ['room', () => { net(NET); return lobby(room(1, true)); }],
  'lobby-ten': ['room', () => { net(NET); return lobby(room(10, true)); }],
  'lobby-friend': ['room', () => lobby(room(4, false))],
  'lobby-watch': ['room', () => { const r = room(5, false, { n: 6, me: { id: 9, name: '来晚了', seat: 0 } }); r.room.members.push({ id: 9, name: '来晚了', seat: 0, host: false, on: true }); return lobby(r); }],
  'lobby-seat': ['room', () => { net(NET); return lobby(room(6, true)); }, tap('.side.left .seat:nth-child(2)')],
  'solo-setup': ['room', () => html`<${SoloSetup} onStart=${none} onBack=${none} />`],

  'deal': ['play', () => app(new Play(), 1)],
  'deal-zhong': ['play', () => app(new Play(), 1), hold('.hold')],
  'deal-chen': ['play', () => app(new Play(), 2), hold('.hold')],
  'deal-xiang': ['play', () => app(new Play(), 5), hold('.hold')],
  'deal-chen10': ['play', () => app(new Play(10), 9), hold('.hold')],
  'deal-xiang10': ['play', () => app(new Play(10), 5), hold('.hold')],
  'deal-wait': ['play', () => { const p = new Play(); p.put(1, 'ok').put(3, 'ok'); return app(p, 1, { host: true }); }],

  'begin': ['play', () => { const p = new Play(); for (const s of waiting(p.g)) p.put(s, 'ok'); return app(p, 1, { host: true }); }],

  'name-first': ['play', () => app(new Play().deal(), 3)],
  'name-chair': ['play', () => { const p = later(); return app(p, p.g.chair, { host: true }); }],
  'name-sel': ['play', () => { const p = later(); return app(p, p.g.chair); }, tap('.seat.can')],
  'name-other': ['play', () => { const p = later(); return app(p, p.g.chair === 1 ? 2 : 1, { host: true }); }],
  'name-time': ['play', () => { const p = later(6, { nameSec: 120 }); p.g.step.until = T + 9000; return app(p, p.g.chair); }],
  'vote': ['play', () => { const p = later(); return app(p.name(pick(p.g, 4, 6, 1)), 1, { host: true }); }],
  'vote-me': ['play', () => { const p = later(); const s = pick(p.g, 4, 6, 1); return app(p.name(s), s); }],
  'voted': ['play', () => { const p = later(); p.name(pick(p.g, 4, 6, 1)); p.put(1, 'yes').put(5, 'no'); return app(p, 1); }],
  'vote-ten': ['play', () => { const p = later(10); return app(p.name(pick(p.g, 9, 4, 6)), 1, { host: true }); }],
  'vote-five': ['play', () => { const p = later(5); return app(p.name(pick(p.g, 4, 1, 2)), 1, { host: true }); }],
  'tally': ['play', () => { const p = later(); return app(p.name(pick(p.g, 4, 6, 1)).vote([2, 4]), 1, { host: true }); }],
  'tally-no': ['play', () => { const p = later(); return app(p.name(pick(p.g, 4, 6, 1)).vote([1, 2, 4, 5]), 1); }],
  'tally-ten': ['play', () => { const p = later(10); return app(p.name(pick(p.g, 9, 4, 6)).vote([2, 4, 7, 10]), 1); }],
  'tally-checked8': ['play', () => { const p = later(8, {}, 3); for (const s of [1, 2, 6]) p.g.p[s].checked = true; p.g.p[4].cleared = true; return app(p.name(pick(p.g, 4, 6, 1)).vote([2, 4, 7]), 1); }],
  'tally-checked10': ['play', () => { const p = later(10, {}, 3); for (const s of [1, 2, 6, 9]) p.g.p[s].checked = true; p.g.p[4].cleared = true; return app(p.name(pick(p.g, 9, 4, 6)).vote([2, 4, 7, 10]), 1); }],
  'tally-clear': ['play', () => { const p = danger(); return app(p.name(pick(p.g, 4, 6, 1)).vote([2]), 1); }],
  'tally-chaos': ['play', () => { const p = later(); for (let i = 0; i < 3; i++) { p.name(pick(p.g, 4, 6, 1, 2, 3)).vote([1, 2, 4, 5]); if (i < 2) p.quiet(); } return app(p, 1); }],
  'draw': ['play', () => { const p = later(); p.name(pick(p.g, 4, 6, 1)).vote().quiet(); return app(p, p.g.chair); }],
  'draw-open': ['play', () => { const p = later(); p.name(pick(p.g, 4, 6, 1)).vote().quiet(); p.g.past.at(-1).secret.cards = ['good', 'bad', 'bad']; return app(p, p.g.chair); }, tap('.private .btn')],
  'draw-time': ['play', () => { const p = later(6, { pickSec: 30 }); p.name(pick(p.g, 4, 6, 1)).vote().quiet(); p.g.past.at(-1).secret.cards = ['good', 'bad', 'bad']; p.g.step.until = T + 9000; return app(p, p.g.chair); }, tap('.private .btn')],
  'draw-sel': ['play', () => { const p = later(); p.name(pick(p.g, 4, 6, 1)).vote().quiet(); p.g.past.at(-1).secret.cards = ['good', 'bad', 'bad']; return app(p, p.g.chair); }, tap('.private .btn', '.paper:nth-child(2)')],
  'draw-other': ['play', () => { const p = later(); p.name(pick(p.g, 4, 6, 1)).vote([4]).quiet(); return app(p, p.g.chair === 1 ? 2 : 1, { host: true }); }],
  'issue': ['play', () => { const p = later(); p.name(pick(p.g, 4, 6, 1)).vote().quiet(); p.g.past.at(-1).secret.cards = ['bad', 'good', 'bad']; p.put(p.g.chair, 'ok', 1); return app(p, p.g.aide); }, tap('.private .btn')],
  'issue-sel': ['play', () => { const p = later(); p.name(pick(p.g, 4, 6, 1)).vote().quiet(); p.g.past.at(-1).secret.cards = ['bad', 'good', 'bad']; p.put(p.g.chair, 'ok', 1); return app(p, p.g.aide); }, tap('.private .btn', '.paper:nth-child(1)')],
  'issue-veto': ['play', () => { const p = veto(); p.name(pick(p.g, 4, 6, 1)).vote().quiet(); p.put(p.g.chair, 'ok', 3); return app(p, p.g.aide); }, tap('.private .btn')],
  'veto': ['play', () => { const p = veto(); p.name(pick(p.g, 4, 6, 1)).vote().quiet(); p.put(p.g.chair, 'ok', 3).put(p.g.aide, 'veto'); return app(p, p.g.chair); }],
  'veto-third': ['play', () => { const p = asked(2); return app(p, p.g.chair); }],
  'veto-yes': ['play', () => { const p = asked(); p.put(p.g.chair, 'yes'); return app(p, 1, { host: true }); }],
  'veto-chaos': ['play', () => { const p = asked(2); p.put(p.g.chair, 'yes'); return app(p, 1, { host: true }); }],
  'laid-good': ['play', () => { const p = later(); p.g.deck.unshift('good', 'bad', 'bad'); return app(p.round(pick(p.g, 4, 6, 1), 2, 1), 1, { host: true }); }],
  'laid-bad': ['play', () => { const p = later(); p.g.deck.unshift('bad', 'good', 'bad'); return app(p.round(pick(p.g, 4, 6, 1), 2, 1), 1, { host: true }); }],
  'laid-chaos': ['play', () => { const p = later(); p.g.deck[0] = 'bad'; for (let i = 0; i < 3; i++) { p.name(pick(p.g, 4, 6, 1, 2, 3)).vote([1, 2, 4, 5]); if (i < 2) p.quiet(); } skip(p.g, T); return app(p, 1); }],
  'laid-mixed': ['play', () => { const p = later(); p.g.deck = ['good', 'bad', 'bad', 'bad']; return app(p.round(pick(p.g, 4, 6, 1), 2, 1), 1, { host: true }); }],
  'laid-chaos-mixed': ['play', () => { const p = later(); p.g.deck = ['bad', 'bad', 'bad']; for (let i = 0; i < 3; i++) { p.name(pick(p.g, 4, 6, 1, 2, 3)).vote([1, 2, 4, 5]); if (i < 2) p.quiet(); } skip(p.g, T); return app(p, 1); }],
  'laid-paused': ['play', () => { const p = later(); p.g.deck.unshift('bad', 'good', 'bad'); p.round(pick(p.g, 4, 6, 1), 2, 1); pause(p.g, T); return app(p, 1, { host: true, kids: html`<button class="btn wide">继续</button>` }); }],
  'laid-lost': ['play', () => { const p = later(); p.g.deck.unshift('bad', 'good', 'bad'); return app(p.round(pick(p.g, 4, 6, 1), 2, 1), 2, { alert: html`<p class="alert lost">连接断了，正在重新连。</p>` }); }],
  'peek': ['play', () => { const p = later(); p.g.deck.unshift('bad', 'good', 'bad', 'bad', 'good', 'bad'); p.round(pick(p.g, 4, 6, 1), 2, 1).quiet(); return app(p, p.g.chair); }, tap('.private .btn')],
  'check': ['play', () => { const p = later(8, {}, 1); p.g.deck.unshift('bad', 'good', 'bad'); p.round(pick(p.g, 4, 6, 1), 2, 1).quiet(); return app(p, p.g.chair); }],
  'told-closed': ['play', () => { const p = later(8, {}, 1); p.g.deck.unshift('bad', 'good', 'bad'); p.round(pick(p.g, 4, 6, 1), 2, 1).quiet(); p.put(p.g.chair, 'ok', p.g.chair === 5 ? 2 : 5); return app(p, p.g.chair); }],
  'told-bad': ['play', () => { const p = later(8, {}, 1); p.g.deck.unshift('bad', 'good', 'bad'); p.round(pick(p.g, 4, 6, 1), 2, 1).quiet(); p.put(p.g.chair, 'ok', p.g.chair === 5 ? 2 : 5); return app(p, p.g.chair); }, tap('.private .btn')],
  'told-good': ['play', () => { const p = later(8, {}, 1); p.g.deck.unshift('bad', 'good', 'bad'); p.round(pick(p.g, 4, 6, 1), 2, 1).quiet(); p.put(p.g.chair, 'ok', p.g.chair === 4 ? 1 : 4); return app(p, p.g.chair); }, tap('.private .btn')],
  'pass': ['play', () => { const p = later(8, {}, 2); p.g.deck.unshift('bad', 'good', 'bad'); p.round(pick(p.g, 4, 6, 1), 2, 1).quiet(); return app(p, p.g.chair); }, tap('.seat.can')],
  'exile': ['play', () => { const p = danger(); p.g.deck.unshift('bad', 'good', 'bad'); p.round(pick(p.g, 4, 6, 1), 2, 1).quiet(); return app(p, p.g.chair); }, tap('.seat.can')],
  'exiled': ['play', () => { const p = danger(); p.g.deck.unshift('bad', 'good', 'bad'); p.round(pick(p.g, 4, 6, 1), 2, 1).quiet(); p.put(p.g.chair, 'ok', p.g.chair === 6 ? 1 : 6); return app(p, 2, { host: true }); }],
  'after-exile': ['play', () => { const p = later(6, {}, 4); return app(p, p.g.chair, { host: true }); }],
  'ghost': ['play', () => { const p = later(6, {}, 4); const s = p.g.order.find(x => !p.g.p[x].alive); return app(p, s); }],
  'ghost-open': ['play', () => { const p = later(6, {}, 4); const s = p.g.order.find(x => !p.g.p[x].alive); return app(p, s); }, r => hold('.foot .peek:nth-of-type(2)')(r)],
  'watch': ['play', () => app(later(), 0, { kids: html`<button class="btn text">我有座位，要接着玩</button>` })],
  'peek-me': ['play', () => { const p = later(); return app(p, 5); }, hold('.foot .peek')],
  'peek-chen10': ['play', () => { const p = later(10); return app(p, 2); }, hold('.foot .peek')],
  'peek-long': ['play', () => { const p = later(6, {}, 5); const { g } = p; g.past.forEach((e, i) => { if (e.secret && i % 2) { e.chair = 5; if (e.secret.camp === undefined && i === 3) e.secret.peek = ['bad', 'good', 'bad']; } else if (e.secret) e.aide = 5; }); return app(p, 5); }, hold('.foot .peek')],
  'paused': ['play', () => { const p = later(); pause(p.g, T); return app(p, 1, { host: true, kids: html`<button class="btn wide">继续</button>` }); }],
  'alert': ['play', () => app(later(), 1, { host: true, alert: html`<p class="alert">阿强掉线了，请他重新扫码。<button>二维码</button></p><p class="alert">小红想接回 2 号的座位。<i> </i><span><button>同意</button><button>不同意</button></span></p>` })],

  'sheet-tracks': ['play', () => app(later(), 1), tap('.tracks')],
  'sheet-record': ['play', () => app(later(), 1), tap(r => words(r, '.foot .link', '前面几轮'))],
  'sheet-how': ['home', () => sheet(html`<${HowTo} n=${6} onClose=${none} />`, () => html`<${Home} mode="server" ...${homeProps} />`)],
  'sheet-rules': ['room', () => sheet(html`<${Rules} rules=${RULES} set=${none} onClose=${none} />`, () => lobby(room(6, true)))],
  'sheet-help': ['home', () => sheet(html`<${Help} onClose=${none} />`, () => html`<${Home} mode="server" ...${homeProps} />`)],
  'sheet-skip': ['play', () => app(later(), 1, { host: true }), tap('.bar .tool:nth-child(2)')],

  'solo-gate': ['play', () => solo(new Play(6, { solo: true }))],
  'solo-deal': ['play', () => solo(new Play(6, { solo: true })), async r => { await tap('.gate .btn')(r); await new Promise(f => setTimeout(f, 200)); hold('.hold')(r); }],
  'solo-begin': ['play', () => { const p = new Play(6, { solo: true }); for (const s of waiting(p.g)) p.put(s, 'ok'); return solo(p); }],
  'solo-name': ['play', () => solo(later(6, { solo: true }))],
  'solo-vote': ['play', () => { const p = later(6, { solo: true }); return solo(p.name(pick(p.g, 4, 6, 1))); }, tap('.seat.can', '.side.right .seat.can')],
  'solo-draw': ['play', () => { const p = later(6, { solo: true }); return solo(p.name(pick(p.g, 4, 6, 1)).vote().quiet()); }],
  'solo-ready': ['play', () => { const p = later(6, { solo: true }); p.name(pick(p.g, 4, 6, 1)).vote().quiet(); p.put(p.g.chair, 'ok', 1).put(p.g.aide, 'ok', 1); return solo(p); }],
  'solo-veto-yes': ['play', () => { const p = later(6, { solo: true }, 5); p.g.deck.splice(0, 3, 'bad', 'bad', 'good'); p.name(pick(p.g, 4, 6, 1)).vote().quiet(); p.put(p.g.chair, 'ok', 3).put(p.g.aide, 'veto').put(p.g.chair, 'yes'); return solo(p); }],
  'solo-forgot-card': ['play', () => { const p = later(6, { solo: true }); return html`${solo(p)}<${Forgot} g=${p.g} onClose=${none} />`; }, async r => { await tap('.sheet .btn:nth-child(2)')(r); await new Promise(f => setTimeout(f, 300)); }],
  'solo-forgot-open': ['play', () => { const p = later(6, { solo: true }); return html`${solo(p)}<${Forgot} g=${p.g} onClose=${none} />`; }, async r => { await tap('.sheet .btn:nth-child(2)')(r); await new Promise(f => setTimeout(f, 300)); hold('.hold')(r); }],
  'solo-forgot': ['play', () => { const p = later(6, { solo: true }); return html`${solo(p)}<${Forgot} g=${p.g} onClose=${none} />`; }],

  'try-name': ['play', () => { const p = later(); const g = p.see(p.g.chair); return app(p, p.g.chair, { tip: coach(g) }); }],
  'try-vote': ['play', () => { const p = danger(); p.name(pick(p.g, 4, 6, 1)); return app(p, 1, { tip: coach(p.see(1)) }); }],
  'try-talk': ['play', () => { const p = later(); const e = [...p.g.past].reverse().find(x => x.kind === 'bad'); return app(p, p.g.chair === 1 ? 2 : 1, { talk: claims({ ...e, power: null }, s => p.g.p[s].role !== 'zhong', 0, () => 0.3), tip: coach(p.see(p.g.chair === 1 ? 2 : 1)) }); }],

  'try-draw': ['play', () => { const p = drawn(['good', 'bad', 'bad']); return coached(p, p.g.chair); }, tap('.private .btn', '.paper:nth-child(2)')],
  'try-draw-evil': ['play', () => { const p = drawn(['good', 'bad', 'bad']); p.g.p[p.g.chair].role = 'chen'; return coached(p, p.g.chair); }, tap('.private .btn')],
  'try-issue': ['play', () => { const p = drawn(['bad', 'bad', 'bad']); p.put(p.g.chair, 'ok', 1); return coached(p, p.g.aide); }, tap('.private .btn')],
  'try-issue-veto': ['play', () => { const p = veto(); p.name(pick(p.g, 4, 6, 1)).vote().quiet(); p.put(p.g.chair, 'ok', 3); return coached(p, p.g.aide); }, tap('.private .btn', '.paper:nth-child(1)')],
  'try-veto': ['play', () => { const p = asked(); return coached(p, p.g.chair); }],
  'try-veto-third': ['play', () => { const p = asked(2); return coached(p, p.g.chair); }],
  'try-peek': ['play', () => { const p = later(); p.g.deck.unshift('bad', 'good', 'bad', 'bad', 'good', 'bad'); p.round(pick(p.g, 4, 6, 1), 2, 1).quiet(); return coached(p, p.g.chair); }, tap('.private .btn')],
  'try-told': ['play', () => { const p = laidBad(8, 1); p.put(p.g.chair, 'ok', p.g.chair === 5 ? 2 : 5); return coached(p, p.g.chair); }, tap('.private .btn')],
  'try-check': ['play', () => { const p = laidBad(8, 1); return coached(p, p.g.chair); }],
  'try-pass': ['play', () => { const p = laidBad(8, 2); return coached(p, p.g.chair); }],
  'try-exile': ['play', () => { const p = laidBad(6, 3); return coached(p, p.g.chair, { talk: [{ s: p.g.chair === 1 ? 2 : 1, text: '我抽到一道良策和两道奸计，给了他良策！' }] }); }],
  'try-out': ['play', () => { const p = later(6, {}, 4); return coached(p, p.g.order.find(x => !p.g.p[x].alive)); }],
  'try-vote-third': ['play', () => { const p = danger(); p.g.fails = 2; p.name(pick(p.g, 4, 6, 1)); return coached(p, p.g.chair === 1 ? 2 : 1); }],
  'try-name-talk': ['play', () => { const p = later(); return coached(p, p.g.chair, { talk: [{ s: 1, text: '我抽到一道良策和两道奸计，给了他良策！' }, { s: 2, text: '给我的两道都是奸计。' }] }); }],

  'over-good': ['good', () => { const p = danger(); if (p.g.chair === 5) { p.name(pick(p.g, 4, 6, 1)).vote([1, 2, 3, 4]).quiet(); } p.g.deck.unshift('bad', 'good', 'bad'); p.round(pick(p.g, 4, 6, 1), 2, 1).quiet(); p.put(p.g.chair, 'ok', 5).quiet(); return app(p, 1, { host: true, over: two(['再来一局', '回等候室']) }); }],
  'over-bad': ['bad', () => { const p = danger(); if (p.g.chair === 5) p.name(pick(p.g, 4, 6, 1)).vote([1, 2, 3, 4]).quiet(); p.g.last = { chair: 0, aide: 0 }; p.name(5).vote([4]).quiet(); return app(p, 1, { host: true, over: two(['再来一局', '回等候室']) }); }],
  'over-eight': ['bad', () => { const p = rename(later(8, {}, 3), { 2: '诸葛孔明', 7: '欧阳小美' }); if (p.g.chair === 5) p.name(pick(p.g, 4, 6, 1)).vote([1, 2, 3, 4, 7, 8]).quiet(); p.g.last = { chair: 0, aide: 0 }; p.name(5).vote([4]).quiet(); return app(p, 2, { over: two(['再来一局', '回等候室']) }); }],
  'over-watch': ['bad', () => { const p = danger(); if (p.g.chair === 5) p.name(pick(p.g, 4, 6, 1)).vote([1, 2, 3, 4]).quiet(); p.g.last = { chair: 0, aide: 0 }; p.name(5).vote([4]).quiet(); return app(p, 0, { over: html`<p class="hint">等 阿明开下一局。</p><button class="btn">下一局我也玩</button>` }); }],
  'over-ten': ['bad', () => { const p = later(10, {}, 3); if (p.g.chair === 5) p.name(pick(p.g, 4, 6, 1)).vote([1, 2, 3, 4, 7, 8]).quiet(); p.g.last = { chair: 0, aide: 0 }; p.name(5).vote([4]).quiet(); return app(p, 2, { over: html`<p class="hint">等 阿明开下一局。</p>` }); }],
};

frames();
const s = new URLSearchParams(location.search).get('s');
const root = document.getElementById('app');
if (!STATES[s]) root.innerHTML = Object.keys(STATES).map(k => `<p><a href="?s=${k}">${k}</a></p>`).join('');
else {
  const [scene, make, then] = STATES[s];
  document.documentElement.dataset.scene = scene;
  render(make(), root);
  await new Promise(f => setTimeout(f, 30));
  if (then) await then(root);
  await new Promise(f => setTimeout(f, 200));
  document.documentElement.dataset.ready = '1';
}
window.NAMES_OF_STATES = Object.keys(STATES);
