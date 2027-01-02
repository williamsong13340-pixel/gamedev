// 规则：照着通行的玩法一条一条验
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, answer, skip, pause, resume, tick, view, waiting, barred, GameError, RULES } from '../web/core/engine.js';
import { split, powers, PILE, TITLES } from '../web/core/cards.js';
import { configure } from '../web/core/config.js';
import { allLineKeys, lineText } from '../web/core/lines.js';
import { table, flow, act, ask, name, vote, elect, round, reject, cards } from './kit.js';

const names = n => Array.from({ length: n }, (_, i) => `玩家${i + 1}`);

test('身份数量：5 到 10 个人', () => {
  const want = { 5: [3, 1], 6: [4, 1], 7: [4, 2], 8: [5, 2], 9: [5, 3], 10: [6, 3] };
  for (let n = 5; n <= 10; n++) {
    const g = newGame({ names: names(n), seed: [n, 2, 3, 4] });
    const c = { zhong: 0, chen: 0, xiang: 0 };
    for (const s of g.order) c[g.p[s].role]++;
    assert.deepEqual([c.zhong, c.chen, c.xiang], [...want[n], 1]);
    assert.deepEqual(split(n), { zhong: want[n][0], chen: want[n][1], xiang: 1 });
    assert.equal(g.deck.length, 17); assert.equal(g.deck.filter(x => x === 'good').length, 6);
  }
  for (const n of [0, 4, 11]) assert.throws(() => newGame({ names: names(n) }), GameError);
});

test('谁认识谁：5、6 人互相认识；7 人以上奸相不知道谁是奸臣', () => {
  for (const [roles, knows] of [['zzzcx', true], ['zzzzcx', true], ['zzzzccx', false], ['zzzzzccx', false], ['zzzzzcccx', false], ['zzzzzzcccx', false]]) {
    const t = table({ roles }); const n = roles.length; const me = s => view(t.g, s).me;
    const team = [...roles].map((r, i) => (r === 'z' ? 0 : i + 1)).filter(Boolean);
    for (let s = 1; s <= n; s++) {
      const m = me(s).mates.map(x => x.s);
      if (roles[s - 1] === 'z') assert.deepEqual(m, []);
      if (roles[s - 1] === 'c') { assert.deepEqual(m, team.filter(x => x !== s)); assert.equal(me(s).mates.find(x => x.s === n).role, 'xiang'); }
      if (roles[s - 1] === 'x') { assert.deepEqual(m, knows ? team.filter(x => x !== s) : []); assert.equal(me(s).lone, !knows); }
    }
  }
});

test('第一个掌印的人是随机的，之后按座位顺序', () => {
  const seen = new Set();
  for (let i = 0; i < 200; i++) { const g = newGame({ names: names(6), seed: [i, 7, 7, 7] }); for (const s of g.order) answer(g, s, { id: g.no, btn: 'ok' }, 0); tick(g, 1e6); seen.add(g.chair); }
  assert.equal(seen.size, 6);
  const t = table({ first: 5 }); const order = [];
  for (let i = 0; i < 2; i++) { order.push(t.g.chair); reject(t); } order.push(t.g.chair); assert.deepEqual(order, [5, 6, 1]);
});

test('提名：不能提名自己和上一任；没通过的那次不算上一任', () => {
  const t = table({ deck: 'ggb' }); assert.deepEqual(ask(t, 1).from, [2, 3, 4, 5, 6]);
  round(t, 3); // 1 掌印，3 宰相
  assert.equal(t.g.chair, 2); assert.deepEqual(barred(t.g), [3, 1]); assert.deepEqual(ask(t, 2).from, [4, 5, 6]); assert.deepEqual(ask(t, 2).off, { 1: '上一任', 3: '上一任' });
  assert.throws(() => name(t, 3), /不能选/); assert.throws(() => name(t, 2), /不能选/);
  reject(t, 4); // 2 提名 4，没通过
  assert.equal(t.g.chair, 3); assert.deepEqual(ask(t, 3).from, [2, 4, 5, 6]); // 上一任还是 1 和 3
  assert.deepEqual(view(t.g, 5).barred, [1]);
});
test('只剩五个人：只有上一任宰相不能提名，上一任掌印的人可以', () => {
  const t = table({ roles: 'zzzcx', deck: 'ggb' }); round(t, 3); assert.deepEqual(ask(t, 2).from, [1, 4, 5]);
  const u = table({ roles: 'zzzzcx', deck: 'bbb', bad: 3 }); round(u, 2); act(u, 1, 'ok', 3); // 六个人流放掉一个，剩五个
  assert.equal(u.g.chair, 2); assert.deepEqual(barred(u.g), [2]); assert.deepEqual(ask(u, 2).from, [1, 4, 5, 6]);
});

test('投票：超过一半才通过，打平不通过', () => {
  let t = table(); vote(name(t, 2), [1, 2, 3]); assert.equal(t.g.past[0].pass, false); assert.equal(t.g.fails, 1); assert.equal(t.g.chair, 2);
  t = table(); vote(name(t, 2), [1, 2, 3, 4]); assert.equal(t.g.past[0].pass, true); assert.equal(t.g.stage, 'draw');
  t = table({ roles: 'zzzcx' }); vote(name(t, 2), [1, 2]); assert.equal(t.g.past[0].pass, false);
  t = table({ roles: 'zzzcx' }); vote(name(t, 2), [1, 2, 3]); assert.equal(t.g.past[0].pass, true);
});
test('投票没齐以前，谁也看不到别人投了什么，只看得到谁投好了', () => {
  const t = table(); name(t, 2); act(t, 3, 'yes'); act(t, 4, 'no');
  for (let s = 0; s <= 6; s++) { const v = view(t.g, s); assert.deepEqual(v.done, [3, 4]); assert.equal(v.tally, null); assert(!JSON.stringify(v).includes('ballot')); assert.equal(v.past[0].votes, undefined); }
  for (const s of [1, 2, 5, 6]) act(t, s, 'yes');
  assert.deepEqual(view(t.g, 0).tally.votes, { 1: 1, 2: 1, 3: 1, 4: 0, 5: 1, 6: 1 });
});

test('掌印的人三道里压下一道，宰相两道里颁布一道，别人什么都看不到', () => {
  const t = table({ deck: 'gbb' }); elect(t, 2);
  assert.deepEqual(ask(t, 1).cards, cards('gbb')); assert.equal(ask(t, 2), undefined);
  for (const s of [0, 2, 3, 6]) assert(!('cards' in (view(t.g, s).ask || {})));
  act(t, 1, 'ok', 1); // 压下良策
  assert.deepEqual(ask(t, 2).cards, cards('bb')); assert.equal(ask(t, 2).btns.length, 1);
  assert.deepEqual(view(t.g, 1).me.facts, [{ k: 'drew', r: 1, aide: 2, cards: cards('gbb'), held: 0 }]);
  assert.deepEqual(view(t.g, 2).me.facts, [{ k: 'got', r: 1, chair: 1, cards: cards('bb'), chose: undefined, veto: undefined }]);
  act(t, 2, 'ok', 2);
  assert.equal(t.g.laid.bad.length, 1); assert.equal(t.g.deck.length, 14); assert.equal(t.g.drop.length, 2); assert.deepEqual([...t.g.drop].sort(), cards('bg'));
  const v = view(t.g, 0); assert.equal(v.fresh.kind, 'bad'); assert.equal(v.past[0].kind, 'bad'); assert.equal(v.past[0].secret, undefined); assert(!/secret|held|hand/.test(JSON.stringify(v)));
});
test('颁布以后才有名字，抽到的时候只知道是良策还是奸计', () => {
  const t = table({ deck: 'gbb' }); elect(t, 2); assert(ask(t, 1).cards.every(c => c === 'good' || c === 'bad'));
  act(t, 1, 'ok', 2); act(t, 2, 'ok', 1); assert(TITLES.good[view(t.g, 0).fresh.title]); assert.deepEqual(view(t.g, 0).laid, { good: [t.g.laid.good[0]], bad: [] });
});

test('连续三次没通过：最上面一道直接颁布，不给本事，上一任的限制取消，重新数', () => {
  const t = table({ deck: 'ggb bbb', bad: 2 }); round(t, 3); // 先有一届上一任
  assert.equal(t.g.laid.good.length, 1); reject(t); reject(t); assert.equal(t.g.fails, 2); assert(t.said.includes('no2')); reject(t);
  assert(t.said.includes('chaos')); assert.equal(t.g.laid.bad.length, 3); assert.equal(t.g.fails, 0); assert.deepEqual(barred(t.g), []);
  assert.equal(t.g.stage, 'name'); assert(t.said.includes('danger')); assert.equal(t.g.past.at(-2).chaos, true); assert.equal(t.g.past.at(-2).power, undefined); // 六个人第三道奸计本来可以先看奏折
  assert.equal(ask(t, t.g.chair).from.length, 5);
});

test('本事：看人数，也看是第几道奸计', () => {
  const want = { 5: ['', '', 'peek', 'exile', 'exile'], 6: ['', '', 'peek', 'exile', 'exile'], 7: ['', 'check', 'pass', 'exile', 'exile'], 8: ['', 'check', 'pass', 'exile', 'exile'], 9: ['check', 'check', 'pass', 'exile', 'exile'], 10: ['check', 'check', 'pass', 'exile', 'exile'] };
  const roles = { 5: 'zzzcx', 6: 'zzzzcx', 7: 'zzzzccx', 8: 'zzzzzccx', 9: 'zzzzzcccx', 10: 'zzzzzzcccx' };
  for (let n = 5; n <= 10; n++) for (let k = 0; k < 5; k++) {
    const t = table({ roles: roles[n], deck: 'bbb', bad: k }); round(t, 2);
    assert.equal(t.g.stage, want[n][k] || 'name', `${n} 人第 ${k + 1} 道`); if (want[n][k]) assert.equal(t.g.step.seat, 1); assert.equal(powers(n)[k], want[n][k]);
  }
  const t = table({ deck: 'ggg', bad: 3 }); round(t, 2); assert.equal(t.g.stage, 'name'); // 良策不给本事
});
test('先看奏折：看到的就是下一个人抽到的，别人不知道', () => {
  const t = table({ deck: 'bbb gbg', bad: 2 }); round(t, 2); assert.equal(t.g.stage, 'peek'); assert.deepEqual(ask(t, 1).cards, cards('gbg'));
  act(t, 1, 'ok'); assert.deepEqual(view(t.g, 1).me.facts.at(-1), { k: 'peek', r: 1, cards: cards('gbg') }); assert.equal(view(t.g, 3).me.facts.length, 0);
  elect(t, 3); assert.deepEqual(ask(t, 2).cards, cards('gbg')); assert.deepEqual(view(t.g, 0).past[0].power, { k: 'peek' });
});
test('查底细：奸相也显示奸党；每个人只能被查一次；大家知道查了谁，不知道结果', () => {
  const t = table({ roles: 'zzzzzcccx', deck: 'bbb bbb' }); round(t, 2); assert.equal(t.g.stage, 'check');
  act(t, 1, 'ok', 9); assert.match(ask(t, 1).title, /9 号是奸党/); assert(t.said.includes('checked:9')); assert.doesNotMatch(ask(t, 1).title, /奸相/);
  const v = view(t.g, 3); assert.deepEqual(v.past[0].power, { k: 'check', s: 9 }); assert(!JSON.stringify(v).includes('camp":"bad')); assert.equal(v.seats[8].checked, true);
  act(t, 1, 'ok'); round(t, 3); assert.equal(t.g.stage, 'check'); assert(!ask(t, 2).from.includes(9)); assert.deepEqual(ask(t, 2).off, { 9: '查过了' });
  act(t, 2, 'ok', 1); assert.match(ask(t, 2).title, /1 号是忠臣/); assert.deepEqual(view(t.g, 2).me.facts.filter(f => f.k === 'check'), [{ k: 'check', r: 2, s: 1, camp: 'good' }]);
});
test('传印：指定的人下一轮掌印，之后接着原来的顺序，不跳过任何人', () => {
  let t = table({ roles: 'zzzzccx', deck: 'bbb', bad: 2 }); round(t, 3); assert.equal(t.g.stage, 'pass'); assert.deepEqual(ask(t, 1).from, [2, 3, 4, 5, 6, 7]); // 上一任也能选
  act(t, 1, 'ok', 5); assert.equal(t.g.chair, 5); assert.equal(t.g.past.at(-1).guest, true); reject(t, 6); assert.equal(t.g.chair, 2); reject(t, 6); assert.equal(t.g.chair, 3);
  t = table({ roles: 'zzzzccx', deck: 'bbb', bad: 2 }); round(t, 3); act(t, 1, 'ok', 2); assert.equal(t.g.chair, 2); reject(t, 6); assert.equal(t.g.chair, 2); // 选了本来就排在后面的人：他连着两次
});
test('流放：不是奸相就继续，不说他是什么身份；他不能投票、不能提名、不再轮到', () => {
  const t = table({ roles: 'zzzzcx', deck: 'bbb', bad: 3 }); round(t, 3); assert.equal(t.g.stage, 'exile'); act(t, 1, 'ok', 2);
  assert(t.said.includes('exiled:2')); assert(t.said.includes('notxiang')); assert.equal(t.g.chair, 3); const v = view(t.g, 4); assert.equal(v.seats[1].alive, false); assert.equal(v.seats[1].role, undefined);
  assert(!ask(t, 3).from.includes(2)); name(t, 4); assert.deepEqual(waiting(t.g), [1, 3, 4, 5, 6]); assert.equal(ask(t, 2), undefined); assert.throws(() => answer(t.g, 2, { id: t.g.no, btn: 'yes' }, t.now), /现在不用你操作/);
  assert.equal(view(t.g, 2).ghost.length, 6); assert.equal(view(t.g, 4).ghost, undefined);
});
test('流放的正是奸相：忠臣马上赢', () => {
  const t = table({ deck: 'bbb', bad: 3 }); round(t, 2); act(t, 1, 'ok', 6);
  assert(t.said.includes('wasxiang')); assert.deepEqual([t.g.over.win, t.g.over.why, t.g.over.seats], ['good', 'exile', [1, 2, 3, 4]]); assert.equal(t.said.at(-1), 'win_good');
});

test('三道奸计以后，奸相当上宰相，奸党马上赢；两道的时候当上宰相没事，也不会说出来', () => {
  let t = table({ bad: 3 }); elect(t, 6); assert.deepEqual([t.g.over.win, t.g.over.why, t.g.over.seats], ['bad', 'elected', [5, 6]]); assert(t.said.includes('isxiang:6'));
  t = table({ bad: 2 }); elect(t, 6); assert.equal(t.g.over, null); assert.equal(t.g.stage, 'draw'); assert(!t.said.some(x => /xiang|clear/.test(x))); assert.equal(view(t.g, 0).seats[5].cleared, undefined);
  t = table({ bad: 3 }); reject(t, 6); assert.equal(t.g.over, null); // 没通过不算
});
test('三道奸计以后，当上宰相的人不是奸相，大家都会知道', () => {
  const t = table({ bad: 3 }); elect(t, 5); assert(t.said.includes('clear:5')); assert.equal(view(t.g, 0).seats[4].cleared, true); assert.equal(view(t.g, 0).past[0].clear, true); assert.equal(t.g.stage, 'draw');
});
test('奸相掌印不算赢', () => { const t = table({ bad: 3, first: 6 }); elect(t, 1); assert.equal(t.g.over, null); });

test('五道良策忠臣赢，六道奸计奸党赢；朝局大乱颁布的也算', () => {
  let t = table({ deck: 'gbb', good: 4 }); round(t, 2, 2); assert.deepEqual([t.g.over.win, t.g.over.why], ['good', 'laid']); assert.equal(t.said.at(-2), 'good:5');
  t = table({ deck: 'bbb', bad: 5 }); round(t, 2); assert.deepEqual([t.g.over.win, t.g.over.why], ['bad', 'laid']);
  t = table({ deck: 'g', good: 4, fails: 2 }); reject(t); assert.equal(t.g.over.win, 'good'); assert.equal(t.g.past[0].chaos, true);
  t = table({ deck: 'b', bad: 5, fails: 2 }); reject(t); assert.equal(t.g.over.win, 'bad');
});

test('都压下：第五道奸计以后才能请求；同意就都压下，算一次没通过', () => {
  let t = table({ deck: 'bbb', bad: 4 }); elect(t, 2); act(t, 1, 'ok', 1); assert.equal(ask(t, 2).btns.length, 1);
  t = table({ deck: 'bbb', bad: 5 }); elect(t, 2); act(t, 1, 'ok', 1); assert.deepEqual(ask(t, 2).btns.map(b => b.id), ['ok', 'veto']);
  act(t, 2, 'veto'); assert.equal(t.g.stage, 'veto'); assert.match(ask(t, 1).title, /2 号想把两道都压下/); assert.equal(ask(t, 2), undefined);
  act(t, 1, 'yes'); assert.equal(t.g.fails, 1); assert.equal(t.g.laid.bad.length, 5); assert.equal(t.g.chair, 2); assert(t.said.includes('vetoyes')); assert.deepEqual(barred(t.g), [2, 1]); // 这一届还是算上一任
  assert.equal(view(t.g, 0).past[0].veto, 'yes'); assert.equal(view(t.g, 0).past[0].kind, undefined);
});
test('掌印的人不同意都压下：宰相必须颁布一道，不能再请求', () => {
  const t = table({ deck: 'bbg', bad: 5 }); elect(t, 2); act(t, 1, 'ok', 1); act(t, 2, 'veto'); act(t, 1, 'no'); assert(t.said.includes('vetono'));
  assert.deepEqual(ask(t, 2).btns.map(b => b.id), ['ok']); act(t, 2, 'ok', 2); assert.equal(t.g.laid.good.length, 1); assert.equal(t.g.fails, 0);
});
test('选出宰相并不会清零，颁布了才清零：两次没通过，再加一次都压下，就是朝局大乱', () => {
  const t = table({ deck: 'bbb g', bad: 5, fails: 2 }); elect(t, 2); assert.equal(t.g.fails, 2); act(t, 1, 'ok', 1); act(t, 2, 'veto'); act(t, 1, 'yes');
  assert(t.said.includes('chaos')); assert.equal(t.g.laid.good.length, 1); assert.equal(t.g.fails, 0); assert.equal(t.g.past[0].chaos, true); assert.equal(t.g.past[0].veto, 'yes'); assert.deepEqual(barred(t.g), []);
});

test('剩下不到三道就和压下的一起重新洗；先看奏折、下一轮抽奏折都够三道', () => {
  const t = table({ roles: 'zzzzzccx' }); const seen = [];
  for (let i = 0; i < 9 && !t.g.over; i++) {
    const { chair } = t.g; elect(t, ask(t, chair).from[0]); if (t.g.over) break;
    act(t, chair, 'ok', 1); act(t, t.g.aide, 'ok', 1); if (t.g.over) break;
    while (t.g.stage !== 'name' && !t.g.over) { const s = waiting(t.g)[0]; const q = ask(t, s); const good = (q.from || []).filter(x => t.g.p[x].role === 'zhong'); act(t, s, q.btns[0].id, q.btns[0].n ? good[0] : 0); }
    assert(t.g.deck.length >= 3); assert.equal(t.g.deck.length + t.g.drop.length + t.g.laid.good.length + t.g.laid.bad.length, 17); seen.push(!!t.g.past[i].mixed);
  }
  assert(seen.includes(true)); assert.deepEqual(seen.slice(0, 4), [false, false, false, false]); assert.equal(seen[4], true); // 抽了五次，17 - 15 = 2
});

test('房主跳过、时间到：没投的算反对，其余随机，游戏接着走', () => {
  const t = table(); skip(t.g, t.now); flow(t); assert.equal(t.g.stage, 'vote'); act(t, 1, 'yes'); skip(t.g, t.now); flow(t); assert.deepEqual(t.g.past[0].absent, [2, 3, 4, 5, 6]); assert.equal(t.g.past[0].pass, false); assert.deepEqual(view(t.g, 0).past[0].votes, { 1: 1, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 });
  elect(t, 3); skip(t.g, t.now); flow(t); assert.equal(t.g.stage, 'issue'); skip(t.g, t.now); flow(t); assert.equal(t.g.laid.good.length + t.g.laid.bad.length, 1);
  const u = table({ deck: 'bbb', bad: 3, rules: { pickSec: 30 } }); round(u, 2); assert(u.g.step.until > u.now); tick(u.g, u.g.step.until); flow(u); assert.equal(u.g.order.filter(s => !u.g.p[s].alive).length, 1);
  const d = table({ open: false }); skip(d.g, 0); flow(d); assert.equal(d.g.stage, 'name');
  const k = table({ roles: 'zzzzccx', deck: 'bbb', bad: 2 }); round(k, 2); skip(k.g, k.now); flow(k); assert.equal(k.g.chair, 2); assert.equal(k.g.past[0].power.s, undefined); // 没选就按座位顺序
});
test('限时：从话说完开始算；默认不限时', () => {
  assert.deepEqual([RULES.nameSec, RULES.voteSec, RULES.pickSec], [0, 0, 0]); assert.equal(table().g.step.until, 0);
  const t = table({ rules: { nameSec: 120, voteSec: 30 } }); const wait = t.g.step.until - t.g.say.at; assert(wait > 120e3 && wait < 135e3); name(t, 2); assert.equal(t.g.step.sec, 30);
  tick(t.g, t.g.step.until - 1); assert.equal(t.g.stage, 'vote'); tick(t.g, t.g.step.until); assert.equal(t.g.stage, 'tally');
});
test('暂停：停着的时候不能操作，继续以后时间往后延；话说到一半被打断就重说', () => {
  const t = table({ rules: { voteSec: 30 } }); name(t, 2); const left = t.g.step.until - t.now; pause(t.g, t.now); assert.equal(view(t.g, 1).paused, true); assert.throws(() => act(t, 1, 'yes'), /暂停/); assert.equal(tick(t.g, t.now + 1e6), false);
  resume(t.g, t.now + 60e3); t.now += 60e3; assert(Math.abs(t.g.step.until - t.now - left) < 2); assert.equal(t.g.say.at, t.now); act(t, 1, 'yes'); assert.deepEqual(view(t.g, 0).done, [1]);
});
test('同时点：上一步的回答不会算到下一步；连点两下只算一次', () => {
  const t = table(); const q = ask(t, 1); answer(t.g, 1, { id: q.id, k: 'name', btn: 'ok', pick: [2] }, t.now); flow(t);
  assert.throws(() => answer(t.g, 1, { id: q.id, k: 'name', btn: 'ok', pick: [3] }, t.now), /已经过去/); const v = ask(t, 1); act(t, 1, 'yes'); assert.throws(() => answer(t.g, 1, { id: v.id, btn: 'no' }, t.now), /现在不用你操作/); assert.equal(t.g.ballot[1], 1);
});
test('票没亮出来以前可以改主意，亮出来以后不行', () => {
  const t = table(); name(t, 2); const { id } = ask(t, 1); const again = (s, btn) => answer(t.g, s, { id, k: 'vote', btn, pick: [] }, t.now);
  act(t, 1, 'yes'); assert.equal(view(t.g, 1).mine, 1); assert.equal(view(t.g, 2).mine, undefined); assert.equal(view(t.g, 0).mine, undefined); again(1, 'no'); assert.equal(view(t.g, 1).mine, 0); assert.equal(t.g.ballot[1], 0); assert.deepEqual(view(t.g, 0).done, [1]); assert.throws(() => again(1, 'ok'), GameError); assert.throws(() => again(0, 'no'), GameError);
  for (const s of [2, 3, 4, 5, 6]) act(t, s, 'yes'); assert.equal(t.g.past[0].votes[1], 0); assert.throws(() => again(1, 'yes'), /已经过去/);
});
test('乱写的回答一律不收', () => {
  const t = table(); const { id } = ask(t, 1);
  for (const a of [{ btn: 'ok' }, { btn: 'ok', pick: [1] }, { btn: 'ok', pick: [9] }, { btn: 'ok', pick: [2, 3] }, { btn: 'x', pick: [2] }, { btn: 'ok', pick: 'x' }, { btn: '__proto__' }, {}]) assert.throws(() => answer(t.g, 1, { id, ...a }, 0), GameError, JSON.stringify(a));
  assert.throws(() => answer(t.g, 0, { id, btn: 'ok', pick: [2] }, 0), GameError); assert.throws(() => answer(t.g, 3, { id, btn: 'ok', pick: [2] }, 0), GameError);
});

test('一部手机：宰相选好以后先放回桌子中间，再一起看结果', () => {
  const t = table({ deck: 'gbb', rules: { solo: true } }); name(t, 2); assert(t.said.includes('hands')); vote(t); act(t, 1, 'ok', 2); act(t, 2, 'ok', 1);
  assert.equal(t.g.stage, 'ready'); assert.equal(view(t.g, 0).fresh, null); assert.equal(t.g.laid.good.length, 0); skip(t.g, t.now); flow(t); assert.equal(t.g.laid.good.length, 1);
});
test('记录：结束以前不说谁抽到了什么，结束以后全部公开；可以关掉记录', () => {
  const t = table({ deck: 'bbg gbb', good: 3 }); round(t, 2, 1, 2); assert.equal(view(t.g, 3).past[0].secret, undefined); round(t, 4, 2, 1);
  const v = view(t.g, 3); assert.equal(v.stage, 'over'); assert.deepEqual(v.past[0].secret, { cards: cards('bbg'), held: 0, hand: cards('bg'), chose: 1 }); assert.deepEqual(v.seats.map(x => x.role), ['zhong', 'zhong', 'zhong', 'zhong', 'chen', 'xiang']);
  const u = table({ deck: 'gbb', rules: { record: false } }); round(u, 2); assert.deepEqual(view(u.g, 3).past, []); assert.equal(view(u.g, 1).me.facts.length, 1);
});

test('设置：只收认识的规则和数值', () => {
  const r = configure(RULES, { voteSec: 30, nameSec: 7, pickSec: '60', record: false, solo: true, 乱写: 1, __proto__: { x: 1 } });
  assert.deepEqual(r, { ...RULES, voteSec: 30, record: false }); assert.deepEqual(configure(null, null), RULES);
});
test('台词都有文字，没有漏掉的', () => {
  const keys = allLineKeys(); assert(keys.includes('bad:6') && keys.includes('good:5') && keys.includes('chair:10') && !keys.includes('good:6'));
  for (const k of keys) { assert(lineText(k).length > 2, k); assert.doesNotMatch(lineText(k), /undefined|NaN/); }
  assert.equal(TITLES.good.length, PILE.good); assert.equal(TITLES.bad.length, PILE.bad);
});
