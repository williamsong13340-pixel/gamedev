// 测试用的机器人：随机但合法地回答所有问题，能在一秒内打完几百局。
import { newGame, answer, tick, skip, view, waiting, dayAct, GameError } from '../web/core/engine.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const seed4 = r => [r() * 4294967296, r() * 4294967296, r() * 4294967296, r() * 4294967296].map(x => x | 0);

// 打完一局。hooks.step(g, now) 在每一步之后调用，用来检查不变量；hooks.choose 可以换成更聪明的打法
export function play({ n = 6, roles, rules, r, hooks = {}, g: given }) {
  let now = 1000;
  const g = given || newGame({ names: Array.from({ length: n }, (_, i) => `玩家${i + 1}`), roles, rules, seed: seed4(r), now });
  for (let i = 0; i < 6000; i++) {
    if (g.over && !g.cur) return { g, steps: i, now };
    if (hooks.step) hooks.step(g, now);
    const who = waiting(g);
    if (who.length && r() > 0.02) {
      const s = who[Math.floor(r() * who.length)];
      const ask = view(g, s).ask;
      if (!ask) throw new Error(`座位 ${s} 该行动却没有问题 ${g.stage}`);
      const a = hooks.choose ? hooks.choose(g, s, ask, r) : randomAnswer(ask, r);
      if (a) { answer(g, s, { id: ask.id, k: ask.k, ...a }, now); now += 50 + Math.floor(r() * 900); }
    }
    if (r() < 0.03) {
      for (const s of g.order) {
        const pw = view(g, s).power;
        if (pw && r() < 0.25) { dayAct(g, s, pw.k, pw.from[Math.floor(r() * pw.from.length)], now); break; }
      }
    }
    if (g.cur && g.cur.hold && !g.cur.until) skip(g, now);
    if (!waiting(g).length && g.cur) now = Math.max(now, g.cur.t === 'say' ? g.cur.until : g.cur.hold ? g.cur.until || now : g.cur.min);
    tick(g, now);
  }
  throw new Error(`打不完：第 ${g.round} 轮 ${g.stage} ${JSON.stringify(g.cur)}`);
}

export function randomAnswer(ask, r) {
  if (ask.k === 'knife' && r() < 0.3) return { btn: 'sel', pick: [ask.from[Math.floor(r() * ask.from.length)]] };
  if (ask.k === 'knife' && Object.values(ask.live).some(x => x.set) && r() < 0.8) { // 有时候偏偏选得不一样
    const t = Object.values(ask.live).find(x => x.set).s;
    return t ? { btn: 'ok', pick: [t] } : { btn: 'skip', pick: [] };
  }
  const usable = ask.btns.filter(b => !b.off && (b.n || 0) <= (ask.from || []).length);
  const main = usable.filter(b => b.id !== 'skip');
  const b = main.length && r() < 0.8 ? main[Math.floor(r() * main.length)] : usable[Math.floor(r() * usable.length)];
  const pool = [...(ask.from || [])];
  const pick = [];
  while (pick.length < (b.n || 0)) pick.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
  return { btn: b.id, pick };
}
export { GameError };
