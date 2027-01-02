// 电脑大臣：自己先试一局的时候，用来凑满人数。
// 只看得到它那个座位能看到的东西（view），不作弊，所以它也会猜错。

export const BOT_NAMES = ['张尚书', '李侍郎', '王御史', '赵将军', '钱太傅', '孙学士', '周都督', '吴翰林', '郑主簿'];

// 每个人有多可疑：越大越像奸党。从公开的记录和自己亲眼看到的推算
function doubts(v) {
  const d = {};
  for (const x of v.seats) d[x.s] = 0;
  const add = (s, n) => { if (s) d[s] += n; };
  for (const e of v.past) {
    if (e.kind && !e.chaos) {
      const bad = e.kind === 'bad';
      add(e.chair, bad ? 1 : -0.7);
      add(e.aide, bad ? 1.1 : -0.9);
      for (const s in e.votes || {}) add(+s, e.votes[s] ? (bad ? 0.25 : -0.15) : (bad ? -0.2 : 0.2));
    }
    if (e.clear) add(e.aide, -0.6);
  }
  for (const f of v.me.facts) {
    if (f.k === 'check') add(f.s, f.camp === 'bad' ? 20 : -20);
    const round = v.past.find(e => e.r === f.r) || {};
    // 我掌印，给了宰相一道良策，他却颁布奸计：几乎就是奸党
    if (f.k === 'drew' && f.held !== undefined && round.kind === 'bad' && !round.chaos) add(f.aide, f.cards.filter((_, i) => i !== f.held).includes('good') ? 9 : -1);
    // 我做宰相，拿到两道奸计：掌印的人有点可疑，也可能真的抽到三道奸计
    if (f.k === 'got' && f.cards.every(c => c === 'bad')) add(f.chair, 1.2);
  }
  for (const m of v.me.mates) d[m.s] = m.role === 'xiang' ? 40 : 30;
  return d;
}

// r 是 0 到 1 的随机数函数
export function decide(v, r) {
  const { ask, me } = v;
  const d = doubts(v);
  const evil = me.camp === 'bad';
  const jitter = () => (r() - 0.5) * 0.9;
  const by = (list, f) => [...list].map(s => [s, f(s) + jitter()]).sort((a, b) => a[1] - b[1]).map(x => x[0]);
  const mate = s => me.mates.some(m => m.s === s);
  const boss = (me.mates.find(m => m.role === 'xiang') || {}).s || 0;
  const danger = v.laid.bad.length >= 3;
  const out = (pick, btn = 'ok') => ({ btn, pick: [pick] });
  const at = kind => ask.cards.indexOf(kind) + 1;
  switch (ask.k) {
    case 'name': {
      if (evil && danger && ask.from.includes(boss) && !v.seats.find(x => x.s === boss).cleared && r() < 0.6) return out(boss);
      if (evil && r() < 0.35 && ask.from.some(mate)) return out(ask.from.find(mate));
      return out(by(ask.from, s => (evil ? (mate(s) ? 0.3 : d[s]) : d[s]))[0]);
    }
    case 'vote': {
      if (v.aide === me.s || v.chair === me.s) return { btn: 'yes' };
      if (evil) {
        if (danger && v.aide === boss) return { btn: 'yes' };
        if (v.fails === 2) return { btn: r() < 0.5 ? 'yes' : 'no' };
        return { btn: r() < (mate(v.aide) || mate(v.chair) ? 0.85 : 0.5) ? 'yes' : 'no' };
      }
      const risk = d[v.chair] * 0.8 + d[v.aide] + jitter();
      const limit = v.fails === 2 ? 3 : danger && !v.seats.find(x => x.s === v.aide).cleared ? 0.7 : 1.5;
      return { btn: risk < limit ? 'yes' : 'no' };
    }
    case 'draw': {
      const good = ask.cards.filter(c => c === 'good').length;
      if (!good || good === 3) return out(1 + Math.floor(r() * 3));
      const cheat = me.role === 'chen' ? (v.laid.good.length >= 3 || v.laid.bad.length >= 3 ? 0.85 : 0.5) : me.role === 'xiang' ? 0.25 : 0;
      return out(at(r() < cheat ? 'good' : 'bad'));
    }
    case 'issue': {
      const both = ask.cards[0] !== ask.cards[1];
      const canRefuse = ask.btns.some(b => b.id === 'veto');
      if (!both) return canRefuse && !evil && ask.cards[0] === 'bad' ? { btn: 'veto' } : out(1 + Math.floor(r() * 2));
      const last = v.laid.good.length === 4 || v.laid.bad.length === 5;
      const cheat = evil ? (last ? 1 : me.role === 'chen' ? 0.75 : 0.3) : 0;
      return out(at(r() < cheat ? 'bad' : 'good'));
    }
    case 'veto': { // 交给宰相的是哪两道，自己知道：忠臣给过良策就不同意，奸党给过奸计就不同意
      const f = me.facts[me.facts.length - 1];
      return { btn: f.cards.some((c, i) => i !== f.held && c === (evil ? 'bad' : 'good')) ? 'no' : 'yes' };
    }
    case 'check': return out(by(ask.from, s => -Math.abs(Math.min(d[s], 8)))[0]);
    case 'pass': return out(by(ask.from, s => (evil ? (mate(s) ? -3 : d[s]) : d[s]))[0]);
    case 'exile': return out(by(ask.from, s => (evil ? (mate(s) ? 50 : d[s]) : -d[s]))[0]);
    default: return { btn: ask.btns[0].id };
  }
}

// ---------- 电脑大臣说的话 ----------
// 奏折颁布以后，掌印的人和宰相会说自己看到了什么。忠臣说真话；奸党做了手脚就说谎
const pile = cards => {
  const good = cards.filter(c => c === 'good').length;
  const all = ['', '一道', '两道', '三道'];
  if (!good || good === cards.length) return `${all[cards.length]}${good ? '良策' : '奸计'}`;
  return `${all[good]}良策和${all[cards.length - good]}奸计`;
};
// 返回 [{ s, text }]。evil(s) 说明这个座位是不是奸党；me 是真人的座位，不替他说话
export function claims(e, evil, me, r) {
  const x = e.secret;
  const out = [];
  if (!x || !e.kind || e.chaos) return out;
  if (e.power && e.power.s && x.camp) {
    if (e.chair !== me) {
      const lie = evil(e.chair) && (x.camp === 'bad' || r() < 0.5);
      const bad = lie ? x.camp !== 'bad' : x.camp === 'bad';
      out.push({ s: e.chair, text: `我查了 ${e.power.s} 号，他是${bad ? '奸党的人' : '忠臣'}。` });
    }
    return out;
  }
  if (e.kind !== 'bad') return out;
  const hid = x.cards[x.held] === 'good'; // 掌印的人压下了良策
  const chose = x.hand.includes('good'); // 宰相手里有良策，却颁布了奸计
  if (e.chair !== me) out.push({ s: e.chair, text: evil(e.chair) && (hid || (chose && evil(e.aide))) ? `我抽到${pile(['bad', 'bad', 'bad'])}。` : chose ? `我抽到${pile(x.cards)}，给了他一道良策！` : `我抽到${pile(x.cards)}。` });
  if (e.aide !== me) out.push({ s: e.aide, text: chose ? (evil(e.aide) ? '给我的两道都是奸计。' : '我选错了。') : '给我的两道都是奸计。' });
  return out;
}
