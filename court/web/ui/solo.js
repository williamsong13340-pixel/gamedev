// 不联网的两种玩法：一部手机放在桌子中间轮流用；自己先试一局，和电脑大臣玩。整局都在这部手机里算
import { html, useState, useEffect, useRef, useFresh, store, Sheet, Choice } from './lib.js';
import * as art from './art.js';
import { Art, Table, usePaper } from './table.js';
import { Over } from './over.js';
import { Cast, Rules } from './setup.js';
import { no, who } from './words.js';
import { newGame, answer, tick, skip, pause, resume, view, waiting, RULES } from '../core/engine.js';
import { configure } from '../core/config.js';
import { MIN, MAX } from '../core/cards.js';
import { BOT_NAMES } from '../core/bots.js';

const now = () => Date.now();
const COUNTS = Array.from({ length: MAX - MIN + 1 }, (_, i) => [MIN + i, MIN + i]);

// 上次没玩完的那一局。离开的时候没来得及暂停的话，从最后一次存盘的时间算起
export const saved = key => {
  const g = store.get(key, null);
  if (!g || g.v !== 1 || g.over) return null;
  pause(g, g.saved || now());
  return g;
};
export const soloDeal = (names, rules) => newGame({ names, rules: { ...configure(RULES, rules), voteSec: 0, pickSec: 0, ghost: false, solo: true }, now: now() });
export const tryDeal = (n, name) => ({ ...newGame({ names: [name || '你', ...BOT_NAMES.slice(0, n - 1)], rules: {}, now: now() }), human: 1, chat: [] });
export const boss = { skip: g => skip(g, now()), pause: g => pause(g, now()), resume: g => resume(g, now()) };

// 一局在本机进行：每 0.2 秒看一次时间到了没有。drive 让电脑大臣行动
export function useLocal(key, first, drive) {
  const ref = useRef(first);
  const [, redraw] = useState(0);
  const touch = () => { ref.current.saved = now(); store.set(key, ref.current); redraw(x => x + 1); };
  useEffect(() => { const t = setInterval(() => { const a = tick(ref.current, now()); const b = drive && drive(ref.current); if (a || b) touch(); }, 200); return () => clearInterval(t); }, []);
  // 来电话、切到别的应用、锁屏：自动暂停，回来再点继续
  useEffect(() => {
    const away = () => { const g = ref.current; if (document.visibilityState === 'hidden' && !g.over && !g.paused) { pause(g, now()); touch(); } };
    document.addEventListener('visibilitychange', away);
    return () => document.removeEventListener('visibilitychange', away);
  }, []);
  return [ref, touch];
}

// ---------- 一部手机：开始以前 ----------
export function SoloSetup({ onStart, onBack }) {
  const [n, setN] = useState(() => { const x = store.get('solo.n', 6); return x >= MIN && x <= MAX ? x : 6; });
  const [names, setNames] = useState(store.get('solo.names', []));
  const [rules, setRules] = useState(() => configure(RULES, store.get('solo.rules', {})));
  const [sheet, setSheet] = useState(false);
  return html`<main class="page set">
    <header class="bar"><h1>一部手机玩</h1><div><button class="link t" onClick=${onBack}>返回</button></div></header>
    <p class="lead t">手机放在桌子中间当主持。要保密的时候，把手机交给那个人看。</p>
    <${Choice} text="几个人玩" value=${n} set=${x => { setN(x); store.set('solo.n', x); }} options=${COUNTS} />
    <${Cast} n=${n} />
    <section class="names"><p class="t"><b>按座位顺序写名字</b><small>不写也能玩，只用号码。</small></p>
      <div>${Array.from({ length: n }, (_, i) => html`<label key=${i}><b class="kz">${i + 1}</b><input maxlength="8" autocomplete="off" aria-label=${`${i + 1} 号的名字`} value=${names[i] || ''} onInput=${e => { const a = [...names]; a[i] = e.target.value; setNames(a); store.set('solo.names', a); }} /></label>`)}</div></section>
    <div class="acts"><button class="btn bare narrow" onClick=${() => setSheet(true)}>规则</button><button class="btn" onClick=${() => onStart(soloDeal(Array.from({ length: n }, (_, i) => (names[i] || '').trim()), rules))}>发身份，开始</button></div>
    ${sheet && html`<${Rules} rules=${rules} solo set=${p => { const r = configure(rules, p); setRules(r); store.set('solo.rules', r); }} onClose=${() => setSheet(false)} />`}
  </main>`;
}

const Green = () => { usePaper('g'); return null; };
// 传手机：先确认是谁拿着，再给他看
const Gate = ({ seat, name, why, onOpen }) => { const ready = useFresh(seat); usePaper('g'); return html`<main class="gate">
  <h1 class="kz">把手机交给</h1>
  <div class="door"><div class="inside"><${Art} svg=${art.person(seat, 'held')} kind="fig" /><div class="name"><b class="kz">${no(seat)}</b>${name && html`<p class="t">${name}</p>`}</div></div></div>
  <p class="t">${why}</p>
  <div class="acts"><button class="btn wide" onClick=${() => ready() && onOpen()}>我是 ${no(seat)}</button></div>
</main>`; };

// ---------- 一部手机：玩的时候 ----------
const SECRET = ['deal', 'draw', 'issue', 'peek', 'told'];
const TITLE = { name: c => `${c}提名谁做宰相？`, check: c => `${c}要查谁的底细？`, pass: c => `${c}把大印交给谁？`, exile: c => `${c}要流放谁？`, veto: c => `${c}，同意都压下吗？` };
export function Solo({ g, touch, onAgain, onSetup }) {
  const [open, setOpen] = useState('');
  const [yes, setYes] = useState({ no: 0, v: {} }); // 记票：谁赞成
  const list = waiting(g);
  const id = g.cur && g.cur.t === 'ask' ? g.cur.id : '';
  const quiet = g.paused || g.over;
  const ready = useFresh(`${g.no}.${g.stage}.${!!g.paused}`);
  useEffect(() => { if (g.paused) setOpen(''); }, [!!g.paused]); // 停过以后，先确认是谁拿着手机

  if (g.over && g.stage === 'over') return html`<${Over} g=${view(g, 0)}><button class="btn" onClick=${onAgain}>再来一局</button><button class="btn bare" onClick=${onSetup}>换人数或名字</button></${Over}>`;
  const put = seat => async (btn, pick) => { answer(g, seat, { id: g.no, btn, pick }, now()); touch(); };

  if (!quiet && id === 'ready') return html`<${Green} /><main class="gate"><h1 class="kz">放回桌子中间</h1><${Art} svg=${art.memorial('back')} kind="paper" /><p class="t">大家一起看颁布的是哪一道。</p>
    <div class="acts"><button class="btn wide" onClick=${() => { if (!ready()) return; skip(g, now()); touch(); }}>放好了，翻开</button></div></main>`;

  // 要保密的步骤：把手机交给那个人
  if (!quiet && SECRET.includes(id) && list.length) {
    const seat = list[0];
    const key = `${g.no}:${seat}`;
    if (open !== key) return html`<${Gate} key=${key} seat=${seat} name=${g.p[seat].name} why=${id === 'deal' ? '拿到手机以后再点，别让旁边的人看到。' : '只给他自己看，别人先不要看。'} onOpen=${() => setOpen(key)} />`;
    return html`<${Table} key=${key} g=${view(g, seat)} now=${now} solo act=${put(seat)} />`;
  }

  const base = view(g, 0);
  // 一起比手势，再点一下赞成的人
  if (!quiet && id === 'vote') {
    const v = yes.no === g.no ? yes.v : {};
    const n = list.filter(s => v[s]).length;
    const pass = n * 2 > list.length;
    const send = () => { if (!ready()) return; const step = g.no; for (const s of list) answer(g, s, { id: step, btn: v[s] ? 'yes' : 'no' }, now()); touch(); };
    return html`<${Table} g=${base} now=${now} solo marks=${Object.fromEntries(list.filter(s => v[s]).map(s => [s, '赞成']))} tap=${s => setYes({ no: g.no, v: { ...v, [s]: !v[s] } })}>
      <div class="prompt"><h2 class="t">谁赞成？点一下他的座位</h2><p class="hint t">大家先想好，数到三一起比：赞成的拇指朝上，反对的拇指朝下。</p>
        <div class="acts"><button class="btn wide" onClick=${send}>记好了：${n} 比 ${list.length - n}，${pass ? '通过' : '没通过'}</button></div></div></${Table}>`;
  }
  // 大家都能看的选择：直接在桌子中间点
  if (!quiet && TITLE[id] && list.length) {
    const q = view(g, list[0]).ask;
    return html`<${Table} g=${{ ...base, ask: { ...q, title: TITLE[id](no(list[0])) } }} now=${now} solo act=${put(list[0])} />`;
  }
  return html`<${Table} g=${base} now=${now} solo>${!!g.paused && html`<button class="btn wide" onClick=${() => { resume(g, now()); touch(); }}>继续</button>`}</${Table}>`;
}

// 忘了身份：选座位，再按住看
export function Forgot({ g, onClose }) {
  const [s, setS] = useState(0);
  if (!s) return html`<${Sheet} title="谁忘了身份？" onClose=${onClose}><div class="acts col">${g.order.filter(x => g.p[x].alive).map(x => html`<button class="btn line name" onClick=${() => setS(x)}>${who(x, g.p[x].name)}</button>`)}</div></${Sheet}>`;
  return html`<div class="over-all"><${Table} g=${{ ...view(g, s), paused: false, stage: 'deal', ask: { id: 'x', k: 'card', title: `${no(s)}的身份`, hint: '按住大门查看，别让旁边的人看到。', hold: true, btns: [{ id: 'ok', text: '我记住了' }] } }} now=${now} solo act=${async () => onClose()}><button class="link t" onClick=${() => setS(0)}>选错人了</button></${Table}></div>`;
}

// ---------- 自己先试一局 ----------
export function TrySheet({ onStart, onClose }) {
  const [n, setN] = useState(6);
  return html`<${Sheet} title="和电脑先试一局" onClose=${onClose}>
    <p class="lead">你坐 1 号，其他人由电脑来当。每一步都有提示，适合第一次玩。</p>
    <${Choice} text="一共几个人" value=${n} set=${setN} options=${COUNTS} /><${Cast} n=${n} />
    <div class="acts"><button class="btn wide" onClick=${() => onStart(tryDeal(n, store.get('name', '')))}>开始</button></div></${Sheet}>`;
}
