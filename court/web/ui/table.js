// 桌面：座位、两排奏折、中间的话、轮到自己时的操作。每人一部手机、一部手机轮流用、自己先试一局，都用这里
import { html, cls, useState, useEffect, useLayoutEffect, useRef, useFresh, clock, toast, Sheet } from './lib.js';
import * as art from './art.js';
import { no, who, factText, votesOf, powerText, titleOf, powerName, KIND_NAME, ROLES, TITLES, POWERS } from './words.js';
import { NEED, TRIES } from '../core/cards.js';
import { lineText } from '../core/lines.js';

export const phaseName = g => (g.stage === 'deal' ? '看身份' : g.stage === 'over' ? '游戏结束' : `第 ${g.round} 轮`);
// 画都是 art.js 里的字符串，这里放进页面
export const Art = ({ svg, kind }) => html`<span class=${cls('art', kind)} aria-hidden="true" dangerouslySetInnerHTML=${{ __html: svg }}></span>`;
// 座位上的名字：地方小，四个字缩小一点，再长就分成两行
export const Name = ({ text }) => { const w = [...text].reduce((n, c) => n + (c > '\u00ff' ? 1 : 0.6), 0); return html`<span class=${cls('t nm', w > 3.2 && 'n4', w > 4.2 && 'n5')}>${text}</span>`; };
// 只给一个人看的画面换一种颜色的纸（g 绿，r 红），和大家一起看的黄色桌面分开
export const usePaper = c => useLayoutEffect(() => { if (!c) return undefined; const { dataset } = document.documentElement; dataset.paper = c; return () => { delete dataset.paper; }; }, [c]);
const nameOf = g => s => (g.seats.find(x => x.s === s) || {}).name || '';
const call = (g, s) => who(s, nameOf(g)(s));

// ---------- 按住才显示，松手就藏起来 ----------
export function useHold(wait = 110) {
  const [on, set] = useState(false);
  const timer = useRef(0);
  const up = () => { clearTimeout(timer.current); set(false); };
  useEffect(() => {
    const all = ['pointerup', 'pointercancel', 'blur'];
    all.forEach(k => addEventListener(k, up));
    document.addEventListener('visibilitychange', up);
    return () => { up(); all.forEach(k => removeEventListener(k, up)); document.removeEventListener('visibilitychange', up); };
  }, []);
  const show = () => { clearTimeout(timer.current); timer.current = setTimeout(() => set(true), wait); };
  return [on, {
    onPointerDown: e => { if (e.button) return; show(); },
    onContextMenu: e => e.preventDefault(),
    onKeyDown: e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) show(); } },
    onKeyUp: up,
  }];
}

// ---------- 身份牌：一扇门，按住就打开 ----------
// 同伴是谁，写在牌的上面：按着牌的手会挡住下面。
// 忠臣没有同伴，也照样有这一条；三张牌的底色、字的行数都一样：画面一样亮，旁边的人才没法从你脸上的光猜出身份
const Mates = ({ g }) => {
  const { me } = g;
  const boss = me.mates.some(m => m.role === 'xiang');
  const [face, small, big] = me.role === 'zhong' ? [art.unknown(), '你的同伴', '要靠自己找'] : me.lone ? [art.unknown(), '奸臣知道你是谁', '你不知道他们是谁']
    : [art.bust(boss ? 'xiang' : 'chen'), '你的同伴', me.mates.map(m => html`<span>${who(m.s, nameOf(g)(m.s))}${m.role === 'xiang' ? '（奸相）' : ''}</span>`)];
  return html`<div class="mates"><${Art} svg=${face} kind="face" /><p class="t">${small}<b class=${cls((me.lone || me.mates.length > 1) && 'two')}>${big}</b></p></div>`;
};
const halves = t => { const i = t.lastIndexOf('，') + 1; return [t.slice(0, i), t.slice(i)]; };
export const RoleCard = ({ role }) => html`<div class="inside"><${Art} svg=${art.ground(role)} kind="ground" /><${Art} svg=${art.figure(role)} kind="fig" /><div class="name"><b class="kz">${ROLES[role].name}</b><p class="t">${halves(ROLES[role].tip).map(x => html`<i>${x}</i>`)}</p></div></div>`;

function HoldCard({ g, title, hint, onSeen }) {
  const [on, bind] = useHold();
  useEffect(() => { if (!on) return undefined; const t = setTimeout(onSeen, 250); return () => clearTimeout(t); }, [on]);
  return html`<div class=${cls('hold', on && 'open')} role="button" tabindex="0" aria-label="按住查看身份" ...${bind}>
    <div class="slot" aria-live="polite">${on ? html`<${Mates} g=${g} />` : html`<h2 class="kz">${title}</h2><p class="t">${hint}</p>`}</div>
    <div class="door">${on && html`<${RoleCard} role=${g.me.role} />`}<${Art} svg=${art.cardBack()} kind="leaves" /></div>
  </div>`;
}

// 玩的时候随时可以按住看：身份、同伴、自己亲眼看到过的
export function Peek({ g, label = '按住看身份' }) {
  const [on, bind] = useHold();
  const seen = g.me.facts.map(f => [f.r, factText(f)]).filter(x => x[1]).reverse();
  return html`<button class="link peek t" ...${bind}>${label}</button>
    ${on && html`<div class="peek-over"><div class="slot"><${Mates} g=${g} /></div><div class="door"><${RoleCard} role=${g.me.role} /></div>
      ${seen.length > 0 && html`<ul class="facts t">${seen.map(([r, t]) => html`<li><b>第 ${r} 轮</b>${t}</li>`)}</ul>`}</div>`}`;
}

// ---------- 桌子中间：两列奏折、还剩几道、没通过几次 ----------
const TWO = { peek: ['先看', '奏折'], check: ['查', '底细'], pass: ['传印'], exile: ['流放'] };
export function Tracks({ g, onOpen }) {
  const cell = (kind, i) => {
    const on = g.laid[kind][i] !== undefined;
    const last = i === NEED[kind] - 1;
    const k = kind === 'bad' ? (last ? 'end' : g.powers[i]) : '';
    const words = kind === 'bad' && (last ? ['奸党', '获胜'] : TWO[k]);
    return html`<li class=${cls(on && 'done')}><span class="sq">${on ? html`<${Art} svg=${art.emblem(kind === 'good')} kind="em" />` : k ? html`<${Art} svg=${art.power(k)} kind="em" />` : html`<b class="kz">${i + 1}</b>`}</span>
      ${words && html`<span class="w t">${words.map(w => html`<i>${w}</i>`)}</span>`}</li>`;
  };
  const col = kind => html`<span class=${cls('track', kind)}><span class="head kz">${KIND_NAME[kind]}<i>${g.laid[kind].length}/${NEED[kind]}</i></span>
    <ol>${Array.from({ length: NEED[kind] }, (_, i) => cell(kind, i))}${kind === 'good' && html`<li class="pile"><${Art} svg=${art.memorial('back')} kind="em" /><span class="w t"><i>还剩</i><i>${g.deck} 道</i></span></li>`}</ol></span>`;
  return html`<button class="tracks" onClick=${onOpen} aria-label=${`良策 ${g.laid.good.length} 道，奸计 ${g.laid.bad.length} 道，还剩 ${g.deck} 道奏折，没通过 ${g.fails} 次。点开看说明`}>
    ${col('good')}${col('bad')}
    <span class="fails t"><i>没通过</i>${Array.from({ length: TRIES }, (_, i) => html`<${Art} svg=${art.cracker(i < g.fails ? 1 : 0)} kind="cracker" />`)}</span>
  </button>`;
}
// 点开：颁布过什么、每一格是什么意思
export function TrackInfo({ g, onClose }) {
  return html`<${Sheet} title="桌上的奏折" onClose=${onClose}>
    <h3>良策 ${g.laid.good.length} 道</h3><p class="hint">颁布满 ${NEED.good} 道，忠臣赢。</p>
    ${g.laid.good.length > 0 && html`<ul class="plain">${g.laid.good.map(i => html`<li><b>${TITLES.good[i][0]}</b>${TITLES.good[i][1]}</li>`)}</ul>`}
    <h3>奸计 ${g.laid.bad.length} 道</h3><p class="hint">颁布满 ${NEED.bad} 道，奸党赢。满 3 道以后，奸相当上宰相也算奸党赢。</p>
    <ol class="steps">${Array.from({ length: NEED.bad }, (_, i) => { const t = g.laid.bad[i]; const p = g.powers[i]; return html`<li class=${cls(t !== undefined && 'on')}><b>第 ${i + 1} 道</b><span>${t !== undefined ? html`${TITLES.bad[t][0]}。${TITLES.bad[t][1]}` : ''}${p ? html`<em>${POWERS[p].name}：${POWERS[p].text}</em>` : i === NEED.bad - 1 ? html`<em>奸党赢</em>` : i === 4 ? '' : t === undefined ? '没有本事' : ''}${i === 4 ? html`<em>从这以后，宰相可以请求都压下。</em>` : ''}</span></li>`; })}</ol>
    <p class="hint">连续 ${TRIES} 次没通过，就直接颁布最上面的一道，不给本事。还剩 ${g.deck} 道奏折，压下了 ${g.drop} 道；剩下不到 3 道，就和压下的一起重新洗。</p>
  </${Sheet}>`;
}

// ---------- 前面几轮的记录 ----------
export function Record({ g, onClose }) {
  const all = [...g.past].reverse().filter(e => e.aide);
  return html`<${Sheet} title="前面几轮" onClose=${onClose}>
    ${!g.rules.record ? html`<p class="lead">这局关掉了记录，要靠大家自己记。</p>` : !all.length ? html`<p class="lead">还没有记录。投过票以后，这里会写下每一轮的经过。</p>` : html`<ol class="record">${all.map(e => {
      const v = e.votes ? votesOf(e) : null;
      return html`<li><h3>第 ${e.r} 轮</h3><p>${call(g, e.chair)}掌印，提名 ${call(g, e.aide)}。</p>
        ${v && html`<p class="votes"><span class="yes">赞成 ${v.yes.join(' ') || '没有人'}</span><span class="no">反对 ${v.nos.join(' ') || '没有人'}</span><b>${e.pass ? '通过' : '没通过'}</b></p>`}
        ${e.clear && html`<p>${no(e.aide)}不是奸相。</p>`}${e.veto && html`<p>${no(e.aide)}请求都压下，${no(e.chair)}${e.veto === 'yes' ? '同意了' : '不同意'}。</p>`}
        ${e.kind && html`<p class=${cls('out', e.kind)}><${Art} svg=${art.emblem(e.kind === 'good')} kind="em" /><b>${KIND_NAME[e.kind]}：${titleOf(e)}</b>${e.chaos ? '（朝局大乱，直接颁布）' : ''}</p>`}
        ${powerText(e) && html`<p>${powerText(e)}</p>`}${e.mixed && html`<p>奏折不够三道，和压下的一起重新洗了。</p>`}</li>`;
    })}</ol>`}
  </${Sheet}>`;
}

// ---------- 座位：一格一个人，脸跟着座位走 ----------
// 颜色就是状态：掌印是黄的，提名的宰相（或者正要选的人）是红的，现在不能选的人没有上色
const VOTED = ['tally', 'draw', 'issue', 'veto', 'ready'];
export const Face = ({ s, look, small }) => html`<span class="pic"><${Art} svg=${art.person(s, look, small)} kind="person" />
  ${look === 'held' ? html`<${Art} svg=${art.seal()} kind="seal" />` : look === 'named' ? html`<${Art} svg=${art.pointing()} kind="pointing" />` : null}</span>`;
function Seat({ g, x, ask, picked, onPick, open, marks }) {
  const { s } = x;
  const picking = !!ask && !!ask.from && !ask.cards;
  const can = picking && ask.from.includes(s);
  const off = picking && ask.off && ask.off[s];
  const role = open && open.find(o => o.s === s);
  const voted = g.tally && VOTED.includes(g.stage) && s in g.tally.votes ? (g.tally.votes[s] ? 'yes' : 'no') : marks && marks[s] ? 'yes' : '';
  const done = g.done && g.done.includes(s);
  const chair = g.chair === s && g.stage !== 'deal';
  const aide = g.aide === s && g.stage !== 'deal' && g.stage !== 'laid';
  const waits = g.stage === 'vote' || (g.tally && !g.tally.pass); // 只是提名，还没当上
  const look = !x.alive ? 'gone' : chair ? 'held' : picked && !marks ? 'named' : picking && !marks ? (can ? '' : 'past') : aide ? 'named' : g.barred.includes(s) ? 'past' : '';
  const tag = role ? [ROLES[role.role].name, ROLES[role.role].camp] : !x.alive ? ['被流放', 'out'] : chair ? ['掌印', ''] : aide ? [waits ? '提名宰相' : '宰相', ''] : off ? [off, ''] : g.barred.includes(s) ? ['上一任', ''] : null;
  const know = x.cleared ? '不是奸相' : x.checked && off !== '查过了' ? '查过底细' : '';
  const label = `${no(s)} ${x.name}${x.alive ? '' : '，被流放'}${chair ? '，掌印' : ''}${aide ? (waits ? '，被提名做宰相' : '，宰相') : ''}${know ? `，${know}` : ''}${voted ? (voted === 'yes' ? '，赞成' : '，反对') : ''}${done ? (g.stage === 'vote' ? '，已投票' : '，看完了') : ''}${picked ? '，已选中' : ''}`;
  return html`<button class=${cls('seat', look, can && 'can', picked && 'sel', g.me && g.me.s === s && 'me')} disabled=${!can} aria-pressed=${can ? !!picked : null} aria-label=${label} onClick=${() => onPick(s)}>
    <${Face} s=${s} look=${look} small=${g.n > 8} />
    ${know && !role && html`<i class="know t">${know}</i>`}
    ${voted && !role ? html`<span class=${cls('ballot', g.tally && g.tally.absent.includes(s) && 'absent')}><${Art} svg=${art.stamp(voted === 'yes')} kind="stamp" /></span>` : tag && html`<em class=${cls('tag t', tag[1])}>${tag[0]}</em>`}
    ${done && html`<i class="tick" aria-hidden="true"></i>`}<span class="who"><b class="kz">${s}</b><${Name} text=${x.name || '号'} /></span>
  </button>`;
}

// ---------- 主持人正在说的话 ----------
// 这一步还剩多少时间；不限时就没有
function useLeft(g, now) {
  const [, beat] = useState(0);
  const st = g.step;
  const ticking = st && st.until && !g.paused;
  useEffect(() => { if (!ticking) return undefined; const t = setInterval(() => beat(x => x + 1), 250); return () => clearInterval(t); }, [ticking, st && st.until]);
  const ms = ticking ? st.until - now() : 0;
  return ticking && ms < st.sec * 1000 + 900 ? html`<b class=${cls('time kz', ms < 10500 && 'hot')}>${clock(ms)}</b>` : null;
}
function Say({ g, now, solo }) {
  const left = useLeft(g, now);
  const said = g.say.lines.map(k => html`<span>${lineText(solo && k === 'deal' ? 'dealpass' : k).replace(/(\d+)号/g, ' $1 号').trim()}</span>`); // 一句一块：换行尽量换在两句中间
  const wait = g.done && ['vote', 'deal'].includes(g.stage) && !solo;
  return html`<div class="say"><${Art} svg=${art.gong()} kind="gong" /><p class="said t" aria-live="polite">${g.paused ? '游戏暂停了。' : said}</p>
    ${left || (wait ? html`<span class="wait t"><b class="kz">${g.done.length}/${g.seats.filter(x => x.alive).length}</b>${g.stage === 'vote' ? '已投' : '看完'}</span>` : null)}</div>`;
}

// ---------- 没轮到自己的时候说什么 ----------
// talk：练习的时候，上一轮的两个人已经由电脑说过了
function idle(g, talk) {
  const { me } = g;
  const c = no(g.chair);
  if (g.paused) return '游戏暂停中。';
  if (me && !me.alive) return '你被流放了：不能投票，也不能再说话。';
  switch (g.stage) {
    case 'deal': return !g.done ? (g.rules.solo ? '请把手机放在桌子中间。' : '大家都看完了。') : me ? '等其他人看完身份。' : '请每个人看自己的手机。';
    case 'name': return g.tell && !talk ? `上一轮的两个人先说说看到了什么，真话假话都行。然后 ${c}提名。` : `${c}正在想提名谁。大家可以讨论。`;
    case 'vote': return '大家正在投票。';
    case 'tally': return '两道都压下了，算一次没通过。'; // 只有都压下以后才走到这里，平时显示票数
    case 'draw': return `${c}正在看奏折。大家先别说话。`;
    case 'issue': return `${no(g.aide)}正在选奏折。大家先别说话。`;
    case 'veto': return `${c}正在决定要不要都压下。`;
    case 'peek': return `${c}正在看接下来的三道奏折。`;
    case 'check': return `${c}正在选查谁的底细。大家可以讨论。`;
    case 'told': return `${c}正在看结果。`;
    case 'pass': return `${c}正在选下一个掌印的人。大家可以讨论。`;
    case 'exile': return `${c}正在选流放谁。大家可以讨论。`;
    default: return '';
  }
}

// ---------- 大家一起看的大场面：奏折颁布、有人被流放 ----------
export function Moment({ g }) {
  if (g.stage === 'laid' && g.fresh) {
    const f = g.fresh;
    const [name, joke] = TITLES[f.kind][f.title];
    return html`<div class=${cls('moment', f.kind, f.chaos && 'chaos')} role="status"><h1 class="kz">${f.chaos ? '朝局大乱' : f.kind === 'good' ? '颁布良策' : '奸计得逞'}</h1>
      <${Art} svg=${art.scene(f.chaos ? 'chaos' : f.kind)} kind="scene" />
      <footer>${f.chaos && html`<p class="t">三次没通过，直接颁布${KIND_NAME[f.kind]}</p>`}<h2 class="kz">${name}</h2><p class="t">${joke}</p>${f.mixed && html`<p class="t">奏折不够三道了，和压下的一起重新洗。</p>`}
        <ol>${Array.from({ length: NEED[f.kind] }, (_, i) => html`<li class=${cls(i < f.at && 'done', i === f.at - 1 && 'new')}>${i < f.at ? html`<${Art} svg=${art.emblem(f.kind === 'good')} kind="em" />` : html`<b class="kz">${i + 1}</b>`}</li>`)}</ol></footer></div>`;
  }
  if (g.stage === 'exiled') {
    const e = g.past[g.past.length - 1] || {};
    const s = e.power ? e.power.s : (g.seats.filter(x => x.out === g.round)[0] || {}).s;
    const boss = g.say.lines.includes('wasxiang');
    return html`<div class="moment exile" role="status"><h1 class="kz">${boss ? '正是奸相' : '流放'}</h1>
      <${Art} svg=${art.scene('exile')} kind="scene" />
      <footer><h2><b class="kz">${no(s)}</b> <span class="t">${nameOf(g)(s)}</span></h2><p class="t">${boss ? '被流放的正是奸相！' : '他不是奸相。从现在起，他不能说话，也不能投票。'}</p></footer></div>`;
  }
  return null;
}

// ---------- 只给自己看的：抽到的奏折、查到的底细。先扣着，点一下才翻开 ----------
function Private({ g, ask, now, send, busy, tip, children }) {
  const left = useLeft(g, now);
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(0);
  const ready = useFresh(`${ask.id}${ask.k}${open}`);
  const need = ask.btns.some(b => b.n);
  const say = ask.k === 'draw' ? '压下' : '颁布';
  const title = open ? (ask.k === 'told' ? '查到了' : ask.title) : ask.k === 'told' ? '查到了' : ask.k === 'draw' ? '你抽到三道奏折' : ask.k === 'issue' ? '你拿到两道奏折' : ask.title;
  const hint = open ? ask.hint : ask.k === 'issue' ? `${call(g, g.chair)}交给你的。拿起手机，别让旁边的人看到，再翻开。` : '拿起手机，别让旁边的人看到，再翻开。';
  usePaper(!open ? 'g' : ask.cards ? 'r' : 'y');
  const camp = ask.show && ask.show.camp;
  // 压下的那道盖上镇纸，颁布的那道盖上印：选颁布哪道的时候，另一道就是压下的
  const mark = i => (!pick ? null : (ask.k === 'draw') === (pick === i + 1) ? html`<${Art} svg=${art.weight('压下')} kind="weight" />` : ask.k === 'issue' ? html`<i class="kz">颁布</i>` : null);
  return html`<main class=${cls('private', ask.k, !open && 'closed')} key=${`${ask.id}${ask.k}${open}`}>
    <header class="slot"><h2 class="kz">${title}</h2><p class="t">${hint}${left}</p></header>
    ${ask.cards ? html`<div class=${cls('papers', `n${ask.cards.length}`)}>${ask.cards.map((c, i) => (open ? html`<button class=${cls('paper', c, pick && ((ask.k === 'draw') === (pick === i + 1) ? 'down' : 'up'))} disabled=${!need} aria-pressed=${need ? pick === i + 1 : null} aria-label=${`第 ${i + 1} 道，${KIND_NAME[c]}`} onClick=${() => setPick(pick === i + 1 ? 0 : i + 1)}>
        <${Art} svg=${art.memorial(c)} kind="memorial" />${mark(i)}${ask.k === 'peek' && html`<b class="kz nth">${i + 1}</b>`}</button>` : html`<div class="paper"><${Art} svg=${art.memorial('back')} kind="memorial" /></div>`))}</div>
        ${!(open && tip) && html`<${Art} svg=${art.hands('g')} kind="hands" />`}`
      : html`<div class="door">${open && html`<div class="inside"><${Art} svg=${art.side(camp, ask.show.s)} kind="fig" /><div class="name"><p class="t big">${call(g, ask.show.s)}</p><b class="kz">${camp === 'bad' ? '奸党一边' : '忠臣一边'}</b><p class="t">${camp === 'bad' ? '可能是奸臣，也可能就是奸相。' : '他不是奸臣，也不是奸相。'}</p></div></div>`}<${Art} svg=${art.cardBack()} kind="leaves" /></div>`}
    ${open && tip && html`<p class="coach t"><b>提示</b>${tip}</p>`}
    <div class="acts">${!open ? html`<button class="btn wide" onClick=${() => ready() && setOpen(true)}>${ask.cards ? '翻开奏折' : '看结果'}</button>`
      : ask.btns.map(b => html`<button key=${b.id} class=${cls('btn', b.tone === 'mute' ? 'bare' : 'wide')} disabled=${busy || (!!b.n && !pick)} onClick=${() => ready() && send(b.id, b.n ? [pick] : [])}>${b.n && !pick ? '先点一道' : b.n ? `${say}这道${KIND_NAME[ask.cards[pick - 1]]}` : b.text}</button>`)}</div>
    <button class="link t" style=${open ? '' : 'visibility:hidden'} onClick=${() => setOpen(false)}>先扣上</button>${children}
  </main>`;
}

// 投票：两方大印。票亮出来以前可以改
function Vote({ g, ask, send, busy, tip }) {
  const { mine } = g;
  return html`<div class="prompt vote"><h2 class="t">${g.aide === (g.me && g.me.s) ? '让你做宰相吗？' : `让 ${call(g, g.aide)}做宰相吗？`}</h2>
    <div class="seals">${[['yes', '赞成', 1], ['no', '反对', 0]].map(([id, t, v]) => html`<button key=${id} class=${cls('vs', id, mine === v && 'mine', mine !== undefined && mine !== v && 'other')} aria-label=${t} aria-pressed=${mine === v} disabled=${busy} onClick=${() => (mine === v ? null : send(id, []))}><${Art} svg=${art.voteSeal(!!v)} kind="seal" /></button>`)}</div>
    ${ask && tip ? null : html`<p class="hint t">${ask ? `通过了，就由 ${no(g.chair)}和 ${no(g.aide)}去选这一轮的奏折。超过一半赞成才算通过。` : `你投了${mine ? '赞成' : '反对'}。票亮出来以前可以改。`}</p>`}</div>`;
}
// 票亮出来
function Result({ g }) {
  const v = votesOf({ votes: g.tally.votes });
  const size = n => `--k:${0.62 + 0.38 * (n / Math.max(v.yes.length, v.nos.length, 1))}`;
  return html`<div class="result" role="status"><div class="count"><span style=${size(v.yes.length)}><${Art} svg=${art.voteSeal(true, `${v.yes.length}`)} kind="seal" /></span><span style=${size(v.nos.length)}><${Art} svg=${art.voteSeal(false, `${v.nos.length}`)} kind="seal" /></span></div>
    <h2 class="kz">${v.text}，${g.tally.pass ? '通过' : '没通过'}</h2></div>`;
}

const VERB = { name: '提名', check: '查', pass: '交给', exile: '流放' };
// 轮到自己时的问题和按钮：选人、同意不同意
function Prompt({ ask, pick, send, busy, talk }) {
  return html`<div class="prompt" key=${`${ask.id}${ask.k}`}><h2 class="t">${ask.title}</h2>${ask.hint && !talk && html`<p class="hint t">${ask.hint}</p>`}
    <div class="acts">${ask.btns.map(b => html`<button key=${b.id} class=${cls('btn', b.tone === 'mute' ? 'bare' : 'wide')} disabled=${busy || (!!b.n && !pick)} onClick=${() => send(b.id, b.n ? [pick] : [])}>${b.n ? (pick ? `${VERB[ask.k]} ${no(pick)}` : '先点一个人的座位') : b.text}</button>`)}</div></div>`;
}

// ---------- 整张桌面 ----------
// solo：一部手机放在桌子中间。tap：点座位时不走普通的选人（记票用）。talk：练习时电脑大臣说的话
export function Table({ g, now, act, solo, tap, marks, talk, tip, children }) {
  const ask = g.paused ? null : g.ask;
  const key = ask ? `${g.began}|${ask.id}|${ask.k}|${solo && g.me ? g.me.s : ''}` : '';
  const ready = useFresh(key);
  const [pick, setPick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState('');
  const [sheet, setSheet] = useState('');
  const [ghost, ghostHold] = useHold(); // 被流放的人看所有身份：也是按住才显示，免得别人瞄到
  useEffect(() => { setPick(0); setBusy(false); if (ask && (ask.hold || ask.cards || ask.show)) setSheet(''); }, [key]); // 去看秘密的时候，打开的面板就收起来
  usePaper(ask && ask.hold ? 'g' : '');
  const send = async (btn, p) => {
    if (!ready()) return;
    setBusy(true);
    try { await act(btn, p, ask || { id: g.no, k: 'vote' }); } catch (e) { toast(e.message); }
    setTimeout(() => setBusy(false), 350);
  };
  const onPick = s => { if (tap) tap(s); else setPick(pick === s ? 0 : s); };

  if (ask && ask.hold) {
    const ok = seen === key;
    return html`<main class="deal" key=${key}><${HoldCard} g=${g} title=${ask.title} hint=${ok ? '记住了就点下面的按钮' : ask.hint.replace(/。$/, '')} onSeen=${() => setSeen(key)} />
      <div class="acts">${ask.btns.map(b => html`<button class="btn wide" disabled=${!ok || busy} onClick=${() => send(b.id, [])}>${b.text}</button>`)}</div>${children}</main>`;
  }
  if (ask && (ask.cards || ask.show)) return html`<${Private} g=${g} ask=${ask} now=${now} send=${send} busy=${busy} tip=${tip}>${children}</${Private}>`;

  const half = Math.ceil(g.n / 2);
  const seat = x => html`<${Seat} key=${x.s} g=${g} x=${x} ask=${tap ? { from: g.seats.filter(y => y.alive).map(y => y.s) } : ask} picked=${tap ? !!(marks && marks[x.s]) : pick === x.s} onPick=${onPick} open=${ghost && g.ghost} marks=${marks} />`;
  const voting = g.stage === 'vote' && !solo && !g.paused && (ask || g.mine !== undefined);
  const counted = g.stage === 'tally' && g.tally && !g.paused && !g.say.lines.includes('vetoyes'); // 都压下以后不再显示前面的票数
  const chat = !!talk && talk.length > 0 && !voting;
  return html`<main class=${cls('table', solo && 'solo', chat && 'chat', g.n > 6 && 'many', g.n > 8 && 'crowd', g.tally && VOTED.includes(g.stage) && 'tally')}>
    <${Say} g=${g} now=${now} solo=${solo} />
    <div class="ring"><div class="side left">${g.seats.slice(0, half).map(seat)}</div><${Tracks} g=${g} onOpen=${() => setSheet('tracks')} /><div class="side right">${g.seats.slice(half).reverse().map(seat)}</div></div>
    <div class="panel">
      ${chat && html`<ul class="talk t">${talk.map(c => html`<li><b class="kz">${c.s}</b><span>${c.text}</span></li>`)}</ul>`}
      ${voting ? html`<${Vote} g=${g} ask=${ask} send=${send} busy=${busy} tip=${tip} />` : counted ? html`<${Result} g=${g} />` : ask ? html`<${Prompt} ask=${ask} pick=${pick} send=${send} busy=${busy} talk=${chat && ask.k === 'name'} />` : solo && children ? null : idle(g, talk) ? html`<p class="idle t">${idle(g, talk)}</p>` : null}
      ${tip && html`<p class="coach t"><b>提示</b>${tip}</p>`}
      ${children}
      <div class="foot">${g.me && !solo && html`<${Peek} g=${g} />`}${g.ghost && html`<button class="link peek t" ...${ghostHold}>按住看所有人</button>`}<button class="link t" onClick=${() => setSheet('record')}>前面几轮</button></div></div>
    ${!g.paused && html`<${Moment} g=${g} />`}
    ${sheet === 'tracks' && html`<${TrackInfo} g=${g} onClose=${() => setSheet('')} />`}
    ${sheet === 'record' && html`<${Record} g=${g} onClose=${() => setSheet('')} />`}
  </main>`;
}
export { powerName };
