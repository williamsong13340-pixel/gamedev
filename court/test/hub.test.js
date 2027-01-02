// 房间：开房、加入、换座、断线、接回座位、换房主、存盘
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHub } from '../web/core/hub.js';
import { randomAnswer, rng } from './bots.js';

function world() {
  const w = { t: 1e6 };
  w.hub = createHub({ now: () => w.t });
  w.call = (method, path, data) => new Promise(ok => { w.hub.handle({ method, path, query: method === 'GET' ? data : {}, body: method === 'POST' ? data : {} }, (s, d) => ok({ s, ...JSON.parse(JSON.stringify(d)) })); });
  w.post = (path, d) => w.call('POST', path, d);
  w.go = ms => { for (let i = 0; i < ms; i += 200) { w.t += 200; w.hub.tick(); } };
  return w;
}
async function room(w, n = 6) {
  const h = await w.post('/api/new', { name: '阿明' });
  const T = [h.t];
  for (let i = 1; i < n; i++) T.push((await w.post('/api/join', { r: h.r, name: `朋友${i}` })).t);
  const act = (i, a, more) => w.post('/api/do', { r: h.r, t: T[i], a, ...more });
  const see = i => w.call('GET', '/api/poll', { r: h.r, t: T[i], v: -1 });
  const by = t => w.call('GET', '/api/poll', { r: h.r, t, v: -1 });
  const seats = async () => (await see(0)).room.members.map(x => x.seat);
  return { r: h.r, T, act, see, by, seats };
}
// 大家都看完身份
async function dealt(m, n = 6) { for (let i = 0; i < n; i++) { const { game } = await m.see(i); await m.act(i, 'ans', { id: game.ask.id, k: 'card', btn: 'ok', pick: [] }); } }

test('开房、坐下、五个人才能开始、只有房主能开始', async () => {
  const w = world(); const m = await room(w, 4);
  let v = await m.see(1); assert.equal(v.room.n, 5); assert.equal(v.room.me.seat, 2); // 最少摆五个座位
  const e = await m.act(0, 'start'); assert.equal(e.s, 400); assert.match(e.err, /还差 1 个人/);
  m.T.push((await w.post('/api/join', { r: m.r, name: '第五个' })).t); assert.equal((await m.act(1, 'start')).s, 403);
  m.T.push((await w.post('/api/join', { r: m.r, name: '第六个' })).t); v = await m.see(1); assert.equal(v.room.n, 6);
  assert.equal((await m.act(0, 'start')).s, 200);
  v = await m.see(2); assert.equal(v.game.stage, 'deal'); assert.equal(v.game.n, 6); assert.equal(v.game.me.s, 3); assert.equal(v.room.host, false);
  assert.equal((await m.act(0, 'setup', { rules: { voteSec: 30 } })).s, 400);
});
test('最多十个人坐下，第十一个先旁观', async () => {
  const w = world(); const m = await room(w, 11); assert.deepEqual(await m.seats(), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 0]);
  const e = await m.act(10, 'sit', { seat: 3 }); assert.equal(e.s, 400); assert.match(e.err, /满了/);
  await m.act(4, 'sit', { seat: 0 }); assert.deepEqual(await m.seats(), [1, 2, 3, 4, 0, 5, 6, 7, 8, 9, 0]); assert.equal((await m.act(10, 'sit', { seat: 1 })).s, 200); assert.equal((await m.seats())[10], 10);
  assert.equal((await m.act(0, 'start')).s, 200); const v = await m.see(4); assert.equal(v.game.me, undefined); assert.equal(v.game.n, 10); assert.equal((await m.see(10)).game.me.s, 10);
});
test('有人走了，后面的人往前挪；请人离开；改名字', async () => {
  const w = world(); const m = await room(w, 6); await m.act(2, 'leave'); assert.equal((await m.see(2)).s, 403); assert.deepEqual(await m.seats(), [1, 2, 3, 4, 5]);
  await m.act(1, 'name', { name: '  很长很长很长很长的名字  ' }); let v = await m.see(1); assert.equal(v.room.me.name.length, 8);
  await m.act(0, 'kick', { id: v.room.me.id }); assert.match((await m.see(1)).err, /请你离开/); assert.deepEqual(await m.seats(), [1, 2, 3, 4]);
  await m.act(0, 'sit', { seat: 0 }); v = await m.see(0); assert.equal(v.room.me.seat, 0); assert.equal(v.room.host, true); assert.deepEqual(await m.seats(), [0, 1, 2, 3]);
  assert.equal((await m.act(3, 'name', { name: ' \u200b ' })).s, 400); assert.equal((await m.act(3, 'name', { name: '朋友4' })).s, 400);
  for (const seat of [-1, 1.5, 'x', undefined, {}]) assert.equal((await m.act(3, 'sit', { seat })).s, 400, String(seat));
});
test('换座位：点谁就和谁换；他刚好换走了就不算，别人不会被挪走', async () => {
  const w = world(); const m = await room(w); const id = async i => (await m.see(i)).room.me.id;
  assert.equal((await m.act(1, 'sit', { seat: 3 })).s, 400); assert.equal((await m.act(1, 'sit', { seat: 3, swap: await id(2) })).s, 200); assert.deepEqual(await m.seats(), [1, 3, 2, 4, 5, 6]);
  assert.equal((await m.act(1, 'sit', { seat: 2, swap: await id(4) })).s, 400); assert.equal((await m.act(1, 'sit', { seat: 2, swap: true })).s, 400); assert.equal((await m.act(1, 'sit', { seat: 3, swap: await id(1) })).s, 400); assert.deepEqual(await m.seats(), [1, 3, 2, 4, 5, 6]);
  await m.act(0, 'start'); assert.equal((await m.act(1, 'sit', { seat: 2, swap: await id(2) })).s, 400); assert.equal((await m.act(1, 'sit', { seat: 0 })).s, 400);
});
test('规则：只有房主能改，乱写的不理', async () => {
  const w = world(); const m = await room(w, 2); assert.equal((await m.act(1, 'setup', { rules: { voteSec: 30 } })).s, 403);
  await m.act(0, 'setup', { rules: { voteSec: 30, nameSec: 1, solo: true, record: 'x', __proto__: { x: 1 } } }); const { rules } = (await m.see(0)).room;
  assert.equal(rules.voteSec, 30); assert.equal(rules.nameSec, 0); assert.equal(rules.solo, false); assert.equal(rules.record, true); assert.equal(rules.x, undefined); assert.equal((await m.act(0, 'setup', {})).s, 200);
});
test('掉线后换一部手机：房主同意才能接回座位，旧手机失效', async () => {
  const w = world(); const m = await room(w); await m.act(0, 'start');
  const list = await w.post('/api/join', { r: m.r, name: '朋友2' }); assert.equal(list.busy, true); assert.equal(list.seats.length, 6);
  const c = await w.post('/api/join', { r: m.r, name: '朋友2', seat: 3 }); assert.equal(c.claim, true); const before = m.T[2];
  let p = null; w.call('GET', '/api/poll', { r: m.r, t: c.t, v: 0 }).then(x => { p = x; }); w.go(2000); await null; await null; assert.deepEqual(p, { s: 200, claim: true });
  const v = await m.see(0); assert.equal(v.room.claims.length, 1); assert.equal((await m.see(1)).room.claims.length, 0); assert.equal((await m.act(1, 'claim', { id: v.room.claims[0].id, ok: true })).s, 403);
  await m.act(0, 'claim', { id: v.room.claims[0].id, ok: true }); m.T[2] = c.t; assert.equal((await m.see(2)).game.me.s, 3); m.T[2] = before; assert.equal((await m.see(2)).s, 403);
});
test('房主掉线以后别人可以接手；房主离开，由手机连着的人接手', async () => {
  const w = world(); const m = await room(w); assert.equal((await m.act(1, 'takeover')).s, 400);
  for (let i = 0; i < 4; i++) { w.go(10000); await m.see(1); } assert.equal((await m.see(1)).room.hostOn, false);
  assert.equal((await m.act(1, 'takeover')).s, 200); assert.equal((await m.see(1)).room.host, true); assert.equal((await m.see(0)).room.host, false);
  const w2 = world(); const k = await room(w2); for (let i = 0; i < 4; i++) { w2.go(4000); for (const j of [0, 2, 3]) await k.see(j); } await k.act(0, 'leave'); assert.equal((await k.see(2)).room.host, true);
});
test('长轮询：没变化等 20 秒，有变化马上回', async () => {
  const w = world(); const m = await room(w, 2); w.go(20000); // 朋友早就断开了，后面不会再变
  const v = await m.see(0); let got = null; const ask = () => { got = null; w.call('GET', '/api/poll', { r: m.r, t: m.T[0], v: v.v }).then(x => { got = x; }); };
  ask(); w.go(19000); await 0; await 0; assert.equal(got, null); w.go(1400); await 0; await 0; assert.equal(got.v, v.v); assert.equal(got.room, undefined);
  ask(); await m.act(1, 'name', { name: '小周' }); await 0; await 0; assert(got.room.members.some(x => x.name === '小周'));
});
test('存盘再读回来，接着玩到结束，再开下一局', async () => {
  const w = world(); const m = await room(w); await m.act(0, 'start'); const r = rng(3); let over = null;
  for (let i = 0; i < 4000 && !over; i++) {
    if (i % 50 === 25) { const d = JSON.parse(JSON.stringify(w.hub.dump())); w.hub = createHub({ now: () => w.t }); w.hub.load(d); }
    for (let s = 0; s < 6; s++) { const v = await m.see(s); if (v.game.over) { over = v.game.over; break; } if (v.game.ask) await m.act(s, 'ans', { id: v.game.ask.id, k: v.game.ask.k, ...randomAnswer(v.game.ask, r) }); }
    w.go(1000);
  }
  assert(over); assert((await m.see(3)).game.past.some(e => e.secret)); assert.equal((await m.act(0, 'start')).s, 200); const v = await m.see(1); assert.equal(v.game.stage, 'deal'); assert.deepEqual(v.game.past, []);
});
test('旁观进来的朋友：多摆一个空座位给他坐，看结果的时候也能报名下一局', async () => {
  const w = world(); const m = await room(w, 5); assert.equal((await m.see(0)).room.n, 5); await m.act(0, 'start');
  const late = (await w.post('/api/join', { r: m.r, name: '来晚了', watch: true })).t; m.T.push(late); let v = await m.by(late); assert.equal(v.room.me.seat, 0); assert.equal(v.room.n, 6); assert.equal((await m.act(5, 'sit', { seat: 6 })).s, 400);
  await m.act(0, 'lobby'); v = await m.by(late); assert.equal(v.room.n, 6); assert.equal((await m.act(5, 'sit', { seat: 6 })).s, 200); v = await m.by(late); assert.equal(v.room.me.seat, 6); assert.equal(v.room.n, 6);
  await m.act(0, 'sit', { seat: 0 }); v = await m.see(1); assert.equal(v.room.n, 5); // 房主自己不玩，不用多摆
  const x = world(); const k = await room(x, 11); assert.equal((await k.see(0)).room.n, 10); // 最多还是十个
});
test('乱七八糟的请求不会让程序出错', async () => {
  const w = world(); const m = await room(w); await m.act(0, 'start');
  for (const a of ['constructor', '__proto__', 'toString', '', null, {}, 'ans', 'day', 'claim', 'sit']) for (const more of [{}, { id: {}, btn: [], pick: 'x' }, { k: '__proto__', s: 'NaN' }, { seat: 1.5 }]) { const x = await m.act(1, a, more); assert.notEqual(x.s, 500, JSON.stringify([a, more, x])); }
  for (const p of ['/api/none', '/api/new', '/api/join', '/api/do']) for (const b of [{}, { r: '__proto__' }, { r: m.r }, { r: m.r, t: {} }]) assert.notEqual((await w.post(p, b)).s, 500);
  assert.equal((await w.call('GET', '/api/do', {})).s, 405);
});
test('跳过慢了一拍：已经到下一步就不跳', async () => {
  const w = world(); const m = await room(w); await m.act(0, 'start'); await dealt(m); let v = await m.see(0); while (v.game.step?.id !== 'name') { w.go(200); v = await m.see(0); }
  const old = v.game.at; await m.act(0, 'skip', { at: old }); v = await m.see(0); assert.equal(v.game.step.id, 'vote'); await m.act(0, 'skip', { at: old }); assert.equal((await m.see(0)).game.step.id, 'vote');
  await m.act(0, 'skip', { at: v.game.at }); assert.equal((await m.see(0)).game.stage, 'tally');
});
test('同一个人换了浏览器再扫码：接着用原来的座位，不占两个', async () => {
  const w = world(); const m = await room(w, 3); let gone = null; const v = await m.see(1); w.call('GET', '/api/poll', { r: m.r, t: m.T[1], v: v.v }).then(x => { gone = x; });
  const q = await w.post('/api/join', { r: m.r, name: '朋友1' }); assert.equal(q.same, true); assert.equal(q.seat, 2); assert.equal(gone, null);
  const d = await w.post('/api/join', { r: m.r, name: '朋友1', me: true }); await 0; assert.equal(gone.s, 403); const x = await m.by(d.t); assert.equal(x.room.me.seat, 2); assert.equal(x.room.members.length, 3);
  assert.equal((await w.post('/api/join', { r: m.r, name: '阿明', me: true })).s, 400); assert.equal((await m.act(2, 'name', { name: '朋友1' })).s, 400);
});
test('手机断开：很快显示掉线；断开的长轮询不再算在线', async () => {
  const w = world(); const m = await room(w, 2); w.go(1000); const v = await m.see(1); const drop = w.hub.handle({ method: 'GET', path: '/api/poll', query: { r: m.r, t: m.T[1], v: v.v } }, () => {});
  w.go(9000); assert.equal((await m.see(0)).room.members[1].on, true); drop(); w.go(16000); const h = await m.see(0); assert.equal(h.room.members[1].on, false); assert.equal(h.room.hostOn, true);
});
test('电脑合上盖子再打开、程序重新启动：睡着的时间不算，投票接着投，也没有人变成掉线', async () => {
  for (const how of ['sleep', 'restart']) {
    const w = world(); const m = await room(w); await m.act(0, 'setup', { rules: { voteSec: 60 } }); await m.act(0, 'start'); await dealt(m);
    let v = await m.see(0); for (let i = 0; i < 400 && v.game.step?.id !== 'vote'; i++) { await m.act(0, 'skip'); w.go(200); v = await m.see(0); } for (let i = 1; i < 6; i++) await m.see(i);
    const left = v.game.step.until - w.t; assert(left > 20000); w.go(400); const d = JSON.parse(JSON.stringify(w.hub.dump())); w.t += 600e3; if (how === 'restart') { w.hub = createHub({ now: () => w.t }); w.hub.load(d); }
    w.hub.tick(); v = await m.see(0); assert.equal(v.game.step.id, 'vote', how); assert(Math.abs(v.game.step.until - w.t - left) < 1000, how); assert(v.room.members.every(x => x.on), how);
  }
});
test('想接回座位的人自己走了：房主那里的提问会消失', async () => {
  const w = world(); const m = await room(w); await m.act(0, 'start'); const c = await w.post('/api/join', { r: m.r, name: '朋友2', seat: 3 }); await m.see(2); assert.equal((await m.see(0)).room.members.find(x => x.seat === 3).on, true);
  for (let i = 0; i < 20; i++) { w.call('GET', '/api/poll', { r: m.r, t: c.t, v: 0 }); w.go(3000); } const k = (await m.see(0)).room; assert.equal(k.claims.length, 1); assert.equal(k.members.find(x => x.seat === 3).on, false); w.go(40000); assert.equal((await m.see(0)).room.claims.length, 0);
});
test('游戏中途来的新朋友可以旁观：看不到任何身份，下一局能坐下', async () => {
  const w = world(); const m = await room(w); await m.act(0, 'start'); assert.equal((await w.post('/api/join', { r: m.r, name: '朋友2', watch: true })).s, 400); // 名单里的人点错了
  const d = await w.post('/api/join', { r: m.r, name: '小周', watch: true }); assert.equal(d.s, 200); m.T.push(d.t); const v = await m.see(6); assert.equal(v.room.me.seat, 0); assert.equal(v.game.me, undefined); assert.equal(v.game.ask, undefined); assert(!JSON.stringify(v.game).includes('role')); assert.equal(v.room.claims.length, 0);
  assert.equal((await m.act(6, 'ans', { id: v.game.no, k: 'card', btn: 'ok' })).s, 409); await m.act(0, 'lobby'); assert.equal((await m.act(6, 'sit', { seat: 7 })).s, 200); await m.act(0, 'start'); assert((await m.see(6)).game.me.role);
});
test('电脑只开房间：主人能用同样的名字在自己手机上加入；房主掉线了，能从别的浏览器接着当', async () => {
  const w = world(); const m = await room(w, 1); await m.act(0, 'sit', { seat: 0 }); const p = await w.post('/api/join', { r: m.r, name: '阿明' }); assert.equal(p.s, 200); m.T.push(p.t); let v = await m.see(1); assert.equal(v.room.me.seat, 1); assert.equal(v.room.host, false); assert.equal((await m.see(0)).room.host, true); assert.equal((await m.act(0, 'sit', { seat: 1 })).s, 400);
  const w2 = world(); const k = await room(w2, 2); assert.equal((await w2.post('/api/join', { r: k.r, name: '阿明' })).s, 400); w2.go(13000); assert.equal((await w2.post('/api/join', { r: k.r, name: '阿明' })).same, true); k.T[0] = (await w2.post('/api/join', { r: k.r, name: '阿明', me: true })).t; v = await k.see(0); assert.equal(v.room.host, true); assert.equal(v.room.me.seat, 1);
});
test('看结果的时候有人走、有人来、有人换座位：每个人看到的还是自己这一局', async () => {
  const w = world(); const m = await room(w); await m.act(0, 'start'); const { g } = w.hub.rooms.get(m.r); g.over = { win: 'good', why: 'laid', seats: [5] }; g.stage = 'over'; g.cur = null;
  assert.equal((await m.see(4)).game.me.s, 5); await m.act(1, 'leave'); assert.deepEqual(await m.seats(), [1, 2, 3, 4, 5]); const v = await m.see(4); assert.equal(v.room.me.seat, 4); assert.equal(v.game.me.s, 5); // 往前挪了一位，这一局还是 5 号
  m.T.push((await w.post('/api/join', { r: m.r, name: '小周' })).t); const x = await m.see(6); assert.equal(x.room.me.seat, 6); assert.equal(x.game.me, undefined); await m.act(4, 'name', { name: '大刘' }); assert.equal(g.p[5].name, '大刘');
  await m.act(0, 'start'); assert.equal((await m.see(4)).game.me.s, 4); assert.equal((await m.see(6)).game.me.s, 6); assert.equal((await m.see(4)).game.seats[3].name, '大刘');
});
test('申请接回座位认的是人：中间换过座位也不会拿到别人的；那个人走了，申请也没了', async () => {
  const w = world(); const m = await room(w); await m.act(0, 'start'); const c = await w.post('/api/join', { r: m.r, name: '朋友1', seat: 2 }); await m.act(0, 'lobby'); await m.act(1, 'sit', { seat: 3, swap: (await m.see(2)).room.me.id });
  const k = (await m.see(0)).room.claims; assert.equal(k[0].seat, 3); await m.act(0, 'claim', { id: k[0].id, ok: true }); const v = await m.by(c.t); assert.equal(v.room.me.name, '朋友1'); assert.equal(v.room.me.seat, 3); assert.equal((await m.see(2)).s, 200); assert.equal((await m.see(1)).err, '你的座位换到另一部手机上了');
  await m.act(0, 'start'); const d = await w.post('/api/join', { r: m.r, name: '朋友4', seat: 5 }); await m.act(0, 'lobby'); await m.act(4, 'leave'); assert.equal((await m.see(0)).room.claims.length, 0); assert.match((await m.by(d.t)).err, /离开/);
});
test('申请没有结果的时候，说清楚为什么；旁观的人换了浏览器还能接着旁观', async () => {
  const w = world(); const m = await room(w); await m.act(0, 'start'); const why = async t => (await m.by(t)).err; const ask = () => w.post('/api/join', { r: m.r, name: '朋友1', seat: 2 });
  const a = await ask(); const b = await ask(); assert.match(await why(a.t), /另一部手机/); await m.act(0, 'claim', { id: (await m.see(0)).room.claims[0].id, ok: false }); assert.match(await why(b.t), /没有同意/); const c = await ask(); await m.act(0, 'lobby'); await m.act(0, 'start'); assert.match(await why(c.t), /下一局/);
  const watch = name => w.post('/api/join', { r: m.r, name, watch: true }); const x = await watch('小周'); const y = await watch('小周'); assert.equal((await m.by(y.t)).room.members.length, 7); assert.equal(await why(x.t), '你在别的地方打开了这个房间');
});
