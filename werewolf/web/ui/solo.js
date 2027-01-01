// 一部手机轮流用：手机放在桌子中间当法官。整局都在这部手机里算，不需要网络
import { html, useState, useEffect, useRef, useFresh, store, toast, Sheet } from './lib.js';
import { Roundel, Cut, SeatArt } from './art.js';
import { Table } from './table.js';
import { Over } from './over.js';
import { BoardCard, Setup } from './setup.js';
import { no } from './words.js';
import { newGame, answer, dayAct, dayPower, tick, skip, pause, resume, view, waiting, checkDeck } from '../core/engine.js';
import { ROLES } from '../core/roles.js';
import { firstConfig, configure } from '../core/config.js';
import { randomDeck } from '../core/boards.js';

const now = () => Date.now();
const NOLIMIT = { pace: 'voice', voteSec: 0, ghost: false, solo: true };

// 上次没玩完的那一局。离开的时候没来得及暂停的话，从最后一次存盘的时间算起
export const savedSolo = () => {
  const g = store.get('solo.game', null);
  if (!g || g.v !== 1 || g.over) return null;
  pause(g, g.saved || now());
  return g;
};

function deal(cfg, names) {
  const roles = cfg.board === 'random' ? randomDeck(cfg.n) : cfg.roles;
  return newGame({ names: Array.from({ length: cfg.n }, (_, i) => names[i] || ''), roles, rules: { ...cfg.rules, ...NOLIMIT }, now: now() });
}

export function SoloSetup({ onStart, onBack }) {
  const [cfg, setCfg] = useState(() => { const c = store.get('solo.cfg', null); try { return c ? configure(firstConfig(), c) : firstConfig(); } catch (e) { return firstConfig(); } });
  const [names, setNames] = useState(store.get('solo.names', []));
  const [sheet, setSheet] = useState(false);
  const change = p => { try { const c = configure(cfg, p); setCfg(c); store.set('solo.cfg', c); } catch (e) { toast(e.message); } };
  const bad = cfg.board === 'random' ? '' : checkDeck(cfg.roles, cfg.n);
  const start = () => { onStart(deal(cfg, names.map(x => (x || '').trim()))); };
  return html`<main class="page">
    <header class="top"><button class="back" onClick=${onBack}>返回</button><h1>一部手机玩</h1></header>
    <p class="lead">手机放在桌子中间当法官。夜里所有人闭眼，叫到谁，谁就睁眼在手机上点。</p>
    <section class="names"><h2>按座位顺序写名字</h2><p class="hint">不写也能玩，只用号码。</p>
      <div>${Array.from({ length: cfg.n }, (_, i) => html`<label key=${i}><span class="no"><${SeatArt} /><b>${i + 1}</b></span><input maxlength="8" autocomplete="off" aria-label=${`${i + 1} 号的名字`} value=${names[i] || ''} onInput=${e => { const a = [...names]; a[i] = e.target.value; setNames(a); store.set('solo.names', a); }} /></label>`)}</div></section>
    <${BoardCard} cfg=${cfg} onOpen=${() => setSheet(true)} />
    ${bad && html`<p class="hint">${bad}</p>`}
    <button class="btn wide" disabled=${!!bad} onClick=${start}>发牌，开始</button>
    ${sheet && html`<${Setup} cfg=${cfg} change=${change} solo onClose=${() => setSheet(false)} />`}
  </main>`;
}

// 传手机：先确认是谁拿着，再给他看
const Gate = ({ seat, name, why, onOpen, onBack }) => { const ready = useFresh(seat); return html`<main class="gate">
  <${Roundel}><b class="big">${seat}</b></${Roundel}>
  <h1>把手机交给 ${seat} 号${name ? ` ${name}` : ''}</h1>
  <p class="hint">${why}</p>
  <button class="btn wide" onClick=${() => ready() && onOpen()}>我是 ${seat} 号</button>
  ${onBack && html`<button class="btn text" onClick=${onBack}>点错了，返回</button>`}
</main>`; };

export function useSolo(first) {
  const ref = useRef(first);
  const [, redraw] = useState(0);
  const touch = () => { ref.current.saved = now(); store.set('solo.game', ref.current); redraw(x => x + 1); };
  useEffect(() => { const t = setInterval(() => { if (tick(ref.current, now())) touch(); }, 200); return () => clearInterval(t); }, []);
  // 来电话、切到别的应用、锁屏：自动暂停，回来再点继续
  useEffect(() => {
    const away = () => { const g = ref.current; if (document.visibilityState === 'hidden' && !g.over && !g.paused) { pause(g, now()); touch(); } };
    document.addEventListener('visibilitychange', away);
    return () => document.removeEventListener('visibilitychange', away);
  }, []);
  return [ref, touch];
}

export function Solo({ g, touch, onAgain, onSetup }) {
  const [open, setOpen] = useState('');
  const [votes, setVotes] = useState(null); // { no, v: {座位: 投给谁} }
  const [using, setUsing] = useState(null); // 白天技能：{ s: 谁, got: 手机已经在他手里 }
  const held = useRef(false); // 用技能的时候先暂停，免得传手机把发言时间用掉
  const [ask, setAsk] = useState(false);
  const cur = g.cur;
  const list = waiting(g);
  const id = cur && cur.t === 'ask' ? cur.id : '';
  const quiet = g.paused || g.over;
  const ready = useFresh(`${g.no}.${g.stage}.${!!g.paused}.${votes ? Object.keys(votes.v).length : ''}`);
  useEffect(() => { setUsing(null); setAsk(false); }, [g.no, g.stage]);
  useEffect(() => { if (g.paused) setOpen(''); }, [!!g.paused]); // 停过以后，先确认是谁拿着手机
  useEffect(() => { // 用技能的时候本来就停着，上面那句管不到：来过电话、锁过屏，也要重新确认
    const away = () => { if (document.visibilityState === 'hidden') setUsing(u => u && { ...u, got: false }); };
    document.addEventListener('visibilitychange', away);
    return () => document.removeEventListener('visibilitychange', away);
  }, []);

  if (g.over && !cur) return html`<${Over} g=${view(g, 0)}><button class="btn" onClick=${onAgain}>再来一局</button><button class="btn line" onClick=${onSetup}>换身份</button></${Over}>`;

  // 白天技能：手机交给他，能不能用只有他自己看到。桌上的人看不出来，就没法拿“自爆”来证明自己不是狼
  const claim = s => { setAsk(false); held.current = !g.paused; pause(g, now()); setUsing({ s, got: false }); touch(); };
  const go = () => { if (held.current) resume(g, now()); held.current = false; };
  const drop = () => { setUsing(null); go(); touch(); };
  if (using && !g.over) {
    const { s } = using;
    if (!using.got) return html`<${Gate} seat=${s} name=${g.p[s].name} why="只给他自己看，别人先不要看。" onOpen=${() => setUsing({ s, got: true })} onBack=${drop} />`;
    const real = dayPower(g, s);
    const v = { ...view(g, 0), paused: 0, step: null };
    if (!real) return html`<${Table} g=${{ ...v, ask: { id: `use${s}`, k: 'none', title: '你现在没有可以用的技能', hint: '别说出来，把手机放回桌子中间。', btns: [{ id: 'ok', text: '知道了' }] } }} now=${now} solo act=${async () => drop()} />`;
    const day = async (k, to) => {
      if (!k) { drop(); return; }
      go();
      dayAct(g, s, k, to, now());
      setUsing(null);
      touch();
    };
    return html`<${Table} g=${{ ...v, power: real }} now=${now} solo using=${using} day=${day} />`;
  }

  // 都看完身份了：先把手机放回桌子中间，再天黑
  if (!quiet && id === 'ready') return html`<main class="gate"><${Roundel}><${Cut} id="wolf-howl" /></${Roundel}><h1>把手机放到桌子中间</h1>
    <p class="hint">大家都看完身份了。放好以后，所有人闭上眼睛，听法官说话。</p>
    <button class="btn wide" onClick=${() => { if (!ready()) return; skip(g, now()); touch(); }}>放好了，天黑</button></main>`;

  // 需要传手机单独看的步骤
  if (!quiet && ['deal', 'link', 'recheck', 'check'].includes(id) && list.length) {
    const seat = list[0];
    const key = `${g.no}:${seat}`;
    if (open !== key) return html`<${Gate} seat=${seat} name=${g.p[seat].name} why=${id === 'check' ? '只给他自己看，别人先不要看。' : '拿到手机以后再点，别让旁边的人看到。'} onOpen=${() => setOpen(key)} />`;
    return html`<${Table} g=${view(g, seat)} now=${now} solo act=${async (btn, pick) => { answer(g, seat, { id: g.no, btn, pick }, now()); touch(); }} />`;
  }

  // 记票：大家同时用手指，再一个一个记下来
  if (!quiet && id === 'vote' && list.length) {
    const all = Object.keys(cur.items).map(Number);
    const mine = votes && votes.no === g.no ? votes.v : null;
    const base = { ...view(g, 0), done: mine ? Object.keys(mine).map(Number) : [] };
    if (!mine) return html`<${Table} g=${base} now=${now} solo><div class="prompt"><h2>一起用手指出要投的人</h2><p class="hint">${all.length < g.order.filter(s => g.p[s].alive).length ? `这次由 ${all.join('、')} 号投票${base.pk ? `，只能指 ${base.pk.join('、')} 号` : ''}。` : '指好以后别动，再开始记票。'}</p><div class="acts"><button class="btn" onClick=${() => setVotes({ no: g.no, v: {} })}>指好了，开始记票</button></div></div></${Table}>`;
    const next = all.find(s => !(s in mine));
    if (next) {
      const q = view(g, next).ask;
      const put = to => setVotes({ no: g.no, v: { ...mine, [next]: to } });
      const last = all[all.indexOf(next) - 1];
      const back = () => { if (!ready()) return; const v = { ...mine }; delete v[last]; setVotes({ no: g.no, v }); };
      return html`<${Table} g=${{ ...base, step: { id: 'tick', seat: next }, ask: { ...q, id: `${q.id}.${next}`, k: 'tick', quick: true, title: `${no(next)}指着谁？`, hint: '点一下那个人的座位，马上记下一个。', btns: [{ id: 'ok', text: '投他', n: 1 }, { id: 'skip', text: `${no(next)}弃票`, tone: 'mute' }] } }} now=${now} solo
        act=${async (btn, pick) => put(btn === 'skip' ? 0 : pick[0])}><button class=${last ? 'btn text' : 'btn text gone'} disabled=${!last} onClick=${back}>记错了，重记 ${last} 号</button></${Table}>`;
    }
    const count = {};
    for (const s of all) count[mine[s]] = (count[mine[s]] || 0) + 1;
    if (count[g.today.hex]) count[g.today.hex]++; // 被乌鸦诅咒的多算一票，和结果一样
    const send = () => { if (!ready()) return; for (const s of all) answer(g, s, { id: g.no, btn: mine[s] ? 'ok' : 'skip', pick: mine[s] ? [mine[s]] : [] }, now()); setVotes(null); touch(); };
    return html`<${Table} g=${{ ...base, tally: { votes: mine, count, best: [], r: g.round } }} now=${now} solo><div class="prompt"><h2>都记好了</h2><p class="hint">看一下桌面上的票数对不对。</p><div class="acts"><button class="btn line" onClick=${() => ready() && setVotes({ no: g.no, v: {} })}>重新记</button><button class="btn" onClick=${send}>没错</button></div></div></${Table}>`;
  }

  // 夜里：叫到谁，谁在手机上点。狼人一起决定，点一次就算大家都同意
  if (!quiet && g.stage === 'night' && list.length) {
    const seat = list[0];
    const act = async (btn, pick, q) => {
      if (btn === 'sel') { answer(g, seat, { id: g.no, btn, pick }, now()); return; } // 先记着：时间到了还没按“袭击”，就按选中的算
      const team = id === 'wolves' && ['knife', 'meet', 'idle'].includes(q.k) ? list.filter(s => cur.items[s][0].k === q.k) : [seat];
      const step = g.no;
      team.forEach((s, i) => { try { answer(g, s, { id: step, btn, pick }, now()); } catch (e) { if (!i) throw e; } });
      touch();
    };
    return html`<${Table} g=${view(g, seat)} now=${now} solo act=${act} />`;
  }

  // 白天：大家一起看的画面
  const talking = !quiet && ['speak', 'words'].includes(id) && list.length > 0;
  const free = !quiet && id === 'free';
  const skills = [['自爆', g.deck.some(r => ROLES[r].boom)], ['决斗', g.deck.includes('knight')]].filter(x => x[1]).map(x => x[0]);
  const canUse = !quiet && ['talk', 'pk', 'free'].includes(g.stage) && cur && cur.t === 'ask' && skills.length > 0;
  return html`<${Table} g=${view(g, 0)} now=${now} solo>
    ${talking && html`<button class="btn wide" onClick=${() => { if (!ready()) return; answer(g, cur.seat, { id: g.no, btn: 'ok' }, now()); touch(); }}>${no(cur.seat)}说完了</button>`}
    ${free && html`<button class="btn wide" onClick=${() => { if (!ready()) return; skip(g, now()); touch(); }}>讨论结束，投票</button>`}
    ${canUse && html`<button class="btn text" onClick=${() => setAsk(true)}>有人要${skills.join('或')}</button>`}
    ${!!g.paused && html`<button class="btn wide" onClick=${() => { resume(g, now()); touch(); }}>继续</button>`}
    ${ask && html`<${Sheet} title="谁要用技能？" onClose=${() => setAsk(false)}><p class="hint">请他自己喊出来，再点他的号码，把手机交给他。</p><div class="acts col">${g.order.filter(s => g.p[s].alive).map(s => html`<button class="btn line" onClick=${() => claim(s)}>${no(s)} ${g.p[s].name}</button>`)}</div></${Sheet}>`}
  </${Table}>`;
}

// 忘了身份：选座位，再按住看
export function Forgot({ g, onClose }) {
  const [s, setS] = useState(0);
  if (!s) return html`<${Sheet} title="谁忘了身份？" onClose=${onClose}><div class="acts col">${g.order.filter(x => g.p[x].alive).map(x => html`<button class="btn line" onClick=${() => setS(x)}>${no(x)} ${g.p[x].name}</button>`)}</div></${Sheet}>`;
  const v = view(g, s);
  return html`<div class="over-all"><${Table} g=${{ ...v, paused: false, stage: 'deal', ask: { id: 'x', k: 'card', title: `${no(s)}的身份`, hint: '按住牌查看，别让旁边的人看到。', hold: 'card', btns: [{ id: 'ok', text: '我记住了' }] } }} now=${now} solo act=${async () => onClose()}><button class="btn text" onClick=${() => setS(0)}>选错人了</button></${Table}></div>`;
}

export const soloDeal = deal;
export const soloDo = { skip: g => skip(g, now()), pause: g => pause(g, now()), resume: g => resume(g, now()) };
