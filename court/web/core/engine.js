// 谁是奸相的规则引擎：纯逻辑，不碰网络和界面。电脑、安卓 App、浏览器都用这一份。
//
// 用法：
//   const g = newGame({ names, rules, seed, now })
//   answer(g, seat, { id, k, btn, pick }, now)   某个座位对当前问题的回答
//   tick(g, now)      时间到了就往下走；有变化返回 true
//   skip(g, now) / pause(g, now) / resume(g, now)   房主控制
//   view(g, seat)     这个座位可以看到的全部内容（seat = 0 是旁观者）
//
// g 是一个普通 JSON 对象，可以直接存盘再读回来继续。
// 流程写成一条队列 g.q，每一格是下面三种之一，g.cur 是正在进行的那一格：
//   { t:'say',  lines, gap }          主持人说话，说完才往下
//   { t:'ask',  items:{座位:[问题]} }  等这些座位回答，或者等到时间
//   { t:'call', fn, a }               执行 FN 里的一个函数
//
// 一轮：掌印的人提名宰相 → 全体投票 → 通过了，掌印的人抽三道奏折、压下一道 → 宰相从剩下两道里颁布一道
//       → 是奸计，掌印的人可能得到一个本事 → 下一个人掌印

import { ROLES, MIN, MAX, PILE, NEED, DANGER, REFUSE, TRIES, HAND, TITLES, CAMP_NAME, rolesFor, xiangKnows, powers } from './cards.js';
import { lineMs } from './lines.js';

export const RULES = {
  nameSec: 0, // 讨论加提名的秒数，0 = 不限时
  voteSec: 0, // 投票秒数，0 = 不限时
  pickSec: 0, // 选奏折、用本事的秒数，0 = 不限时
  record: true, // 随时可以翻看前面几轮的记录
  ghost: true, // 被流放的人可以看所有身份
  solo: false, // 一部手机轮流用
};

export class GameError extends Error {}
const fail = msg => { throw new GameError(msg); };

// ---------- 随机数（sfc32，状态存在 g.rng 里，方便重放和测试） ----------
function rnd(g) {
  let [a, b, c, d] = g.rng;
  const t = (((a + b) | 0) + d) | 0;
  d = (d + 1) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  c = (c + t) | 0;
  g.rng = [a, b, c, d];
  return (t >>> 0) / 4294967296;
}
const int = (g, n) => Math.floor(rnd(g) * n);
const pickOne = (g, arr) => arr[int(g, arr.length)];
function shuffle(g, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = int(g, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
export function makeSeed() {
  const u = new Uint32Array(4);
  if (globalThis.crypto && crypto.getRandomValues) crypto.getRandomValues(u);
  else for (let i = 0; i < 4; i++) u[i] = Math.random() * 4294967296;
  return [...u];
}

// ---------- 小工具 ----------
const all = g => g.order;
const alive = g => g.order.filter(s => g.p[s].alive);
const others = (g, s) => alive(g).filter(x => x !== s);
const campOf = (g, s) => ROLES[g.p[s].role].camp;
const xiang = g => g.order.find(s => g.p[s].role === 'xiang');
const now_ = g => g.past[g.past.length - 1]; // 这一轮的记录
// 按座位顺序，s 后面第一个还在场的人
function after(g, s) {
  for (let d = 1; d <= g.n; d++) {
    const x = ((s - 1 + d) % g.n) + 1;
    if (g.p[x].alive) return x;
  }
  return s;
}
// 谁现在不能被提名：上一任宰相；还有六个人以上的时候，上一任掌印的人也不行
export function barred(g) {
  const list = [g.last.aide, alive(g).length > 5 ? g.last.chair : 0];
  return [...new Set(list)].filter(s => s && g.p[s].alive);
}
const nominees = g => others(g, g.chair).filter(s => !barred(g).includes(s));

// ---------- 开局 ----------
export function newGame({ names, rules = {}, seed, now = 0 }) {
  const n = names.length;
  if (!(n >= MIN && n <= MAX)) fail(`人数要在 ${MIN} 到 ${MAX} 之间`);
  const g = {
    v: 1, n, order: names.map((_, i) => i + 1), rng: (seed || makeSeed()).map(x => x | 0), rules: { ...RULES, ...rules },
    p: {}, deck: [], drop: [], titles: {}, laid: { good: [], bad: [] }, fails: 0,
    line: 0, guest: 0, chair: 0, aide: 0, last: { chair: 0, aide: 0 }, ballot: null, past: [], fresh: null,
    round: 0, stage: 'deal', step: null, q: [], cur: null, no: 0, say: { id: 0, lines: [], at: now },
    over: null, paused: 0, began: now,
  };
  for (let i = 0; i < 12; i++) rnd(g);
  const roles = shuffle(g, rolesFor(n));
  all(g).forEach((s, i) => { g.p[s] = { seat: s, name: names[i], role: roles[i], alive: true }; });
  g.deck = shuffle(g, [...Array(PILE.good).fill('good'), ...Array(PILE.bad).fill('bad')]);
  for (const k of ['good', 'bad']) g.titles[k] = shuffle(g, TITLES[k].map((_, i) => i));
  g.q.push({ t: 'ask', id: 'deal', stage: 'deal', say: ['deal'], items: each(all(g), () => ({ k: 'card' })) }, call('first'));
  run(g, now);
  return g;
}
const each = (seats, f) => Object.fromEntries(seats.map(s => [s, [f(s)]]));

// ---------- 队列 ----------
const front = (g, ...beats) => g.q.unshift(...beats.filter(Boolean));
const say = (lines, gap = 500, stage) => ({ t: 'say', lines: lines.filter(Boolean), gap, stage });
const call = (fn, a) => ({ t: 'call', fn, a });
// 只问一个人
const askOne = (g, seat, k, lines, it = {}) => ({ t: 'ask', id: k, seat, stage: k, say: lines.filter(Boolean), sec: k === 'name' ? g.rules.nameSec : g.rules.pickSec, items: { [seat]: [{ k, ...it }] } });
const sayMs = lines => lines.reduce((t, l) => t + lineMs(l) + 120, 0);

function begin(g, b, now) {
  if (b.stage) g.stage = b.stage;
  if (b.t === 'say') {
    g.say = { id: g.say.id + 1, lines: b.lines, at: now };
    b.until = now + sayMs(b.lines) + (b.gap || 0);
    g.step = null;
  } else {
    b.no = ++g.no;
    if (b.say && b.say.length) g.say = { id: g.say.id + 1, lines: b.say, at: now };
    b.until = b.sec ? now + (b.say ? sayMs(b.say) : 0) + b.sec * 1000 : 0;
    g.step = { id: b.id, seat: b.seat || 0, until: b.until, sec: b.sec || 0 };
  }
  g.cur = b;
}

const openSeats = b => Object.keys(b.items).filter(s => b.items[s].length);
// 时间到了，或者房主点了跳过
const due = (b, now) => !!b.skipped || (b.t === 'say' || b.until ? now >= b.until : false);

function run(g, now) {
  for (let guard = 0; guard < 2000; guard++) {
    if (g.paused) return;
    const b = g.cur;
    if (b && b.t === 'say') {
      if (!due(b, now)) return;
      g.cur = null;
    } else if (b) {
      const open = openSeats(b);
      if ((open.length || b.hold) && !due(b, now)) return;
      for (const s of open) { const it = b.items[s].shift(); if (ITEM[it.k].late) ITEM[it.k].late(g, +s, it); }
      g.cur = null;
    }
    if (g.over && !g.q.length) { g.step = null; return; }
    const next = g.q.shift();
    if (!next) fail('流程断了');
    if (next.t === 'call') FN[next.fn](g, next.a);
    else begin(g, next, now);
  }
  fail('流程卡住了');
}

export function tick(g, now) {
  if (g.paused || (g.over && !g.cur)) return false;
  const b = g.cur;
  const { id } = g.say;
  if (b && !due(b, now) && (b.t === 'say' || b.hold || openSeats(b).length)) return false;
  run(g, now);
  return g.cur !== b || g.say.id !== id;
}

// 现在走到哪了。跳过的时候带上它，慢了一拍就不会跳错
export const spot = g => `${g.no}.${g.say.id}`;
export function skip(g, now) {
  const b = g.cur;
  if (!b || g.over || g.paused) return;
  b.skipped = true;
  run(g, now);
}
export function pause(g, now) {
  if (g.paused || g.over) return;
  g.paused = now || 1;
}
export function resume(g, now) {
  if (!g.paused) return;
  const b = g.cur;
  const cut = g.paused - g.say.at; // 暂停的时候这句话说了多久
  let d = now - g.paused;
  g.paused = 0;
  // 话没说完就被打断：从头再说一遍，时间也往后延
  const voice = sayMs(g.say.lines);
  if (b && (b.t === 'say' || (b.say && b.say.length && cut < voice))) {
    d += Math.min(cut, voice);
    g.say.at = now;
  } else g.say.at += d;
  if (b && b.until) b.until += d;
  if (g.step && g.step.until) g.step.until += d;
  run(g, now);
}

// ---------- 回答问题 ----------
export function answer(g, seat, a, now) {
  if (g.paused) fail('游戏暂停中');
  const b = g.cur;
  if (!b || b.t !== 'ask' || b.no !== a.id) fail('这一步已经过去了');
  const list = b.items[seat];
  // 票还没亮出来以前，投好的人可以改主意
  if (b.id === 'vote' && a.k === 'vote' && list && !list.length && ['yes', 'no'].includes(a.btn)) { g.ballot[seat] = a.btn === 'yes' ? 1 : 0; return; }
  if (!list || !list.length) fail('现在不用你操作');
  const it = list[0];
  if (a.k && a.k !== it.k) fail('问题刚刚换了，请再看一眼');
  const def = ITEM[it.k];
  const ask = def.ask(g, +seat, it);
  const pick = Array.isArray(a.pick) ? a.pick.map(Number) : [];
  if (new Set(pick).size !== pick.length || pick.some(x => !(ask.from || []).includes(x))) fail(ask.cards ? '没有这道奏折' : '不能选这个人');
  const btn = ask.btns.find(x => x.id === a.btn);
  if (!btn) fail('没有这个选项');
  if ((btn.n || 0) !== pick.length) fail(btn.n ? (ask.cards ? '请先选一道' : '请先选一个人') : '这个选项不用选');
  list.shift();
  def.act(g, +seat, it, a.btn, pick[0] || 0);
  run(g, now);
}

const OK = [{ id: 'ok', text: '知道了', tone: 'go' }];
const pick1 = (title, hint, from, ok) => ({ title, hint, from, btns: [{ id: 'ok', text: ok, n: 1, tone: 'go' }] });

// 每种问题：ask 给界面看的内容，act 处理回答，late 时间到了（或者房主跳过）怎么办
const ITEM = {
  card: {
    ask: () => ({ title: '看清自己的身份', hint: '按住大门查看，别让旁边的人看到。', hold: true, btns: [{ id: 'ok', text: '我记住了', tone: 'go' }] }),
    act: () => {},
  },
  name: {
    ask: g => ({ ...pick1('提名一位宰相', g.round === 1 ? '掌印的人和宰相一起定这一轮的奏折。先听大家说。' : toTell(g) ? '先听上一轮的两个人说说看到了什么，再决定。' : '可以先听大家说，再决定。', nominees(g), '提名他'), off: Object.fromEntries(barred(g).filter(s => s !== g.chair).map(s => [s, '上一任'])) }),
    act: (g, s, it, btn, x) => nominate(g, x),
    late: g => nominate(g, pickOne(g, nominees(g))),
  },
  vote: {
    ask: (g, s) => ({
      title: g.aide === s ? '让你做宰相吗？' : `让 ${g.aide} 号做宰相吗？`, hint: '超过一半赞成才算通过。',
      btns: [{ id: 'yes', text: '赞成', tone: 'yes' }, { id: 'no', text: '反对', tone: 'no' }],
    }),
    act: (g, s, it, btn) => { g.ballot[s] = btn === 'yes' ? 1 : 0; },
    late: (g, s) => { g.ballot[s] = 0; now_(g).absent = [...(now_(g).absent || []), s]; },
  },
  // 掌印的人：三道里压下一道
  draw: {
    ask: g => ({ ...pick1('选一道压下', `另外两道交给 ${g.aide} 号。`, now_(g).secret.cards.map((_, i) => i + 1), '压下这道'), cards: now_(g).secret.cards }),
    act: (g, s, it, btn, x) => hold(g, x - 1),
    late: g => hold(g, int(g, HAND)),
  },
  // 宰相：两道里颁布一道，第五道奸计以后可以请求都压下
  issue: {
    ask: (g, s, it) => {
      const ask = pick1('选一道颁布', it.again ? `${g.chair} 号不同意都压下。` : '另一道会压下，别人看不到。', [1, 2], '颁布这道');
      if (!it.again && g.laid.bad.length >= REFUSE) ask.btns.push({ id: 'veto', text: '请求都压下', tone: 'mute' });
      return { ...ask, cards: now_(g).secret.hand };
    },
    act: (g, s, it, btn, x) => (btn === 'veto' ? front(g, askOne(g, g.chair, 'veto', ['veto'])) : issue(g, x - 1)),
    late: g => issue(g, int(g, 2)),
  },
  veto: {
    ask: g => ({
      title: `${g.aide} 号想把两道都压下`, hint: g.fails >= TRIES - 1 ? '已经两次没通过。同意的话，就直接颁布最上面的一道。' : '同意的话，这一轮什么也不颁布，算一次没通过。',
      btns: [{ id: 'yes', text: '同意', tone: 'go' }, { id: 'no', text: '不同意', tone: 'mute' }],
    }),
    act: (g, s, it, btn) => vetoed(g, btn === 'yes'),
    late: g => vetoed(g, false),
  },
  peek: {
    ask: g => ({ title: '接下来的三道奏折', hint: '左边是最上面的一道。说不说真话，由你决定。', cards: now_(g).secret.peek, btns: OK }),
    act: () => {},
  },
  check: {
    ask: (g, s) => ({ ...pick1('查一个人的底细', '只有你能看到结果。', checkable(g, s), '查他'), off: Object.fromEntries(others(g, s).filter(x => g.p[x].checked).map(x => [x, '查过了'])) }),
    act: (g, s, it, btn, x) => look(g, s, x),
    late: (g, s) => look(g, s, pickOne(g, checkable(g, s))),
  },
  told: {
    ask: (g, s, it) => ({ title: `${it.s} 号是${CAMP_NAME[it.camp]}${it.camp === 'bad' ? '的人' : ''}`, hint: '说不说真话，由你决定。', show: { s: it.s, camp: it.camp }, btns: OK }),
    act: () => {},
  },
  pass: {
    ask: (g, s) => pick1('下一轮让谁掌印？', '上一任也可以。那一轮以后，再按座位顺序继续。', others(g, s), '交给他'),
    act: (g, s, it, btn, x) => { g.guest = x; now_(g).power.s = x; },
  },
  exile: {
    ask: (g, s) => pick1('选一个人流放', '他会离开游戏。他要是奸相，忠臣马上就赢。', others(g, s), '流放他'),
    act: (g, s, it, btn, x) => banish(g, x),
    late: (g, s) => banish(g, pickOne(g, others(g, s))),
  },
};
const checkable = (g, s) => others(g, s).filter(x => !g.p[x].checked);
// 上一轮的两个人看过奏折，而且都还能说话：该他们先说说看到了什么
const toTell = g => { const e = g.past[g.past.length - 2]; return !!e && !!e.kind && !e.chaos && g.p[e.chair].alive && g.p[e.aide].alive; };

// ---------- 一轮里发生的事 ----------
function nominate(g, x) {
  g.aide = x;
  now_(g).aide = x;
  front(g, call('poll'));
}
// 掌印的人压下第 i 道
function hold(g, i) {
  const { secret } = now_(g);
  secret.held = i;
  g.drop.push(secret.cards[i]);
  secret.hand = secret.cards.filter((_, j) => j !== i);
  front(g, askOne(g, g.aide, 'issue', ['issue']));
}
// 宰相颁布第 i 道
function issue(g, i) {
  const { secret } = now_(g);
  secret.chose = i;
  g.drop.push(secret.hand[1 - i]);
  // 一部手机：先放回桌子中间，再一起看结果
  front(g, g.rules.solo && { t: 'ask', id: 'ready', stage: 'ready', say: ['ready'], hold: true, items: {} }, call('lay', { kind: secret.hand[i] }));
}
function vetoed(g, ok) {
  const e = now_(g);
  e.veto = ok ? 'yes' : 'no';
  if (!ok) { front(g, askOne(g, g.aide, 'issue', ['vetono'], { again: 1 })); return; }
  g.drop.push(...e.secret.hand);
  refill(g);
  g.fails++;
  front(g, ...(g.fails >= TRIES ? [say(['vetoyes', 'chaos'], 600, 'tally'), call('chaos')] : [say(['vetoyes'], 1500, 'tally'), call('turn')]));
}
function look(g, s, x) {
  const e = now_(g);
  g.p[x].checked = true;
  e.power.s = x;
  e.secret.camp = campOf(g, x);
  front(g, askOne(g, s, 'told', [`checked:${x}`], { s: x, camp: e.secret.camp }));
}
function banish(g, x) {
  now_(g).power.s = x;
  g.p[x].alive = false;
  g.p[x].out = g.round;
  if (g.p[x].role === 'xiang') finish(g, 'good', 'exile', say([`exiled:${x}`, 'wasxiang'], 1500, 'exiled'));
  else front(g, say([`exiled:${x}`, 'notxiang'], 1500, 'exiled'));
}
// 剩下不到三道，就和压下的一起重新洗
function refill(g) {
  if (g.deck.length >= HAND) return;
  g.deck = shuffle(g, [...g.deck, ...g.drop]);
  g.drop = [];
  now_(g).mixed = true;
  if (g.fresh && g.fresh.r === g.round) g.fresh.mixed = true; // 颁布的大画面上告诉大家
}
function finish(g, win, why, ...beats) {
  g.over = { win, why, seats: all(g).filter(s => campOf(g, s) === win) };
  g.q = [...beats, say([`win_${win}`], 0, 'over')];
}

// ---------- 流程函数 ----------
const FN = {
  first(g) {
    g.line = pickOne(g, all(g)) - 1 || g.n; // 轮到的是它后面的那个人
    front(g, say(['begin'], 400), call('turn'));
  },
  // 下一个人掌印。传印指定的人插进来一轮，之后接着原来的顺序
  turn(g) {
    const guest = g.guest;
    g.guest = 0;
    if (!guest) g.line = after(g, g.line);
    g.chair = guest || g.line;
    g.aide = 0;
    g.round++;
    g.past.push({ r: g.round, chair: g.chair, aide: 0, ...(guest && { guest: true }) });
    front(g, askOne(g, g.chair, 'name', [`chair:${g.chair}`, g.round === 1 && 'talk']));
  },
  poll(g) {
    g.ballot = {};
    front(g, { t: 'ask', id: 'vote', stage: 'vote', say: [`named:${g.aide}`, g.rules.solo ? 'hands' : 'vote'], sec: g.rules.voteSec, items: each(alive(g), () => ({ k: 'vote' })) }, call('tally'));
  },
  tally(g) {
    const e = now_(g);
    const { aide } = g;
    e.votes = g.ballot;
    g.ballot = null;
    const yes = Object.values(e.votes).filter(Boolean).length;
    e.pass = yes * 2 > Object.keys(e.votes).length;
    if (!e.pass) {
      g.fails++;
      front(g, ...(g.fails >= TRIES ? [say(['chaos'], 600, 'tally'), call('chaos')] : [say([`no${g.fails}`], 1800, 'tally'), call('turn')]));
      return;
    }
    g.last = { chair: g.chair, aide };
    const danger = g.laid.bad.length >= DANGER;
    if (danger && aide === xiang(g)) { finish(g, 'bad', 'elected', say(['yes', `isxiang:${aide}`], 1500, 'tally')); return; }
    if (danger) { g.p[aide].cleared = true; e.clear = true; }
    front(g, say(['yes', danger && `clear:${aide}`], danger ? 1000 : 1500, 'tally'), call('draw'));
  },
  draw(g) {
    now_(g).secret = { cards: g.deck.splice(0, HAND) };
    front(g, askOne(g, g.chair, 'draw', ['draw']));
  },
  // 连续三次没通过：最上面的一道直接颁布，不给本事，上一任的限制也取消
  chaos(g) {
    g.last = { chair: 0, aide: 0 };
    FN.lay(g, { kind: g.deck.shift(), chaos: true });
  },
  lay(g, { kind, chaos }) {
    const e = now_(g);
    const title = g.titles[kind].shift();
    const at = g.laid[kind].push(title);
    Object.assign(e, { kind, title, ...(chaos && { chaos: true }) });
    g.fresh = { r: g.round, kind, title, at, chaos: !!chaos };
    g.fails = 0;
    const lines = [`${kind}:${at}`];
    if (at >= NEED[kind]) { finish(g, kind, 'laid', say(lines, 1800, 'laid')); return; }
    refill(g);
    if (kind === 'bad' && at === DANGER) lines.push('danger');
    if (kind === 'bad' && at === REFUSE) lines.push('refuse');
    const power = kind === 'bad' && !chaos ? powers(g.n)[at - 1] : '';
    front(g, say(lines, 1500, 'laid'), power && call('power', power), call('turn'));
  },
  power(g, k) {
    const e = now_(g);
    e.power = { k };
    if (k === 'peek') e.secret.peek = g.deck.slice(0, HAND);
    front(g, askOne(g, g.chair, k, [k]));
  },
};

// ---------- 看到什么 ----------
// 自己亲眼看到过的：抽到的奏折、先看到的奏折、查过的底细
function facts(g, s) {
  const f = [];
  for (const e of g.past) {
    const x = e.secret;
    if (!x) continue;
    if (e.chair === s) f.push({ k: 'drew', r: e.r, aide: e.aide, cards: x.cards, held: x.held });
    if (e.aide === s && x.hand) f.push({ k: 'got', r: e.r, chair: e.chair, cards: x.hand, chose: x.chose, veto: e.veto });
    if (e.chair === s && x.peek) f.push({ k: 'peek', r: e.r, cards: x.peek });
    if (e.chair === s && x.camp) f.push({ k: 'check', r: e.r, s: e.power.s, camp: x.camp });
  }
  return f;
}
// 知道谁是同伴
function mates(g, s) {
  const { role } = g.p[s];
  if (role === 'zhong' || (role === 'xiang' && !xiangKnows(g.n))) return [];
  return all(g).filter(x => x !== s && campOf(g, x) === 'bad').map(x => ({ s: x, role: g.p[x].role }));
}

const SHOW_VOTES = ['tally', 'draw', 'issue', 'veto', 'ready', 'laid', 'peek', 'check', 'told', 'pass', 'exile', 'exiled'];
export function view(g, seat) {
  const me = g.p[seat];
  const b = g.cur;
  const e = now_(g);
  const end = !!g.over && g.stage === 'over';
  const open = ({ secret, ...x }) => (end ? { ...x, secret } : x); // 结束以后才公开谁抽到了什么
  const v = {
    n: g.n, round: g.round, stage: g.stage, step: g.step, say: g.say, paused: !!g.paused, rules: g.rules,
    no: b && b.t === 'ask' ? b.no : 0, at: spot(g), began: g.began,
    chair: g.chair, aide: g.aide, barred: g.stage === 'name' ? barred(g).filter(s => s !== g.chair) : [],
    laid: g.laid, powers: powers(g.n), fails: g.fails, deck: g.deck.length, drop: g.drop.length, fresh: g.fresh,
    tally: e && e.votes && SHOW_VOTES.includes(g.stage) ? { votes: e.votes, pass: e.pass, absent: e.absent || [] } : null,
    past: g.rules.record || end ? g.past.map(open) : [],
    tell: g.stage === 'name' && toTell(g),
    seats: all(g).map(s => {
      const p = g.p[s];
      const x = { s, name: p.name, alive: p.alive };
      if (p.cleared) x.cleared = true;
      if (p.checked) x.checked = true;
      if (p.out) x.out = p.out;
      if (end) x.role = p.role;
      return x;
    }),
    over: end ? g.over : null,
  };
  if (b && b.t === 'ask' && ['vote', 'deal'].includes(b.id)) v.done = Object.keys(b.items).filter(s => !b.items[s].length).map(Number);
  if (me) {
    v.me = { s: seat, role: me.role, camp: campOf(g, seat), alive: me.alive, mates: mates(g, seat), lone: me.role === 'xiang' && !xiangKnows(g.n), facts: facts(g, seat) };
    const list = b && b.t === 'ask' && !g.over ? b.items[seat] : null;
    if (b && b.id === 'vote' && seat in g.ballot) v.mine = g.ballot[seat]; // 我投了什么，别人看不到
    if (list && list.length) v.ask = { id: b.no, k: list[0].k, ...ITEM[list[0].k].ask(g, seat, list[0]) };
    if (!me.alive && g.rules.ghost && !end) v.ghost = all(g).map(s => ({ s, role: g.p[s].role }));
  }
  return v;
}

// 当前这一步要回答的座位（一部手机模式、练习用的电脑玩家用）
export function waiting(g) {
  const b = g.cur;
  return b && b.t === 'ask' ? openSeats(b).map(Number) : [];
}
