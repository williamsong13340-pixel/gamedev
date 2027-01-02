// 规则测试用的小工具：指定身份和奏折的顺序，一步一步走
import { newGame, answer, tick, view, waiting } from '../web/core/engine.js';

const ROLE = { z: 'zhong', c: 'chen', x: 'xiang' };
const KIND = { g: 'good', b: 'bad' };
export const cards = s => [...s.replace(/\s/g, '')].map(c => KIND[c]);

// table({ roles: 'zzzzcx', deck: 'bbg bbb', bad: 3 })：第 1 个是 1 号；从 first 号开始掌印；没写到的奏折排在后面
export function table({ roles = 'zzzzcx', deck = '', bad = 0, good = 0, rules, first = 1, fails = 0, open = true } = {}) {
  const g = newGame({ names: [...roles].map((_, i) => `玩家${i + 1}`), rules, seed: [1, 2, 3, 4], now: 0 });
  [...roles].forEach((r, i) => { g.p[i + 1].role = ROLE[r]; });
  for (let i = 0; i < good; i++) g.laid.good.push(g.titles.good.shift());
  for (let i = 0; i < bad; i++) g.laid.bad.push(g.titles.bad.shift());
  const top = cards(deck);
  const rest = [...Array(6 - good - top.filter(c => c === 'good').length).fill('good'), ...Array(11 - bad - top.filter(c => c === 'bad').length).fill('bad')];
  g.deck = [...top, ...rest];
  g.fails = fails;
  const t = { g, now: 0, said: [], heard: 0 };
  if (!open) return t;
  for (const s of g.order) answer(g, s, { id: g.no, btn: 'ok' }, 0);
  g.line = first === 1 ? g.n : first - 1; // 本来是随机的
  return flow(t);
}
// 等主持人说完话
export function flow(t) {
  const { g } = t;
  for (let i = 0; i < 50; i++) {
    if (g.say.id !== t.heard) { t.heard = g.say.id; t.said.push(...g.say.lines); }
    if (!g.cur || g.cur.t !== 'say') return t;
    t.now = g.cur.until;
    tick(g, t.now);
  }
  throw new Error('话说不完');
}
export const ask = (t, s) => view(t.g, s).ask;
export function act(t, s, btn, x) {
  const q = ask(t, s);
  answer(t.g, s, { id: q.id, k: q.k, btn, pick: x ? [x] : [] }, t.now);
  return flow(t);
}
export const name = (t, aide) => act(t, t.g.chair, 'ok', aide);
// yes 是投赞成的人；不写就是全部赞成
export function vote(t, yes = t.g.order) { for (const s of waiting(t.g)) act(t, s, yes.includes(s) ? 'yes' : 'no'); return t; }
export const elect = (t, aide) => vote(name(t, aide));
// 一整届：提名、全票通过、压下第 i 道、颁布第 j 道
export function round(t, aide, i = 1, j = 1) { elect(t, aide); act(t, t.g.chair, 'ok', i); return act(t, t.g.aide, 'ok', j); }
// 投不通过
export function reject(t, aide) { name(t, aide || ask(t, t.g.chair).from[0]); return vote(t, []); }
