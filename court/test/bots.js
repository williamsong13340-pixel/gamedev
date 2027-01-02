// 测试用：自动打完一局。choose 不给就随机乱点（但都合法），能在一秒内打完几百局
import { newGame, answer, tick, skip, view, waiting } from '../web/core/engine.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const seed4 = r => [r(), r(), r(), r()].map(x => (x * 4294967296) | 0);

export const someRules = r => ({ nameSec: r() < 0.3 ? 120 : 0, voteSec: r() < 0.3 ? 30 : 0, pickSec: r() < 0.3 ? 30 : 0, record: r() < 0.8, ghost: r() < 0.7, solo: r() < 0.3 });

export function randomAnswer(ask, r) {
  const b = ask.btns[Math.floor(r() * ask.btns.length)];
  return { btn: b.id, pick: b.n ? [ask.from[Math.floor(r() * ask.from.length)]] : [] };
}

// hooks.step(g, now) 在每一步之前调用，用来检查；hooks.choose(v, r) 换成别的打法
export function play({ n = 6, rules, r, hooks = {}, g: given }) {
  let now = 1000;
  const g = given || newGame({ names: Array.from({ length: n }, (_, i) => `玩家${i + 1}`), rules, seed: seed4(r), now });
  for (let i = 0; i < 9000; i++) {
    if (g.over && !g.cur) return { g, steps: i, now };
    if (hooks.step) hooks.step(g, now);
    const who = waiting(g);
    if (who.length && r() > (hooks.choose ? 0 : 0.02)) {
      const s = who[Math.floor(r() * who.length)];
      const v = view(g, s);
      if (!v.ask) throw new Error(`座位 ${s} 该行动却没有问题 ${g.stage}`);
      const a = (hooks.choose || ((x, q) => randomAnswer(x.ask, q)))(v, r);
      answer(g, s, { id: v.ask.id, k: v.ask.k, pick: [], ...a }, now);
      now += 50 + Math.floor(r() * 900);
    } else if (who.length && r() < 0.3) skip(g, now); // 偶尔有人一直不动，房主跳过
    if (g.cur && g.cur.hold) skip(g, now);
    while (g.cur && g.cur.t === 'say') { if (hooks.step) hooks.step(g, now); now = Math.max(now, g.cur.until); tick(g, now); } // 主持人说话的时候也要检查
    tick(g, now);
  }
  throw new Error(`打不完：第 ${g.round} 轮 ${g.stage} ${JSON.stringify(g.cur)}`);
}
