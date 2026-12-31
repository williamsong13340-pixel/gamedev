// 规则测试用的小工具：指定每个座位的身份，按剧本走夜晚和白天
import { newGame, answer, tick, view, waiting, RULES } from '../web/core/engine.js';
import { ROLES } from '../web/core/roles.js';

// table('wolf wolf seer witch villager villager')：第 1 个是 1 号，依次往后
export function table(roles, rules = {}, extra) {
  const list = roles.split(' ');
  const deck = extra ? [...list, ...extra.split(' ')] : list;
  const g = newGame({ names: list.map((_, i) => `玩家${i + 1}`), roles: deck, rules: { ...RULES, talk: 'free', wordsSec: 0, ...rules }, seed: [1, 2, 3, 4], now: 0 });
  list.forEach((role, i) => { Object.assign(g.p[i + 1], { role, first: role, camp: ROLES[role].camp, pack: ROLES[role].camp === 'wolf' && !ROLES[role].lone }); });
  if (extra) g.extra = extra.split(' ');
  return { g, now: 0, asked: [], said: [] };
}

// 一直往下走。plan[问题类型] 是要做的回答：座位号、[座位, 座位]、按钮名；没写的就跳过或者点知道了。
// until(g) 为真就停下来
export function go(t, plan = {}, until = () => false) {
  const { g } = t;
  let lastSay = t.sayId || 0;
  for (let i = 0; i < 3000; i++) {
    if (g.say.id !== lastSay) { lastSay = g.say.id; t.said.push(...g.say.lines); t.sayId = lastSay; }
    if ((g.over && !g.cur) || until(g)) return t;
    const who = waiting(g);
    if (who.length) {
      const step = g.no;
      for (const s of who) {
        if (g.no !== step || !waiting(g).includes(s)) continue;
        const { ask } = view(g, s);
        const want = plan[`${ask.k}@${s}`] !== undefined ? plan[`${ask.k}@${s}`] : plan[ask.k];
        t.asked.push({ s, k: ask.k, title: ask.title, btns: ask.btns.map(b => b.id), from: ask.from, show: ask.show });
        answer(g, s, { id: ask.id, ...reply(ask, want) }, t.now);
      }
    } else t.now = g.cur && g.cur.t === 'say' ? g.cur.until : g.cur && g.cur.hold ? g.cur.until || t.now + 1e6 : g.cur ? Math.max(t.now, g.cur.min) : t.now;
    if (g.cur && g.cur.hold && plan.free === 'stop') return t;
    tick(g, t.now);
  }
  throw new Error(`没走完：${g.stage}`);
}
function reply(ask, want) {
  if (want === undefined || want === 'skip') {
    const b = ask.btns.find(x => x.id === 'skip') || ask.btns.find(x => x.id === 'no') || ask.btns.find(x => !x.n) || ask.btns[0];
    return { btn: b.id, pick: (ask.from || []).slice(0, b.n || 0) };
  }
  if (typeof want === 'string') return { btn: want, pick: [] };
  if (want && want.btn) return { btn: want.btn, pick: want.pick || [] };
  const pick = [].concat(want);
  const b = ask.btns.find(x => x.n === pick.length);
  return { btn: b.id, pick };
}

const nightOver = r => g => (g.stage !== 'night' && g.stage !== 'deal' && g.stage !== 'link' && g.round === r && g.cur && !g.q.some(b => b.fn === 'trigger' || b.fn === 'settle' || b.fn === 'judge') && ['free', 'vote', 'talk'].includes(g.stage)) || g.over;
// 走完这一夜，停在白天讨论
export function night(t, plan = {}) {
  const r = t.g.stage === 'deal' ? 1 : t.g.round + (t.g.stage === 'night' ? 0 : 1);
  t.asked = []; t.said = [];
  return go(t, { ...plan, free: 'go' }, nightOver(r));
}
// 白天投票：votes = { 投票人: 被投的人 }，没写的弃票；走到天黑或者结束
export function day(t, votes = {}, plan = {}) {
  t.asked = []; t.said = [];
  const p = { ...plan };
  for (let s = 1; s <= t.g.n; s++) p[`vote@${s}`] = votes[s] ? votes[s] : 'skip';
  const r = t.g.round;
  return go(t, p, g => g.round > r);
}
export const out = t => t.g.order.filter(s => !t.g.p[s].alive);
export const win = t => t.g.over && t.g.over.win;
