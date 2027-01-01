// 牌桌：座位、中间的团花、法官字幕、轮到自己时的操作。多手机和一部手机两种玩法共用
import { html, cls, useState, useEffect, useRef, useFresh, clock, toast } from './lib.js';
import { Roundel, Cut, Icon, SeatArt, CardBack, CardFace, BlankFace, roleIcon } from './art.js';
import { factText, people, KEY, OUT, no } from './words.js';
import { ROLES, CAMP_NAME, roleName } from '../core/roles.js';
import { lineText, stepName } from '../core/lines.js';

export const phaseName = g => (g.stage === 'deal' ? '发牌' : g.stage === 'link' ? '看情侣' : g.stage === 'over' ? '游戏结束' : `第 ${g.round} ${g.stage === 'night' ? '夜' : '天'}`);
export const isDark = g => g.stage === 'night';
// 夜里大家同时看手机时，所有人的画面用一样的颜色，不用红色和大印章，旁边的人扫一眼看不出谁有技能
const isPlain = g => g.stage === 'night' && g.rules.pace === 'fast';
// 哪些号码不能点，发牌时也不变灰：只有野孩子和混血儿不能选自己，一灰就看出来了
const noGrey = g => isPlain(g) || g.stage === 'deal';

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
// 最要紧的（同伴是谁、什么时候睁眼）写在牌的上面：按着牌的手会挡住下面
const nameOf = g => s => (g.seats.find(x => x.s === s) || {}).name || '';
function Facts({ g, top }) {
  const list = g.me.facts.filter(f => KEY.includes(f.k) === !!top);
  return list.length ? html`<ul class=${cls('facts', top && 'vital')}>${list.map(f => html`<li class=${cls(f.k, f.list && f.list.length > 2 && 'long')}>${factText(f, nameOf(g))}</li>`)}</ul>` : null;
}
const RoleText = ({ me }) => html`<p class="camp">${CAMP_NAME[ROLES[me.role].camp === me.camp ? ROLES[me.role].camp : me.camp]}</p><p class="tip">${ROLES[me.role].tip}</p>`;

function HoldCard({ g, title, onSeen, roles }) {
  const { me } = g;
  const [on, bind] = useHold();
  useEffect(() => { if (!on) return undefined; const t = setTimeout(onSeen, 250); return () => clearTimeout(t); }, [on]);
  const cards = roles || [me.role];
  return html`<div class="hold" role="button" tabindex="0" aria-label="按住查看身份" ...${bind}>
    <div class="above" aria-live="polite">${on && !roles && me.facts.some(f => KEY.includes(f.k)) ? html`<${Facts} g=${g} top />` : html`<p class="caption">${title}</p>`}</div>
    <div class=${cls('cards', cards.length > 1 && 'two')}>${cards.map(r => html`<div class=${cls('card', on && 'open')}>
      <div class="face back"><${CardBack} /></div>
      <div class="face front">${on && (r ? html`<${CardFace} role=${r}>${roles ? html`<p class="tip">${ROLES[r].tip}</p>` : html`<${RoleText} me=${me} />`}</${CardFace}>` : html`<${BlankFace} />`)}</div>
    </div>`)}</div>
    ${!roles && html`<div class="under" aria-live="polite">${on ? html`<${Facts} g=${g} />` : null}</div>`}
  </div>`;
}

export function Peek({ g, label = '按住看身份' }) {
  const [on, bind] = useHold();
  const { me } = g;
  return html`<button class="btn line peek" ...${bind}>${label}</button>
    ${on && html`<div class="peek-over"><${Facts} g=${g} top /><div class="card open flat"><div class="face front"><${CardFace} role=${me.role}><${RoleText} me=${me} /></${CardFace}></div></div><${Facts} g=${g} /><p class="hint">松开手就隐藏</p></div>`}`;
}

// ---------- 座位 ----------
function Seat({ g, x, ask, picked, onPick, open }) {
  const s = x.s;
  const can = !!ask && !!ask.from && ask.from.includes(s);
  const talking = ['speak', 'words', 'tick'].includes(g.step && g.step.id) && g.step.seat === s;
  const looking = g.step && g.step.id === 'check' && g.step.seat === s;
  const tags = [];
  const mark = ask && ask.marks && ask.marks[s];
  const mate = mark === '狼同伴' || (mark === '狼人' && !!ask.team);
  // 谁选了他：先写我自己，再写同伴；几个同伴选了同一个人，合成一句
  const by = set => Object.keys((ask && ask.live) || {}).filter(m => ask.live[m].s === s && ask.live[m].set === set);
  if (ask && ask.mine === s) tags.push(['你选了', 'bad']);
  for (const [set, text] of [[true, '选了'], [false, '想选']]) if (by(set).length) tags.push([`${by(set).length > 2 ? `${by(set).length} 人` : `${by(set).join('、')} 号`}${text}`, 'bad']);
  if (mark) tags.push([mark, mate || mark === '狼人' || mark === '被袭击' ? 'bad' : '']);
  if (x.shown) tags.push([x.shown === 'wolf' ? '狼人' : roleName(x.shown), ROLES[x.shown].camp === 'wolf' ? 'bad' : '']);
  if (!x.alive && !x.shown) tags.push([OUT[x.out.by], 'mute']);
  if (g.today.hush === s) tags.push(['禁言', 'gold']);
  if (g.today.hex === s) tags.push(['多一票', 'gold']);
  if (x.novote && x.alive) tags.push(['不能投票', 'mute']);
  if (g.done && g.done.includes(s)) tags.push([g.stage === 'vote' ? '已投' : '看完了', 'mute']);
  const voters = g.tally ? Object.keys(g.tally.votes).filter(v => g.tally.votes[v] === s) : [];
  const role = open && open.find(o => o.s === s);
  const label = `${s} 号 ${x.name}${x.alive ? '' : '，已出局'}${picked ? '，已选中' : ''}`;
  return html`<button class=${cls('seat', !x.alive && 'dead', can && 'can', ask && ask.from && ask.from.length && !can && !noGrey(g) && 'cannot', picked && 'sel', (talking || looking) && 'talk', g.me && g.me.s === s && 'me', mate && 'mate', g.pk && g.pk.includes(s) && 'pk')}
    disabled=${!can} aria-pressed=${can ? !!picked : null} aria-label=${label} onClick=${() => onPick(s)}>
    <span class="no"><${SeatArt} /><b>${s}</b></span>
    <span class="nm">${x.name}</span>
    <span class="tags">${role ? html`<i class=${role.camp === 'wolf' ? 'bad' : ''}>${roleName(role.role)}</i>`
      : voters.length ? html`<i class=${g.tally.best.includes(s) ? 'bad' : ''}>${g.tally.count[s]} 票</i><em>${voters.join(' ')}</em>`
        : tags.slice(0, 2).map(([t, k]) => html`<i class=${k === 'bad' && isPlain(g) ? '' : k}>${t}</i>`)}</span>
  </button>`;
}

// ---------- 中间的团花 ----------
function Centre({ g, now }) {
  const [, beat] = useState(0);
  const st = g.step;
  const ticking = st && st.until && !g.paused;
  useEffect(() => { if (!ticking) return undefined; const t = setInterval(() => beat(x => x + 1), 250); return () => clearInterval(t); }, [ticking, st && st.until]);
  const total = st && st.sec ? st.sec * 1000 : 0;
  const ms = st && st.until ? st.until - now() : 0;
  const counting = total && !g.paused;
  const left = counting ? Math.min(1, ms / total) : 1;
  const hot = counting && ms < 10500 && ms > 0;
  let icon = 'moon';
  let big = '';
  let small = '';
  if (g.stage === 'deal' || g.stage === 'link') { icon = 'card-pick'; small = g.done ? `${g.done.length} / ${g.n}` : ''; }
  else if (g.stage === 'night') { icon = st && st.id === 'wolves' ? 'wolf-howl' : st && ROLES[st.id] ? roleIcon(st.id) : 'moon'; small = st ? stepName(st.id) : ''; }
  else if (st && (st.id === 'speak' || st.id === 'words')) { big = st.seat; small = st.id === 'words' ? '遗言' : '发言'; }
  else if (st && st.id === 'tick') { big = st.seat; small = '投票'; }
  else if (st && st.id === 'check') { icon = 'semi-closed-eye'; small = no(st.seat); }
  else if (g.stage === 'dawn') icon = 'rooster';
  else if (g.stage === 'free') icon = 'discussion';
  else if (g.stage === 'vote') { icon = 'pointing'; small = g.done ? `${g.done.length} 人已投` : ''; }
  else if (g.stage === 'result') icon = 'banging-gavel';
  else if (g.stage === 'talk' || g.stage === 'pk') icon = 'discussion';
  else if (g.stage === 'check' || g.stage === 'words') icon = 'old-lantern';
  return html`<${Roundel} left=${left} tone=${hot ? 'hot' : big ? 'gold' : ''}>
    ${big ? html`<b class="big">${big}</b>` : html`<${Cut} id=${icon} />`}
    ${small && html`<span class="small">${small}</span>`}
    ${counting && ms < total + 900 ? html`<span class="time">${clock(ms)}</span>` : g.paused ? html`<span class="time">已暂停</span>` : null}
  </${Roundel}>`;
}

// ---------- 没轮到自己的时候说什么 ----------
function idle(g, me) {
  const st = g.step;
  const dead = me && !me.alive;
  if (g.paused) return '游戏暂停中。';
  if (g.stage === 'deal' || g.stage === 'link') return me ? '等其他人看完身份。' : '请每个人看自己的手机。';
  if (g.stage === 'night') return dead ? '你已经出局，请保持安静。' : g.rules.pace === 'fast' ? '等其他人操作完。' : g.set ? '你操作完了，请闭眼。' : '请闭眼，等法官叫你。';
  if (!st) return '';
  if (st.id === 'check') return `等 ${no(st.seat)}看手机。`;
  if (st.id === 'words') return `听 ${no(st.seat)}的遗言。`;
  if (st.id === 'speak') return g.today.hush && me && g.today.hush === me.s ? '你今天被禁言，只能用手势。' : `听 ${no(st.seat)}发言。`;
  if (st.id === 'free') return '自由讨论，时间到了就投票。';
  if (st.id === 'vote') return me && g.done && g.done.includes(me.s) ? '你投好了，等其他人。' : dead ? '你已经出局，不能投票。' : g.pk && me && g.pk.includes(me.s) ? '你平票了，这次由其他人投票。' : '等其他人投票。';
  if (st.id === 'recheck') return '等其他人看完身份。';
  return '';
}

const STAMP = { wolf: ['狼人', 'bad'], good: ['好人', ''], near: ['有狼', 'bad'], clear: ['没有狼', ''] };
const Stamp = ({ show }) => (show.res === 'role'
  ? html`<div class="stamp-role"><${Cut} id=${roleIcon(show.role)} /><b class=${cls('stamp', ROLES[show.role].camp === 'wolf' && 'bad')}>${roleName(show.role)}</b></div>`
  : html`<b class=${cls('stamp', STAMP[show.res][1])}>${STAMP[show.res][0]}</b>`);

function named(b, pick) {
  if (!b.n || pick.length !== b.n) return b.text;
  if (b.n === 2) return b.text === '交换' ? `交换 ${no(pick[0])}和 ${no(pick[1])}` : `就选 ${no(pick[0])}和 ${no(pick[1])}`;
  if (b.text.includes('他')) return b.text.replace('他', ` ${no(pick[0])}`).trim();
  return /^查/.test(b.text) ? `${b.text} ${no(pick[0])}` : b.text;
}

// 轮到自己时的问题和按钮
function Prompt({ g, ask, pick, send, busy, ready = true, plain }) {
  const need = Math.max(0, ...ask.btns.map(b => b.n || 0));
  // 选好了、正在等同伴：主按钮不再是“袭击他”。同伴选的是别人，就变成一键改成一样的
  const mine = ask.k === 'knife' && ask.mine !== null && (!pick.length || pick[0] === ask.mine);
  // 每种按钮都有自己的 key：连点两下的时候，app.js 才认得出第二下点到的是另一个按钮
  const settled = () => (ask.join ? html`<button key="join" class="btn" disabled=${busy} onClick=${() => send('ok', [ask.join])}>改成 ${no(ask.join)}</button>`
    : html`<button key="done" class="btn" disabled=${!plain} onClick=${() => toast(ask.mine ? '想换人，就点别的号码' : '先点一个人的号码')}>${ask.mine ? `已选 ${no(ask.mine)}` : '先选人'}</button>`);
  return html`<div class=${cls('prompt', plain && 'plain')} key=${`${ask.id}${ask.k}`}>
    ${ask.team && html`<p class="team"><${Icon} id="wolf-head" /><span>${ask.team.text}：<b>${people(ask.team.list.map(s => ({ s })), ask.team.list.length > 2 ? undefined : nameOf(g))}</b></span></p>`}
    <h2>${ask.title}</h2>
    ${ask.show && !plain && html`<${Stamp} show=${ask.show} />`}
    ${ask.hint && html`<p class="hint">${ask.hint}</p>`}
    <div class="acts">${ask.btns.filter(b => !ask.quick || !b.n).map((b, i) => (mine && b.id === 'ok' ? settled() : html`<button key=${b.id} class=${cls('btn', (plain ? i > 0 : b.tone === 'mute') && 'line', b.tone === 'bad' && !plain && 'bad')} disabled=${busy || !ready || (!plain && !!b.n && b.n !== pick.length)}
      onClick=${() => (b.n && b.n !== pick.length ? toast(need === 2 ? '先点两个人的号码' : '先点一个人的号码') : send(b.id, b.n ? pick : []))}>${b.n && pick.length < b.n ? (need === 2 ? '先选两个人' : '先选人') : named(b, pick)}</button>`))}</div>
  </div>`;
}

// ---------- 整张牌桌 ----------
export function Table({ g, now, act, day, solo, using, bar, children }) {
  const ask = g.paused ? null : g.ask;
  const key = ask ? `${g.began}|${ask.id}|${ask.k}|${ask.hold ? ask.title : ''}|${solo && g.me ? g.me.s : ''}` : '';
  const ready = useFresh(key, ask && ask.quick ? 300 : 450); // 记票要一个接一个地点，等短一点
  const marked = () => (ask && ask.sel ? [ask.sel] : []); // 狼人刚才选着谁：停过、刷新过也还标着
  const [pick, setPick] = useState(marked);
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState('');
  const [ghost, ghostHold] = useHold(); // 出局的人看所有身份：也是按住才显示，免得活着的人瞄到
  const [power, setPower] = useState(false); // 正在用白天技能
  useEffect(() => { setPick(marked()); setBusy(false); }, [key]);
  useEffect(() => { setPower(!!using); setPick(marked()); }, [using]);
  useEffect(() => { if (!g.power) setPower(false); }, [!!g.power]);
  // 同伴已经确定了一个人，我还没点过：先替我标上，点一下“袭击”就和他一样；他改了主意，标着的也跟着改。自己点过的不动。
  // 大家同时看手机时不标：没碰手机却亮了一个，旁边的人会奇怪
  const knife = !!ask && ask.k === 'knife';
  const auto = useRef(0); // 替我标上的号码
  const join = knife && ask.mine === null && !isPlain(g) ? ask.join : 0;
  useEffect(() => { setPick(p => { if (p.length && p[0] !== auto.current) return p; auto.current = join; return join ? [join] : []; }); }, [key, join]);
  // 替我标上的号码、“改成 X 号”都跟着同伴变：刚变的一瞬间不算，免得点下去的不是看到的那个。自己点的号码不用等
  const calm = useFresh(knife ? ask.join : 0, 300);
  const follows = () => knife && (ask.mine !== null ? !pick.length || pick[0] === ask.mine : !!pick[0] && pick[0] === auto.current);

  const send = async (btn, p) => {
    if (!ready() || (btn === 'ok' && follows() && !calm())) return;
    setBusy(true);
    if (knife) { auto.current = 0; setPick(p); } // 确定了谁就标着谁；“今晚不袭击”就谁也不标
    try { await act(btn, p, ask); } catch (e) { toast(e.message); }
    setTimeout(() => setBusy(false), 350);
  };
  const aim = power && g.power ? { from: g.power.from, btns: [{ n: g.power.n }] } : ask;
  const onPick = s => {
    if (ask && ask.quick && !ready()) return;
    const n = Math.max(1, ...aim.btns.map(b => b.n || 0));
    const next = pick.includes(s) && s !== auto.current ? pick.filter(x => x !== s) : [...pick, s].slice(-n); // 替我标上的那个，点一下算我选了他
    auto.current = 0;
    setPick(next);
    if (!power && ask && ask.live) act('sel', next, ask).catch(() => {});
    if (!power && ask && ask.quick) send(ask.btns[0].id, [s]);
  };
  const cancel = () => { setPower(false); setPick([]); if (solo) day(null); };
  const usePower = async () => {
    try { await day(g.power.k, pick[0] || 0); setPower(false); setPick([]); } catch (e) { toast(e.message); }
  };
  const boom = g.power && g.power.k === 'boom';

  if (ask && ask.hold && !power) {
    const ok = seen === key;
    const cards = ask.hold === 'cards';
    return html`<main class="deal" key=${key}>
      <${HoldCard} g=${g} title=${ask.title} roles=${cards ? ask.cards : null} onSeen=${() => setSeen(key)} />
      <p class="hint">${!cards && ok ? '记住了就点下面的按钮。' : ask.hint}</p>
      <div class="acts">${ask.btns.map(b => html`<button class="btn" disabled=${!ok || busy} onClick=${() => (b.off ? toast(b.off) : send(b.id, []))}>${b.text}</button>`)}</div>
      ${children}
    </main>`;
  }

  const half = Math.ceil(g.n / 2);
  const seat = x => html`<${Seat} key=${x.s} g=${g} x=${x} ask=${aim} picked=${pick.includes(x.s) && !(knife && isPlain(g) && ask.mine === x.s)} onPick=${onPick} open=${ghost && g.ghost} />`;
  const talkTime = ['talk', 'pk', 'free'].includes(g.stage) && g.me && g.me.alive && !solo;
  const said = g.say.lines.map(k => html`<span>${lineText(k)}</span>`); // 一句一块：换行尽量换在两句中间
  return html`<main class=${cls('table', solo && 'solo')}>
    <div class=${cls('ring', g.n > 6 && 'many')}>
      <div class="side">${g.seats.slice(0, half).map(seat)}</div>
      <div class="mid"><${Centre} g=${g} now=${now} /><p class="caption" aria-live="polite">${said}</p></div>
      <div class="side">${g.seats.slice(half).reverse().map(seat)}</div>
    </div>
    <div class="panel">
      ${power && g.power ? html`<div class="prompt"><h2>${using ? `${no(using.s)}：` : ''}${boom ? (g.power.n ? '自爆，带走谁？' : '确定要自爆吗？') : '选一个人决斗'}</h2>
          <p class="hint">${boom ? '你会出局，今天不再投票，直接天黑。' : '大家会知道你是骑士。对方是狼人，他出局；不是，你出局。'}</p>
          <div class="acts"><button class="btn line" onClick=${cancel}>先不用</button><button class="btn bad" disabled=${pick.length !== g.power.n} onClick=${usePower}>${g.power.n && !pick.length ? '先选一个人' : boom ? (g.power.n ? `带走 ${no(pick[0])}` : '自爆') : `和 ${no(pick[0])}决斗`}</button></div></div>`
        : ask ? html`<${Prompt} g=${g} ask=${ask} pick=${pick} send=${send} busy=${busy} plain=${isPlain(g)} />`
          : solo && children && g.stage !== 'night' ? null : html`<p class="idle">${idle(g, g.me)}</p>`}
      ${children}
    </div>
    ${g.me && !solo && html`<div class="foot">
      <${Peek} g=${g} />
      ${talkTime && html`<button class="btn line" onClick=${() => (g.power ? setPower(!power) : toast('你现在没有可以用的技能'))}>白天技能</button>`}
      ${g.ghost && html`<button class="btn line peek" ...${ghostHold}>按住看所有人</button>`}
    </div>`}
    ${bar}
  </main>`;
}

// 一串身份小图标（板子预览）
export const Deck = ({ list, big }) => html`<ul class=${cls('deck', big && 'big')}>${list.map(({ id, n }) => html`<li class=${ROLES[id].camp}><${big ? Cut : Icon} id=${roleIcon(id)} /><span>${ROLES[id].name}${n > 1 ? ` ×${n}` : ''}</span></li>`)}</ul>`;
