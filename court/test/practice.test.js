// 自己先试一局：每一步都有提示，提示要和眼前的情况对得上；电脑大臣会说自己看到了什么，不出卖同伴
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, answer, tick, skip, view, waiting, barred } from '../web/core/engine.js';
import { drive, coach } from '../web/ui/practice.js';
import { randomAnswer, rng, seed4 } from './bots.js';
import { table, act, elect, name, round, reject } from './kit.js';

// 真人是 1 号，乱点；其他人由电脑来当。see 在每次画面变了以后调用。late：从快要分胜负的时候开始
function practice(n, seed, see, late) {
  const r = rng(seed); let now = 1000 + seed;
  const g = { ...newGame({ names: Array.from({ length: n }, (_, i) => `玩家${i + 1}`), seed: seed4(r), now }), human: 1, chat: [] };
  if (late) { for (let i = 0; i < 5; i++) { g.laid.bad.push(g.titles.bad.shift()); g.deck.splice(g.deck.indexOf('bad'), 1); } for (let i = 0; i < 4; i++) { g.laid.good.push(g.titles.good.shift()); if (i < 2) g.deck.splice(g.deck.indexOf('good'), 1); } }
  for (let i = 0; i < 6000; i++) {
    if (g.over && g.stage === 'over') return g;
    const v = view(g, 1);
    see(v, g);
    if (v.ask && r() < 0.5) { answer(g, 1, { id: v.ask.id, k: v.ask.k, ...randomAnswer(v.ask, r) }, now); continue; }
    now += 300; tick(g, now); drive(g, now, r);
  }
  throw new Error('打不完');
}

test('练习：每一步都有提示，说的都是眼前真有的事', () => {
  const count = {};
  for (let n = 5; n <= 10; n++) for (let i = 0; i < 80; i++) practice(n, n * 1000 + i, v => {
    const t = coach(v); const { ask, me } = v; const at = `${n} 人 ${n * 1000 + i} ${ask ? ask.k : v.stage}：${t}`;
    if (!me.alive || !ask || ask.k === 'card') return;
    count[ask.k] = (count[ask.k] || 0) + 1;
    assert(t, `没有提示 ${at}`);
    const good = (ask.cards || []).filter(c => c === 'good').length; const bad = (ask.cards || []).length - good; const evil = me.camp === 'bad';
    if (/同伴/.test(t)) assert(me.mates.some(m => ask.from.includes(m.s)), `没有同伴可以选 ${at}`);
    if (/上一任/.test(t)) { assert(v.barred.length, `没有上一任 ${at}`); assert(!v.past.some(e => e.chair === 1 && e.r !== v.round), `只在第一次掌印的时候说 ${at}`); count.last = (count.last || 0) + 1; }
    if (/请求都压下/.test(t)) assert(ask.btns.some(b => b.id === 'veto'), `没有这个按钮 ${at}`);
    if (ask.k === 'draw' || ask.k === 'issue') {
      if (/都是良策/.test(t)) assert.equal(bad, 0, at); else if (/都是奸计/.test(t) && !/再说/.test(t)) assert.equal(good, 0, at); else assert(good && bad || /赢/.test(t), at);
      if (/压下奸计|^颁布奸计|可以颁布奸计/.test(t)) assert(bad, at); if (/压下良策|一道良策|^颁布良策|颁布良策。/.test(t)) assert(good, at);
      if (!evil) assert(!/再说自己|再说他|奸党就赢了。$/.test(t), at);
      if (/忠臣就赢了/.test(t)) assert.equal(v.laid.good.length, 4, at); if (/奸党就赢了|奸党都会赢/.test(t)) assert.equal(v.laid.bad.length, 5, at);
    }
    if (ask.k === 'vote' && /会不会是奸相|要是奸相/.test(t)) { assert(!evil && v.laid.bad.length >= 3 && v.aide !== 1 && !v.seats[v.aide - 1].cleared, at); }
    if (ask.k === 'vote' && /你们马上就赢/.test(t)) assert(evil && v.laid.bad.length >= 3 && (me.role === 'xiang' ? v.aide === 1 : me.mates.find(m => m.s === v.aide).role === 'xiang'), at);
    if (/你们两个/.test(t)) assert([v.chair, v.aide].includes(1), at);
    if (ask.k === 'veto') { const f = me.facts[me.facts.length - 1]; const hand = f.cards.filter((_, i) => i !== f.held); assert.equal(/一道良策/.test(t), !evil && hand.includes('good'), at); if (/都是奸计/.test(t)) assert(!hand.includes('good'), at); if (/都是良策/.test(t)) assert(!hand.includes('bad'), at); }
  }, i % 2 === 1);
  for (const k of ['name', 'vote', 'draw', 'issue', 'peek', 'check', 'told', 'pass', 'exile', 'veto', 'last']) assert(count[k] > 0, `没走到 ${k}`);
});

test('练习：电脑大臣查完底细会说出来；奸党不出卖自己认识的同伴', () => {
  let checks = 0; let told = 0;
  for (let n = 5; n <= 10; n++) for (let i = 0; i < 60; i++) {
    let last = 0;
    practice(n, n * 5000 + i, (v, g) => {
      const e = g.past[g.past.length - 1]; if (!e) return; const evil = s => g.p[s].role !== 'zhong';
      if (e.secret && e.secret.camp && e.chair !== 1 && last !== e.r) { last = e.r; checks++; }
      if (e.secret && e.secret.camp && e.chair !== 1 && g.chat.some(c => c.s === e.chair && c.text.includes('我查了'))) { if (!g.seen_ || g.seen_ !== e.r) { g.seen_ = e.r; told++; } }
      for (const c of g.chat) {
        assert(c.s !== 1, '不替真人说话');
        if (/给了他良策/.test(c.text) && evil(c.s)) { const x = g.past.filter(y => y.secret && y.kind && y.chair === c.s).pop(); assert(!evil(x.aide), `出卖了同伴 ${n} 人 ${i}`); }
      }
    });
  }
  assert(checks > 50, `查底细太少 ${checks}`); assert(told >= checks * 0.95, `查了 ${checks} 次，只说了 ${told} 次`);
});

test('该不该说“上一轮的两个人先说说看到了什么”：没看过奏折、有人被流放了，就不说', () => {
  let t = table(); assert.equal(view(t.g, 2).tell, false); assert.match(view(t.g, 1).ask.hint, /一起定这一轮的奏折/); // 第一轮
  reject(t, 3); assert.equal(view(t.g, 1).tell, false); // 没通过，谁也没看奏折
  t = table({ deck: 'gbb' }); round(t, 3, 2, 1); assert.equal(view(t.g, 5).tell, true); assert.match(view(t.g, 2).ask.hint, /先听上一轮的两个人/); name(t, 4); assert.equal(view(t.g, 5).tell, false);
  t = table({ deck: 'bbb', bad: 3 }); round(t, 2); act(t, 1, 'ok', 2); assert.equal(view(t.g, 3).tell, false); // 上一轮的宰相被流放了
  t = table({ deck: 'bbb', bad: 3 }); round(t, 2); act(t, 1, 'ok', 3); assert.equal(view(t.g, 4).tell, true); // 流放的是别人
  t = table({ deck: 'g', fails: 2 }); reject(t, 3); assert.equal(view(t.g, 1).tell, false); // 朝局大乱，没有人看过
});

test('重新洗过奏折：颁布的大画面上告诉大家', () => {
  const t = table({ deck: 'ggb' }); t.g.deck = t.g.deck.slice(0, 5); t.g.drop = ['bad', 'bad', 'bad']; elect(t, 3); act(t, 1, 'ok', 3); assert.equal(t.g.fresh, null);
  const q = ask3(t); answer(t.g, 3, { id: q.id, k: 'issue', btn: 'ok', pick: [1] }, t.now); assert.equal(t.g.stage, 'laid'); assert.equal(view(t.g, 0).fresh.mixed, true);
  const u = table({ deck: 'ggb' }); round(u, 3); assert.equal(u.g.fresh.mixed, undefined);
});
const ask3 = t => view(t.g, 3).ask;

test('已经两次没通过，又请求都压下：问题里说清楚会直接颁布', () => {
  const t = table({ deck: 'bbb', bad: 5, fails: 2 }); elect(t, 2); act(t, 1, 'ok', 1); act(t, 2, 'veto'); assert.match(view(t.g, 1).ask.hint, /直接颁布最上面的一道/);
  const u = table({ deck: 'bbb', bad: 5, fails: 1 }); elect(u, 2); act(u, 1, 'ok', 1); act(u, 2, 'veto'); assert.match(view(u.g, 1).ask.hint, /什么也不颁布/);
  assert.match(coach(view(u.g, 1)), /同意都压下/); const w = table({ deck: 'gbb', bad: 5 }); elect(w, 2); act(w, 1, 'ok', 2); act(w, 2, 'veto'); assert.match(coach(view(w.g, 1)), /别同意/);
  assert(barred(w.g).length && waiting(w.g).length); skip(w.g, w.now);
});
