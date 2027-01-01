// 狼人杀规则引擎：纯逻辑，不碰网络和界面。电脑、安卓 App、浏览器都用这一份。
//
// 用法：
//   const g = newGame({ names, roles, rules, seed, now })
//   answer(g, seat, { id, btn, pick }, now)   某个座位对当前问题的回答
//   dayAct(g, seat, 'boom' | 'duel', target, now)   白天的主动技能
//   tick(g, now)      时间到了就往下走；有变化返回 true
//   skip(g, now) / pause(g, now) / resume(g, now)   房主控制
//   view(g, seat)     这个座位可以看到的全部内容（seat = 0 是旁观者）
//
// g 是一个普通 JSON 对象，可以直接存盘再读回来继续。
// 流程写成一条队列 g.q，每一格是下面三种之一，g.cur 是正在进行的那一格：
//   { t:'say',  lines, gap }          法官说话，说完才往下
//   { t:'ask',  items:{座位:[问题]} }  等这些座位回答，或者等到时间
//   { t:'call', fn, a }               执行 FN 里的一个函数

import { ROLES, NIGHT_ORDER } from './roles.js';
import { lineMs } from './lines.js';

export const RULES = {
  win: 'city', // city 屠城：好人全部出局狼人才赢；edge 屠边：神或民有一边全部出局狼人就赢
  parity: true, // 狼人数追平，而且对方没有能翻盘的技能，直接算狼人赢
  open: false, // 出局时翻开身份
  witchSelf: 'first', // 女巫自救：first 只有第一夜；never 不能；always 随时
  n1kill: true, // 第一夜狼人能不能袭击
  hiddenSees: true, // 隐狼知不知道谁是狼人（狼人始终不知道谁是隐狼）
  talk: 'turns', // turns 轮流发言；free 自由讨论
  talkSec: 90, // 每人发言秒数，0 = 不限时
  freeSec: 240, // 自由讨论秒数，0 = 不限时
  wordsSec: 60, // 遗言秒数
  nightSec: 45, // 夜里每一步的秒数，0 = 不限时
  voteSec: 40, // 投票秒数，0 = 不限时
  pace: 'voice', // voice 闭眼听法官叫；fast 大家同时在手机上操作
  ghost: true, // 出局的人从下一夜起可以看所有身份
  solo: false, // 一部手机轮流用：传手机的步骤不限时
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
const isWolf = p => p.camp === 'wolf';
const kindOf = p => ROLES[p.role].kind;
const onBoard = (g, role) => g.deck.includes(role);
const holder = (g, role) => alive(g).find(s => g.p[s].role === role) || 0;
const seen = p => (p.role === 'halfblood' ? 'good' : p.role === 'hidden' ? 'good' : isWolf(p) ? 'wolf' : 'good');
// 夜里被魔术师交换过号码后，技能真正落到谁身上
const swapped = (g, s) => {
  const w = g.night.swap;
  return !w || !s ? s : s === w[0] ? w[1] : s === w[1] ? w[0] : s;
};
const eff = (g, key) => swapped(g, g.night[key]);
// 当晚能不能用技能：被梦魇恐惧、或者长老死后神职失去技能
const feared = (g, s) => !!g.night && !!g.night.fear && eff(g, 'fear') === s;
const cursed = (g, s) => g.mem.curse && ROLES[g.p[s].role].kind === 'god';
// 还在场的、一起睁眼一起选人的狼人。隐狼和石像鬼独来独往，不算在里面
const pack = g => alive(g).filter(s => isWolf(g.p[s]) && g.p[s].pack);
// 今晚拿刀的狼：一起行动的狼人。他们都出局了，就轮到石像鬼，最后才是隐狼，在自己的回合里袭击
function knifers(g) {
  const w = pack(g);
  return w.length ? w : [holder(g, 'gargoyle') || holder(g, 'hidden')].filter(Boolean);
}
// 轮到独来独往的狼袭击时，说清楚为什么。隐狼和石像鬼都在的板子，石像鬼不知道隐狼还在不在，话不能说满
const gone = g => (!all(g).some(s => g.p[s].pack) ? '没有狼人和你一起行动' : `${onBoard(g, 'hidden') && onBoard(g, 'gargoyle') ? '一起行动的狼人' : '其他狼人'}都出局了`);
// 第一夜能不能袭击，看规则
const canKill = g => g.round > 1 || g.rules.n1kill;
const nos = a => `${a.join('、')} 号`; // 3、5 号
const crossLovers = g => !!g.lovers && isWolf(g.p[g.lovers[0]]) !== isWolf(g.p[g.lovers[1]]);
// 一狼一好人的情侣和丘比特是第三方；两个情侣都出局以后，丘比特回到好人阵营
const thirdSet = g => (crossLovers(g) ? [...g.lovers, ...all(g).filter(s => g.p[s].role === 'cupid' && g.lovers.some(x => g.p[x].alive))] : []);
function note(g, k, d = {}) { g.log.push({ r: g.round, k, ...d }); }
function neighbours(g, s) {
  const ring = g.order;
  const i = ring.indexOf(s);
  const find = step => {
    for (let d = 1; d < ring.length; d++) {
      const x = ring[(i + step * d + ring.length * d) % ring.length];
      if (x !== s && g.p[x].alive) return x;
    }
    return 0;
  };
  return [...new Set([find(-1), find(1)])].filter(Boolean);
}

// ---------- 开局 ----------
export function checkDeck(roles, n) {
  if (!Array.isArray(roles) || n < 5 || n > 10) return '人数要在 5 到 10 之间';
  if (roles.some(r => !ROLES[r])) return '有不认识的身份';
  const need = n + (roles.includes('thief') ? 2 : 0);
  if (roles.length !== need) return `需要 ${need} 张身份牌，现在是 ${roles.length} 张`;
  const count = {};
  for (const r of roles) count[r] = (count[r] || 0) + 1;
  for (const r in count) if (count[r] > ROLES[r].max) return `${ROLES[r].name}最多 ${ROLES[r].max} 张`;
  const wolves = roles.filter(r => ROLES[r].camp === 'wolf').length;
  if (!wolves) return '至少要有一张狼人阵营的牌';
  if (wolves * 2 >= n) return `${n} 个人最多 ${Math.ceil(n / 2) - 1} 张狼人阵营的牌`;
  if (roles.filter(r => ROLES[r].camp === 'good').length < 2) return '好人太少了';
  return '';
}

const freshPlayer = (seat, name, role) => ({
  seat, name, role, first: role, camp: ROLES[role].camp, alive: true,
  pack: ROLES[role].camp === 'wolf' && !ROLES[role].lone,
});

export function newGame({ names, roles, rules = {}, seed, now = 0 }) {
  const n = names.length;
  const bad = checkDeck(roles, n);
  if (bad) fail(bad);
  const g = {
    v: 1, n, order: names.map((_, i) => i + 1), rng: (seed || makeSeed()).map(x => x | 0),
    rules: { ...RULES, ...rules }, deck: [...roles], p: {}, extra: null, lovers: null, host: 0, idol: 0,
    round: 0, stage: 'deal', step: null, q: [], cur: null, no: 0, say: { id: 0, lines: [] },
    mem: {
      antidote: true, poison: true, guard: 0, dream: 0, fear: 0, crow: 0, hush: 0, charm: 0, swaps: [],
      elderHit: false, curse: false, reflected: false, infected: false, foxLost: false, dueled: false,
      looked: [], exiled: 0, checks: {},
    },
    night: null, today: { hush: 0, hex: 0 }, votes: null, mourn: null, log: [], over: null, paused: 0, began: now,
  };
  for (let i = 0; i < 12; i++) rnd(g);
  const cards = roles.filter(r => r !== 'thief');
  if (cards.length !== roles.length) {
    // 盗贼的两张底牌里最多一张狼人阵营的牌
    do shuffle(g, cards); while (cards.slice(0, 2).filter(r => ROLES[r].camp === 'wolf').length > 1);
    g.extra = cards.splice(0, 2);
    cards.push('thief');
  }
  shuffle(g, cards);
  all(g).forEach((s, i) => { g.p[s] = freshPlayer(s, names[i], cards[i]); });
  note(g, 'deal', { roles: Object.fromEntries(all(g).map(s => [s, g.p[s].role])), extra: g.extra });
  g.q.push({ t: 'ask', id: 'deal', stage: 'deal', say: ['deal'], items: each(all(g), () => ({ k: 'card' })) });
  if (onBoard(g, 'cupid')) g.q.push({ t: 'call', fn: 'link' });
  if (g.rules.solo) g.q.push({ t: 'ask', id: 'ready', stage: 'deal', hold: true, items: {} }); // 一部手机：先放回桌子中间再天黑
  g.q.push({ t: 'call', fn: 'nightfall' });
  run(g, now);
  return g;
}
const each = (seats, f) => Object.fromEntries(seats.map(s => [s, [f(s)]]));

function setRole(g, s, role) {
  Object.assign(g.p[s], { role, camp: ROLES[role].camp, pack: ROLES[role].camp === 'wolf' && !ROLES[role].lone });
}
function turnWolf(g, s) {
  Object.assign(g.p[s], { camp: 'wolf', pack: true });
}

// ---------- 队列 ----------
const front = (g, ...beats) => g.q.unshift(...beats.filter(Boolean));
const say = (lines, gap = 500, stage) => ({ t: 'say', lines: lines.filter(Boolean), gap, stage });
const call = (fn, a) => ({ t: 'call', fn, a });
const sayMs = lines => lines.reduce((t, l) => t + lineMs(l) + 120, 0);
function speakNow(g, lines, now) { g.say = { id: g.say.id + 1, lines, at: now }; }

function begin(g, b, now) {
  if (b.stage) g.stage = b.stage;
  if (b.t === 'say') {
    speakNow(g, b.lines, now);
    b.until = now + sayMs(b.lines) + (b.gap || 0);
    g.step = null;
  } else {
    b.no = ++g.no;
    if (b.say && b.say.length) speakNow(g, b.say, now);
    const voice = b.say ? sayMs(b.say) : 0;
    b.min = now + voice + (b.fake || 0);
    b.until = b.sec ? now + voice + b.sec * 1000 : 0;
    g.step = { id: b.id, seat: b.seat || 0, until: b.until, sec: b.sec || 0 };
  }
  g.cur = b;
}

// 还有谁没回答。spare 是“操作完了，随便点点等别人”，不用等
const openSeats = b => Object.keys(b.items).filter(s => b.items[s].length && b.items[s][0].k !== 'spare');

function run(g, now) {
  for (let guard = 0; guard < 2000; guard++) {
    if (g.paused) return;
    const b = g.cur;
    if (b && b.t === 'say') {
      if (now < b.until) return;
      g.cur = null;
    } else if (b) {
      const open = openSeats(b);
      const late = b.until && now >= b.until;
      if ((open.length || b.hold) && !late) return;
      if (open.length && expire(g, b, open, now)) return;
      if (now < b.min && !late) return;
      g.cur = null;
      if (b.then) FN[b.then](g, b.a, b);
    }
    if (g.over && !g.q.length) { g.step = null; return; }
    const next = g.q.shift();
    if (!next) fail('流程断了');
    if (next.t === 'call') FN[next.fn](g, next.a, now);
    else begin(g, next, now);
  }
  fail('流程卡住了');
}

// 前一个问题答得晚，后面还有一个问题：至少再给 15 秒
function extend(g, b, now) {
  if (b.until && b.until < now + 15000) { b.until = now + 15000; g.step.until = b.until; }
}
const AFTER_KNIFE = ['infect', 'charm']; // 狼人统一目标以后才问的
const asksAfter = l => !!l[0] && AFTER_KNIFE.includes(l[0].k);

// 时间到了还没回答：先让整组狼人有个结果，再逐个按“没有行动”处理。返回 true 表示又多给了一点时间
function expire(g, b, open, now) {
  if (open.some(s => b.items[s][0].k === 'knife')) {
    settleKnife(g, b, true);
    if (!b.skipped && Object.values(b.items).some(asksAfter)) { extend(g, b, now); return true; }
  }
  // 石像鬼还没查完，后面还要袭击：查人到此为止，先让他选袭击谁
  const late = b.skipped ? [] : open.filter(s => b.items[s].slice(1).some(it => it.k === 'knife'));
  if (late.length) {
    for (const s of late) while (b.items[s][0].k !== 'knife') b.items[s].shift();
    extend(g, b, now);
    return true;
  }
  for (const s of open) {
    let left = 20;
    while (b.items[s].length && left--) {
      const it = b.items[s].shift();
      const more = ITEM[it.k].late && ITEM[it.k].late(g, +s, it);
      if (more) b.items[s].unshift(more);
    }
    b.items[s] = [];
  }
  return false;
}

export function tick(g, now) {
  if (g.paused || (g.over && !g.cur)) return false;
  const b = g.cur;
  const id = g.say.id;
  const end = b && b.until;
  if (b) {
    if (b.t === 'say' && now < b.until) return false;
    if (b.t === 'ask') {
      const open = b.hold || openSeats(b).length;
      if (b.until && now >= b.until) { /* 时间到 */ } else if (open || now < b.min) return false;
    }
  }
  run(g, now);
  return g.cur !== b || g.say.id !== id || (!!b && b.until !== end);
}

// 现在走到哪了。跳过的时候带上它，慢了一拍就不会跳错
export const spot = g => `${g.no}.${g.say.id}`;
export function skip(g, now) {
  const b = g.cur;
  if (!b || g.over || g.paused) return;
  if (b.t === 'say') b.until = now;
  else { b.until = now; b.min = now; b.skipped = true; }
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
  // 夜里停过，大家多半睁过眼：先请所有人闭眼，过几秒再把这一步重新叫一遍
  if (b && g.stage === 'night' && !isFast(g)) {
    if (b.t !== 'say' || b.lines[0] !== 'night') g.q.unshift(b);
    g.q.unshift(say(['night'], 3000, 'night'));
    g.cur = null;
    run(g, now);
    return;
  }
  // 话没说完就被打断，或者正在夜里等人操作：法官从头再说一遍，时间也往后延
  const voice = sayMs(g.say.lines);
  if (b && (b.t === 'say' || (b.say && (cut < voice || g.stage === 'night')))) {
    d += Math.min(cut, voice);
    g.say.at = now;
  } else g.say.at += d;
  if (b) for (const k of ['until', 'min']) if (b[k]) b[k] += d;
  if (g.step && g.step.until) g.step.until += d;
  run(g, now);
}

// ---------- 回答问题 ----------
export function answer(g, seat, a, now) {
  if (g.paused) fail('游戏暂停中');
  const b = g.cur;
  if (!b || b.t !== 'ask' || b.no !== a.id) fail('这一步已经过去了');
  const list = b.items[seat];
  if (!list || !list.length) fail('现在不用你操作');
  const it = list[0];
  // 点下去的时候问题刚好换了（两只狼同时改主意、时间刚好到了）：慢的那一下不能算到新的问题上
  if (a.k && a.k !== it.k) {
    if (it.k === 'spare') return; // 大家同时看手机：已经没他的事了，不弹提示，免得只有狼人的手机上冒出一句话
    fail('问题刚刚换了，请再看一眼');
  }
  const def = ITEM[it.k];
  const ask = question(g, seat, it);
  const pick = Array.isArray(a.pick) ? a.pick.map(Number) : [];
  if (new Set(pick).size !== pick.length || pick.some(s => !(ask.from || []).includes(s))) fail('不能选这个人');
  if (a.btn === 'sel') {
    if (!def.live || pick.length > 1) fail('不能这样操作');
    it.sel = pick[0] || 0;
    return;
  }
  const btn = ask.btns.find(x => x.id === a.btn);
  if (!btn) fail('没有这个选项');
  if (btn.off) fail(btn.off);
  if ((btn.n || 0) !== pick.length) fail(btn.n ? `请先选 ${btn.n} 个人` : '这个选项不用选人');
  const more = def.act(g, seat, it, a.btn, pick, b, now);
  if (more !== it) {
    list.shift();
    if (more) list.unshift(...[].concat(more).map(x => (it.w ? { ...x, w: 1 } : x)));
  }
  // 同时看手机时，看结果不加时间：倒计时突然变长，全桌就知道刚点完的人会查人。结果在他的身份牌上也有。看完还要袭击的（只剩石像鬼一只狼）照样加
  const glance = more && more.k === 'told' && isFast(g) && !list.some(x => x.k === 'knife');
  const kill = more !== it && !!list[0] && list[0].k === 'knife'; // 石像鬼查完了，轮到他袭击
  if (kill || (more !== it ? more && !glance : it.k === 'knife' && Object.values(b.items).some(asksAfter))) extend(g, b, now);
  run(g, now);
}

const OK = [{ id: 'ok', text: '知道了', tone: 'go' }];
const pick1 = (title, from, ok, hint, skipText) => ({
  title, hint, from,
  btns: [{ id: 'ok', text: ok, n: 1, tone: 'go' }, ...(skipText ? [{ id: 'skip', text: skipText, tone: 'mute' }] : [])],
});
const isFast = g => g.rules.pace === 'fast' && g.stage === 'night';
// 被叫到的身份没人操作时，法官装作在等他：大多几秒，偶尔更久，这样等得久也说明不了什么
const linger = (g, least) => least + int(g, 6000) + (int(g, 3) ? 0 : int(g, 9000));
// 第一夜，大家都知道每个身份都在场、都能行动，就不用装。有盗贼（身份可能在底牌里）或者梦魇（可能被恐惧）的板子除外
const known = g => g.round === 1 && !onBoard(g, 'thief') && !onBoard(g, 'nightmare');
// 给一个人看的问题。大家同时看手机的时候，按钮补到一样多，都有一行小字
function question(g, s, it) {
  const ask = withTeam(g, s, it, ITEM[it.k].ask(g, s, it));
  if (isFast(g) && !ask.hint) ask.hint = (ask.from || []).length ? '点上面的号码选人。' : '看好了就点下面的按钮。';
  const lack = isFast(g) ? (it.w ? 3 : 2) - ask.btns.length : 0;
  return lack > 0 ? { ...ask, btns: [...ask.btns, ...['记住了', '下一步'].slice(0, lack).map((text, i) => ({ id: `more${i}`, text, tone: 'mute', ...(ask.btns.every(x => x.n) && { off: '这一步一定要选一个人' }) }))] } : ask;
}
// 狼人行动的时候写清楚同伴是谁，座位上也标出来。一部手机轮流用的时候，睁着眼的狼人都在看，就把他们都写上。
// 大家同时看手机的时候，同伴写在那行小字里，不多出一行，座位下面也不加字，免得旁边的人看出来
const WOLFISH = ['knife', 'meet', 'nightmare', 'infect', 'charm'];
function withTeam(g, s, it, ask) {
  if (!g.p[s].pack || !(WOLFISH.includes(it.k) || it.why === 'knife')) return ask;
  const team = pack(g);
  if (team.length < 2) return ask;
  const all = g.rules.solo && g.cur.id === 'wolves';
  const list = all ? team : team.filter(x => x !== s);
  if (isFast(g)) return it.k === 'nightmare' ? { ...ask, hint: `同伴是 ${nos(list)}。${list.length > 3 ? '不能连选同一人。' : '不能连续两晚选同一人。'}` } : ask;
  return { ...ask, marks: marked(list, all ? '狼人' : '狼同伴'), team: { text: all ? '睁眼的狼人' : '你的狼同伴', list } };
}
// 凑数的问题：按钮的数量和真的一样（女巫那一步是三个）
const filler = (g, s, it, title, hint) => ({
  title, hint, from: others(g, s),
  btns: [...(it.w ? [{ id: 'none', text: '都不像', tone: 'go' }] : []), { id: 'ok', text: '选他', n: it.two && others(g, s).length > 1 ? 2 : 1, tone: 'go' }, { id: 'skip', text: '不知道', tone: 'mute' }],
});
const chose = (g, key, s, extra) => { g.night[key] = s; note(g, key, { a: extra, s }); };

// 每种问题：ask 给界面看的内容，act 处理回答（返回后续问题），late 时间到了怎么办
const ITEM = {
  // ----- 发牌 -----
  card: {
    ask: (g, s, it) => ({ title: it.at ? '再看一眼自己的身份' : '看清自己的身份', hint: '按住牌查看，别让旁边的人看到。', hold: 'card', btns: [{ id: 'ok', text: '我记住了', tone: 'go' }] }),
    act: (g, s, it) => opening(g, s, it.at || 0),
    late: (g, s) => (ROLES[g.p[s].role].once && !g.p[s].chosen ? { k: g.p[s].role } : null),
  },
  // 有人开局要选人时，其他人也点一下，免得被看出来谁多操作了一步。小字也只占一行，按钮的字也一样
  decoy: {
    ask: (g, s, { n = 1 }) => ({ title: n === 2 ? '随便点两个人' : '随便点一个人', hint: '不影响游戏，只是让人看不出谁有技能。', from: all(g), btns: [{ id: 'ok', text: '就是他', n, tone: 'go' }] }),
    act: () => null,
  },
  // 盗贼选底牌的时候，其他人看到的是两张空牌，画面一模一样
  thief: {
    ask: g => twoCards(g.extra, g.extra.map(r => (thiefMust(g) && ROLES[r].camp !== 'wolf' ? MUST : ''))),
    act: (g, s, it, btn) => {
      const i = +btn.slice(1);
      return takeCard(g, s, i, it.at);
    },
    late: (g, s, it) => takeCard(g, s, thiefMust(g) ? g.extra.findIndex(r => ROLES[r].camp === 'wolf') : int(g, 2), it.at),
  },
  blank: {
    ask: () => twoCards(['', ''], []),
    act: (g, s, it) => opening(g, s, it.at + 1),
    late: (g, s, it) => opening(g, s, it.at + 1),
  },
  cupid: {
    ask: g => ({ title: '选两个人成为情侣', hint: '可以选自己。一人出局，另一人也会出局。', from: all(g), btns: [{ id: 'ok', text: '射出爱神之箭', n: 2, tone: 'go' }] }),
    act: (g, s, it, btn, pick) => link(g, s, pick),
    late: (g, s) => link(g, s, shuffle(g, [...all(g)]).slice(0, 2)),
  },
  wildchild: {
    ask: (g, s) => pick1('选一个人当榜样', others(g, s), '就是他', '他出局后，你会变成狼人。他不会知道。'),
    act: (g, s, it, btn, pick) => { g.idol = pick[0]; g.p[s].chosen = 1; note(g, 'idol', { a: s, s: pick[0] }); },
    late: (g, s) => { g.idol = pickOne(g, others(g, s)); g.p[s].chosen = 1; note(g, 'idol', { a: s, s: g.idol }); },
  },
  halfblood: {
    ask: (g, s) => pick1('选一个人，他的阵营赢你就赢', others(g, s), '就是他', '你看不到他的身份，他也不会知道。'),
    act: (g, s, it, btn, pick) => { g.host = pick[0]; g.p[s].chosen = 1; note(g, 'host', { a: s, s: pick[0] }); },
    late: (g, s) => { g.host = pickOne(g, others(g, s)); g.p[s].chosen = 1; note(g, 'host', { a: s, s: g.host }); },
  },
  link: {
    ask: (g, s) => ({ title: '看看你有没有被丘比特选中', hint: '按住牌查看，别让旁边的人看到。', hold: 'card', btns: [{ id: 'ok', text: '我记住了', tone: 'go' }] }),
    act: () => null,
  },
  recheck: {
    ask: () => ({ title: '看一眼自己的身份', hint: '按住牌查看，看看有没有变化。', hold: 'card', btns: [{ id: 'ok', text: '我记住了', tone: 'go' }] }),
    act: () => null,
  },

  // ----- 夜里 -----
  idle: {
    ask: (g, s, it) => {
      const more = it.why === 'knife' ? '梦魇恐惧了自己人。' : '';
      return isFast(g) ? filler(g, s, it, IDLE[it.why], more ? `${more}随便点一下就好。` : '随便点一下，别让旁边的人看出来。') : { title: IDLE[it.why], hint: more, btns: OK };
    },
    act: (g, s, it) => (it.why === 'knife' ? afterKnife(g, s) : null),
  },
  // 大家同时看手机的时候，没有技能的人也有一道题；操作完的人接着看到同样的画面，直到所有人都好了
  dummy: {
    ask: (g, s, it) => filler(g, s, it, it.w ? '你觉得谁最像好人？' : it.two ? '你觉得哪两个人最像狼人？' : '你觉得谁最像狼人？', '不影响游戏，只是让人看不出谁有技能。'),
    act: () => null,
  },
  spare: {
    ask: (g, s, it) => filler(g, s, it, '你操作完了，等其他人', '可以随便点点，让人看不出谁有技能。'),
    act: (g, s, it) => it,
  },
  magician: {
    ask: (g, s) => ({
      title: '选两个人交换号码', hint: '两人今晚受到的技能互换。每个号只能换一次。',
      from: alive(g).filter(x => !g.mem.swaps.includes(x)),
      btns: [{ id: 'ok', text: '交换', n: 2, tone: 'go' }, { id: 'skip', text: '今晚不换', tone: 'mute' }],
    }),
    act: (g, s, it, btn, pick) => { if (btn === 'ok') { g.night.swap = pick; g.mem.swaps.push(...pick); note(g, 'swap', { a: s, s: pick }); } },
  },
  nightmare: {
    ask: (g, s) => pick1('选一个人恐惧', others(g, s).filter(x => x !== g.mem.fear), '恐惧他', '他今晚不能用技能。不能连续两晚选同一人。', '今晚不用'),
    act: (g, s, it, btn, pick) => { if (pick[0]) chose(g, 'fear', pick[0], s); },
  },
  dreamer: {
    ask: (g, s) => ({
      ...pick1('选一个人今晚梦游', others(g, s), '让他梦游', '他今晚不会死。连续两晚选他，他就会死。'),
      marks: g.mem.dreamRaw ? { [g.mem.dreamRaw]: '昨晚梦游' } : null,
    }),
    act: (g, s, it, btn, pick) => { chose(g, 'dream', pick[0], s); },
    late: (g, s) => { // 没来得及选就随机，但避开昨晚那个人，免得系统替他害死人
      const list = others(g, s).filter(x => swapped(g, x) !== g.mem.dream);
      if (list.length) chose(g, 'dream', pickOne(g, list), s);
    },
  },
  guard: {
    ask: g => pick1('选一个人守护', alive(g).filter(x => x !== g.mem.guard), '守护他', g.mem.guard && g.p[g.mem.guard].alive ? `昨晚守了 ${g.mem.guard} 号，今晚不能再守他。` : '可以守自己。', '今晚不守'),
    act: (g, s, it, btn, pick) => { if (pick[0]) chose(g, 'guard', pick[0], s); },
  },
  gargoyle: {
    ask: (g, s) => pick1('选一个人查看身份', others(g, s).filter(x => !g.mem.looked.includes(x)), '查看',
      knifers(g).includes(s) && canKill(g) ? `${gone(g)}，查完由你来袭击。` : '每个人只能查一次。', '今晚不用'),
    act: (g, s, it, btn, pick) => {
      if (!pick[0]) return null;
      g.mem.looked.push(pick[0]);
      return learn(g, s, pick[0], 'role');
    },
  },
  // 隐狼自己的回合：其他狼人还在的时候只是看一眼；他们都出局了，这一步就换成袭击（见 stepItems）
  hidden: {
    ask: (g, s, it) => {
      const w = g.rules.hiddenSees === false ? [] : pack(g);
      const first = knifers(g).includes(s); // 只有他一只狼，又不能在第一夜袭击
      const title = first ? '第一夜不能袭击' : '今晚不用你动手';
      if (isFast(g)) return filler(g, s, it, title, `${first ? '从第二夜开始，由你来袭击。' : w.length ? `狼人是 ${nos(w)}。` : '还有狼人在场。'}随便点一下就好。`);
      return {
        title, hint: first ? '从第二夜开始，由你来袭击。' : `${w.length ? '狼人不知道你是隐狼。' : g.rules.hiddenSees === false ? '你和狼人互相不认识。' : '还有别的狼人在场。'}\n等其他狼人都出局，就轮到你袭击。`,
        btns: OK, ...(w.length && { marks: marked(w, '狼人'), team: { text: '狼人是', list: w } }),
      };
    },
    act: () => null,
  },
  knife: {
    live: true,
    ask: (g, s) => {
      const items = g.cur.items;
      const live = {};
      for (const m of knifers(g)) { const it = m !== s && items[m] && items[m][0]; if (it && it.k === 'knife') live[m] = { s: it.set ? it.pick : it.sel || 0, set: !!it.set }; }
      const me = items[s][0];
      const mine = me.set ? me.pick : null;
      const votes = Object.keys(live).filter(m => live[m].set).map(m => live[m].s);
      const rest = [...new Set(votes.filter(x => x !== mine))]; // 同伴已经确定的、和我不一样的
      const clash = mine !== null && rest.length > 0;
      return {
        ...pick1(clash ? '你们选的不一样' : mine === null ? '选一个人袭击' : mine ? `你选了 ${mine} 号` : '你选了今晚不袭击',
          alive(g).filter(x => !(ROLES[g.p[x].role].noSelfKnife && knifers(g).includes(x))), '袭击他', knifeHint(g, s, live, mine, clash), '今晚不袭击'),
        live, mine, join: rest.length === 1 ? rest[0] : 0, sel: mine !== null ? mine : me.sel || 0,
      };
    },
    act: (g, s, it, btn, pick, b, now) => {
      it.set = true;
      it.pick = pick[0] || 0;
      settleKnife(g, b, false, now);
      return it; // settleKnife 会自己清理
    },
  },
  meet: {
    ask: (g, s, it) => {
      const title = '第一夜不能袭击';
      const mates = pack(g).filter(x => x !== s);
      if (isFast(g)) return filler(g, s, it, title, `${mates.length ? `同伴是 ${nos(mates)}。` : ''}随便点一下就好。`);
      return { title, hint: mates.length ? '先认识同伴，明晚再一起选人。' : '从第二夜开始，由你选人袭击。', btns: OK };
    },
    act: (g, s) => afterKnife(g, s),
    late: (g, s) => afterKnife(g, s),
  },
  infect: {
    ask: g => ({ title: `要感染 ${g.night.knife} 号吗？`, hint: '他不会死，会变成狼人。整局只能用一次。', btns: [{ id: 'yes', text: '感染他', tone: 'go' }, { id: 'no', text: '直接袭击', tone: 'mute' }] }),
    act: (g, s, it, btn) => { if (btn === 'yes') { g.night.infect = true; g.mem.infected = true; note(g, 'infect', { a: s, s: g.night.knife }); } },
  },
  charm: {
    ask: (g, s) => pick1('选一个人魅惑', others(g, s).filter(x => x !== g.mem.charmRaw), '魅惑他', '你出局他也出局。不能连续两晚选同一人。', '今晚不用'),
    act: (g, s, it, btn, pick) => { if (pick[0]) chose(g, 'charm', pick[0], s); },
  },
  witch: {
    ask: (g, s) => {
      const N = g.night;
      const v = g.mem.antidote && !N.infect ? N.knife : 0;
      const self = v === s && !(g.rules.witchSelf === 'always' || (g.rules.witchSelf === 'first' && g.round === 1));
      const title = !g.mem.antidote ? '解药已经用掉了' : N.infect ? '今晚有人被感染' : v ? `今晚 ${v} 号被袭击` : '今晚没有人被袭击';
      return {
        title, hint: self ? '按本局规则，现在不能用解药救自己。' : g.mem.poison ? '要用毒药，先选一个人。每晚最多用一瓶。' : '毒药已经用掉了。',
        from: g.mem.poison ? others(g, s) : [], marks: v ? { [v]: '被袭击' } : null,
        btns: [...(v && !self ? [{ id: 'save', text: `救 ${v} 号`, tone: 'go' }] : isFast(g) ? [{ id: 'save', text: '不能救', off: '今晚不能用解药' }] : []),
          ...(g.mem.poison ? [{ id: 'kill', text: '毒他', n: 1, tone: 'bad' }] : isFast(g) ? [{ id: 'kill', text: '没有毒药', off: '毒药已经用掉了' }] : []),
          { id: 'skip', text: '不用药', tone: 'mute' }],
      };
    },
    act: (g, s, it, btn, pick) => {
      if (btn === 'save') { g.night.save = true; g.mem.antidote = false; note(g, 'save', { a: s, s: g.night.knife }); }
      if (btn === 'kill') { g.mem.poison = false; chose(g, 'poison', pick[0], s); }
    },
  },
  seer: {
    ask: (g, s) => ({ ...pick1('选一个人查验', others(g, s), '查验', '', '今晚不查'), marks: checkMarks(g, s) }),
    act: (g, s, it, btn, pick) => {
      if (!pick[0]) return null;
      if (g.p[swapped(g, pick[0])].role === 'evilknight') g.night.seerHit = s;
      return learn(g, s, pick[0], 'camp');
    },
  },
  psychic: {
    ask: (g, s) => ({ ...pick1('选一个人查看身份', others(g, s), '查看', '', '今晚不用'), marks: checkMarks(g, s) }),
    act: (g, s, it, btn, pick) => (pick[0] ? learn(g, s, pick[0], 'role') : null),
  },
  fox: {
    ask: g => pick1('选一个人，闻他和左右的人', alive(g), '闻一闻', '三个人里没有狼，你就失去这个技能。', '今晚不用'),
    act: (g, s, it, btn, pick) => {
      if (!pick[0]) return null;
      const c = swapped(g, pick[0]);
      const trio = [c, ...neighbours(g, c)];
      const wolf = trio.some(x => isWolf(g.p[x]) && g.p[x].role !== 'hidden');
      if (!wolf) g.mem.foxLost = true;
      note(g, 'sniff', { a: s, s: pick[0], res: wolf ? 'wolf' : 'none' });
      (g.mem.checks[s] = g.mem.checks[s] || []).push({ r: g.round, s: pick[0], res: wolf ? 'near' : 'clear' });
      return { k: 'told', s: pick[0], res: wolf ? 'near' : 'clear' };
    },
  },
  told: {
    ask: (g, s, it) => ({ title: tellText(it), hint: isFast(g) ? '身份牌上也会记着。看好了点下面的按钮。' : '', show: { s: it.s, res: it.res, role: it.role }, btns: OK }),
    act: () => null,
  },
  demonhunter: {
    ask: (g, s) => pick1('选一个人狩猎', others(g, s), '狩猎他', '他是狼人，他出局；他不是狼人，你出局。', '今晚不狩猎'),
    act: (g, s, it, btn, pick) => { if (pick[0]) chose(g, 'hunt', pick[0], s); },
  },
  crow: {
    ask: g => pick1('选一个人诅咒', alive(g).filter(x => x !== g.mem.crow), '诅咒他', '他明天多算一票。不能连续两晚选同一人。', '今晚不用'),
    act: (g, s, it, btn, pick) => { if (pick[0]) chose(g, 'hex', pick[0], s); },
  },
  silencer: {
    ask: g => pick1('选一个人禁言', alive(g).filter(x => x !== g.mem.hush), '禁言他', '他明天不能说话。不能连续两晚选同一人。', '今晚不用'),
    act: (g, s, it, btn, pick) => { if (pick[0]) chose(g, 'hush', pick[0], s); },
  },
  gravekeeper: {
    ask: g => {
      const x = g.mem.exiled;
      return x ? { title: `被投出局的 ${x} 号是${seen(g.p[x]) === 'wolf' ? '狼人' : '好人'}`, show: { s: x, res: seen(g.p[x]) }, btns: OK }
        : { title: '昨天没有人被投出局', btns: OK };
    },
    act: (g, s) => graveNote(g, s),
    late: (g, s) => graveNote(g, s),
  },

  // ----- 白天 -----
  shoot: {
    ask: (g, s) => pick1('你可以带走一个人', others(g, s), '带走他', '不想用也可以放弃。', '不带走任何人'),
    act: (g, s, it, btn, pick, b) => { b.shot = pick[0] || 0; },
  },
  dead: {
    ask: (g, s, it) => ({ title: it.why || '你出局了', hint: `${g.mourn && g.rules.wordsSec ? '先别说话' : '请保持安静'}，看完点知道了。`, btns: OK }),
    act: () => null,
  },
  speak: {
    ask: () => ({ title: '轮到你发言', btns: [{ id: 'ok', text: '我说完了', tone: 'go' }] }),
    act: () => null,
  },
  words: {
    ask: () => ({ title: '请发表遗言', btns: [{ id: 'ok', text: '我说完了', tone: 'go' }] }),
    act: () => null,
  },
  vote: {
    ask: (g, s, it) => pick1(g.pk ? '重新投票：选一个平票的人' : '投票：选你认为是狼人的人', it.from.filter(x => x !== s), '投他', g.pk ? `这次只能投 ${g.pk.join('、')} 号。` : '', '弃票'),
    act: (g, s, it, btn, pick) => { g.votes[s] = pick[0] || 0; },
    late: (g, s) => { g.votes[s] = 0; },
  },
};

const marked = (seats, text) => Object.fromEntries(seats.map(x => [x, text]));
// 选人袭击的时候下面那行小字：同伴选了谁、选得不一样怎么办。大家同时看手机的时候只能有一行，同伴选了谁看座位
function knifeHint(g, s, live, mine, clash) {
  const mates = Object.keys(live).map(Number);
  if (!g.p[s].pack) return `${gone(g)}，由你来袭击。`;
  if (!mates.length) return all(g).some(x => x !== s && g.p[x].pack) ? '狼同伴都出局了，由你决定。' : '今晚由你决定。';
  if (g.rules.solo) return '用手势商量好，点一次就算大家都同意。';
  const late = !g.cur.until ? '选成一样的，才会继续。' : mates.length > 1 ? '时间到了就按多数算，一样多就随机挑一个。' : '时间到了还不一样，就随机挑一个。';
  // 选得一样的同伴写在一起：3、5 号选了 6 号，8 号还没选
  const does = m => (live[m].set ? (live[m].s ? `选了 ${live[m].s} 号` : '今晚不想袭击') : live[m].s ? `想选 ${live[m].s} 号` : '还没选');
  const said = list => [...new Set(list.map(does))].map(x => `${nos(list.filter(m => does(m) === x))}${x}`).join('，');
  const left = mates.filter(m => !live[m].set);
  const wait = `等 ${left.length > 3 ? `${left.length} 个同伴` : nos(left)}选。${mine ? '想换人，就点别的号码。' : '想袭击，就点一个号码。'}`;
  if (isFast(g)) return clash ? late : mine === null ? `同伴是 ${nos(mates)}，要选同一个人。` : wait;
  if (clash) return `${said(mates.filter(m => live[m].set && live[m].s !== mine))}，你${mine ? `选了 ${mine} 号` : '不想袭击'}。\n${late}`;
  if (mine === null) return `${said(mates)}。${mates.every(m => live[m].set && !live[m].s) ? '同意的话，也点“今晚不袭击”。' : '要选同一个人。'}`;
  return wait;
}

const IDLE = {
  fear: '你今晚被恐惧了，不能用技能',
  curse: '长老出局后，你失去了技能',
  potion: '你的两瓶药都用完了',
  fox: '你已经失去了技能',
  looked: '所有人你都查看过了',
  swaps: '没有可以交换的号码了',
  knife: '今晚狼人不能袭击',
};
const tellText = it => (it.res === 'role' ? `${it.s} 号的身份是${ROLES[it.role].name}`
  : it.res === 'wolf' ? `${it.s} 号是狼人` : it.res === 'good' ? `${it.s} 号是好人`
    : it.res === 'near' ? `${it.s} 号和身边的人里有狼人` : `${it.s} 号和身边的人里没有狼人`);
const checkMarks = (g, s) => {
  const m = {};
  for (const c of g.mem.checks[s] || []) m[c.s] = c.res === 'role' ? ROLES[c.role].name : c.res === 'wolf' ? '狼人' : '好人';
  return m;
};
function learn(g, s, target, how) {
  const p = g.p[swapped(g, target)];
  const it = how === 'role' ? { k: 'told', s: target, res: 'role', role: p.role } : { k: 'told', s: target, res: seen(p) };
  (g.mem.checks[s] = g.mem.checks[s] || []).push({ r: g.round, s: target, res: it.res, role: it.role });
  note(g, 'check', { a: s, s: target, res: it.res, role: it.role, by: g.p[s].role });
  return it;
}
function graveNote(g, s) {
  const x = g.mem.exiled;
  if (x) (g.mem.checks[s] = g.mem.checks[s] || []).push({ r: g.round, s: x, res: seen(g.p[x]) });
}
const MUST = '两张里有狼人阵营的牌，必须选它';
const thiefMust = g => g.extra.some(r => ROLES[r].camp === 'wolf');
const twoCards = (cards, off) => ({
  title: '从两张牌里选一张', hint: '按住牌看清楚，再选一张。', hold: 'cards', cards,
  btns: ['选左边这张', '选右边这张'].map((text, i) => ({ id: `c${i}`, text, tone: 'go', ...(off[i] && { off: off[i] }) })),
});
// 有人开局要选东西的时候，全桌每个人走的步骤一样多，旁边的人就看不出是谁在选
function opening(g, s, at) {
  const { role, chosen } = g.p[s];
  const steps = [...(onBoard(g, 'thief') ? ['cards', 'again'] : []), ...(g.deck.some(r => ROLES[r].once && r !== 'thief') ? ['pick'] : [])];
  if (steps[at] === 'cards') return { k: role === 'thief' ? 'thief' : 'blank', at };
  if (steps[at] === 'again') return { k: 'card', at: at + 1 };
  if (steps[at] === 'pick') {
    if (ROLES[role].once && !chosen) return { k: role };
    const two = onBoard(g, 'cupid');
    const one = onBoard(g, 'wildchild') || onBoard(g, 'halfblood');
    return { k: 'decoy', n: two && one ? pickOne(g, [1, 2]) : two ? 2 : 1 }; // 有人选一个、有人选两个的时候，凑数的也各有几部
  }
  return null;
}
function takeCard(g, s, i, at) {
  const role = g.extra[i];
  g.extra = g.extra.filter((_, j) => j !== i);
  setRole(g, s, role);
  note(g, 'steal', { a: s, role, left: g.extra[0] });
  return opening(g, s, (at || 0) + 1);
}
function link(g, s, pair) {
  g.lovers = [...pair].sort((a, b) => a - b);
  g.p[s].chosen = 1;
  note(g, 'link', { a: s, s: g.lovers });
}

// 狼人选目标：都确认而且一致才算定下来；时间到了按多数，一样多就随机
function settleKnife(g, b, force, now) {
  const team = Object.keys(b.items).map(Number).filter(s => b.items[s][0] && b.items[s][0].k === 'knife');
  const its = team.map(s => b.items[s][0]);
  let pick;
  let split = false; // 没能选成一样的
  if (!force && Object.values(b.items).some(l => l.slice(1).some(it => it.k === 'knife'))) return;
  if (its.every(it => it.set) && new Set(its.map(it => it.pick)).size === 1) pick = its[0].pick;
  else if (force) {
    const n = {};
    for (const it of its) {
      const x = it.set ? it.pick : it.sel || undefined; // 什么都没点的不算一票
      if (x !== undefined) n[x] = (n[x] || 0) + 1;
    }
    const top = Math.max(0, ...Object.values(n));
    pick = top ? +pickOne(g, Object.keys(n).filter(x => n[x] === top)) : 0;
    split = Object.keys(n).length > 1;
  } else {
    // 都确定了却不一样：至少再留 15 秒商量。同时看手机时不加，倒计时一变长全桌都看得到
    if (its.every(it => it.set) && !b.split && !isFast(g)) { b.split = true; extend(g, b, now); }
    return;
  }
  g.night.knife = pick;
  g.mem.hit = { r: g.round, s: pick, a: team };
  note(g, 'knife', { a: team, s: pick, ...(split && { split }) });
  for (const s of team) {
    b.items[s].shift();
    const more = afterKnife(g, s);
    if (more) b.items[s].unshift(more);
  }
}
function afterKnife(g, s) {
  const role = g.p[s].role;
  if (feared(g, s)) return null;
  if (role === 'seed' && !g.mem.infected && g.night.knife) return { k: 'infect' };
  if (role === 'beauty') return { k: 'charm' };
  return null;
}

// ---------- 夜晚 ----------
// 某个身份这一步要回答的问题，按先后排好。只剩石像鬼或者隐狼一只狼的时候，他在自己的回合里袭击
function stepItems(g, id, s) {
  const kill = canKill(g) ? [{ k: 'knife', sel: 0 }] : [];
  if (id === 'wolves') return g.night.fear && knifers(g).includes(eff(g, 'fear')) ? [{ k: 'idle', why: 'knife' }] : kill.length ? kill : [{ k: 'meet' }];
  const last = !g.p[s].pack && knifers(g).includes(s) ? kill : [];
  if (id === 'hidden') return last.length ? last : [{ k: 'hidden' }];
  const it = stepItem(g, id, s);
  return last.length && it.why === 'looked' ? last : [it, ...last];
}
// 没有问题可答时返回 idle
function stepItem(g, id, s) {
  if (feared(g, s)) return { k: 'idle', why: 'fear' };
  if (cursed(g, s)) return { k: 'idle', why: 'curse' };
  if (id === 'witch' && !g.mem.antidote && !g.mem.poison) return { k: 'idle', why: 'potion' };
  if (id === 'fox' && g.mem.foxLost) return { k: 'idle', why: 'fox' };
  if (id === 'gargoyle' && !others(g, s).some(x => !g.mem.looked.includes(x))) return { k: 'idle', why: 'looked' };
  if (id === 'magician' && alive(g).filter(x => !g.mem.swaps.includes(x)).length < 2) return { k: 'idle', why: 'swaps' };
  return { k: id };
}
const packCards = g => g.deck.filter(r => ROLES[r].camp === 'wolf' && !ROLES[r].lone).length;
const stepOn = (g, id) => (id === 'wolves' ? packCards(g) > 0 || onBoard(g, 'wildchild') : onBoard(g, id)) && !((id === 'demonhunter' || id === 'gravekeeper') && g.round < 2);
const stepSeats = (g, id) => (id === 'wolves' ? pack(g) : holder(g, id) ? [holder(g, id)] : []);
// 叫狼人的时候说什么：有隐狼或者石像鬼，先请他们别睁眼；第一夜先认一下同伴
function wolfCall(g) {
  const stay = onBoard(g, 'hidden') ? (onBoard(g, 'gargoyle') ? 'stay_both' : 'stay_hidden') : onBoard(g, 'gargoyle') ? 'stay_gargoyle' : '';
  const many = packCards(g) > 1;
  const open = g.round > 1 ? 'open_wolves' : g.rules.n1kill ? (many ? 'first_wolves' : 'open_wolves') : many ? 'meet' : 'look_wolves';
  return [stay, open].filter(Boolean);
}

// 夜里收集完以后，算出谁死了
function resolveNight(g) {
  const N = g.night;
  const M = g.mem;
  const dead = {};
  const asleep = eff(g, 'dream') || 0;
  const role = s => g.p[s].role;
  const die = (s, why) => {
    if (!s || dead[s] || role(s) === 'evilknight') return;
    if (s === asleep && why !== 'dream') return;
    dead[s] = why;
  };
  const guard = eff(g, 'guard');
  const knife = eff(g, 'knife');
  let turned = 0;
  if (knife && N.infect) {
    if (knife !== guard && knife !== asleep && !isWolf(g.p[knife])) turned = knife;
  } else if (knife && knife !== asleep) {
    const g1 = knife === guard;
    if (g1 && !N.save) { /* 守住了 */ } else if (role(knife) === 'elder' && !M.elderHit && !M.curse) M.elderHit = true;
    else if (g1 === !!N.save) die(knife, 'knife'); // 没人救，或者又守又救
  }
  const poison = eff(g, 'poison');
  let witchHit = 0;
  if (poison) {
    if (role(poison) === 'evilknight') witchHit = holder(g, 'witch');
    else if (role(poison) !== 'demonhunter' && poison !== asleep) { delete dead[poison]; die(poison, 'poison'); }
  }
  const hunt = eff(g, 'hunt');
  if (hunt) die(isWolf(g.p[hunt]) ? hunt : holder(g, 'demonhunter'), 'hunt');
  if (!M.reflected && (N.seerHit || witchHit)) { M.reflected = true; die(N.seerHit || witchHit, 'reflect'); }
  if (asleep && M.dream === asleep) die(asleep, 'dream');
  if (N.charm) { M.charm = eff(g, 'charm'); }
  spread(g, dead, asleep);
  if (dead[turned]) turned = 0; // 同一晚又出局了：没有人变成狼人，也就不说“有人被感染”

  M.guard = N.guard || 0;
  M.fear = N.fear || 0;
  M.dream = asleep;
  M.dreamRaw = N.dream || 0;
  M.crow = N.hex || 0;
  M.hush = N.hush || 0;
  M.charmRaw = N.charm || 0;
  g.today = { hush: eff(g, 'hush') || 0, hex: eff(g, 'hex') || 0 };
  return { dead, turned };
}

// 连带死亡：狼美人带走被魅惑的人、情侣殉情、摄梦人带走梦游的人。恶灵骑士夜里只会殉情
function spread(g, dead, asleep = 0) {
  const safe = (x, why) => g.stage === 'night' && g.p[x].role === 'evilknight' && why !== 'love';
  for (let again = true; again;) {
    again = false;
    for (const s of Object.keys(dead).map(Number)) {
      const add = (x, why) => { if (x && !dead[x] && g.p[x].alive && x !== s && !safe(x, why)) { dead[x] = why; again = true; } };
      if (g.p[s].role === 'beauty' && dead[s] !== 'duel') add(g.mem.charm, 'charm');
      if (g.lovers && g.lovers.includes(s)) add(g.lovers.find(x => x !== s), 'love');
      if (asleep && g.p[s].role === 'dreamer') add(asleep, 'dream');
    }
  }
}

const OPEN_BY = { knife: 'night', poison: 'night', hunt: 'night', reflect: 'night', dream: 'night' };
function bury(g, dead, night) {
  const seats = Object.keys(dead).map(Number).sort((a, b) => a - b);
  let elder = false;
  for (const s of seats) {
    const p = g.p[s];
    p.alive = false;
    p.why = dead[s];
    p.out = { r: g.round, by: night ? 'night' : OPEN_BY[dead[s]] || dead[s] };
    if (g.rules.open) p.shown = p.role;
    if (p.role === 'elder' && ['poison', 'shot', 'exile'].includes(dead[s]) && !p.clawed) { g.mem.curse = true; elder = true; }
  }
  if (seats.length) note(g, 'dead', { s: seats, why: seats.map(s => dead[s]), night: !!night });
  if (g.mourn) g.mourn.push(...seats);
  return { seats, elder };
}

// ---------- 胜负 ----------
const FLIP = { witch: g => g.mem.poison || g.mem.antidote, hunter: () => true, knight: g => !g.mem.dueled, demonhunter: () => true, dreamer: () => true, crow: () => true, magician: () => true, bomber: () => true, jester: () => true };
export function campOf(g, s, depth = 0) {
  const p = g.p[s];
  if (thirdSet(g).includes(s)) return 'lovers';
  if (p.role === 'jester' || p.role === 'bomber') return p.role;
  if (p.role === 'halfblood' && g.host && depth < 3) return campOf(g, g.host, depth + 1);
  return p.camp;
}
// 返回 [赢家, 原因]，还没分出胜负就返回 null
function verdict(g, final) {
  const live = alive(g);
  const wolves = live.filter(s => isWolf(g.p[s]));
  const third = thirdSet(g);
  // 第三方情侣还在场时，狼人和好人都不能获胜
  if (third.length && g.lovers.every(s => g.p[s].alive)) return live.every(s => third.includes(s)) ? ['lovers', 'lovers'] : null;
  const blocks = live.filter(s => !isWolf(g.p[s]) && kindOf(g.p[s]) !== 'third' && !(g.p[s].role === 'halfblood' && campOf(g, s) === 'wolf'));
  // 第三方情侣昨晚才出局：刀落下的时候他们还在，狼人不能靠那一刀获胜
  const late = third.length && g.night.dead.includes(g.lovers[0]);
  if (wolves.length || (g.stage === 'dawn' && !late)) {
    if (!blocks.length && (wolves.length || !live.length || g.knifed)) return ['wolf', 'city'];
    if (g.rules.win === 'edge') {
      for (const kind of ['god', 'folk']) {
        // 最后一只狼当晚也出局了：刀先落下，所以袭击的正好是这一边最后一个人，还是狼人赢
        if (!wolves.length && !(g.p[g.knifed] && kindOf(g.p[g.knifed]) === kind)) continue;
        // 野孩子和混血儿可能站在狼人那边，场上只有他们是平民时，不按“平民全部出局”判
        const had = all(g).some(s => { const r = g.p[s].born || g.p[s].first; return ROLES[r].kind === kind && r !== 'wildchild' && r !== 'halfblood' && !third.includes(s); });
        const left = blocks.some(s => kindOf(g.p[s]) === kind && !third.includes(s));
        if (had && !left) return ['wolf', kind];
      }
    }
  }
  if (!wolves.length) return live.length ? ['good', 'good'] : ['none', 'none'];
  if (final && g.rules.parity) {
    const rest = live.filter(s => !isWolf(g.p[s]));
    const flips = rest.some(s => FLIP[g.p[s].role] && !(g.mem.curse && kindOf(g.p[s]) === 'god') && FLIP[g.p[s].role](g));
    if (wolves.length >= rest.length && !flips) return ['wolf', 'parity'];
  }
  return null;
}
function finish(g, win, why) {
  const solo = win === 'jester' || win === 'bomber';
  const seats = all(g).filter(s => (solo && g.p[s].role === win) || campOf(g, s) === win);
  g.over = { win, why: why || win, seats };
  note(g, 'over', { win, seats });
  g.q = [say(['over', `win_${win}`], 0, 'over')];
}

// ---------- 流程函数 ----------
const shooters = g => g.deck.some(r => ROLES[r].shoots);
const canShoot = (g, s) => {
  const p = g.p[s];
  if (!ROLES[p.role].shoots || isWolf(p) !== (p.role === 'wolfking')) return false;
  if (!['knife', 'exile', 'shot'].includes(p.why)) return false;
  if (p.role === 'hunter' && g.mem.curse) return false;
  if (p.why === 'knife' && p.gagged) return false; // 当晚被恐惧
  return true;
};

const FN = {
  link(g) {
    g.q.unshift({ t: 'ask', id: 'link', stage: 'link', say: ['link'], items: each(all(g), () => ({ k: 'link' })) });
  },

  nightfall(g) {
    if (g.round === 0) for (const s of all(g)) g.p[s].born = g.p[s].role;
    g.round++;
    g.stage = 'night';
    g.votes = null;
    g.today = { hush: 0, hex: 0 };
    g.night = { swap: null, fear: 0, dream: 0, guard: 0, knife: 0, infect: false, charm: 0, save: false, poison: 0, hunt: 0, hex: 0, hush: 0, seerHit: 0 };
    note(g, 'night');
    const steps = NIGHT_ORDER.filter(id => stepOn(g, id));
    if (g.rules.pace === 'fast') {
      const waves = [steps.filter(id => id === 'magician'), steps.filter(id => id === 'nightmare'),
        steps.filter(id => !['magician', 'nightmare', 'witch'].includes(id)), steps.filter(id => id === 'witch')].filter(w => w.length);
      g.q.unshift(...waves.map((w, i) => call('wave', { ids: w, first: i === 0 })), call('dawn'));
    } else {
      g.q.unshift(say(['night'], 1800, 'night'), ...steps.map(id => call('step', id)), call('dawn'));
    }
  },

  // 闭眼模式：一个身份一个身份地叫。身份已经出局（或者在底牌里）也照样叫、照样等一会儿；
  // 在场的人点得再快也等这么久，免得听停顿就听出谁不在了
  step(g, id) {
    const who = stepSeats(g, id);
    const items = Object.fromEntries(who.map(s => [s, stepItems(g, id, s)]));
    // 大家都知道这个身份在场，也能行动。被恐惧的不算：停得太短，梦魇就听出他是谁了。
    // 有隐狼或者石像鬼的板子，一起行动的狼人可能已经全出局了，也不能让人听出来
    const sure = who.length && !who.some(s => items[s][0].k === 'idle') && ((id === 'wolves' && !g.deck.some(r => ROLES[r].lone)) || known(g));
    const sec = g.rules.nightSec && g.rules.nightSec + (id === 'wolves' ? 15 : 0);
    front(g,
      { t: 'ask', id, stage: 'night', say: id === 'wolves' ? wolfCall(g) : [`open_${id}`], sec, fake: sure ? 600 : linger(g, 5000), items },
      say([`close_${id}`], 1300, 'night'));
  },

  // 同时行动模式：没有技能的人也有一道题，免得看出谁在操作
  wave(g, { ids, first }) {
    const items = {};
    const w = ids.includes('witch') ? 1 : 0;
    const two = ids.includes('magician') ? 1 : 0; // 魔术师要选两个人，别人也选两个
    for (const id of ids) for (const s of stepSeats(g, id)) (items[s] = items[s] || []).push(...stepItems(g, id, s).map(it => ({ ...it, w, two })));
    for (const s of alive(g)) items[s] = [...(items[s] || [{ k: 'dummy', w, two }]), { k: 'spare', w, two }];
    // 只叫一个身份的那几步：他不在了，或者没东西可用，也装作在等他，免得天亮得太快被听出来
    const alone = ids.every(id => ['magician', 'nightmare', 'witch'].includes(id));
    const busy = Object.values(items).some(l => !['dummy', 'idle'].includes(l[0].k));
    front(g, { t: 'ask', id: 'wave', stage: 'night', say: [first ? 'nightfast' : 'wave'], sec: g.rules.nightSec && g.rules.nightSec + 15, fake: alone && !(busy && known(g)) ? linger(g, 3000) : 0, items });
  },

  dawn(g) {
    const { dead, turned } = resolveNight(g);
    g.stage = 'dawn';
    const { fear } = g.night;
    if (fear) { const f = eff(g, 'fear'); if (dead[f]) g.p[f].gagged = true; }
    g.mourn = g.round === 1 ? [] : null;
    const { seats, elder } = bury(g, dead, true);
    g.knifed = +Object.keys(dead).find(s => dead[s] === 'knife') || 0;
    if (turned) { setRole(g, turned, 'wolf'); g.p[turned].infected = true; note(g, 'turned', { s: turned }); }
    const fast = g.rules.pace === 'fast';
    const lines = [fast ? 'dawnfast' : 'dawn'];
    if (turned) lines.push('infected');
    if (seats.length === 1) lines.push(`died:${seats[0]}`);
    else if (seats.length) lines.push(`deaths:${seats.length}`, ...seats.map(s => `num:${s}`));
    else if (!turned) lines.push('peace');
    if (!seats.length) note(g, 'peace');
    if (elder) lines.push('elder');
    if (onBoard(g, 'bear')) {
      const b = holder(g, 'bear');
      const growl = b && !cursed(g, b) && neighbours(g, b).some(s => isWolf(g.p[s]) && g.p[s].role !== 'hidden');
      lines.push(growl ? 'growl' : 'nogrowl');
      note(g, growl ? 'growl' : 'nogrowl');
    }
    if (g.today.hush && g.p[g.today.hush].alive) lines.push(`hush:${g.today.hush}`); else g.today.hush = 0;
    if (g.today.hex && !g.p[g.today.hex].alive) g.today.hex = 0;
    g.night.dead = seats;
    front(g, say(lines, 900, 'dawn'),
      turned && { t: 'ask', id: 'recheck', stage: 'dawn', items: each(alive(g), () => ({ k: 'recheck' })), sec: g.rules.solo ? 0 : 60 },
      call('judge'),
      ...seats.map(s => call('trigger', s)),
      call('settle'),
      call('lastwords'),
      call('talk'));
  },

  // 胜负判断。final = 所有技能都用完了，可以按人数直接判
  judge(g, final) {
    for (const s of alive(g)) {
      const p = g.p[s];
      if (p.role === 'wildchild' && !isWolf(p) && g.idol && !g.p[g.idol].alive) { turnWolf(g, s); note(g, 'wild', { s }); }
    }
    const w = verdict(g, final);
    g.knifed = 0;
    if (w) finish(g, w[0], w[1]);
  },
  settle(g) { FN.judge(g, true); },

  // 出局的人看手机：有技能就能用，没有技能也要点一下，免得看出来
  trigger(g, s) {
    if (!shooters(g)) return;
    const can = canShoot(g, s) && others(g, s).length;
    const late = g.p[s].role === 'hunter' || g.p[s].role === 'wolfking' ? '你这次不能发动技能' : '你出局了，没有技能可以用';
    front(g, { t: 'ask', id: 'check', seat: s, stage: 'check', say: [`check:${s}`], sec: g.rules.solo ? 0 : 40, fake: 2500 + int(g, 2500), items: { [s]: [can ? { k: 'shoot' } : { k: 'dead', why: late }] }, then: 'shot', a: s });
  },
  shot(g, s, b) {
    if (!b.shot) return;
    const dead = { [b.shot]: 'shot' };
    if (isWolf(g.p[s])) g.p[b.shot].clawed = true; // 被狼带走的，不算好人自己弄出局
    note(g, 'shoot', { a: s, s: b.shot });
    kill(g, dead, [`shoot:${s}`, `out:${b.shot}`], b.shot);
  },

  // 遗言：第一夜出局的、投票出局的，还有被他们带走的人
  lastwords(g) {
    const list = g.mourn || [];
    g.mourn = null;
    front(g, ...list.map(s => call('words', s)));
  },
  words(g, s) {
    if (!g.rules.wordsSec || g.today.hush === s) return; // 当天被禁言的人也没有遗言
    front(g, { t: 'ask', id: 'words', seat: s, stage: 'words', say: [`words:${s}`], sec: g.rules.wordsSec, items: { [s]: [{ k: 'words' }] } });
  },

  talk(g) {
    const live = alive(g).filter(s => s !== g.today.hush);
    if (g.rules.talk === 'free') {
      front(g, { t: 'ask', id: 'free', stage: 'free', say: ['free'], sec: g.rules.freeSec, hold: true, items: {} }, call('vote'));
      return;
    }
    const start = int(g, live.length);
    const dir = int(g, 2) ? 1 : -1;
    const turn = live.map((_, i) => live[(start + dir * i + live.length * 2) % live.length]);
    g.turns = turn;
    front(g, say(['talk'], 300, 'talk'), ...turn.map(s => call('speak', { s })), call('vote'));
  },
  speak(g, { s, sec, stage }) {
    if (!g.p[s].alive) return;
    front(g, { t: 'ask', id: 'speak', seat: s, stage: stage || 'talk', say: [`speak:${s}`], sec: sec === undefined ? g.rules.talkSec : sec, items: { [s]: [{ k: 'speak' }] } });
  },

  // 决斗打断了发言，接着刚才的地方；说话的人跟着出局了就跳过
  goon(g, b) {
    if (!b.seat || g.p[b.seat].alive) front(g, b);
  },

  vote(g, tied) {
    const pk = tied && tied.filter(s => g.p[s].alive);
    if (pk && !pk.length) { g.mem.exiled = 0; front(g, call('nightfall')); return; } // 平票的人都在决斗里出局了
    const voters = alive(g).filter(s => !g.p[s].novote && !(pk && pk.includes(s)));
    const from = pk || alive(g);
    g.votes = {};
    g.pk = pk || null;
    const lines = pk ? ['revote'] : ['vote'];
    if (g.today.hex && from.includes(g.today.hex)) lines.unshift(`hex:${g.today.hex}`);
    front(g, { t: 'ask', id: 'vote', stage: 'vote', say: lines, sec: g.rules.voteSec, items: each(voters, () => ({ k: 'vote', from })) }, call('tally', pk));
  },
  tally(g, pk) {
    const n = {};
    for (const s in g.votes) if (g.votes[s]) n[g.votes[s]] = (n[g.votes[s]] || 0) + 1;
    if (g.today.hex && n[g.today.hex]) n[g.today.hex]++;
    const top = Math.max(0, ...Object.values(n));
    const best = Object.keys(n).filter(s => n[s] === top).map(Number);
    note(g, 'vote', { votes: { ...g.votes }, count: n, pk: !!pk });
    g.stage = 'result';
    g.tally = { votes: { ...g.votes }, count: n, best, r: g.round, pk: !!pk };
    if (!top) { g.mem.exiled = 0; front(g, say(['novote'], 1200, 'result'), call('nightfall')); return; }
    if (best.length === 1) { front(g, call('exile', best[0])); return; }
    const canAgain = !pk && alive(g).some(s => !best.includes(s) && !g.p[s].novote);
    if (!canAgain) { g.mem.exiled = 0; front(g, say([pk ? 'tie2' : 'tie0'], 1200, 'result'), call('nightfall')); return; }
    const sec = g.rules.talk === 'free' || g.rules.talkSec ? Math.min(g.rules.talkSec || 60, 60) : 0;
    g.pk = best; // 再发言的时候，桌面上就标出是哪几个人
    front(g, say(['tie', 'pk'], 500, 'result'), ...best.filter(s => s !== g.today.hush).map(s => call('speak', { s, sec, stage: 'pk' })), call('vote', best));
  },

  exile(g, s) {
    const p = g.p[s];
    g.mem.exiled = s;
    if (p.role === 'idiot' && !p.flipped && !g.mem.curse) {
      p.flipped = p.novote = true;
      p.shown = 'idiot';
      g.mem.exiled = 0;
      note(g, 'idiot', { s });
      front(g, say([`exile:${s}`, `idiot:${s}`], 1200, 'result'), call('nightfall'));
      return;
    }
    if (p.role === 'jester') {
      bury(g, { [s]: 'exile' });
      p.shown = 'jester';
      finish(g, 'jester');
      g.q.unshift(say([`exile:${s}`], 600, 'result'));
      return;
    }
    g.mourn = [];
    const dead = { [s]: 'exile' };
    const lines = [`exile:${s}`];
    if (p.role === 'bomber') {
      p.shown = 'bomber';
      for (const v in g.tally.votes) if (g.tally.votes[v] === s && g.p[v].alive) dead[v] = 'bomb';
      lines.push('bomb');
    }
    kill(g, dead, lines, s);
    if (p.role === 'bomber' && !alive(g).length) { finish(g, 'bomber'); g.q.unshift(say(lines, 600, 'result')); return; }
    // 看完技能、判完胜负，再说遗言，然后天黑
    const i = g.q.findIndex(b => b.t === 'call' && b.fn === 'settle');
    g.q.splice(i + 1, 0, call('lastwords'), call('nightfall'));
  },
};

// 白天有人出局：宣布、判胜负、看技能，再判一次
function kill(g, dead, lines, main) {
  spread(g, dead);
  const { seats, elder } = bury(g, dead);
  for (const s of seats) if (s !== main && !lines.includes(`out:${s}`)) lines.push(`also:${s}`);
  if (elder) lines.push('elder');
  const next = g.q[0];
  const inner = next && next.t === 'call' && (next.fn === 'trigger' || next.fn === 'settle');
  front(g, say(lines, 900, 'result'), call('judge'), ...seats.filter(s => dead[s] !== 'bomb').map(s => call('trigger', s)), inner ? null : call('settle'));
}

// ---------- 白天的主动技能 ----------
const TALKING = ['talk', 'free', 'pk'];
export function dayPower(g, s) {
  const p = g.p[s];
  if (!p || !p.alive || g.over || !TALKING.includes(g.stage)) return null;
  const r = ROLES[p.role];
  if (isWolf(p) && r.boom && p.role !== 'whitewolf') return { k: 'boom', text: '自爆', n: 0, from: [] };
  if (p.role === 'whitewolf') return { k: 'boom', text: '自爆，带走一个人', n: 1, from: others(g, s) };
  if (p.role === 'knight' && !g.mem.dueled && !g.mem.curse) return { k: 'duel', text: '决斗', n: 1, from: others(g, s) };
  return null;
}
export function dayAct(g, s, kind, target, now) {
  if (g.paused) fail('游戏暂停中');
  const can = dayPower(g, s);
  if (!can || can.k !== kind) fail('现在不能用');
  if (can.n && !can.from.includes(target)) fail('请先选一个人');
  const p = g.p[s];
  g.mourn = null;
  if (kind === 'boom') {
    const dead = { [s]: 'boom' };
    p.shown = p.role === 'whitewolf' ? 'whitewolf' : 'wolf';
    const lines = [`boom:${s}`];
    note(g, 'boom', { a: s, s: can.n ? target : 0 });
    g.q = [];
    g.cur = null;
    g.mem.exiled = 0;
    if (can.n) { dead[target] = 'shot'; g.p[target].clawed = true; lines.push(`out:${target}`); }
    kill(g, dead, lines, s);
    g.q.push(call('nightfall'));
  } else {
    g.mem.dueled = true;
    p.shown = 'knight';
    const win = isWolf(g.p[target]);
    note(g, 'duel', { a: s, s: target, res: win ? 'wolf' : 'good' });
    if (win) {
      g.q = [];
      g.cur = null;
      g.mem.exiled = 0;
      if (!g.p[target].shown) g.p[target].shown = 'wolf';
      kill(g, { [target]: 'duel' }, [`duel:${s}`, 'duelwin', `out:${target}`], target);
      g.q.push(call('nightfall'));
    } else {
      // 骑士出局，白天从被打断的地方继续
      const b = g.cur;
      g.cur = null;
      if (b && b.t === 'ask' && b.seat !== s) {
        if (b.until) b.sec = Math.max(10, Math.ceil((b.until - now) / 1000));
        b.say = null;
        g.q.unshift(call('goon', b));
      }
      kill(g, { [s]: 'duel' }, [`duel:${s}`, 'duellose', `out:${s}`], s);
    }
  }
  run(g, now);
}

// ---------- 看到什么 ----------
function facts(g, s) {
  const p = g.p[s];
  const f = [];
  if (isWolf(p)) {
    const mates = all(g).filter(x => x !== s && g.p[x].pack).map(x => ({ s: x, role: g.p[x].role, out: !g.p[x].alive }));
    if (p.infected) f.push({ k: 'infected' });
    if (p.role === 'wildchild') f.push({ k: 'wild' });
    if (p.pack) {
      // 有的狼人牌还在底牌里：盗贼一定会拿它，只是现在还没选
      const later = g.stage === 'deal' && !!g.extra && g.extra.some(r => ROLES[r].camp === 'wolf' && !ROLES[r].lone);
      f.push({ k: 'mates', list: mates, later });
    } else if (p.role === 'hidden') {
      if (g.rules.hiddenSees === false) f.push({ k: 'apart' });
      else if (mates.length) f.push({ k: 'secret', list: mates.map(x => ({ s: x.s, out: x.out })) });
    }
    // 还有自己不认识的狼，提醒一句。已经亮过身份的不用说
    const lone = ['hidden', 'gargoyle'].filter(r => r !== p.role && onBoard(g, r) && !all(g).some(x => g.p[x].shown === r));
    if (lone.length && (p.pack || (p.role === 'hidden' && g.rules.hiddenSees !== false))) f.push({ k: 'unseen', list: lone });
    if (p.alive && g.rules.pace !== 'fast') f.push({ k: 'wake', as: p.pack && p.role !== 'nightmare' ? 'wolves' : p.role });
    const spare = g.stage === 'deal' && !!g.extra && g.extra.some(r => ROLES[r].camp === 'wolf'); // 盗贼还没选牌，他会变成狼人
    if (!p.pack && !spare && knifers(g).includes(s)) f.push({ k: 'solo', gone: gone(g) });
    const { hit } = g.mem;
    if (hit && hit.a.includes(s)) f.push({ k: 'hit', r: hit.r, s: hit.s });
  }
  if (g.lovers && g.lovers.includes(s) && (g.stage !== 'deal' || p.role === 'cupid')) f.push({ k: 'lover', s: g.lovers.find(x => x !== s) });
  else if (g.lovers && p.role === 'cupid') f.push({ k: 'pair', s: g.lovers });
  else if (g.cur && g.cur.id === 'link') f.push({ k: 'unlinked' });
  if (p.role === 'wildchild' && g.idol) f.push({ k: 'idol', s: g.idol });
  if (p.role === 'halfblood' && g.host) f.push({ k: 'host', s: g.host });
  if (p.role === 'witch') f.push({ k: 'potion', antidote: g.mem.antidote, poison: g.mem.poison });
  if (p.role === 'knight') f.push({ k: 'duel', left: !g.mem.dueled });
  if (p.role === 'seed') f.push({ k: 'seed', left: !g.mem.infected });
  if (g.mem.curse && kindOf(p) === 'god') f.push({ k: 'curse' });
  for (const c of g.mem.checks[s] || []) f.push({ k: 'check', ...c });
  return f;
}

export function view(g, seat) {
  const me = g.p[seat];
  const b = g.cur;
  const showVotes = g.stage !== 'vote' && g.tally && g.tally.r === g.round ? g.tally : null;
  const v = {
    n: g.n, round: g.round, stage: g.stage, step: g.step, say: g.say, paused: !!g.paused, rules: g.rules, deck: g.deck,
    no: b && b.t === 'ask' ? b.no : 0, at: spot(g), began: g.began,
    today: { hush: g.stage === 'night' ? 0 : g.today.hush, hex: ['vote', 'pk', 'result'].includes(g.stage) ? g.today.hex : 0 }, // 乌鸦诅咒了谁，投票前才宣布
    turns: ['talk', 'pk'].includes(g.stage) ? g.turns : null,
    pk: g.stage === 'vote' || g.stage === 'pk' ? g.pk : null,
    tally: showVotes,
    dawn: g.night && g.night.dead && g.stage !== 'night' ? g.night.dead : null,
    seats: all(g).map(s => {
      const p = g.p[s];
      const x = { s, name: p.name, alive: p.alive };
      if (p.shown) x.shown = p.shown;
      if (p.out) x.out = p.out;
      if (p.novote) x.novote = true;
      if (g.over) { x.role = p.role; x.first = p.first; x.camp = p.camp; }
      return x;
    }),
    over: g.over,
  };
  // 谁已经投票 / 看完身份，是公开的；夜里谁在操作不公开
  if (b && b.t === 'ask' && ['vote', 'deal', 'link', 'recheck'].includes(b.id)) {
    v.done = Object.keys(b.items).filter(s => !b.items[s].length).map(Number);
    // 有人开局要多想一会儿（丘比特、盗贼、野孩子……）：只说几个人看完了，不说是谁还没看完
    if (['link', 'recheck'].includes(b.id) || (b.id === 'deal' && g.deck.some(r => ROLES[r].once))) v.done = v.done.map(() => 0);
  }
  if (g.over) { v.log = g.log; v.extra = g.extra; }
  // 夜里操作完了、这一步还没过去：手机上说一声，免得他以为没选上（暂停以后，法官会把这一步重新叫一遍）
  if (b && b.t === 'ask' && g.stage === 'night' && !isFast(g) && !g.over) {
    const lists = me ? [b.items[seat]].filter(Boolean) : g.rules.solo ? Object.values(b.items) : [];
    if (lists.length && lists.every(x => !x.length)) v.set = true;
  }
  if (me) {
    v.me = { s: seat, role: me.role, first: me.first, camp: me.camp, alive: me.alive, facts: facts(g, seat) };
    const list = b && b.t === 'ask' && !g.over ? b.items[seat] : null;
    if (list && list.length) v.ask = { id: b.no, k: list[0].k, ...question(g, seat, list[0]) };
    const pw = dayPower(g, seat);
    if (pw) v.power = pw;
    if (!me.alive && g.rules.ghost && !g.over && g.round > me.out.r) {
      v.ghost = all(g).map(s => ({ s, role: g.p[s].role, camp: g.p[s].camp }));
    }
  }
  return v;
}

// 当前这一步要回答的座位（一部手机模式用）
export function waiting(g) {
  const b = g.cur;
  return b && b.t === 'ask' ? openSeats(b).map(Number) : [];
}
