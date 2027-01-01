// 房间管理：谁在哪个房间、坐几号、能看到什么。不关心跑在哪里：
//   电脑和网上 → server.mjs；安卓 App → hub.html；都只要转发请求和定时调用 tick。
//
//   hub.handle({ method, path, query, body }, reply)   reply(状态码, 对象) 只会调用一次，长轮询时最多等 20 秒。
//                                                       长轮询会返回一个函数，对方断开连接时调用它
//   hub.tick()                                          每 0.2 秒调用一次
//   hub.dump() / hub.load(json)                         存盘和恢复
import { newGame, answer, dayAct, tick, skip, spot, pause, resume, view, checkDeck, GameError, RULES } from './engine.js';
import { randomDeck } from './boards.js';
import { firstConfig, configure } from './config.js';

const WAIT = 20000; // 长轮询最多等多久
const OFF = 12000; // 多久没消息，座位上写“掉线”
const AWAY = 32000; // 法官多久没消息，别人才能接手
const IDLE = 4 * 3600e3; // 多久没人用就清掉房间
const NAP = 5000; // 隔了这么久才轮到一次，说明电脑合过盖子、手机睡过，或者程序重新启动过

class Refuse extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const no = (msg, status = 400) => { throw new Refuse(status, msg); };

function randomInt(n) {
  const u = new Uint32Array(1);
  crypto.getRandomValues(u);
  return u[0] % n;
}
const token = () => { const b = new Uint8Array(16); crypto.getRandomValues(b); return [...b].map(x => x.toString(16).padStart(2, '0')).join(''); };
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const cleanName = s => String(s || '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202f\ufeff]/g, '').trim().slice(0, 8);

export function createHub({ now = Date.now, maxRooms = 300 } = {}) {
  const rooms = new Map();
  let waiters = []; // { room, m, v, reply, until }
  let last = 0; // 上一次还醒着的时间

  // 睡着的那段时间谁也操作不了，所以不算：免得一醒来，投票已经截止、大家都成了掉线
  function awake() {
    const t = now();
    const gap = t - last;
    const from = last;
    last = t;
    if (!from || gap < NAP) return;
    for (const room of rooms.values()) {
      for (const m of room.members) m.seen += gap;
      for (const c of room.claims) c.seen += gap;
      if (room.g && !room.g.paused && !room.g.over) { pause(room.g, from); resume(room.g, t); bump(room); }
    }
  }

  // 每个人在不在线，拼成一串，变了才通知大家
  const presence = room => { const t = now(); return room.members.map(m => (t - m.seen < OFF ? 'o' : '-') + (m.id === room.host && t - m.seen < AWAY ? 'h' : '')).join(''); };

  function bump(room) {
    room.v++;
    room.on = presence(room);
    room.active = now();
    const mine = waiters.filter(w => w.room === room);
    if (!mine.length) return;
    waiters = waiters.filter(w => w.room !== room);
    for (const w of mine) if (w.m) w.reply(200, sight(room, w.m)); else w.reply();
  }

  function sight(room, m) {
    const t = now();
    const host = room.host === m.id;
    return {
      v: room.v,
      now: t,
      room: {
        code: room.code, n: room.n, roles: room.roles, rules: room.rules, board: room.board, host,
        hostName: (room.members.find(x => x.id === room.host) || {}).name || '',
        hostOn: t - (room.members.find(x => x.id === room.host) || { seen: 0 }).seen < AWAY,
        me: { id: m.id, name: m.name, seat: m.seat },
        members: room.members.map(x => ({ id: x.id, name: x.name, seat: x.seat, host: x.id === room.host, on: t - x.seen < OFF })),
        claims: host ? room.claims.map(c => ({ id: c.id, name: c.name, who: c.who, seat: (room.members.find(x => x.id === c.who) || { seat: 0 }).seat })) : [],
      },
      game: room.g ? view(room.g, m.late === room.g.began ? 0 : m.seat) : null,
    };
  }

  const find = q => {
    const room = rooms.get(String(q.r || ''));
    if (!room) no('找不到这个房间，可能已经关闭了', 404);
    return room;
  };
  const who = (room, t) => room.members.find(m => m.token === t) || no(((room.left || []).find(x => x.t === t) || {}).why || '你不在这个房间里', 403);
  const part = (room, t, why) => { room.left = [...(room.left || []).slice(-20), { t, why }]; }; // 这部手机为什么不在房间里了：它下次来问的时候告诉它
  function drop(room, test, why) { // 不用再等的申请
    for (const c of room.claims) if (test(c)) part(room, c.token, why);
    room.claims = room.claims.filter(c => !test(c));
  }

  function freeSeat(room) {
    for (let s = 1; s <= room.n; s++) if (!room.members.some(m => m.seat === s)) return s;
    return 0;
  }
  function addMember(room, name, seat) {
    const m = { id: room.next++, token: token(), name, seat, seen: now() };
    room.members.push(m);
    return m;
  }

  function create(body) {
    const name = cleanName(body.name) || '房主';
    if (rooms.size >= maxRooms) prune(true);
    if (rooms.size >= maxRooms) no('房间太多了，请稍后再试', 503);
    let code;
    do code = String(1000 + randomInt(9000)); while (rooms.has(code));
    const room = { code, v: 1, next: 1, host: 1, members: [], claims: [], ...firstConfig(), g: null, active: now() };
    rooms.set(code, room);
    const m = addMember(room, name, body.play === false ? 0 : 1);
    return { r: code, t: m.token };
  }

  function join(body) {
    const room = find(body);
    const old = room.members.find(m => m.token === body.t);
    if (old) { old.seen = now(); return { r: room.code, t: old.token }; }
    const name = cleanName(body.name) || no('请先填名字');
    if (room.members.length >= 24) no('房间里人太多了');
    if (room.g && !room.g.over) {
      // 游戏进行中：只能申请接回某个座位，由法官同意
      const seat = +body.seat || 0;
      if (body.watch) {
        const old = room.members.find(m => m.name === name && (m.seat || m.id !== room.host)); // 只当法官的人换了浏览器，也先旁观，再接手
        if (old && old.seat) no('已经有人叫这个名字了，是你的话请点自己的座位');
        if (old) move(room, old, token(), '你在别的地方打开了这个房间');
        const w = old || addMember(room, name, 0);
        bump(room);
        return { r: room.code, t: w.token };
      }
      if (!seat) { bump(room); return { busy: true, seats: room.members.filter(m => m.seat).map(m => ({ s: m.seat, name: m.name, on: now() - m.seen < OFF })) }; }
      const own = room.members.find(m => m.seat === seat) || no('没有这个座位');
      drop(room, x => x.who === own.id, '有另一部手机也申请了这个座位，以那一部为准');
      room.claims = room.claims.slice(-8);
      const c = { id: room.next++, token: token(), name, who: own.id, seen: now() };
      room.claims.push(c);
      bump(room);
      return { r: room.code, t: c.token, claim: true };
    }
    // 名字一样，多半是同一个人换了浏览器（比如先用微信扫，又用相机扫）：问清楚，别一个人占两个座位
    const twin = room.members.find(m => m.name === name && (m.seat || m.id !== room.host)); // 电脑只当法官，主人用自己的手机玩：可以同名
    if (twin && twin.id === room.host && now() - twin.seen < OFF) no('法官也叫这个名字，请换一个');
    if (twin && !body.me) return { same: true, seat: twin.seat };
    if (twin) move(room, twin, token(), '你在别的地方打开了这个房间');
    const m = twin || addMember(room, name, freeSeat(room));
    if (!twin && room.g) m.late = room.g.began; // 大家还在看结果，这一局他没有玩
    bump(room);
    return { r: room.code, t: m.token };
  }
  // 换一部手机接着用：原来那部会看到说明
  function move(room, m, t, why) {
    dismiss(room, m, why);
    m.token = t;
    m.seen = now();
  }
  // 让某个人正在等的请求马上结束
  function dismiss(room, m, err) {
    part(room, m.token, err);
    const gone = waiters.filter(w => w.m === m);
    waiters = waiters.filter(w => w.m !== m);
    for (const w of gone) w.reply(403, { err });
  }

  function poll(q, reply) {
    const room = find(q);
    const c = room.claims.find(x => x.token === q.t);
    const wait = w => { waiters.push(w); return () => { waiters = waiters.filter(x => x !== w); }; };
    if (c) c.seen = now();
    if (c) return wait({ room, m: null, v: -1, reply: () => reply(200, { claim: true }), until: now() + 1500 });
    const m = who(room, q.t);
    const back = now() - m.seen >= OFF;
    m.seen = now();
    if (back) bump(room);
    if (String(room.v) !== String(q.v)) { reply(200, sight(room, m)); return undefined; }
    return wait({ room, m, v: room.v, reply, until: now() + WAIT });
  }

  // ---------- 房间里的操作 ----------
  const lobby = room => { if (room.g && !room.g.over) no('游戏正在进行'); };
  const playing = room => room.g || no('游戏还没开始');
  const DO = {
    sit(room, m, b) {
      lobby(room);
      const s = +b.seat;
      if (!(s >= 0 && s <= room.n && Number.isInteger(s))) no('没有这个座位');
      const x = s && room.members.find(y => y.seat === s && y !== m);
      if (x && !(m.seat && +b.swap === x.id)) no('这个座位有人了');
      if (s && room.members.some(y => y !== m && y.seat && y.name === m.name)) no('你已经用另一部手机坐下了'); // 只有不坐座位的法官可以和别人同名
      if (x) x.seat = m.seat; // 两个人换座位
      m.seat = s;
    },
    name(room, m, b) {
      const name = cleanName(b.name) || no('名字不能是空的');
      if (room.members.some(x => x !== m && x.name === name)) no('已经有人叫这个名字了');
      m.name = name;
      if (room.g && m.seat && room.g.p[m.seat]) room.g.p[m.seat].name = name;
    },
    leave(room, m) {
      if (room.g && !room.g.over && m.seat) no('游戏正在进行，先等这局结束');
      room.members = room.members.filter(x => x !== m);
      drop(room, c => c.who === m.id, '这个座位的人已经离开了，请重新加入');
      if (!room.members.length) { rooms.delete(room.code); return; }
      if (room.host === m.id) room.host = (room.members.find(x => now() - x.seen < OFF) || room.members[0]).id; // 先找手机连着的人
    },
    takeover(room, m) {
      const h = room.members.find(x => x.id === room.host);
      if (h && now() - h.seen < AWAY) no('法官的手机还在线');
      room.host = m.id;
    },
    ans(room, m, b, t) { answer(playing(room), m.seat, b, t); },
    day(room, m, b, t) { dayAct(playing(room), m.seat, b.k, +b.s || 0, t); },
  };
  const HOST = {
    setup(room, m, b) {
      lobby(room);
      Object.assign(room, configure(room, b));
      for (const x of room.members) if (x.seat > room.n) { x.seat = 0; x.seat = freeSeat(room); }
    },
    start(room, m, b, t) {
      lobby(room);
      const at = s => room.members.find(x => x.seat === s);
      const seats = Array.from({ length: room.n }, (_, i) => at(i + 1));
      if (seats.some(x => !x)) no(`还差 ${seats.filter(x => !x).length} 个人`);
      const roles = room.board === 'random' ? randomDeck(room.n, () => randomInt(1e9) / 1e9) : room.roles;
      const bad = checkDeck(roles, room.n);
      if (bad) no(bad);
      drop(room, () => true, '下一局已经开始了，请重新选你的座位');
      room.g = newGame({ names: seats.map(x => x.name), roles, rules: room.rules, now: t });
    },
    kick(room, m, b) {
      lobby(room);
      const x = room.members.find(y => y.id === +b.id);
      if (!x || x === m) return;
      room.members = room.members.filter(y => y !== x);
      dismiss(room, x, '法官请你离开了座位，可以重新加入');
      drop(room, c => c.who === x.id, '这个座位的人已经离开了，请重新加入');
    },
    claim(room, m, b) {
      const c = room.claims.find(x => x.id === +b.id);
      if (!c) return;
      if (!b.ok) { drop(room, x => x === c, '法官没有同意，请重新扫码'); return; }
      room.claims = room.claims.filter(x => x !== c);
      const own = room.members.find(x => x.id === c.who); // 认人，不认座位号：中间可能换过座位
      if (own) move(room, own, c.token, '你的座位换到另一部手机上了');
    },
    skip(room, m, b, t) { if (b.at === undefined || b.at === spot(playing(room))) skip(playing(room), t); }, // 已经到下一步了就不跳
    pause(room, m, b, t) { pause(playing(room), t); },
    resume(room, m, b, t) { resume(playing(room), t); },
    lobby(room) { room.g = null; },
  };

  function act(body) {
    const room = find(body);
    const m = who(room, body.t);
    m.seen = now();
    const a = String(body.a);
    if (has(DO, a)) DO[a](room, m, body, now());
    else if (has(HOST, a)) {
      if (room.host !== m.id) no('只有法官可以操作', 403);
      HOST[a](room, m, body, now());
    } else no('不认识的操作');
    if (rooms.has(room.code)) bump(room);
    return { ok: true };
  }

  function handle(req, reply) {
    try {
      awake();
      const { method, path } = req;
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      if (path === '/api/poll') return poll(req.query || {}, reply);
      if (method !== 'POST') reply(405, { err: '请求方式不对' });
      else if (path === '/api/new') reply(200, create(body));
      else if (path === '/api/join') reply(200, join(body));
      else if (path === '/api/do') reply(200, act(body));
      else reply(404, { err: '没有这个功能' });
    } catch (e) {
      if (e instanceof GameError) reply(409, { err: e.message });
      else if (e instanceof Refuse) reply(e.status, { err: e.message });
      else { console.error(e); reply(500, { err: '程序出错了，请刷新页面' }); }
    }
    return undefined;
  }

  function prune(hard) {
    const t = now();
    for (const [k, r] of rooms) if (t - r.active > (hard ? 1800e3 : IDLE)) rooms.delete(k);
  }

  let beat = 0;
  function tickAll() {
    awake();
    const t = now();
    for (const room of rooms.values()) {
      if (room.g) {
        try { if (tick(room.g, t)) bump(room); } catch (e) { console.error(e); }
      }
    }
    const late = waiters.filter(w => t >= w.until);
    if (late.length) {
      waiters = waiters.filter(w => t < w.until);
      for (const w of late) { if (w.m) w.m.seen = t; w.reply(200, { v: w.v, now: t }); }
    }
    // 每隔几秒看看有没有人掉线
    if (t - beat > 4000) {
      beat = t;
      for (const w of waiters) if (w.m) w.m.seen = t;
      // 想接回座位的人自己走了，就不用再问法官
      for (const room of rooms.values()) if (room.claims.some(c => t - c.seen > AWAY)) { room.claims = room.claims.filter(c => t - c.seen <= AWAY); bump(room); }
      for (const room of rooms.values()) if (presence(room) !== room.on) { const { active } = room; bump(room); room.active = active; }
      prune(false);
    }
  }

  return {
    handle,
    tick: tickAll,
    rooms,
    dump: () => ({ v: 1, t: last, rooms: [...rooms.values()] }),
    load(d) {
      if (!d || d.v !== 1) return;
      for (const r of d.rooms) {
        if (now() - r.active >= IDLE) continue;
        r.rules = { ...RULES, ...r.rules }; // 旧版存的房间没有后来加的规则
        for (const c of r.claims) if (!c.who) c.who = (r.members.find(m => m.seat === c.seat) || {}).id; // 旧版存的申请只记了座位号
        rooms.set(r.code, r);
      }
      last = d.t || 0;
    },
  };
}
