// 不该看的看不到：把某个座位不知道的东西全部偷偷换掉，他看到的画面必须一个字都不变
import test from 'node:test';
import assert from 'node:assert/strict';
import { view, waiting, answer } from '../web/core/engine.js';
import { decide } from '../web/core/bots.js';
import { play, rng, someRules } from './bots.js';

const N = +(process.env.GAMES || 60);
const mix = (arr, r) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const any = r => (r() < 0.5 ? 'good' : 'bad');
const plain = x => JSON.parse(JSON.stringify(x));

// 复制一份，换掉 s 不知道的一切
function veil(g, s, r) {
  const h = plain(g);
  const me = h.p[s];
  // 身份：忠臣（还有 7 人以上的奸相）不知道别人是谁；查过的人只知道是哪一边
  const blind = !me || me.role === 'zhong' || (me.role === 'xiang' && g.n > 6);
  if (blind) {
    const camp = {};
    if (me) for (const e of g.past) if (e.chair === s && e.secret && e.secret.camp) camp[e.power.s] = e.secret.camp;
    const side = x => (g.p[x].role === 'zhong' ? 'good' : 'bad');
    const free = g.order.filter(x => x !== s);
    for (let t = 0; t < 40; t++) { // 换到和他查到的结果不矛盾为止
      const roles = mix(free.map(x => g.p[x].role), r);
      if (free.every((x, i) => !camp[x] || camp[x] === (roles[i] === 'zhong' ? 'good' : 'bad'))) { free.forEach((x, i) => { h.p[x].role = roles[i]; }); break; }
    }
    assert(free.every(x => !camp[x] || camp[x] === (h.p[x].role === 'zhong' ? 'good' : 'bad')) && side);
  }
  // 奏折：还没抽的、压下的，都不知道
  h.deck = h.deck.map(() => any(r));
  h.drop = h.drop.map(() => any(r));
  h.titles = { good: mix(h.titles.good, r), bad: mix(h.titles.bad, r) };
  h.rng = [1, 2, 3, 4].map(() => (r() * 4294967296) | 0);
  for (const e of h.past) {
    const x = e.secret;
    if (!x) continue;
    if (e.chair === s && s) { if (x.chose !== undefined) x.chose = 1 - x.chose; continue; } // 掌印的人不知道宰相怎么想的，只看得到颁布了什么
    if (e.aide === s && s && x.hand) { x.cards = [any(r), any(r), any(r)]; x.held = Math.floor(r() * 3); } else Object.assign(x, { cards: [any(r), any(r), any(r)], ...(x.held !== undefined && { held: Math.floor(r() * 3) }), ...(x.hand && { hand: [any(r), any(r)] }), ...(x.chose !== undefined && { chose: Math.floor(r() * 2) }) });
    if (x.peek) x.peek = [any(r), any(r), any(r)];
    if (x.camp) x.camp = any(r);
  }
  // 正在投的票，只知道自己的
  if (h.ballot) for (const x in h.ballot) if (+x !== s) h.ballot[x] = r() < 0.5 ? 1 : 0;
  // 正在看结果的那一步里也有答案
  if (h.cur && h.cur.items) for (const x in h.cur.items) if (+x !== s) for (const it of h.cur.items[x]) if (it.camp) it.camp = any(r);
  return h;
}

test('偷偷换掉我不知道的一切，我看到的画面不变', () => {
  let n = 0; const at = {};
  for (let i = 0; i < N * 12; i++) {
    const r = rng(i + 4e6); const q = rng(i + 5e6);
    play({ n: 5 + (i % 6), r, rules: { ...someRules(r), ghost: false }, hooks: { ...(i % 3 && { choose: decide }), step(g) {
      if (g.over || q() > 0.3) return;
      const s = Math.floor(q() * (g.n + 1));
      assert.deepEqual(plain(view(veil(g, s, q), s)), plain(view(g, s)), `第 ${g.round} 轮 ${g.stage}，${s} 号（${s ? g.p[s].role : '旁观'}）`);
      n++; at[g.stage] = (at[g.stage] || 0) + 1;
    } } });
  }
  assert(n > 2000, `只比较了 ${n} 次`);
  for (const k of ['deal', 'name', 'vote', 'tally', 'draw', 'issue', 'veto', 'laid', 'peek', 'check', 'told', 'pass', 'exile', 'exiled']) assert(at[k] > 10, `${k} 只比较了 ${at[k]} 次`);
});

test('被流放的人能看所有身份；关掉以后不能', () => {
  let n = 0;
  for (let i = 0; i < N; i++) for (const ghost of [true, false]) {
    const r = rng(i + 6e6);
    play({ n: 6, r, rules: { ghost }, hooks: { choose: decide, step(g) { if (g.over) return; for (const s of g.order) { const v = view(g, s); assert.equal(!!v.ghost, ghost && !g.p[s].alive); if (v.ghost) n++; assert(!v.seats.some(x => x.role)); } } } });
  }
  assert(n > 20);
});

test('一步一步地玩：轮到谁，只有谁的手机上有问题', () => {
  for (let i = 0; i < N; i++) { const r = rng(i + 9e6); play({ n: 5 + (i % 6), r, hooks: { step(g) { const w = waiting(g); for (const s of g.order) assert.equal(!!view(g, s).ask, !g.over && w.includes(s)); assert.equal(view(g, 0).ask, undefined); } } }); }
  assert(answer);
});
