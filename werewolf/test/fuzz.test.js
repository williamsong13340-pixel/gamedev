// 大量随机对局：每副板子、每种人数、随机规则，都要能正常打完，而且不泄露身份
import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARDS, OTHER_COUNTS, randomDeck } from '../web/core/boards.js';
import { checkDeck, view, campOf, pause, resume, waiting } from '../web/core/engine.js';
import { ROLES } from '../web/core/roles.js';
import { linesText } from '../web/core/lines.js';
import { play, rng } from './bots.js';

const N = +(process.env.GAMES || 12);
const cases = [...BOARDS.map(b => ({ name: b.name, roles: b.roles, rules: b.rules || {}, n: 6 })), ...Object.entries(OTHER_COUNTS).map(([k, r]) => ({ name: `${k}人`, roles: r, rules: {}, n: +k }))];
const someRules = (r, i) => ({ pace: i % 2 ? 'fast' : 'voice', win: i % 4 < 2 ? 'city' : 'edge', talk: i % 3 ? 'turns' : 'free', witchSelf: ['first', 'never', 'always'][i % 3], open: r() < 0.3, n1kill: r() < 0.8, parity: r() < 0.7, solo: r() < 0.3, hiddenSees: r() < 0.6 });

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
  for (const s of g.order) if (g.p[s].alive) { const { ask } = view(g, s); assert(ask, `${s} 号没有东西可点`); assert(wide(ask.title) <= 13 && ask.hint && wide(ask.hint) <= 21.5 && !/\n/.test(ask.hint), `会多出一行：${ask.title} / ${ask.hint}`); assert(!ask.team && !(['knife', 'meet', 'hidden', 'idle', 'nightmare', 'infect', 'charm'].includes(ask.k) && ask.marks), `${s} 号的手机上多出了同伴的标记`); (n[ask.btns.length] = n[ask.btns.length] || []).push(`${s}:${ask.k}`); }
  assert(Object.keys(n).length < 2, `按钮数量不一样 ${JSON.stringify(n)}`);
  // 魔术师那一步要选两个号码，别人也得选两个
  if (Object.values(b.items).some(l => l[0] && l[0].two)) for (const s of g.order) if (g.p[s].alive && g.order.filter(x => x !== s && g.p[x].alive).length > 1) assert(view(g, s).ask.btns.some(x => x.n === 2), `${s} 号只要选一个人`);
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
        unseen(g, s, a, b, c.name);
        compared++;
      },
    } });
  }
  assert(compared > 500, `只比较了 ${compared} 次`);
});

test('大家同时看手机，狼人再多，小字也只有一行', () => {
  let most = 0;
  for (const roles of ['wolf wolf wolf hidden wildchild seer witch guard villager villager', 'seed wolf wolf wolfking seer witch hunter guard villager villager', 'seed wolf wolf hidden seer witch guard villager villager villager', 'nightmare wolf wolf wolf wildchild seer witch villager villager villager', 'nightmare wolf wolf seed wildchild seer witch villager villager villager']) for (let i = 0; i < N * 6; i++) {
    const r = rng(i + 6e6); play({ n: 10, roles: roles.split(' '), rules: { ...someRules(r, i), pace: 'fast' }, r, hooks: { step(g) { sane(g); if (g.stage === 'night') most = Math.max(most, g.order.filter(s => g.p[s].alive && g.p[s].pack).length); } } });
  }
  assert(most >= 5, `最多只有 ${most} 只狼一起行动`);
});

test('互相不认识的狼：石像鬼、关掉“隐狼知道谁是狼人”的隐狼，看不出谁是狼人；狼人也看不出谁是他们', () => {
  const did = { hidden: 0, gargoyle: 0, pack: 0 };
  for (let i = 0; i < N * 30; i++) {
    const r = rng(i + 5e6);
    const roles = [...(i % 3 === 0 ? ['wolf', 'hidden', 'gargoyle'] : i % 3 === 1 ? ['wolf', 'wolfking', 'hidden'] : ['seed', 'gargoyle']), 'seer', 'witch', ...(i % 2 ? ['guard'] : ['hunter']), 'villager', 'villager', 'villager'];
    play({ n: roles.length, roles, rules: { ...someRules(r, i), open: false, hiddenSees: false }, r, hooks: { step(g) {
      if (g.over) return;
      const live = g.order.filter(x => g.p[x].alive); const is = (x, k) => g.p[x].role === k; const lone = x => is(x, 'hidden') || is(x, 'gargoyle');
      const known = s => new Set(view(g, s).me.facts.flatMap(f => (f.k === 'check' || f.k === 'role' ? [f.s] : [])));
      for (const s of live.filter(x => lone(x) || g.p[x].pack)) {
        if (r() > 0.25) continue;
        const k = known(s); const pool = live.filter(x => x !== s && !k.has(x));
        const a = pool.find(x => (lone(s) ? g.p[x].pack : lone(x))), b = pool.find(x => g.p[x].camp === 'good');
        if (!a || !b) continue;
        unseen(g, s, a, b, roles.join(' ')); did[lone(s) ? g.p[s].role : 'pack']++;
      }
    } } });
  }
  for (const k in did) assert(did[k] > 200, `${k} 只比较了 ${did[k]} 次`);
});
function unseen(g, s, a, b, name) {
  const h = JSON.parse(JSON.stringify(g));
  const swap = k => { [h.p[a][k], h.p[b][k]] = [h.p[b][k], h.p[a][k]]; };
  ['role', 'first', 'camp', 'pack', 'born', 'infected', 'chosen'].forEach(swap);
  if (h.lovers && s && !h.lovers.includes(s) && h.p[s].role !== 'cupid') h.lovers = null;
  const plain = x => JSON.parse(JSON.stringify(x));
  assert.deepEqual(plain(view(h, s)), plain(view(g, s)), `${name} 座位 ${s}（${s ? ROLES[g.p[s].role].name : '旁观'}）能看出 ${a}、${b} 的身份`);
}

test('随时暂停再继续：夜里总是先请大家闭眼，不露出任何人的画面，游戏照样打得完', () => {
  let nights = 0;
  for (let i = 0; i < N * 20; i++) {
    const r = rng(i + 7e6), q = rng(i + 8e6); const c = cases[i % cases.length];
    play({ n: c.n, roles: c.roles, rules: { ...someRules(r, i), ...c.rules }, r, hooks: { step(g, now) {
      sane(g); if (g.over || q() > 0.15) return;
      pause(g, now); resume(g, now);
      if (g.stage === 'night' && g.rules.pace === 'voice') { nights++; assert.deepEqual([waiting(g).length, g.say.lines], [0, ['night']]); }
    } } });
  }
  assert(nights > 300, `只停了 ${nights} 次`);
});
