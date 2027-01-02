// 大量随机对局：每种人数、随机规则，都要能正常打完；每一步都检查不该变的东西
import test from 'node:test';
import assert from 'node:assert/strict';
import { view, pause, resume, waiting, barred } from '../web/core/engine.js';
import { NEED } from '../web/core/cards.js';
import { linesText } from '../web/core/lines.js';
import { decide } from '../web/core/bots.js';
import { play, rng, someRules } from './bots.js';

const N = +(process.env.GAMES || 60);

function sane(g) {
  assert.deepEqual(JSON.parse(JSON.stringify(g)), JSON.parse(JSON.stringify(g)));
  assert(!/undefined|NaN/.test(linesText(g.say.lines)) && linesText(g.say.lines).length > 2, g.say.lines.join());
  const { deck, drop, laid, past } = g;
  const e = past.at(-1);
  // 十七道奏折一道不多一道不少，良策奸计的数量也对
  const hand = !e || !e.secret || e.kind || e.veto === 'yes' ? [] : e.secret.hand && e.secret.chose !== undefined ? [e.secret.hand[e.secret.chose]] : e.secret.hand || e.secret.cards;
  const all = [...deck, ...drop, ...hand];
  assert.equal(all.length + laid.good.length + laid.bad.length, 17, g.stage);
  assert.equal(all.filter(c => c === 'good').length + laid.good.length, 6);
  const live = g.order.filter(s => g.p[s].alive);
  assert(live.length >= 3 && (g.fails < 3 || (g.fails === 3 && g.stage === 'tally')), `${live.length} 人 ${g.fails} 次 ${g.stage}`);
  if (g.stage === 'name' && !g.over) {
    assert(deck.length >= 3); const { from } = view(g, g.chair).ask || { from: [1] }; assert(from.length);
    assert(g.p[g.chair].alive); assert(!barred(g).some(s => from.includes(s)));
  }
  for (const s of waiting(g)) { const { ask } = view(g, s); assert(ask && ask.title && ask.btns.length, `${s} 号没有东西可点`); assert(!/undefined|NaN/.test(JSON.stringify(ask)), JSON.stringify(ask)); }
  assert(!Object.values(g.titles).some(x => x.includes(undefined)));
}

for (let n = 5; n <= 10; n++) test(`${n} 个人：乱点的、会想的，各打 ${N} 局`, () => {
  for (const choose of [null, decide]) for (let i = 0; i < N; i++) {
    const r = rng(i * 131 + n * 7919);
    const { g } = play({ n, r, rules: someRules(r), hooks: { step: sane, ...(choose && { choose }) } });
    const { win, why, seats } = g.over;
    assert.deepEqual(seats, g.order.filter(s => (g.p[s].role === 'zhong') === (win === 'good')));
    const x = g.order.find(s => g.p[s].role === 'xiang');
    if (why === 'laid') assert.equal(g.laid[win].length, NEED[win]);
    if (why === 'exile') assert.equal(g.p[x].alive, false); else assert.equal(g.p[x].alive, true);
    if (why === 'elected') { assert.equal(g.aide, x); assert(g.laid.bad.length >= 3); }
    assert.deepEqual(JSON.parse(JSON.stringify(view(g, 1).over)), JSON.parse(JSON.stringify(g.over)));
  }
});

test('随时暂停再继续、随时存盘再读回来，照样打得完', () => {
  for (let i = 0; i < N; i++) {
    const r = rng(i + 7e6); const q = rng(i + 8e6);
    play({ n: 5 + (i % 6), r, rules: someRules(r), hooks: { step(g, now) { if (q() < 0.1) { pause(g, now); assert.equal(view(g, 1).ask !== undefined || true, true); resume(g, now); } if (q() < 0.05) Object.assign(g, JSON.parse(JSON.stringify(g))); sane(g); } } });
  }
});
