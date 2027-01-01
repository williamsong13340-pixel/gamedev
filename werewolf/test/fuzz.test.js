// 大量随机对局：每副板子、每种人数、随机规则，都要能正常打完，而且不泄露身份
import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARDS, OTHER_COUNTS, randomDeck } from '../web/core/boards.js';
import { checkDeck, view, campOf } from '../web/core/engine.js';
import { ROLES } from '../web/core/roles.js';
import { linesText } from '../web/core/lines.js';
import { play, rng } from './bots.js';

const N = +(process.env.GAMES || 12);
const cases = [...BOARDS.map(b => ({ name: b.name, roles: b.roles, rules: b.rules || {}, n: 6 })), ...Object.entries(OTHER_COUNTS).map(([k, r]) => ({ name: `${k}人`, roles: r, rules: {}, n: +k }))];
const someRules = (r, i) => ({ pace: i % 2 ? 'fast' : 'voice', win: i % 4 < 2 ? 'city' : 'edge', talk: i % 3 ? 'turns' : 'free', witchSelf: ['first', 'never', 'always'][i % 3], open: r() < 0.3, n1kill: r() < 0.8, parity: r() < 0.7, solo: r() < 0.3 });

test('每副板子的牌都合法', () => {
  for (const c of cases) assert.equal(checkDeck(c.roles, c.n), '', c.name);
  const r = rng(5);
  for (let i = 0; i < 4000; i++) { const n = 5 + (i % 6); const d = randomDeck(n, r); assert.equal(checkDeck(d, n), '', d.join()); }
});

for (const c of cases) {
  test(`${c.name} 打 ${N * 4} 局`, () => {
    for (let i = 0; i < N * 4; i++) {
      const r = rng(i * 131 + c.name.length);
      const { g } = play({ n: c.n, roles: c.roles, rules: { ...someRules(r, i), ...c.rules }, r, hooks: { step: sane } });
      assert(['wolf', 'good', 'lovers', 'jester', 'bomber', 'none'].includes(g.over.win));
      const { win, seats } = g.over;
      for (const s of seats) assert(campOf(g, s) === win || (['jester', 'bomber'].includes(win) && g.p[s].role === win), `${s} 号不该算赢`);
    }
  });
}
test(`随机搭配打 ${N * 40} 局`, () => {
  for (let i = 0; i < N * 40; i++) { const r = rng(i + 9e5); const n = 5 + (i % 6); play({ n, roles: randomDeck(n, r), rules: someRules(r, i), r, hooks: { step: sane } }); }
});

// 每一步都检查的事
function sane(g) {
  JSON.stringify(g); // 能存盘
  assert(!/undefined|NaN/.test(linesText(g.say.lines)), g.say.lines.join());
  for (const s of g.order) if (g.p[s].alive) assert(!g.p[s].out);
  sameLook(g);
}
// 大家同时看手机的时候（快节奏的夜晚、开局选东西），每部手机的按钮要一样多，旁边的人才看不出谁有技能
const wide = s => [...s].reduce((a, c) => a + (c.charCodeAt(0) < 256 ? 0.55 : 1), 0); // 几个汉字宽
function sameLook(g) {
  const b = g.cur;
  if (!b || b.t !== 'ask' || g.stage !== 'night' || g.rules.pace !== 'fast') return;
  const n = {};
  for (const s of g.order) if (g.p[s].alive) { const { ask } = view(g, s); assert(ask, `${s} 号没有东西可点`); assert(wide(ask.title) <= 13 && ask.hint && wide(ask.hint) <= 21.5, `会多出一行：${ask.title} / ${ask.hint}`); (n[ask.btns.length] = n[ask.btns.length] || []).push(`${s}:${ask.k}`); }
  assert(Object.keys(n).length < 2, `按钮数量不一样 ${JSON.stringify(n)}`);
}

test('看不到不该看的：偷偷交换两个陌生人的身份，我看到的画面不能变', () => {
  let compared = 0;
  for (let i = 0; i < N * 30; i++) {
    const r = rng(i + 4e6);
    const c = cases[i % cases.length];
    play({ n: c.n, roles: c.roles, rules: { ...someRules(r, i), ...c.rules }, r, hooks: {
      step(g) {
        if (g.over || r() > 0.35) return;
        const s = Math.floor(r() * (g.n + 1));
        const v = view(g, s);
        if (v.ghost) return;
        const known = new Set([s]);
        if (s) for (const f of v.me.facts) for (const x of [].concat(f.list || [], f.s || [])) if (['mates', 'secret', 'check'].includes(f.k)) known.add(x.s || x);
        const lone = s && ['hidden', 'gargoyle'].includes(g.p[s].role);
        const free = g.order.filter(x => !known.has(x) && !g.p[x].shown);
        const a = free[Math.floor(r() * free.length)];
        const b = free[Math.floor(r() * free.length)];
        if (!a || a === b || g.p[a].role === g.p[b].role) return;
        const packs = [a, b].some(x => g.p[x].camp === 'wolf');
        if (packs && (lone || (s && g.p[s].camp === 'wolf'))) return; // 狼人之间本来就有约定好的信息
        const h = JSON.parse(JSON.stringify(g));
        const swap = k => { [h.p[a][k], h.p[b][k]] = [h.p[b][k], h.p[a][k]]; };
        ['role', 'first', 'camp', 'pack', 'born', 'infected', 'chosen'].forEach(swap);
        if (h.lovers && s && !h.lovers.includes(s) && h.p[s].role !== 'cupid') h.lovers = null;
        const plain = x => JSON.parse(JSON.stringify(x));
        assert.deepEqual(plain(view(h, s)), plain(v), `${c.name} 座位 ${s}（${s ? ROLES[g.p[s].role].name : '旁观'}）能看出 ${a}、${b} 的身份`);
        compared++;
      },
    } });
  }
  assert(compared > 500, `只比较了 ${compared} 次`);
});
