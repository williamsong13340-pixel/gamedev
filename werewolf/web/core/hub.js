// 房间管理：谁在哪个房间、坐几号、能看到什么。不关心跑在哪里：
//   电脑和网上 → server.mjs；安卓 App → hub.html；都只要转发请求和定时调用 tick。
//
//   hub.handle({ method, path, query, body }, reply)   reply(状态码, 对象) 只会调用一次，长轮询时最多等 20 秒
//   hub.tick()                                          每 0.2 秒调用一次
//   hub.dump() / hub.load(json)                         存盘和恢复
import { newGame, answer, dayAct, tick, skip, pause, resume, view, checkDeck, RULES, GameError } from './engine.js';
import { BOARDS, OTHER_COUNTS, randomDeck, sortDeck } from './boards.js';

const WAIT = 20000; // 长轮询最多等多久
const AWAY = 32000; // 多久没消息算掉线
const IDLE = 4 * 3600e3; // 多久没人用就清掉房间
const CHAT = 40;

class Refuse extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const no = (msg, status = 400) => { throw new Refuse(status, msg); };

function randomInt(n) {
  const u = new Uint32Array(1);
  crypto.getRandomValues(u);
  return u[0] % n;
}
const token = () => { const b = new Uint8Array(16); crypto.getRandomValues(b); return [...b].map(x => x.toString(16).padStart(2, '0')).join(''); };
const cleanName = s => String(s || '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202f\ufeff]/g, '').trim().slice(0, 8);

export function createHub({ now = Date.now, maxRooms = 300 } = {}) {
  const rooms = new Map();
  let waiters = []; // { room, m, v, reply, until }

  function bump(room) {
    room.v++;
    room.active = now();
    const mine = waiters.filter(w => w.room === room);
    if (!mine.length) return;
    waiters = waiters.filter(w => w.room !== room);
    for (const w of mine) w.reply(200, sight(room, w.m));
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
        members: room.members.map(x => ({ id: x.id, name: x.name, seat: x.seat, host: x.id === room.host, on: t - x.seen < AWAY })),
        claims: host ? room.claims.map(c => ({ id: c.id, name: c.name, seat: c.seat })) : [],
      },
      game: room.g ? view(room.g, m.seat) : null,
      chat: room.g && wolfRoom(room, m) ? room.chat : null,
    };
  }
  // 狼人夜里的悄悄话，只有一起行动的狼人能看到
  function wolfRoom(room, m) {
    const p = room.g.p[m.seat];
    return !!p && p.alive && p.camp === 'wolf' && p.pack && !room.g.over;
  }

  const find = q => {
    const room = rooms.get(String(q.r || ''));
    if (!room) no('找不到这个房间，可能已经关闭了', 404);
    return room;
  };
  const who = (room, t) => room.members.find(m => m.token === t) || no('你不在这个房间里', 403);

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
    const b = BOARDS[0];
    const room = { code, v: 1, next: 1, host: 1, members: [], claims: [], chat: [], n: 6, roles: b.roles, rules: { ...RULES }, board: b.id, g: null, active: now() };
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
      if (!seat) { bump(room); return { busy: true, seats: room.members.filter(m => m.seat).map(m => ({ s: m.seat, name: m.name, on: now() - m.seen < AWAY })) }; }
      if (!room.members.some(m => m.seat === seat)) no('没有这个座位');
      room.claims = room.claims.filter(c => c.seat !== seat).slice(-8);
      const c = { id: room.next++, token: token(), name, seat };
      room.claims.push(c);
      bump(room);
      return { r: room.code, t: c.token, claim: true };
    }
    const m = addMember(room, name, freeSeat(room));
    bump(room);
    return { r: room.code, t: m.token };
  }

  function poll(q, reply) {
    const room = find(q);
    const c = room.claims.find(x => x.token === q.t);
    if (c) { waiters.push({ room, m: null, v: -1, reply: () => reply(200, { claim: true }), until: now() + 1500 }); return; }
    const m = who(room, q.t);
    const back = now() - m.seen >= AWAY;
    m.seen = now();
    if (back) bump(room);
    if (String(room.v) !== String(q.v)) { reply(200, sight(room, m)); return; }
    waiters.push({ room, m, v: room.v, reply, until: now() + WAIT });
  }

  // ---------- 房间里的操作 ----------
  const lobby = room => { if (room.g && !room.g.over) no('游戏正在进行'); };
  const playing = room => room.g || no('游戏还没开始');
  const DO = {
    sit(room, m, b) {
      lobby(room);
      const s = +b.seat;
      if (!(s >= 0 && s <= room.n && Number.isInteger(s))) no('没有这个座位');
      if (s && room.members.some(x => x.seat === s && x !== m)) no('这个座位有人了');
      m.seat = s;
    },
    name(room, m, b) { m.name = cleanName(b.name) || no('名字不能是空的'); if (room.g && m.seat && room.g.p[m.seat]) room.g.p[m.seat].name = m.name; },
    leave(room, m) {
      if (room.g && !room.g.over && m.seat) no('游戏正在进行，先等这局结束');
      room.members = room.members.filter(x => x !== m);
      if (!room.members.length) { rooms.delete(room.code); return; }
      if (room.host === m.id) room.host = room.members[0].id;
    },
    takeover(room, m) {
      const h = room.members.find(x => x.id === room.host);
      if (h && now() - h.seen < AWAY) no('法官的手机还在线');
      room.host = m.id;
    },
    ans(room, m, b, t) { answer(playing(room), m.seat, b, t); },
    day(room, m, b, t) { dayAct(playing(room), m.seat, b.k, +b.s || 0, t); },
    chat(room, m, b) {
      if (!room.g || !wolfRoom(room, m) || room.g.stage !== 'night') no('现在不能说');
      const text = String(b.text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 40);
      if (!text) return;
      room.chat = [...room.chat, { s: m.seat, r: room.g.round, text }].slice(-CHAT);
    },
  };
  const HOST = {
    setup(room, m, b) {
      lobby(room);
      const n = b.n === undefined ? room.n : +b.n;
      if (!(Number.isInteger(n) && n >= 5 && n <= 10)) no('人数要在 5 到 10 之间');
      if (b.rules) {
        for (const k of Object.keys(RULES)) if (k in b.rules && typeof b.rules[k] === typeof RULES[k]) room.rules[k] = b.rules[k];
        for (const k of ['talkSec', 'freeSec', 'wordsSec', 'nightSec', 'voteSec']) room.rules[k] = Math.max(0, Math.min(1800, Math.round(room.rules[k]) || 0));
      }
      if (b.board !== undefined || n !== room.n) {
        const preset = BOARDS.find(x => x.id === b.board);
        let roles;
        if (b.board === 'custom') roles = sortDeck((Array.isArray(b.roles) ? b.roles : []).map(String).slice(0, 14));
        else if (b.board === 'random') roles = [];
        else if (preset && n === 6) roles = preset.roles;
        else roles = n === 6 ? BOARDS[0].roles : OTHER_COUNTS[n];
        room.board = b.board === 'custom' || b.board === 'random' ? b.board : n === 6 ? (preset || BOARDS[0]).id : 'std';
        room.roles = roles;
        room.n = n;
        room.rules.open = !!(preset && n === 6 && preset.rules && preset.rules.open) || !!(b.rules && b.rules.open);
        room.rules.n1kill = !(preset && n === 6 && preset.rules && preset.rules.n1kill === false) && !(b.rules && b.rules.n1kill === false);
        for (const x of room.members) if (x.seat > n) { x.seat = 0; x.seat = freeSeat(room); }
      }
    },
    start(room, m, b, t) {
      lobby(room);
      const at = s => room.members.find(x => x.seat === s);
      const seats = Array.from({ length: room.n }, (_, i) => at(i + 1));
      if (seats.some(x => !x)) no(`还差 ${seats.filter(x => !x).length} 个人`);
      const roles = room.board === 'random' ? randomDeck(room.n, () => randomInt(1e9) / 1e9) : room.roles;
      const bad = checkDeck(roles, room.n);
      if (bad) no(bad);
      room.chat = [];
      room.claims = [];
      room.g = newGame({ names: seats.map(x => x.name), roles, rules: room.rules, now: t });
    },
    kick(room, m, b) {
      lobby(room);
      const x = room.members.find(y => y.id === +b.id);
      if (!x || x === m) return;
      room.members = room.members.filter(y => y !== x);
      const gone = waiters.filter(w => w.m === x);
      waiters = waiters.filter(w => w.m !== x);
      for (const w of gone) w.reply(403, { err: '你已经离开这个房间' });
    },
    claim(room, m, b) {
      const c = room.claims.find(x => x.id === +b.id);
      if (!c) return;
      room.claims = room.claims.filter(x => x !== c);
      if (!b.ok) return;
      const seat = room.members.find(x => x.seat === c.seat);
      if (seat) { seat.token = c.token; seat.seen = now(); }
    },
    skip(room, m, b, t) { skip(playing(room), t); },
    pause(room, m, b, t) { pause(playing(room), t); },
    resume(room, m, b, t) { resume(playing(room), t); },
    lobby(room) { room.g = null; room.chat = []; },
  };

  function act(body) {
    const room = find(body);
    const m = who(room, body.t);
    m.seen = now();
    const a = String(body.a);
    if (Object.hasOwn(DO, a)) DO[a](room, m, body, now());
    else if (Object.hasOwn(HOST, a)) {
      if (room.host !== m.id) no('只有法官可以操作', 403);
      HOST[a](room, m, body, now());
    } else no('不认识的操作');
    if (rooms.has(room.code)) bump(room);
    return { ok: true };
  }

  function handle(req, reply) {
    try {
      const { method, path } = req;
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      if (path === '/api/poll') poll(req.query || {}, reply);
      else if (method !== 'POST') reply(405, { err: '请求方式不对' });
      else if (path === '/api/new') reply(200, create(body));
      else if (path === '/api/join') reply(200, join(body));
      else if (path === '/api/do') reply(200, act(body));
      else reply(404, { err: '没有这个功能' });
    } catch (e) {
      if (e instanceof GameError) reply(409, { err: e.message });
      else if (e instanceof Refuse) reply(e.status, { err: e.message });
      else { console.error(e); reply(500, { err: '程序出错了，请刷新页面' }); }
    }
  }

  function prune(hard) {
    const t = now();
    for (const [k, r] of rooms) if (t - r.active > (hard ? 1800e3 : IDLE)) rooms.delete(k);
  }

  let beat = 0;
  function tickAll() {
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
      for (const room of rooms.values()) {
        const on = room.members.map(m => (t - m.seen < AWAY ? 1 : 0)).join('');
        if (on !== room.on) { room.on = on; bump(room); }
      }
      prune(false);
    }
  }

  return {
    handle,
    tick: tickAll,
    rooms,
    dump: () => ({ v: 1, rooms: [...rooms.values()] }),
    load(d) { if (d && d.v === 1) for (const r of d.rooms) if (now() - r.active < IDLE) rooms.set(r.code, r); },
  };
}
