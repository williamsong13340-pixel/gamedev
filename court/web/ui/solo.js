// 不联网的两种玩法：一部手机放在桌子中间轮流用；自己先试一局，和电脑大臣玩。整局都在这部手机里算
import { html, useState, useEffect, useRef, useFresh, store, Sheet, Choice } from './lib.js';
import * as art from './art.js';
import { Art, Table, useGreen } from './table.js';
import { Over } from './over.js';
import { Cast, Rules } from './setup.js';
import { no, who } from './words.js';
import { newGame, answer, tick, skip, pause, resume, view, waiting, RULES } from '../core/engine.js';
import { configure } from '../core/config.js';
import { MIN, MAX, DANGER, TRIES } from '../core/cards.js';
import { lineMs } from '../core/lines.js';
import { BOT_NAMES, decide, claims } from '../core/bots.js';

const now = () => Date.now();
const COUNTS = Array.from({ length: MAX - MIN + 1 }, (_, i) => [MIN + i, MIN + i]);

// 上次没玩完的那一局。离开的时候没来得及暂停的话，从最后一次存盘的时间算起
export const saved = key => {
  const g = store.get(key, null);
  if (!g || g.v !== 1 || g.over) return null;
  pause(g, g.saved || now());
  return g;
};
export const soloDeal = (names, rules) => newGame({ names, rules: { ...configure(RULES, rules), voteSec: 0, ghost: false, solo: true }, now: now() });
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

const Green = () => { useGreen(true); return null; };
// 传手机：先确认是谁拿着，再给他看
const Gate = ({ seat, name, why, onOpen }) => { const ready = useFresh(seat); useGreen(true); return html`<main class="gate">
  <h1 class="kz">把手机交给</h1>
  <div class="door"><div class="inside"><${Art} svg=${art.person(seat, { sky: 'y' })} kind="fig" /><div class="name"><b class="kz">${no(seat)}</b>${name && html`<p class="t">${name}</p>`}</div></div></div>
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
  return html`<div class="over-all"><${Table} g=${{ ...view(g, s), paused: false, stage: 'deal', ask: { id: 'x', k: 'card', title: `${no(s)}的身份`, hint: '按住牌查看，别让旁边的人看到。', hold: true, btns: [{ id: 'ok', text: '我记住了' }] } }} now=${now} solo act=${async () => onClose()}><button class="link t" onClick=${() => setS(0)}>选错人了</button></${Table}></div>`;
}

// ---------- 自己先试一局 ----------
export function TrySheet({ onStart, onClose }) {
  const [n, setN] = useState(6);
  return html`<${Sheet} title="和电脑先试一局" onClose=${onClose}>
    <p class="lead">你坐 1 号，其他人由电脑来当。每一步都有提示，适合第一次玩。</p>
    <${Choice} text="一共几个人" value=${n} set=${setN} options=${COUNTS} /><${Cast} n=${n} />
    <div class="acts"><button class="btn wide" onClick=${() => onStart(tryDeal(n, store.get('name', '')))}>开始</button></div></${Sheet}>`;
}

// 电脑大臣什么时候行动：等主持人说完，再想一会儿
let plan = null;
export function drive(g) {
  if (g.paused || g.over) return false;
  const e = g.past[g.past.length - 1];
  // 奏折颁布以后、查到底细以后，他们会说自己看到了什么
  const mark = e && (e.kind && g.stage === 'laid' ? `${e.r}a` : e.power && e.power.s && e.secret && e.secret.camp && g.stage !== 'told' ? `${e.r}b` : '');
  let moved = false;
  if (mark && g.spoke !== mark) {
    g.spoke = mark;
    g.chat = claims(mark.endsWith('a') ? { ...e, power: null } : e, s => g.p[s].role !== 'zhong', g.human, Math.random);
    moved = true;
  }
  if (['vote', 'draw'].includes(g.stage) && g.chat.length) { g.chat = []; moved = true; }
  const list = waiting(g).filter(s => s !== g.human);
  if (!list.length) return moved;
  const t = now();
  if (!plan || plan.no !== g.no || plan.began !== g.began) {
    const quiet = Math.max(t, g.say.at + g.say.lines.reduce((ms, l) => ms + lineMs(l) + 120, 0));
    const wait = { deal: [0, 900], vote: [500, 3500], name: [2500, 4500] }[g.stage] || [1500, 3000];
    plan = { no: g.no, began: g.began, at: Object.fromEntries(list.map(s => [s, (g.stage === 'deal' ? t : quiet) + wait[0] + Math.random() * (wait[1] - wait[0])])) };
  }
  for (const s of list) if (t >= plan.at[s]) { const v = view(g, s); answer(g, s, { id: g.no, k: v.ask.k, ...decide(v, Math.random) }, t); return true; }
  return moved;
}

// 每一步的提示：只在这种玩法里有
export function coach(v) {
  const { me, ask } = v;
  const evil = me.camp === 'bad';
  const danger = v.laid.bad.length >= DANGER;
  const boss_ = me.mates.find(m => m.role === 'xiang');
  if (!me.alive) return '你被流放了。看他们怎么玩完这一局，也可以点右上角的菜单结束。';
  if (v.stage === 'laid' || v.stage === 'over') return '';
  if (!ask) {
    if (v.stage === 'name' && v.past.length > 1) return '真的玩的时候，这段时间大家会讨论：上一轮的两个人说自己看到了什么，谁在说谎。';
    return '';
  }
  switch (ask.k) {
    case 'name': return me.role === 'chen' && danger && boss_ && ask.from.includes(boss_.s) ? `已经有三道奸计了。让 ${no(boss_.s)}当上宰相，你们马上就赢。` : evil ? '你是奸党：可以提名同伴，也可以先装好人，提名别人。' : danger ? '已经有三道奸计了：选到奸相，奸党马上就赢。选一个你信得过的人。' : '选一个你觉得可靠的人。颜色变暗的人现在不能选。';
    case 'vote': return v.fails === TRIES - 1 ? '这次再不通过，就会直接颁布最上面的一道，多半是奸计。' : danger && !evil ? `想一想：${no(v.aide)}会不会是奸相？他是的话，通过以后奸党马上就赢。` : '赞成，就让他们两个去选奏折。反对，就换下一个人掌印。';
    case 'draw': return evil ? '你可以压下良策，再说自己抽到三道奸计。做多了会被怀疑。' : '你是忠臣：压下奸计，把良策留给宰相。';
    case 'issue': return evil ? '你可以颁布奸计，再说他给你的两道都是奸计。' : ask.cards.includes('good') ? '你是忠臣：颁布良策。' : '两道都是奸计，没办法，只能颁布一道。大家会怀疑你。';
    case 'veto': return '都压下的话，这一轮什么也不颁布，但是算一次没通过。';
    case 'peek': return '记住这三道：下一个掌印的人就会抽到它们。';
    case 'check': return evil ? '你是奸党：查完以后，可以说真话，也可以冤枉他。' : '查一个你最拿不准的人。';
    case 'told': return '这个结果只有你知道。真的玩的时候，你可以告诉大家，也可以不说。';
    case 'pass': return evil ? '可以交给同伴，也可以交给一个容易骗的人。' : '交给你最信得过的人。';
    case 'exile': return evil ? '流放一个忠臣，你们的人就更多了。' : '流放你觉得最像奸相的人。流放对了，忠臣马上就赢。';
    default: return '';
  }
}
