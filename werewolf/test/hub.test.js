// 房间：开房、加入、换座、断线、接回座位、换法官、存盘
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
  return { r: h.r, T, act, see };
}

test('开房、坐下、只有法官能开始', async () => {
  const w = world(); const m = await room(w, 5);
  assert.equal((await m.act(1, 'start')).s, 403);
  const e = await m.act(0, 'start'); assert.equal(e.s, 400); assert.match(e.err, /还差 1 个人/);
  await w.post('/api/join', { r: m.r, name: '第六个' });
  assert.equal((await m.act(0, 'start')).s, 200);
  const v = await m.see(2); assert.equal(v.game.stage, 'deal'); assert.equal(v.game.me.s, 3); assert.equal(v.room.host, false);
  assert.equal((await m.act(0, 'setup', { n: 7 })).s, 400);
});
test('换座位、改名字、请人离开、法官只当法官', async () => {
  const w = world(); const m = await room(w, 4);
  assert.equal((await m.act(1, 'sit', { seat: 1 })).s, 400); assert.equal((await m.act(1, 'sit', { seat: 6 })).s, 200);
  await m.act(1, 'name', { name: '  很长很长很长很长的名字  ' }); let v = await m.see(1); assert.equal(v.room.me.name.length, 8); assert.equal(v.room.me.seat, 6);
  await m.act(0, 'kick', { id: v.room.me.id }); assert.equal((await m.see(1)).s, 403);
  await m.act(0, 'sit', { seat: 0 }); v = await m.see(0); assert.equal(v.room.me.seat, 0); assert.equal(v.room.host, true);
  assert.equal((await m.act(2, 'name', { name: ' \u200b ' })).s, 400);
});
test('设置：人数、板子、规则，乱写的不理', async () => {
  const w = world(); const m = await room(w, 1);
  await m.act(0, 'setup', { board: 'love', rules: { talkSec: 60, win: '乱写', solo: true, __proto__: { x: 1 }, nightSec: -5 } });
  let v = await m.see(0); assert.equal(v.room.board, 'love'); assert.equal(v.room.rules.talkSec, 60); assert.equal(v.room.rules.win, 'city'); assert.equal(v.room.rules.solo, false); assert.equal(v.room.rules.nightSec, 45);
  await m.act(0, 'setup', { n: 9 }); v = await m.see(0); assert.equal(v.room.roles.length, 9);
  await m.act(0, 'setup', { board: 'custom', roles: ['wolf', '不存在'] }); assert.equal((await m.act(0, 'start')).s, 400);
  assert.equal((await m.act(0, 'setup', { n: 99 })).s, 409);
});
test('掉线后换一部手机：法官同意才能接回座位，旧手机失效', async () => {
  const w = world(); const m = await room(w); await m.act(0, 'start');
  const list = await w.post('/api/join', { r: m.r, name: '朋友2' }); assert.equal(list.busy, true); assert.equal(list.seats.length, 6);
  const c = await w.post('/api/join', { r: m.r, name: '朋友2', seat: 3 }); assert.equal(c.claim, true);
  const before = m.T[2];
  let p = null; w.call('GET', '/api/poll', { r: m.r, t: c.t, v: 0 }).then(x => { p = x; }); w.go(2000); await null; await null; assert.deepEqual(p, { s: 200, claim: true });
  const v = await m.see(0); assert.equal(v.room.claims.length, 1); assert.equal((await m.see(1)).room.claims.length, 0);
  assert.equal((await m.act(1, 'claim', { id: v.room.claims[0].id, ok: true })).s, 403);
  await m.act(0, 'claim', { id: v.room.claims[0].id, ok: true });
  m.T[2] = c.t; assert.equal((await m.see(2)).game.me.s, 3);
  m.T[2] = before; assert.equal((await m.see(2)).s, 403);
});
test('法官掉线以后别人可以接手', async () => {
  const w = world(); const m = await room(w);
  assert.equal((await m.act(1, 'takeover')).s, 400);
  for (let i = 0; i < 4; i++) { w.go(10000); await m.see(1); }
  assert.equal((await m.see(1)).room.hostOn, false);
  assert.equal((await m.act(1, 'takeover')).s, 200); assert.equal((await m.see(1)).room.host, true); assert.equal((await m.see(0)).room.host, false);
});
test('长轮询：没变化等 20 秒，有变化马上回', async () => {
  const w = world(); const m = await room(w, 2); w.go(20000); // 朋友早就断开了，后面不会再变
  const v = await m.see(0); let got = null; const ask = () => { got = null; w.call('GET', '/api/poll', { r: m.r, t: m.T[0], v: v.v }).then(x => { got = x; }); };
  ask(); w.go(19000); await 0; await 0; assert.equal(got, null); w.go(1400); await 0; await 0; assert.equal(got.v, v.v); assert.equal(got.room, undefined);
  ask(); await m.act(1, 'sit', { seat: 5 }); await 0; await 0; assert(got.room.members.some(x => x.seat === 5));
});
test('存盘再读回来，接着玩到结束', async () => {
  const w = world(); const m = await room(w); await m.act(0, 'setup', { rules: { pace: 'fast', wordsSec: 0 } }); await m.act(0, 'start');
  const r = rng(3); let over = null;
  for (let i = 0; i < 4000 && !over; i++) {
    if (i % 50 === 25) { const d = JSON.parse(JSON.stringify(w.hub.dump())); w.hub = createHub({ now: () => w.t }); w.hub.load(d); }
    for (let s = 0; s < 6; s++) { const v = await m.see(s); if (v.game.over) { over = v.game.over; break; } if (v.game.ask) await m.act(s, 'ans', { id: v.game.ask.id, k: v.game.ask.k, ...randomAnswer(v.game.ask, r) }); }
    w.go(1000);
  }
  assert(over); assert.equal((await m.act(0, 'start')).s, 200); assert.equal((await m.see(1)).game.stage, 'deal');
});
test('乱七八糟的请求不会让程序出错', async () => {
  const w = world(); const m = await room(w); await m.act(0, 'start');
  for (const a of ['constructor', '__proto__', 'toString', '', null, {}, 'ans', 'day', 'claim', 'sit']) for (const more of [{}, { id: {}, btn: [], pick: 'x' }, { k: '__proto__', s: 'NaN' }, { seat: 1.5 }]) { const x = await m.act(1, a, more); assert.notEqual(x.s, 500, JSON.stringify([a, more, x])); }
  for (const p of ['/api/none', '/api/new', '/api/join', '/api/do']) for (const b of [{}, { r: '__proto__' }, { r: m.r }, { r: m.r, t: {} }]) assert.notEqual((await w.post(p, b)).s, 500);
  assert.equal((await w.call('GET', '/api/do', {})).s, 405);
});

test('跳过慢了一拍：已经到下一步就不跳', async () => {
  const w = world(); const m = await room(w); await m.act(0, 'start');
  for (let i = 0; i < 6; i++) { const v = await m.see(i); await m.act(i, 'ans', { id: v.game.ask.id, btn: 'ok', pick: [] }); }
  let v = await m.see(0); while (v.game.step?.id !== 'wolves') { w.go(200); v = await m.see(0); }
  const old = v.game.at; await m.act(0, 'skip', { at: old }); v = await m.see(0); while (!v.game.step) { w.go(200); v = await m.see(0); }
  const { id } = v.game.step; await m.act(0, 'skip', { at: old }); assert.equal((await m.see(0)).game.step.id, id);
  await m.act(0, 'skip', { at: v.game.at }); assert.notEqual((await m.see(0)).game.step?.id, id);
});
test('同一个人换了浏览器再扫码：接着用原来的座位，不占两个', async () => {
  const w = world(); const m = await room(w, 3); let gone = null;
  const v = await m.see(1); w.call('GET', '/api/poll', { r: m.r, t: m.T[1], v: v.v }).then(x => { gone = x; });
  const q = await w.post('/api/join', { r: m.r, name: '朋友1' }); assert.equal(q.same, true); assert.equal(q.seat, 2); assert.equal(gone, null);
  const d = await w.post('/api/join', { r: m.r, name: '朋友1', me: true }); await 0; assert.equal(gone.s, 403);
  const x = await w.call('GET', '/api/poll', { r: m.r, t: d.t, v: -1 }); assert.equal(x.room.me.seat, 2); assert.equal(x.room.members.length, 3);
  assert.equal((await w.post('/api/join', { r: m.r, name: '阿明', me: true })).s, 400); assert.equal((await m.act(2, 'name', { name: '朋友1' })).s, 400);
});
test('手机断开：很快显示掉线；断开的长轮询不再算在线', async () => {
  const w = world(); const m = await room(w, 2); w.go(1000);
  const v = await m.see(1); const drop = w.hub.handle({ method: 'GET', path: '/api/poll', query: { r: m.r, t: m.T[1], v: v.v } }, () => {});
  w.go(9000); assert.equal((await m.see(0)).room.members[1].on, true);
  drop(); w.go(16000); const h = await m.see(0); assert.equal(h.room.members[1].on, false); assert.equal(h.room.hostOn, true);
});

test('电脑合上盖子再打开、程序重新启动：睡着的时间不算，投票接着投，也没有人变成掉线', async () => {
  for (const how of ['sleep', 'restart']) {
    const w = world(); const m = await room(w); await m.act(0, 'setup', { rules: { talk: 'free', freeSec: 120 } }); await m.act(0, 'start');
    let v = await m.see(0); for (let i = 0; i < 400 && v.game.step?.id !== 'vote'; i++) { await m.act(0, 'skip'); w.go(200); v = await m.see(0); }
    for (let i = 1; i < 6; i++) await m.see(i);
    const left = v.game.step.until - w.t; assert(left > 20000); w.go(400);
    const d = JSON.parse(JSON.stringify(w.hub.dump())); w.t += 600e3; if (how === 'restart') { w.hub = createHub({ now: () => w.t }); w.hub.load(d); }
    w.hub.tick(); v = await m.see(0); assert.equal(v.game.step.id, 'vote', how); assert(Math.abs(v.game.step.until - w.t - left) < 1000, how); assert(v.room.members.every(x => x.on), how);
  }
});
test('想接回座位的人自己走了：法官那里的提问会消失', async () => {
  const w = world(); const m = await room(w); await m.act(0, 'start'); const c = await w.post('/api/join', { r: m.r, name: '朋友2', seat: 3 });
  await m.see(2); assert.equal((await m.see(0)).room.members.find(x => x.seat === 3).on, true); // 那个座位的手机还连着，界面会提醒法官
  for (let i = 0; i < 20; i++) { w.call('GET', '/api/poll', { r: m.r, t: c.t, v: 0 }); w.go(3000); } const k = (await m.see(0)).room; assert.equal(k.claims.length, 1); assert.equal(k.members.find(x => x.seat === 3).on, false);
  w.go(40000); assert.equal((await m.see(0)).room.claims.length, 0);
});
test('坐满了也能换座位：点谁就和谁换；他刚好换走了就不算，别人不会被挪走', async () => {
  const w = world(); const m = await room(w); const seats = async () => (await m.see(0)).room.members.map(x => x.seat); const id = async i => (await m.see(i)).room.me.id;
  assert.equal((await m.act(1, 'sit', { seat: 3 })).s, 400); assert.equal((await m.act(1, 'sit', { seat: 3, swap: await id(2) })).s, 200); assert.deepEqual(await seats(), [1, 3, 2, 4, 5, 6]);
  assert.equal((await m.act(1, 'sit', { seat: 2, swap: await id(4) })).s, 400); assert.equal((await m.act(1, 'sit', { seat: 2, swap: true })).s, 400); assert.deepEqual(await seats(), [1, 3, 2, 4, 5, 6]);
  const late = await w.post('/api/join', { r: m.r, name: '第七个' }); assert.equal((await w.post('/api/do', { r: m.r, t: late.t, a: 'sit', seat: 2, swap: await id(2) })).s, 400); // 旁观的人没有座位可以换
  await m.act(0, 'start'); assert.equal((await m.act(1, 'sit', { seat: 2, swap: await id(2) })).s, 400);
});
test('游戏中途来的新朋友可以旁观：看不到任何身份，下一局能坐下', async () => {
  const w = world(); const m = await room(w); await m.act(0, 'start');
  assert.equal((await w.post('/api/join', { r: m.r, name: '朋友2', watch: true })).s, 400); // 名单里的人点错了
  const d = await w.post('/api/join', { r: m.r, name: '小周', watch: true }); assert.equal(d.s, 200); m.T.push(d.t);
  const v = await m.see(6); assert.equal(v.room.me.seat, 0); assert.equal(v.game.me, undefined); assert.equal(v.game.ask, undefined); assert(!JSON.stringify(v.game.seats).includes('role')); assert.equal(v.room.claims.length, 0);
  await m.act(0, 'lobby'); await m.act(0, 'setup', { n: 7 }); assert.equal((await m.act(6, 'sit', { seat: 7 })).s, 200); await m.act(0, 'start'); assert((await m.see(6)).game.me.role);
});
test('电脑只当法官：主人能用同样的名字在自己手机上加入；法官掉线了，能从别的浏览器接着当', async () => {
  const w = world(); const m = await room(w, 1); await m.act(0, 'sit', { seat: 0 });
  const p = await w.post('/api/join', { r: m.r, name: '阿明' }); assert.equal(p.s, 200); assert(p.t); m.T.push(p.t); let v = await m.see(1); assert.equal(v.room.me.seat, 1); assert.equal(v.room.host, false); assert.equal((await m.see(0)).room.host, true);
  const w2 = world(); const k = await room(w2, 2); assert.equal((await w2.post('/api/join', { r: k.r, name: '阿明' })).s, 400); w2.go(13000);
  assert.equal((await w2.post('/api/join', { r: k.r, name: '阿明' })).same, true); k.T[0] = (await w2.post('/api/join', { r: k.r, name: '阿明', me: true })).t; v = await k.see(0); assert.equal(v.room.host, true); assert.equal(v.room.me.seat, 1);
});
test('换板子、换人数：只收回上一副板子自带的规则，法官自己改过的留着', async () => {
  const w = world(); const m = await room(w, 1); const set = async p => { await m.act(0, 'setup', p); return (await m.see(0)).room.rules; };
  let r = await set({ rules: { n1kill: false } }); r = await set({ board: 'king' }); assert.equal(r.n1kill, false); r = await set({ n: 7 }); assert.equal(r.n1kill, false); r = await set({ n: 6, board: 'classic', rules: { n1kill: true } });
  r = await set({ board: 'hunters' }); assert.equal(r.n1kill, false); r = await set({ board: 'openhunter' }); assert.equal(r.n1kill, true); assert.equal(r.open, true); r = await set({ board: 'random' }); assert.equal(r.open, false);
});

test('旁观的人换了浏览器：还能接着旁观，旧页面知道原因；只当法官的人也能先旁观再接手', async () => {
  const w = world(); const m = await room(w, 7); await m.act(0, 'sit', { seat: 0 }); await m.act(6, 'sit', { seat: 1 }); await m.act(0, 'start');
  const by = t => w.call('GET', '/api/poll', { r: m.r, t, v: -1 }); const watch = name => w.post('/api/join', { r: m.r, name, watch: true });
  const a = await watch('小周'); const b = await watch('小周'); assert.equal(b.s, 200); const v = await by(b.t); assert.equal(v.room.me.seat, 0); assert.equal(v.room.members.length, 8); assert.equal((await by(a.t)).err, '你在别的地方打开了这个房间');
  assert.equal((await watch('朋友2')).s, 400); w.go(40000); const c = await watch('阿明'); assert.equal(c.s, 200); assert.equal((await w.post('/api/do', { r: m.r, t: c.t, a: 'takeover' })).s, 200);
});
test('法官离开：由手机连着的人接手', async () => {
  const w = world(); const m = await room(w); for (let i = 0; i < 4; i++) { w.go(4000); for (const k of [0, 2, 3]) await m.see(k); }
  await m.act(0, 'leave'); assert.equal((await m.see(2)).room.host, true);
});
test('申请接回座位认的是人：中间换过座位也不会拿到别人的；那个人走了，申请也没了', async () => {
  const w = world(); const m = await room(w); await m.act(0, 'start'); const by = t => w.call('GET', '/api/poll', { r: m.r, t, v: -1 });
  const c = await w.post('/api/join', { r: m.r, name: '朋友1', seat: 2 }); await m.act(0, 'lobby'); await m.act(1, 'sit', { seat: 3, swap: (await m.see(2)).room.me.id });
  const k = (await m.see(0)).room.claims; assert.equal(k[0].seat, 3); await m.act(0, 'claim', { id: k[0].id, ok: true });
  const v = await by(c.t); assert.equal(v.room.me.name, '朋友1'); assert.equal(v.room.me.seat, 3); assert.equal((await m.see(2)).s, 200); assert.equal((await m.see(1)).err, '你的座位换到另一部手机上了');
  await m.act(0, 'start'); const d = await w.post('/api/join', { r: m.r, name: '朋友4', seat: 5 }); await m.act(0, 'lobby'); await m.act(4, 'leave'); assert.equal((await m.see(0)).room.claims.length, 0); assert.match((await by(d.t)).err, /离开/);
});
test('旧版程序存下来的申请：更新以后法官还能同意', async () => {
  const w = world(); const m = await room(w); await m.act(0, 'start'); const c = await w.post('/api/join', { r: m.r, name: '朋友3', seat: 4 });
  const d = JSON.parse(JSON.stringify(w.hub.dump())); for (const r of d.rooms) for (const x of r.claims) { x.seat = 4; delete x.who; } w.hub.load(d);
  const [k] = (await m.see(0)).room.claims; assert.equal(k.seat, 4); await m.act(0, 'claim', { id: k.id, ok: true }); const v = await w.call('GET', '/api/poll', { r: m.r, t: c.t, v: -1 }); assert.equal(v.room.me.seat, 4); assert.equal(v.game.me.s, 4);
});
test('申请没有结果的时候，说清楚为什么', async () => {
  const w = world(); const m = await room(w); await m.act(0, 'start'); const why = async t => (await w.call('GET', '/api/poll', { r: m.r, t, v: -1 })).err; const ask = () => w.post('/api/join', { r: m.r, name: '朋友1', seat: 2 });
  const a = await ask(); const b = await ask(); assert.match(await why(a.t), /另一部手机/); await m.act(0, 'claim', { id: (await m.see(0)).room.claims[0].id, ok: false }); assert.match(await why(b.t), /没有同意/);
  const c = await ask(); await m.act(0, 'lobby'); await m.act(0, 'start'); assert.match(await why(c.t), /下一局/);
});
test('看结果的时候才来的人：按旁观看，不会变成走掉的那个人；下一局正常玩', async () => {
  const w = world(); const m = await room(w); await m.act(0, 'start'); const { g } = w.hub.rooms.get(m.r); g.over = { win: 'good', why: 'wolves', seats: [5] }; g.stage = 'over'; g.cur = null;
  assert.equal((await m.see(4)).game.me.s, 5); await m.act(4, 'leave'); m.T.push((await w.post('/api/join', { r: m.r, name: '小周' })).t);
  const v = await m.see(6); assert.equal(v.room.me.seat, 5); assert.equal(v.game.me, undefined); w.go(1000); await m.act(0, 'start'); assert.equal((await m.see(6)).game.me.s, 5);
});
test('法官不坐座位、自己的手机同名在玩：法官不能再坐下，手机照样能换座位', async () => {
  const w = world(); const m = await room(w, 1); await m.act(0, 'sit', { seat: 0 }); m.T.push((await w.post('/api/join', { r: m.r, name: '阿明' })).t);
  assert.equal((await m.act(0, 'sit', { seat: 5 })).s, 400); assert.equal((await m.act(1, 'sit', { seat: 4 })).s, 200); await m.act(1, 'leave'); assert.equal((await m.act(0, 'sit', { seat: 5 })).s, 200);
});
