// 桌面：座位、两排奏折、中间的话、轮到自己时的操作。每人一部手机、一部手机轮流用、自己先试一局，都用这里
import { html, cls, useState, useEffect, useRef, useFresh, clock, toast, Sheet } from './lib.js';
import * as art from './art.js';
import { no, who, mateText, factText, votesOf, powerText, titleOf, powerName, KIND_NAME, CAMP_NAME, ROLES, TITLES, POWERS } from './words.js';
import { NEED, TRIES } from '../core/cards.js';
import { lineText } from '../core/lines.js';

export const phaseName = g => (g.stage === 'deal' ? '看身份' : g.stage === 'over' ? '游戏结束' : `第 ${g.round} 轮`);
// 画都是 art.js 里的字符串，这里放进页面
export const Art = ({ svg, kind }) => html`<span class=${cls('art', kind)} aria-hidden="true" dangerouslySetInnerHTML=${{ __html: svg }}></span>`;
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

// ---------- 身份牌 ----------
// 同伴是谁，写在牌的上面：按着牌的手会挡住下面
const Mates = ({ g }) => { const t = mateText(g.me, nameOf(g)); return t ? html`<p class="mates">${t}</p>` : null; };
export const RoleCard = ({ role }) => html`<div class=${cls('card', 'open', ROLES[role].camp)}><${Art} svg=${art.figure(role)} kind="figure" /><b class="rn">${ROLES[role].name}</b><p class="tip">${ROLES[role].tip}</p></div>`;
const BackCard = () => html`<div class="card back"><${Art} svg=${art.cardBack()} kind="cardback" /></div>`;

function HoldCard({ g, title, onSeen }) {
  const [on, bind] = useHold();
  useEffect(() => { if (!on) return undefined; const t = setTimeout(onSeen, 250); return () => clearTimeout(t); }, [on]);
  return html`<div class="hold" role="button" tabindex="0" aria-label="按住查看身份" ...${bind}>
    <div class="above" aria-live="polite">${on ? html`<${Mates} g=${g} />` : html`<h2>${title}</h2>`}</div>
    ${on ? html`<${RoleCard} role=${g.me.role} />` : html`<${BackCard} />`}
  </div>`;
}

// 玩的时候随时可以按住看：身份、同伴、自己亲眼看到过的
export function Peek({ g, label = '按住看身份' }) {
  const [on, bind] = useHold();
  const seen = g.me.facts.map(f => [f.r, factText(f)]).filter(x => x[1]).reverse();
  return html`<button class="btn line peek" ...${bind}>${label}</button>
    ${on && html`<div class="peek-over"><${Mates} g=${g} /><${RoleCard} role=${g.me.role} />
      ${seen.length > 0 && html`<ul class="facts">${seen.map(([r, t]) => html`<li><b>第 ${r} 轮</b>${t}</li>`)}</ul>`}<p class="hint">松开手就隐藏</p></div>`}`;
}

// ---------- 两排奏折 ----------
export function Tracks({ g, onOpen }) {
  const slot = (kind, i) => {
    const t = g.laid[kind][i];
    const new_ = g.fresh && g.fresh.kind === kind && g.fresh.at === i + 1 && g.stage === 'laid';
    const last = i === NEED[kind] - 1;
    const power = kind === 'bad' ? g.powers[i] : '';
    const mark = t !== undefined ? art.memorial(kind) : last ? art.power('end') : power ? art.power(power) : '';
    return html`<li class=${cls(t !== undefined && 'on', new_ && 'new', last && 'last')}>${mark ? html`<${Art} svg=${mark} kind=${t !== undefined ? 'mini' : 'pw'} />` : null}
      ${t === undefined && (last ? html`<i>${kind === 'good' ? '忠臣赢' : '奸党赢'}</i>` : power ? html`<i>${POWERS[power].name}</i>` : null)}</li>`;
  };
  const row = kind => html`<div class=${cls('row', kind)}><p><b>${KIND_NAME[kind]}</b><span>${g.laid[kind].length}/${NEED[kind]}</span></p><ol>${Array.from({ length: NEED[kind] }, (_, i) => slot(kind, i))}</ol></div>`;
  return html`<button class="tracks" onClick=${onOpen} aria-label=${`良策 ${g.laid.good.length} 道，奸计 ${g.laid.bad.length} 道，没通过 ${g.fails} 次。点开看说明`}>
    ${row('good')}${row('bad')}
    <p class="count"><span class="fails">没通过 ${Array.from({ length: TRIES }, (_, i) => html`<i class=${cls(i < g.fails && 'on')}></i>`)}</span><span>还剩 ${g.deck} 道奏折</span></p>
  </button>`;
}
// 点开两排奏折：颁布过什么、每一格是什么意思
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
        ${e.kind && html`<p class=${cls('out', e.kind)}><${Art} svg=${art.memorial(e.kind)} kind="mini" /><b>${KIND_NAME[e.kind]}：${titleOf(e)}</b>${e.chaos ? '（朝局大乱，直接颁布）' : ''}</p>`}
        ${powerText(e) && html`<p>${powerText(e)}</p>`}</li>`;
    })}</ol>`}
  </${Sheet}>`;
}

// ---------- 座位 ----------
function Seat({ g, x, ask, picked, onPick, open, marks }) {
  const { s } = x;
  const can = !!ask && !!ask.from && !ask.cards && ask.from.includes(s);
  const off = ask && !ask.cards && ask.off && ask.off[s];
  const tags = [];
  if (!x.alive) tags.push(['被流放', 'mute']);
  else {
    if (off) tags.push([off, 'mute']); else if (g.barred.includes(s)) tags.push(['上一任', 'mute']);
    if (x.cleared) tags.push(['不是奸相', 'good']);
    if (x.checked && off !== '查过了') tags.push(['查过底细', '']);
  }
  const role = open && open.find(o => o.s === s);
  const voted = g.tally && s in g.tally.votes ? (g.tally.votes[s] ? 'yes' : 'no') : '';
  const done = g.done && g.done.includes(s);
  const chair = g.chair === s && g.stage !== 'deal';
  const aide = g.aide === s && g.stage !== 'deal';
  const label = `${no(s)} ${x.name}${x.alive ? '' : '，被流放'}${chair ? '，掌印' : ''}${aide ? (g.stage === 'vote' ? '，被提名做宰相' : '，宰相') : ''}${voted ? (voted === 'yes' ? '，赞成' : '，反对') : ''}${picked ? '，已选中' : ''}`;
  return html`<button class=${cls('seat', !x.alive && 'dead', can && 'can', ask && ask.from && !ask.cards && !can && 'cannot', picked && 'sel', g.me && g.me.s === s && 'me', chair && 'chair', aide && 'aide')}
    disabled=${!can} aria-pressed=${can ? !!picked : null} aria-label=${label} onClick=${() => onPick(s)}>
    <span class="no"><b>${s}</b></span><span class="nm">${x.name || no(s)}</span>
    ${(chair || aide) && html`<span class="post"><${Art} svg=${chair ? art.seal() : art.hat()} kind="badge" /><i>${chair ? '掌印' : g.stage === 'vote' || (g.tally && !g.tally.pass) ? '提名' : '宰相'}</i></span>`}
    <span class="tags">${role ? html`<i class=${ROLES[role.role].camp}>${ROLES[role.role].name}</i>` : marks && marks[s] ? html`<i class="good">${marks[s]}</i>` : done && !voted ? html`<i class="mute">${g.stage === 'vote' ? '已投' : '看完了'}</i>` : tags.slice(0, 2).map(([t, k]) => html`<i class=${k}>${t}</i>`)}</span>
    ${voted && html`<span class=${cls('ballot', voted, g.tally.absent.includes(s) && 'absent')}><${Art} svg=${art.stamp(voted === 'yes')} kind="stamp" /></span>`}
  </button>`;
}

// ---------- 中间 ----------
function Middle({ g, now, solo }) {
  const [, beat] = useState(0);
  const st = g.step;
  const ticking = st && st.until && !g.paused;
  useEffect(() => { if (!ticking) return undefined; const t = setInterval(() => beat(x => x + 1), 250); return () => clearInterval(t); }, [ticking, st && st.until]);
  const ms = ticking ? st.until - now() : 0;
  const counting = ticking && ms < st.sec * 1000 + 900;
  const said = g.say.lines.map(k => html`<span>${lineText(solo && k === 'deal' ? 'dealpass' : k)}</span>`); // 一句一块：换行尽量换在两句中间
  const e = g.tally && votesOf({ votes: g.tally.votes });
  const showTally = g.tally && ['tally', 'draw', 'issue', 'veto'].includes(g.stage);
  return html`<div class="mid">
    ${showTally && html`<p class=${cls('score', g.tally.pass ? 'pass' : 'fail')}><b>${e.text}</b><span>${g.tally.pass ? '通过' : '没通过'}</span></p>`}
    ${g.stage === 'vote' && g.done && html`<p class="score wait"><b>${g.done.length}/${g.seats.filter(x => x.alive).length}</b><span>已投</span></p>`}
    <p class="said" aria-live="polite">${said}</p>
    ${g.paused ? html`<p class="time">已暂停</p>` : counting ? html`<p class=${cls('time', ms < 10500 && 'hot')}>${clock(ms)}</p>` : null}
  </div>`;
}

// ---------- 没轮到自己的时候说什么 ----------
function idle(g) {
  const { me } = g;
  const c = no(g.chair);
  if (g.paused) return '游戏暂停中。';
  switch (g.stage) {
    case 'deal': return me ? '等其他人看完身份。' : '请每个人看自己的手机。';
    case 'name': return `${c}正在想提名谁。大家可以讨论。`;
    case 'vote': return me && !me.alive ? '你被流放了，不能投票。' : '大家正在投票。';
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
    return html`<div class=${cls('moment', f.kind)} role="status"><p class="what">${f.chaos ? '朝局大乱，直接颁布' : f.kind === 'good' ? '颁布良策' : '奸计得逞'}</p>
      <${Art} svg=${art.memorial(f.kind)} kind="big" /><h2>${name}</h2><p class="joke">${joke}</p><p class="nth">${KIND_NAME[f.kind]}第 ${f.at} 道，满 ${NEED[f.kind]} 道${f.kind === 'good' ? '忠臣赢' : '奸党赢'}</p></div>`;
  }
  return null;
}

// ---------- 只给自己看的：抽到的奏折、查到的底细。先扣着，点一下才翻开 ----------
function Private({ g, ask, send, busy, children }) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(0);
  const ready = useFresh(`${ask.id}${ask.k}${open}`);
  const need = ask.btns.some(b => b.n);
  if (!open) return html`<main class="private closed" key=${`${ask.id}${ask.k}`}>
    <h2>${ask.k === 'told' ? '查到了' : ask.k === 'draw' ? '你抽到了三道奏折' : ask.k === 'issue' ? `${call(g, g.chair)}交给你两道奏折` : ask.title}</h2>
    <div class=${cls('papers', `n${ask.cards ? ask.cards.length : 1}`)}>${(ask.cards || [0]).map(() => html`<div class="paper"><${Art} svg=${ask.cards ? art.memorial('back') : art.cardBack()} kind=${ask.cards ? 'big' : 'cardback'} /></div>`)}</div>
    <p class="hint">拿起手机，别让旁边的人看到，再翻开。</p>
    <div class="acts"><button class="btn wide" onClick=${() => ready() && setOpen(true)}>${ask.cards ? '翻开奏折' : '看结果'}</button></div>${children}</main>`;
  const cover = html`<button class="btn text" onClick=${() => setOpen(false)}>先扣上</button>`;
  return html`<main class=${cls('private', ask.k)} key=${`${ask.id}${ask.k}o`}>
    <h2>${ask.title}</h2>
    ${ask.cards ? html`<div class=${cls('papers', `n${ask.cards.length}`)}>${ask.cards.map((c, i) => html`<button class=${cls('paper', c, pick === i + 1 && 'sel')} disabled=${!need} aria-pressed=${need ? pick === i + 1 : null} aria-label=${`第 ${i + 1} 道，${KIND_NAME[c]}`} onClick=${() => setPick(pick === i + 1 ? 0 : i + 1)}>
        <${Art} svg=${art.memorial(c)} kind="big" /><b>${KIND_NAME[c]}</b><i>${pick === i + 1 ? (ask.k === 'draw' ? '压下' : '颁布') : ''}</i></button>`)}</div>`
      : html`<div class=${cls('verdict', ask.show.camp)}><${Art} svg=${art.power('check')} kind="big" /><b>${CAMP_NAME[ask.show.camp]}</b></div>`}
    <p class="hint">${ask.hint}</p>
    <div class="acts">${ask.btns.map(b => html`<button key=${b.id} class=${cls('btn', b.tone === 'mute' && 'line')} disabled=${busy || (!!b.n && !pick)} onClick=${() => ready() && send(b.id, b.n ? [pick] : [])}>${b.n && !pick ? '先点一道' : b.n ? `${ask.k === 'draw' ? '压下' : '颁布'}这道${KIND_NAME[ask.cards[pick - 1]]}` : b.text}</button>`)}</div>
    ${cover}${children}
  </main>`;
}

// 投票：两个大印。票亮出来以前可以改
function Vote({ g, ask, send, busy }) {
  const mine = g.mine;
  const q = ask || { title: `你投了${mine ? '赞成' : '反对'}`, hint: '等其他人。票亮出来以前，你可以改主意。' };
  return html`<div class="prompt vote"><h2>${q.title}</h2><p class="hint">${q.hint}</p>
    <div class="choices">${[['yes', '赞成', 1], ['no', '反对', 0]].map(([id, t, v]) => html`<button key=${id} class=${cls('choice', id, mine === v && 'mine', mine !== undefined && mine !== v && 'other')} aria-pressed=${mine === v} disabled=${busy} onClick=${() => (mine === v ? null : send(id, []))}><${Art} svg=${art.stamp(!!v)} kind="stamp" /><b>${t}</b></button>`)}</div></div>`;
}

const VERB = { name: '提名', check: '查', pass: '交给', exile: '流放' };
// 轮到自己时的问题和按钮：选人、同意不同意
function Prompt({ ask, pick, send, busy }) {
  return html`<div class="prompt" key=${`${ask.id}${ask.k}`}><h2>${ask.title}</h2>${ask.hint && html`<p class="hint">${ask.hint}</p>`}
    <div class="acts">${ask.btns.map(b => html`<button key=${b.id} class=${cls('btn', b.tone === 'mute' && 'line', ask.k === 'exile' && 'bad')} disabled=${busy || (!!b.n && !pick)} onClick=${() => send(b.id, b.n ? [pick] : [])}>${b.n ? (pick ? `${VERB[ask.k]} ${no(pick)}` : '先点一个人的座位') : b.text}</button>`)}</div></div>`;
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
  useEffect(() => { setPick(0); setBusy(false); }, [key]);
  const send = async (btn, p) => {
    if (!ready()) return;
    setBusy(true);
    try { await act(btn, p, ask || { id: g.no, k: 'vote' }); } catch (e) { toast(e.message); }
    setTimeout(() => setBusy(false), 350);
  };
  const onPick = s => { if (tap) tap(s); else setPick(pick === s ? 0 : s); };

  if (ask && ask.hold) {
    const ok = seen === key;
    return html`<main class="deal" key=${key}><${HoldCard} g=${g} title=${ask.title} onSeen=${() => setSeen(key)} />
      <p class="hint">${ok ? '记住了就点下面的按钮。' : ask.hint}</p>
      <div class="acts">${ask.btns.map(b => html`<button class="btn wide" disabled=${!ok || busy} onClick=${() => send(b.id, [])}>${b.text}</button>`)}</div>${children}</main>`;
  }
  if (ask && (ask.cards || ask.show)) return html`<${Private} g=${g} ask=${ask} send=${send} busy=${busy}>${children}</${Private}>`;

  const half = Math.ceil(g.n / 2);
  const seat = x => html`<${Seat} key=${x.s} g=${g} x=${x} ask=${tap ? { from: g.seats.filter(y => y.alive).map(y => y.s) } : ask} picked=${tap ? !!(marks && marks[x.s]) : pick === x.s} onPick=${onPick} open=${ghost && g.ghost} marks=${marks} />`;
  const voting = g.stage === 'vote' && !solo && !g.paused && (ask || g.mine !== undefined);
  return html`<main class=${cls('table', solo && 'solo', g.n > 6 && 'many', g.n > 8 && 'crowd')}>
    <${Tracks} g=${g} onOpen=${() => setSheet('tracks')} />
    <div class="ring"><div class="side left">${g.seats.slice(0, half).map(seat)}</div><${Middle} g=${g} now=${now} solo=${solo} /><div class="side right">${g.seats.slice(half).reverse().map(seat)}</div></div>
    ${talk && talk.length > 0 && html`<ul class="talk">${talk.map(c => html`<li><b>${no(c.s)}</b>${c.text}</li>`)}</ul>`}
    <div class="panel">${tip && html`<p class="coach">${tip}</p>`}
      ${voting ? html`<${Vote} g=${g} ask=${ask} send=${send} busy=${busy} />` : ask ? html`<${Prompt} ask=${ask} pick=${pick} send=${send} busy=${busy} />` : solo && children ? null : idle(g) ? html`<p class="idle">${idle(g)}</p>` : null}
      ${children}</div>
    <div class="foot">${g.me && !solo && html`<${Peek} g=${g} />`}${g.ghost && html`<button class="btn line peek" ...${ghostHold}>按住看所有人</button>`}<button class="btn line" onClick=${() => setSheet('record')}>前面几轮</button></div>
    <${Moment} g=${g} />
    ${sheet === 'tracks' && html`<${TrackInfo} g=${g} onClose=${() => setSheet('')} />`}
    ${sheet === 'record' && html`<${Record} g=${g} onClose=${() => setSheet('')} />`}
  </main>`;
}
export { powerName };
