// 入口：决定现在显示哪个页面，管声音、屏幕常亮、昼夜换布
import { html, cls, render, useState, useEffect, useRef, useFresh, store, native, toast, onToast, guard, closeSheet, Sheet, Switch, Confirm } from './ui/lib.js';
import { Defs } from './ui/art.js';
import { Table, phaseName, isDark } from './ui/table.js';
import { Over } from './ui/over.js';
import { Book } from './ui/setup.js';
import { Home, Join, Lobby, Help, NameSheet, QR, useAddress } from './ui/lobby.js';
import { SoloSetup, Solo, useSolo, savedSolo, soloDeal, soloDo, Forgot } from './ui/solo.js';
import { Room, post, net } from './ui/net.js';
import * as sound from './ui/sound.js';
import { view } from './core/engine.js';
import { ROLE_IDS } from './core/roles.js';

// ---------- 屏幕常亮 ----------
// 正规的办法只有 https 网页能用，而且有的环境会拒绝；不行就循环播放一小段视频（带一条静音的声音，浏览器才认）。
let awake = null;
let film = null;
let refused = !navigator.wakeLock;
async function stayAwake() {
  if (native) return;
  if (!refused) {
    try { if (!awake || awake.released) awake = await navigator.wakeLock.request('screen'); return; } catch (e) {
      if (document.visibilityState !== 'visible') return;
      refused = true;
    }
  }
  if (film) { if (film.paused) film.play().catch(() => {}); return; }
  if (window.NoSleep) {
    try { delete Navigator.prototype.wakeLock; } catch (e) { /* 删不掉就算了 */ } // 不然它还是会去用被拒绝的办法
    film = new window.NoSleep().noSleepVideo || null; // 不放进页面：有的手机浏览器会给页面里的视频盖上自己的播放器
    if (film) film.play().catch(() => {});
  } else if (!document.getElementById('nosleep')) {
    const s = document.createElement('script');
    s.id = 'nosleep';
    s.src = 'vendor/nosleep.js';
    s.onload = () => { if (playing) stayAwake(); };
    document.head.append(s);
  }
}
let playing = false;
let quiet = false; // 朋友的手机不出声，也就不用碰声音
const poke = () => { if (!quiet) sound.unlock(); if (playing) stayAwake(); };
addEventListener('pointerdown', poke, true);
addEventListener('pointerup', poke, true);
addEventListener('keydown', poke, true);
document.addEventListener('visibilitychange', () => { if (playing && document.visibilityState === 'visible') stayAwake(); });

// 连点两下，第一下就换了画面的话，第二下会落在刚冒出来的另一个按钮上（比如重新发牌、同意别人的申请）：不算
let tapped = null;
addEventListener('click', e => {
  if (!e.detail) return; // 键盘按的
  const el = e.target.closest('button, label') || e.target;
  if (tapped && el !== tapped.el && e.timeStamp - tapped.t < 450 && Math.hypot(e.clientX - tapped.x, e.clientY - tapped.y) < 24) { e.preventDefault(); e.stopImmediatePropagation(); return; }
  tapped = { el, t: e.timeStamp, x: e.clientX, y: e.clientY };
}, true);

// ---------- 昼夜：换掉整块布 ----------
function useCloth(night, dim, play) {
  useEffect(() => {
    const el = document.documentElement;
    el.dataset.ground = night ? 'night' : 'day';
    if (dim) el.dataset.dim = '1'; else delete el.dataset.dim;
    if (play) el.dataset.play = '1'; else delete el.dataset.play;
    const m = document.querySelector('meta[name=theme-color]');
    if (m) m.content = night ? (dim ? '#0c1a38' : '#152d5c') : '#eff1ec';
  }, [night, dim, play]);
}

// ---------- 法官说话 ----------
// 返回 true 表示现在出不了声（刷新页面、来电话以后，要点一下屏幕才行）
function useJudge(g, now, on, wind, solo) {
  const id = g ? `${g.began}.${g.say.id}` : '';
  const [heard, setHeard] = useState(sound.audible);
  const was = useRef(heard);
  useEffect(() => sound.watch(() => setTimeout(() => setHeard(sound.audible()), 300)), []); // 等手指抬起来再收起“打开声音”，不然下面的按钮会在手指下面挪位置
  useEffect(() => { if (on && heard) sound.claim(); }, [on, heard]);
  useEffect(() => { quiet = !on; if (on) sound.load(); }, [on]);
  useEffect(() => {
    const back = heard && !was.current; // 刚刚能出声：正在等人操作的话，从头再说一遍
    was.current = heard;
    if (!on || !g || g.paused || !heard) { sound.hush(); return; }
    sound.speak(solo ? g.say.lines.map(l => (l === 'deal' ? 'dealpass' : l)) : g.say.lines, back && g.no ? 0 : now() - g.say.at);
  }, [id, on, g && g.paused, heard]);
  const until = g && !g.paused && g.step && g.step.sec >= 30 && ['speak', 'words', 'free', 'vote'].includes(g.step.id) ? g.step.until : 0;
  useEffect(() => {
    if (!on || !until) return undefined;
    const ms = until - now() - 10300;
    if (ms < 0) return undefined;
    const t = setTimeout(() => sound.speak(['ten']), ms);
    return () => clearTimeout(t);
  }, [until, on]);
  const dark = !!g && on && wind && isDark(g) && !g.paused;
  useEffect(() => { sound.night(dark); return () => sound.night(false); }, [dark, heard]);
  useEffect(() => () => sound.hush(), []);
  return on && !!g && !g.over && !heard;
}
const Mute = () => html`<p class="alert">现在听不到法官说话。<button onClick=${sound.unlock}>打开声音</button></p>`;

// 玩的时候屏幕不要自己关掉
function useStay() {
  useEffect(() => {
    playing = true;
    stayAwake();
    return () => { playing = false; if (awake) { awake.release().catch(() => {}); awake = null; } if (film) film.pause(); };
  }, []);
}

const PATHS = { pause: 'M8 5v14M16 5v14', play: 'M8 5l11 7-11 7z', skip: 'M5 5l9 7-9 7zM18 5v14', menu: 'M4 7h16M4 12h16M4 17h16' };
const Tool = ({ k, label, onClick }) => html`<button class="tool" aria-label=${label} title=${label} onClick=${onClick}><svg viewBox="0 0 24 24"><path d=${PATHS[k]} /></svg></button>`;

function TopBar({ title, g, boss, onMenu }) {
  const [ask, setAsk] = useState(''); // 正在问要不要跳过哪一步
  const last = useRef(0);
  const risky = g && g.step && !['speak', 'words', 'free', 'ready'].includes(g.step.id);
  const skip = at => { if (Date.now() - last.current > 900) { last.current = Date.now(); boss('skip', { at }); } }; // 连点两下只算一下
  useEffect(() => { if (ask && g && g.at !== ask) { setAsk(''); toast('已经到下一步了，不用跳过'); } }, [g && g.at]);
  return html`<header class="bar"><h1>${title}</h1><div>
    ${boss && g && !g.over && html`<${Tool} k=${g.paused ? 'play' : 'pause'} label=${g.paused ? '继续' : '暂停'} onClick=${() => boss(g.paused ? 'resume' : 'pause')} />
      ${!g.paused && !(g.rules.solo && g.step && ['deal', 'link', 'recheck', 'vote'].includes(g.step.id)) && html`<${Tool} k="skip" label="跳过这一步" onClick=${() => (risky ? setAsk(g.at) : skip(g.at))} />`}`}
    <${Tool} k="menu" label="菜单" onClick=${onMenu} /></div>
    ${ask && html`<${Confirm} title="跳过这一步？" text="还没操作的人，这一步算没有行动。" yes="跳过" onYes=${() => skip(ask)} onClose=${() => setAsk('')} />`}
  </header>`;
}

const deckIds = deck => ROLE_IDS.filter(x => deck.includes(x));

// ---------- 多手机：一个房间 ----------
function RoomScreen({ id, leave, rejoin }) {
  const [s, setS] = useState(id.claim ? { claim: true } : null);
  const [lost, setLost] = useState(false);
  const [sheet, setSheet] = useState('');
  const [off, setOff] = useState(null); // 开始的时候有人掉线
  const [voice, setVoice] = useState({ judge: store.get('voice.judge', true), guest: store.get('voice.guest', false) }); // 朋友试过开关，不影响他以后当法官
  const [wind, setWind] = useState(store.get('wind', true));
  const conn = useRef(null);
  useStay();
  useEffect(() => {
    const c = new Room(id, { state: setS, gone: (m, status) => { toast(m); if (status === 403) rejoin(); else leave(); }, lost: setLost });
    conn.current = c;
    return () => c.close();
  }, [id.r, id.t]);
  const now = () => (conn.current ? conn.current.now() : Date.now());
  const run = (a, more) => conn.current.do(a, more).catch(e => toast(e.message));
  const room = s && s.room;
  const g = s && s.game;
  const host = !!room && room.host;
  const speaking = host ? voice.judge : voice.guest;
  useCloth(g ? (g.over ? g.over.win === 'wolf' : isDark(g)) : !room, !!g && isDark(g) && !g.over && g.rules.pace === 'voice', !!g && g.stage !== 'deal');
  const mute = useJudge(g, now, speaking, wind);
  const addr = useAddress(sheet === 'qr');
  const asks = room && room.claims.length ? room.claims[room.claims.length - 1].id : 0;
  useEffect(() => { if (asks) setSheet(x => (x === 'qr' ? '' : x)); }, [asks]); // 有人要接回座位：收起二维码，露出“同意”
  const calm = useFresh(room ? `${g ? !!g.over : ''}|${room.claims.map(c => c.id)}` : ''); // 网络慢的时候会再点一次：画面刚换，不发牌，也不替别人点“同意”
  useEffect(() => { setSheet(x => (x === 'end' || x === 'leave' ? '' : x)); }, [!!g && !g.over]); // 开局了，或者这局自己结束了：刚才问的“结束”“离开”不算数了
  useEffect(() => { if (room && !host) { store.del('voice.judge'); setVoice(v => ({ ...v, judge: true })); } }, [!!room, host]); // 以前当法官时关过声音，不影响下次接手

  if (!s || s.claim) return html`<main class="gate"><h1>${s ? '等法官同意' : '正在连接'}</h1><p class="hint">${s ? '请法官在手机上点“同意”。' : '如果一直连不上，请检查 WiFi。'}</p><button class="btn line" onClick=${leave}>回首页</button></main>`;
  const act = (btn, pick, ask) => conn.current.do('ans', { id: ask.id, k: ask.k, btn, pick });
  const needed = s => !g || g.over || (g.seats.find(x => x.s === s) || {}).alive || (g.step && g.step.seat === s); // 出局的人收起手机没关系
  const offline = room.members.filter(m => m.seat && !m.on && m.id !== room.me.id && needed(m.seat));
  const away = offline.map(m => m.name).join('、');
  const gone = offline.filter(m => !room.claims.some(c => c.seat === m.seat)).map(m => m.name).join('、'); // 已经在申请接回的，只留申请那一条
  const start = () => { if (calm()) { if (away) setOff(away); else run('start'); } };
  const reply = (c, ok) => { if (calm()) run('claim', { id: c.id, ok }); };
  const playing = !!g && !g.over;
  const back = () => { conn.current.do('leave').catch(() => {}).then(rejoin); };
  const quit = () => { const said = conn.current.do('leave').then(leave, e => (e.status === 400 ? toast(e.message) : leave())); if (lost) leave(); return said; }; // 刚好开局了，房间不让走，就留下；连不上的时候不用等
  return html`<div class="app">
    <${TopBar} title=${g ? phaseName(g) : `房间 ${room.code}`} g=${g} boss=${host ? run : null} onMenu=${() => setSheet('menu')} />
    ${lost && html`<p class="alert">连接断了，正在重新连。</p>`}
    ${!lost && !host && !room.hostOn && html`<p class="alert">${room.hostName}（法官）掉线了。<button onClick=${() => { quiet = false; sound.load(); sound.unlock(); run('takeover'); }}>我来当法官</button></p>`}
    ${mute && html`<${Mute} />`}
    ${!lost && host && playing && gone && html`<p class="alert">${gone}掉线了，请他重新扫码。<button onClick=${() => setSheet('qr')}>二维码</button></p>`}
    ${room.claims.map(c => { const own = room.members.find(m => m.id === c.who) || {}; const at = c.seat ? `${c.seat} 号` : '原来'; return html`<p class="alert" key=${c.id}>${c.name}想接回 ${at}${own.name && own.name !== c.name ? `（${own.name}）` : ''}的座位。${own.on ? `${at}的手机还连着，先问清楚是不是同一个人。` : ''}<i> </i><span><button onClick=${() => reply(c, true)}>同意</button><button onClick=${() => reply(c, false)}>不同意</button></span></p>`; })}
    ${!g ? html`<${Lobby} s=${s} run=${run} start=${start} />`
      : g.over && g.stage === 'over' ? html`<${Over} g=${g}>${host ? html`<button class="btn" onClick=${start}>再来一局</button><button class="btn line" onClick=${() => run('lobby')}>换身份或座位</button>` : html`<p class="hint">等 ${room.hostName}开下一局。</p>`}</${Over}>`
        : html`<${Table} g=${g} now=${now} act=${act} day=${(k, to) => conn.current.do('day', { k, s: to })}>
          ${host && g.paused && html`<button class="btn wide" onClick=${() => run('resume')}>继续</button>`}
          ${!host && !room.me.seat && html`<button class="btn text" onClick=${back}>我有座位，要接着玩</button>`}</${Table}>`}
    ${sheet === 'menu' && html`<${Sheet} title="菜单" onClose=${() => setSheet('')}>
      <${Switch} on=${speaking} set=${v => { if (v) sound.unlock(); setVoice({ ...voice, [host ? 'judge' : 'guest']: v }); store.set(host ? 'voice.judge' : 'voice.guest', v); }} text="这部手机播放法官的声音" hint="一般只开法官那一部。" />
      ${speaking && html`<${Switch} on=${wind} set=${v => { setWind(v); store.set('wind', v); }} text="夜里放风声" hint="盖住点屏幕的声音。" />`}
      <div class="acts col">
        ${g && html`<button class="btn line" onClick=${() => setSheet('deck')}>这局有哪些身份</button>`}
        ${host && g && html`<button class="btn line" onClick=${() => setSheet('qr')}>二维码（给掉线的人）</button>`}
        ${host && g && !g.over && html`<button class="btn line" onClick=${() => setSheet('end')}>结束这一局</button>`}
        ${(!g || g.over || !room.me.seat) && html`<button class="btn line" onClick=${() => setSheet('leave')}>离开房间</button>`}
      </div></${Sheet}>`}
    ${sheet === 'leave' && html`<${Confirm} title="离开房间？" text=${!host ? '想回来的话，要重新扫码。' : room.members.length < 2 ? '离开以后，房间就关了。' : `离开以后，由别的人当法官${native ? '，你也不能再从 App 回到这个房间' : ''}。`} yes="离开" bad onYes=${quit} onClose=${() => setSheet('')} />`}
    ${off && html`<${Confirm} title=${`${off}掉线了`} text="他的手机没有连上，开始以后大家要停下来等他。最好先请他重新打开网页，或者重新扫码。" yes="照样开始" no="等一等" onYes=${() => run('start')} onClose=${() => setOff(null)} />`}
    ${sheet === 'deck' && g && html`<${Book} only=${deckIds(g.deck)} onClose=${() => setSheet('')} />`}
    ${sheet === 'qr' && html`<${Sheet} title=${`房间 ${room.code}`} onClose=${() => setSheet('')}>${addr.url ? html`<div class="qr-big"><${QR} text=${`${addr.url}/?r=${room.code}`} /></div><p class="lead">${addr.url}</p>` : html`<p class="lead">没有网络。</p>`}<p class="hint">掉线的人重新扫码，选自己的座位，你点同意就能接着玩。</p></${Sheet}>`}
    ${sheet === 'end' && html`<${Confirm} title="结束这一局？" text="大家会回到等候室，这局不算输赢。" yes="结束" bad onYes=${() => run('lobby')} onClose=${() => setSheet('')} />`}
  </div>`;
}

// ---------- 一部手机 ----------
function SoloScreen({ first, leave, setup }) {
  const [ref, touch] = useSolo(first);
  const [sheet, setSheet] = useState('');
  const [voice, setVoice] = useState(store.get('voice.solo', true));
  const [wind, setWind] = useState(store.get('wind', true));
  const g = ref.current;
  useEffect(() => { setSheet(x => (x === 'end' ? '' : x)); }, [!!g.over]); // 这局自己结束了：刚才问的“结束”不算数了
  const v = view(g, 0);
  useStay();
  useCloth(g.over ? g.over.win === 'wolf' : isDark(g), isDark(g) && !g.over, g.stage !== 'deal');
  const mute = useJudge(v, Date.now, voice, wind, true);
  const boss = a => { soloDo[a](g); touch(); };
  const stopped = useRef(false); // 看身份的时候先暂停，免得看到一半天就黑了
  const again = () => { ref.current = soloDeal(store.get('solo.cfg', null) || { n: g.n, board: 'custom', roles: g.deck, rules: g.rules }, g.order.map(s => g.p[s].name)); touch(); };
  const quit = () => { store.del('solo.game'); leave(); };
  return html`<div class="app">
    <${TopBar} title=${phaseName(v)} g=${v} boss=${boss} onMenu=${() => setSheet('menu')} />
    ${mute && !v.paused && html`<${Mute} />`}
    <${Solo} g=${g} touch=${touch} onAgain=${again} onSetup=${() => { store.del('solo.game'); setup(); }} />
    ${sheet === 'menu' && html`<${Sheet} title="菜单" onClose=${() => setSheet('')}>
      <${Switch} on=${voice} set=${x => { if (x) sound.unlock(); setVoice(x); store.set('voice.solo', x); }} text="播放法官的声音" />
      <${Switch} on=${wind} set=${x => { setWind(x); store.set('wind', x); }} text="夜里放风声" hint="盖住点屏幕和挪动的声音。" />
      <div class="acts col">
        <button class="btn line" onClick=${() => setSheet('deck')}>这局有哪些身份</button>
        ${!g.over && g.stage !== 'night' && (g.stage !== 'deal' || (g.cur && g.cur.id === 'ready')) && html`<button class="btn line" onClick=${() => { stopped.current = !g.paused; if (stopped.current) boss('pause'); setSheet('forgot'); }}>有人忘了身份</button>`}
        <button class="btn line" onClick=${() => (g.over ? quit() : setSheet('end'))}>${g.over ? '回首页' : '结束这一局'}</button>
      </div></${Sheet}>`}
    ${sheet === 'forgot' && html`<${Forgot} g=${g} onClose=${() => { if (stopped.current) boss('resume'); setSheet(''); }} />`}
    ${sheet === 'deck' && html`<${Book} only=${deckIds(g.deck)} onClose=${() => setSheet('')} />`}
    ${sheet === 'end' && html`<${Confirm} title="结束这一局？" text="这局不算输赢。" yes="结束" bad onYes=${quit} onClose=${() => setSheet('')} />`}
  </div>`;
}

// ---------- 总入口 ----------
const Plain = ({ night, children }) => { useCloth(night, false); return children; };

let place = 'home'; // 现在在哪一页，网页自动更新以后好回到原处

function App({ back }) {
  const code = (/[?&]r=(\d{4})/.exec(location.search) || [])[1] || '';
  const [mode, setMode] = useState(''); // server：有房间服务器；solo：只有这个网页
  const [page, setPage] = useState(() => { const r = store.get('room', null); if (back === 'solo' && savedSolo()) return { k: 'solo', g: savedSolo() }; if (back === 'setup') return { k: 'setup' }; return r && (!code || code === r.r) ? { k: 'room', id: r } : code ? { k: 'join' } : { k: 'home' }; });
  const [sheet, setSheet] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => {
    let t = 0;
    onToast(x => { setNote(x); clearTimeout(t); t = setTimeout(() => setNote(''), 3200); });
    let tries = 0;
    const probe = () => net(4000 + tries * 2000).then(d => setMode(d && 'urls' in d ? 'server' : 'solo')).catch(e => {
      setMode(m => m || 'solo');
      // 网络抖了一下不算数，过一会儿再问；对方明确说没有，才是只能一部手机玩的网页
      if ((e instanceof TypeError || e.name === 'AbortError') && !window.claude && ++tries < 8) setTimeout(probe, 1000 + tries * 500);
    });
    probe();
    try { sessionStorage.removeItem('ww.again'); } catch (e) { /* 见 index.html */ }
  }, []);
  const home = () => { store.del('room'); if (location.search.includes('r=')) history.replaceState(null, '', location.pathname + (native ? '?app=1' : '')); setPage({ k: 'home' }); };
  const enter = id => { store.set('room', { r: id.r, t: id.t }); setPage({ k: 'room', id }); };
  const rejoin = () => { const { r } = page.id; store.del('room'); setPage({ k: 'join', code: r }); }; // 被请出去，或者要接回座位：直接到加入页
  // 返回键：先关面板，再回首页；玩的时候不退出
  const at = useRef(null);
  at.current = { k: page.k, home };
  useEffect(() => {
    const back = () => {
      if (closeSheet()) { guard(); return; }
      const { k } = at.current;
      if (k === 'room' || k === 'solo') { guard(); toast('要离开，请点右上角的菜单'); } else if (k === 'home') toast('再按一次返回键就退出'); else at.current.home();
    };
    addEventListener('popstate', back);
    return () => removeEventListener('popstate', back);
  }, []);
  useEffect(() => {
    if (page.k !== 'home') guard();
    if (page.k !== 'room' && page.k !== 'solo') quiet = page.k === 'join'; // 那两页由 useJudge 决定
    if (page.k === 'setup') sound.load();
  }, [page.k]);
  const make = async name => {
    setSheet('');
    sound.load();
    try {
      const d = await post('/api/new', { name });
      store.del('voice.judge'); // 新房间总是先开着声音
      const cfg = store.get('cfg', null);
      if (cfg) await post('/api/do', { ...d, a: 'setup', ...cfg }).catch(() => {});
      enter({ r: d.r, t: d.t });
    } catch (e) { toast(e.message); }
  };
  place = page.k;
  let body;
  if (page.k === 'room') body = html`<${RoomScreen} key=${page.id.t} id=${page.id} leave=${home} rejoin=${rejoin} />`;
  else if (page.k === 'join') body = html`<${Plain} night><${Join} code=${page.code || code} onIn=${enter} onBack=${home} /></${Plain}>`;
  else if (page.k === 'setup') body = html`<${Plain}><${SoloSetup} onBack=${home} onStart=${g => { store.set('solo.game', g); setPage({ k: 'solo', g }); }} /></${Plain}>`;
  else if (page.k === 'solo') body = html`<${SoloScreen} first=${page.g} leave=${home} setup=${() => setPage({ k: 'setup' })} />`;
  else body = html`<${Plain} night><${Home} mode=${mode} saved=${savedSolo()} onResume=${() => setPage({ k: 'solo', g: savedSolo() })} onNew=${() => setSheet('new')} onJoin=${() => setPage({ k: 'join' })}
      onSolo=${() => setPage({ k: 'setup' })} onBook=${() => setSheet('book')} onHelp=${() => setSheet('help')} /></${Plain}>`;
  return html`<${Defs} /><div class="cloth" aria-hidden="true"><div class="dye"><svg viewBox="0 0 400 60" preserveAspectRatio="none"><path class="wet" d="M0 60V26c40-22 70-20 110-6s80 16 120-2 80-22 120-6 40 14 50 12v36z" /><path d="M0 60V40c50-14 90-10 130 2s70 8 110-6 80-12 110 0 40 6 50 4v20z" /></svg></div></div>
    ${body}
    ${sheet === 'new' && html`<${NameSheet} title="开房间" ok="开房间" onOk=${make} onClose=${() => setSheet('')} />`}
    ${sheet === 'book' && html`<${Book} onClose=${() => setSheet('')} />`}
    ${sheet === 'help' && html`<${Help} onClose=${() => setSheet('')} />`}
    <div class="upright"><p>请把手机竖过来</p></div>
    <p class=${cls('toast', note && 'show')} role="status">${note}</p>`;
}

if (native) sound.unlock(); // App 里不用先点一下就能出声

const root = document.getElementById('app');
let booted = false;
const boot = d => {
  if (booted) return;
  booted = true;
  root.textContent = '';
  render(html`<${App} back=${d && d.place} />`, root);
};
// 在 Claude 里打开时，网页更新会自动刷新，这里记住刚才在哪一页
const hot = window.claude && window.claude.hot;
if (hot && hot.ready) {
  hot.snapshot(() => ({ place }));
  hot.ready(boot);
  setTimeout(boot, 1500);
} else boot(hot && hot.data);
