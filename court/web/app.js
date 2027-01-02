// 入口：决定现在显示哪个页面，管声音、屏幕常亮、返回键
import { html, cls, render, useState, useEffect, useRef, useFresh, store, native, toast, onToast, guard, closeSheet, Sheet, Switch, Confirm } from './ui/lib.js';
import { Table, phaseName } from './ui/table.js';
import { Over } from './ui/over.js';
import { HowTo, Help } from './ui/setup.js';
import { Home, Join, Lobby, NameSheet, QR, useAddress } from './ui/lobby.js';
import { SoloSetup, Solo, Forgot, TrySheet, useLocal, saved, soloDeal, tryDeal, boss, drive, coach } from './ui/solo.js';
import { Room, post, net } from './ui/net.js';
import * as sound from './ui/sound.js';
import { view, answer, resume } from './core/engine.js';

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

// 连点两下，第一下就换了画面的话，第二下会落在刚冒出来的另一个按钮上：不算
let tapped = null;
addEventListener('click', e => {
  if (!e.detail) return; // 键盘按的
  const el = e.target.closest('button, label') || e.target;
  if (tapped && el !== tapped.el && e.timeStamp - tapped.t < 450 && Math.hypot(e.clientX - tapped.x, e.clientY - tapped.y) < 24) { e.preventDefault(); e.stopImmediatePropagation(); return; }
  tapped = { el, t: e.timeStamp, x: e.clientX, y: e.clientY };
}, true);

// 现在是什么场合，样式按它来：home 首页，play 玩的时候，good / bad 结束了谁赢
function useScene(scene) {
  useEffect(() => { document.documentElement.dataset.scene = scene; }, [scene]);
}
const sceneOf = g => (!g ? 'room' : g.over ? g.over.win : 'play');

// ---------- 主持人说话 ----------
// 返回 true 表示现在出不了声（刷新页面、来电话以后，要点一下屏幕才行）
function useVoice(g, now, on, solo) {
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
  const until = g && !g.paused && g.step && g.step.sec >= 30 ? g.step.until : 0;
  useEffect(() => {
    if (!on || !until) return undefined;
    const ms = until - now() - 10300;
    if (ms < 0) return undefined;
    const t = setTimeout(() => sound.speak(['ten']), ms);
    return () => clearTimeout(t);
  }, [until, on]);
  useEffect(() => () => sound.hush(), []);
  return on && !!g && !g.over && !heard;
}
const Mute = () => html`<p class="alert">现在听不到主持人说话。<button onClick=${sound.unlock}>打开声音</button></p>`;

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

// 跳过会怎样，每一步不一样
const SKIP = { deal: '还没看身份的人，这一步直接过去。', name: '会随机提名一个人。', vote: '还没投的人算反对。', draw: '会随机压下一道。', issue: '会随机颁布一道。', veto: '算不同意。', check: '会随机查一个人。', pass: '按座位顺序，由下一个人掌印。', exile: '会随机流放一个人。' };
function TopBar({ title, g, run, noskip, onMenu }) {
  const [ask, setAsk] = useState(null); // 正在问要不要跳过哪一步
  const last = useRef(0);
  const skip = at => { if (Date.now() - last.current > 900) { last.current = Date.now(); run('skip', { at }); } }; // 连点两下只算一下
  const risk = g && g.step && SKIP[g.step.id];
  useEffect(() => { if (ask && g && g.at !== ask.at) { setAsk(null); toast('已经到下一步了，不用跳过'); } }, [g && g.at]);
  return html`<header class="bar"><h1>${title}</h1><div>
    ${run && g && !g.over && html`<${Tool} k=${g.paused ? 'play' : 'pause'} label=${g.paused ? '继续' : '暂停'} onClick=${() => run(g.paused ? 'resume' : 'pause')} />
      ${!g.paused && !noskip && html`<${Tool} k="skip" label="跳过这一步" onClick=${() => (risk ? setAsk({ at: g.at, text: risk }) : skip(g.at))} />`}`}
    <${Tool} k="menu" label="菜单" onClick=${onMenu} /></div>
    ${ask && html`<${Confirm} title="跳过这一步？" text=${ask.text} yes="跳过" onYes=${() => skip(ask.at)} onClose=${() => setAsk(null)} />`}
  </header>`;
}

// ---------- 每人一部手机：一个房间 ----------
function RoomScreen({ id, leave, rejoin }) {
  const [s, setS] = useState(id.claim ? { claim: true } : null);
  const [lost, setLost] = useState(false);
  const [sheet, setSheet] = useState('');
  const [off, setOff] = useState(null); // 开始的时候有人掉线
  const [voice, setVoice] = useState({ host: store.get('voice.host', true), guest: store.get('voice.guest', false) }); // 朋友试过开关，不影响他以后当房主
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
  const speaking = host ? voice.host : voice.guest;
  useScene(room ? sceneOf(g) : 'home');
  const mute = useVoice(g, now, speaking);
  const addr = useAddress(sheet === 'qr');
  const asks = room && room.claims.length ? room.claims[room.claims.length - 1].id : 0;
  useEffect(() => { if (asks) setSheet(x => (x === 'qr' ? '' : x)); }, [asks]); // 有人要接回座位：收起二维码，露出“同意”
  const calm = useFresh(room ? `${g ? !!g.over : ''}|${room.claims.map(c => c.id)}` : ''); // 网络慢的时候会再点一次：画面刚换，不开始，也不替别人点“同意”
  useEffect(() => { setSheet(x => (x === 'end' || x === 'leave' ? '' : x)); }, [!!g && !g.over]); // 开局了，或者这局自己结束了：刚才问的“结束”“离开”不算数了
  useEffect(() => { if (room && !host) { store.del('voice.host'); setVoice(v => ({ ...v, host: true })); } }, [!!room, host]); // 以前当房主时关过声音，不影响下次接手

  if (!s || s.claim) return html`<main class="gate"><h1>${s ? '等房主同意' : '正在连接'}</h1><p class="hint">${s ? '请房主在手机上点“同意”。' : '如果一直连不上，请检查 WiFi。'}</p><button class="btn line" onClick=${leave}>回首页</button></main>`;
  const act = (btn, pick, ask) => conn.current.do('ans', { id: ask.id, k: ask.k, btn, pick });
  const needed = x => !g || g.over || (g.seats.find(y => y.s === x) || {}).alive; // 被流放的人收起手机没关系
  const offline = room.members.filter(m => m.seat && !m.on && m.id !== room.me.id && needed(m.seat));
  const away = offline.map(m => m.name).join('、');
  const gone = offline.filter(m => !room.claims.some(c => c.seat === m.seat)).map(m => m.name).join('、'); // 已经在申请接回的，只留申请那一条
  const start = () => { if (calm()) { if (away) setOff(away); else run('start'); } };
  const reply = (c, ok) => { if (calm()) run('claim', { id: c.id, ok }); };
  const playing = !!g && !g.over;
  const back = () => { conn.current.do('leave').catch(() => {}).then(rejoin); };
  const quit = () => { const said = conn.current.do('leave').then(leave, e => (e.status === 400 ? toast(e.message) : leave())); if (lost) leave(); return said; }; // 刚好开局了，房间不让走，就留下；连不上的时候不用等
  return html`<div class="app">
    <${TopBar} title=${g ? phaseName(g) : `房间 ${room.code}`} g=${g} run=${host ? run : null} onMenu=${() => setSheet('menu')} />
    ${lost && html`<p class="alert">连接断了，正在重新连。</p>`}
    ${!lost && !host && !room.hostOn && html`<p class="alert">${room.hostName}（房主）掉线了。<button onClick=${() => { quiet = false; sound.load(); sound.unlock(); run('takeover'); }}>我来当房主</button></p>`}
    ${mute && html`<${Mute} />`}
    ${!lost && host && playing && gone && html`<p class="alert">${gone}掉线了，请他重新扫码。<button onClick=${() => setSheet('qr')}>二维码</button></p>`}
    ${room.claims.map(c => { const own = room.members.find(m => m.id === c.who) || {}; const at = c.seat ? `${c.seat} 号` : '原来'; return html`<p class="alert" key=${c.id}>${c.name}想接回 ${at}${own.name && own.name !== c.name ? `（${own.name}）` : ''}的座位。${own.on ? `${at}的手机还连着，先问清楚是不是同一个人。` : ''}<i> </i><span><button onClick=${() => reply(c, true)}>同意</button><button onClick=${() => reply(c, false)}>不同意</button></span></p>`; })}
    ${!g ? html`<${Lobby} s=${s} run=${run} start=${start} />`
      : g.over && g.stage === 'over' ? html`<${Over} g=${g}>${host ? html`<button class="btn" onClick=${start}>再来一局</button><button class="btn line" onClick=${() => run('lobby')}>回等候室</button>` : html`<p class="hint">等 ${room.hostName}开下一局。</p>`}</${Over}>`
        : html`<${Table} g=${g} now=${now} act=${act}>
          ${host && g.paused && html`<button class="btn wide" onClick=${() => run('resume')}>继续</button>`}
          ${!host && !room.me.seat && html`<button class="btn text" onClick=${back}>我有座位，要接着玩</button>`}</${Table}>`}
    ${sheet === 'menu' && html`<${Sheet} title="菜单" onClose=${() => setSheet('')}>
      <${Switch} on=${speaking} set=${v => { if (v) sound.unlock(); setVoice({ ...voice, [host ? 'host' : 'guest']: v }); store.set(host ? 'voice.host' : 'voice.guest', v); }} text="这部手机播放主持人的声音" hint="一般只开房主那一部。" />
      <div class="acts col">
        <button class="btn line" onClick=${() => setSheet('how')}>怎么玩</button>
        ${host && g && html`<button class="btn line" onClick=${() => setSheet('qr')}>二维码（给掉线的人）</button>`}
        ${host && playing && html`<button class="btn line" onClick=${() => setSheet('end')}>结束这一局</button>`}
        ${(!g || g.over || !room.me.seat) && html`<button class="btn line" onClick=${() => setSheet('leave')}>离开房间</button>`}
      </div></${Sheet}>`}
    ${sheet === 'leave' && html`<${Confirm} title="离开房间？" text=${!host ? '想回来的话，要重新扫码。' : room.members.length < 2 ? '离开以后，房间就关了。' : `离开以后，由别的人当房主${native ? '，你也不能再从 App 回到这个房间' : ''}。`} yes="离开" bad onYes=${quit} onClose=${() => setSheet('')} />`}
    ${off && html`<${Confirm} title=${`${off}掉线了`} text="他的手机没有连上，开始以后大家要停下来等他。最好先请他重新打开网页，或者重新扫码。" yes="照样开始" no="等一等" onYes=${() => run('start')} onClose=${() => setOff(null)} />`}
    ${sheet === 'how' && html`<${HowTo} n=${g ? g.n : Math.max(5, room.members.filter(m => m.seat).length)} onClose=${() => setSheet('')} />`}
    ${sheet === 'qr' && html`<${Sheet} title=${`房间 ${room.code}`} onClose=${() => setSheet('')}>${addr.url ? html`<div class="qr-big"><${QR} text=${`${addr.url}/?r=${room.code}`} /></div><p class="lead">${addr.url}</p>` : html`<p class="lead">没有网络。</p>`}<p class="hint">掉线的人重新扫码，选自己的座位，你点同意就能接着玩。</p></${Sheet}>`}
    ${sheet === 'end' && html`<${Confirm} title="结束这一局？" text="大家会回到等候室，这局不算输赢。" yes="结束" bad onYes=${() => run('lobby')} onClose=${() => setSheet('')} />`}
  </div>`;
}

// ---------- 不联网：一部手机轮流用，或者自己先试一局 ----------
function LocalScreen({ kind, first, leave, setup }) {
  const trying = kind === 'try';
  const [ref, touch] = useLocal(`${kind}.game`, first, trying ? drive : null);
  const [sheet, setSheet] = useState('');
  const [voice, setVoice] = useState(store.get('voice.solo', true));
  const [tips, setTips] = useState(store.get('tips', true));
  const g = ref.current;
  useEffect(() => { setSheet(x => (x === 'end' ? '' : x)); }, [!!g.over]); // 这局自己结束了：刚才问的“结束”不算数了
  const v = view(g, trying ? g.human : 0);
  useStay();
  useScene(sceneOf(g));
  const mute = useVoice(v, Date.now, voice, !trying);
  const run = a => { boss[a](g); touch(); };
  const stopped = useRef(false); // 看身份的时候先暂停，免得时间走掉
  const names = g.order.map(s => g.p[s].name);
  const again = () => { ref.current = trying ? tryDeal(g.n, names[0]) : soloDeal(names, g.rules); touch(); };
  const quit = () => { store.del(`${kind}.game`); leave(); };
  const act = async (btn, pick, ask) => { answer(g, g.human, { id: ask.id, k: ask.k, btn, pick }, Date.now()); touch(); };
  const step = g.cur && g.cur.t === 'ask' ? g.cur.id : '';
  return html`<div class="app">
    <${TopBar} title=${phaseName(v)} g=${v} run=${run} noskip=${trying ? !!v.ask : ['deal', 'vote', 'ready'].includes(step)} onMenu=${() => setSheet('menu')} />
    ${mute && !v.paused && html`<${Mute} />`}
    ${!trying ? html`<${Solo} g=${g} touch=${touch} onAgain=${again} onSetup=${() => { store.del('solo.game'); setup(); }} />`
      : g.over && g.stage === 'over' ? html`<${Over} g=${v}><button class="btn" onClick=${again}>再试一局</button><button class="btn line" onClick=${quit}>回首页</button></${Over}>`
        : html`<${Table} g=${v} now=${Date.now} act=${act} talk=${g.chat} tip=${tips ? coach(v) : ''}>${!!g.paused && html`<button class="btn wide" onClick=${() => { resume(g, Date.now()); touch(); }}>继续</button>`}</${Table}>`}
    ${sheet === 'menu' && html`<${Sheet} title="菜单" onClose=${() => setSheet('')}>
      <${Switch} on=${voice} set=${x => { if (x) sound.unlock(); setVoice(x); store.set('voice.solo', x); }} text="播放主持人的声音" />
      ${trying && html`<${Switch} on=${tips} set=${x => { setTips(x); store.set('tips', x); }} text="每一步都给提示" />`}
      <div class="acts col">
        <button class="btn line" onClick=${() => setSheet('how')}>怎么玩</button>
        ${!trying && !g.over && g.stage !== 'deal' && html`<button class="btn line" onClick=${() => { stopped.current = !g.paused; if (stopped.current) run('pause'); setSheet('forgot'); }}>有人忘了身份</button>`}
        <button class="btn line" onClick=${() => (g.over ? quit() : setSheet('end'))}>${g.over ? '回首页' : '结束这一局'}</button>
      </div></${Sheet}>`}
    ${sheet === 'forgot' && html`<${Forgot} g=${g} onClose=${() => { if (stopped.current) run('resume'); setSheet(''); }} />`}
    ${sheet === 'how' && html`<${HowTo} n=${g.n} onClose=${() => setSheet('')} />`}
    ${sheet === 'end' && html`<${Confirm} title="结束这一局？" text="这局不算输赢。" yes="结束" bad onYes=${quit} onClose=${() => setSheet('')} />`}
  </div>`;
}

// ---------- 总入口 ----------
const Plain = ({ scene = 'home', children }) => { useScene(scene); return children; };

let place = 'home'; // 现在在哪一页，网页自动更新以后好回到原处

function App({ back }) {
  const code = (/[?&]r=(\d{4})/.exec(location.search) || [])[1] || '';
  const [mode, setMode] = useState(''); // server：有房间服务器；solo：只有这个网页
  const [page, setPage] = useState(() => {
    const r = store.get('room', null);
    for (const k of ['solo', 'try']) if (back === k && saved(`${k}.game`)) return { k, g: saved(`${k}.game`) };
    if (back === 'setup') return { k: 'setup' };
    return r && (!code || code === r.r) ? { k: 'room', id: r } : code ? { k: 'join' } : { k: 'home' };
  });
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
    try { sessionStorage.removeItem('ct.again'); } catch (e) { /* 见 index.html */ }
  }, []);
  const home = () => { store.del('room'); if (location.search.includes('r=')) history.replaceState(null, '', location.pathname + (native ? '?app=1' : '')); setPage({ k: 'home' }); };
  const enter = id => { store.set('room', { r: id.r, t: id.t }); setPage({ k: 'room', id }); };
  const rejoin = () => { const { r } = page.id; store.del('room'); setPage({ k: 'join', code: r }); }; // 被请出去，或者要接回座位：直接到加入页
  // 返回键：先关面板，再回首页；玩的时候不退出
  const at = useRef(null);
  at.current = { k: page.k, home };
  useEffect(() => {
    const go = () => {
      if (closeSheet()) { guard(); return; }
      const { k } = at.current;
      if (['room', 'solo', 'try'].includes(k)) { guard(); toast('要离开，请点右上角的菜单'); } else if (k === 'home') toast('再按一次返回键就退出'); else at.current.home();
    };
    addEventListener('popstate', go);
    return () => removeEventListener('popstate', go);
  }, []);
  useEffect(() => {
    if (page.k !== 'home') guard();
    if (!['room', 'solo', 'try'].includes(page.k)) quiet = page.k === 'join'; // 那几页由 useVoice 决定
    if (page.k === 'setup') sound.load();
  }, [page.k]);
  const make = async name => {
    setSheet('');
    sound.load();
    try {
      const d = await post('/api/new', { name });
      store.del('voice.host'); // 新房间总是先开着声音
      const rules = store.get('rules', null);
      if (rules) await post('/api/do', { ...d, a: 'setup', rules }).catch(() => {});
      enter({ r: d.r, t: d.t });
    } catch (e) { toast(e.message); }
  };
  place = page.k;
  const left = ['solo', 'try'].map(k => [k, page.k === 'home' ? saved(`${k}.game`) : null]).filter(x => x[1]).sort((a, b) => (b[1].saved || 0) - (a[1].saved || 0))[0]; // 上次没玩完的
  const local = (k, g) => { store.set(`${k}.game`, g); setPage({ k, g }); };
  let body;
  if (page.k === 'room') body = html`<${RoomScreen} key=${page.id.t} id=${page.id} leave=${home} rejoin=${rejoin} />`;
  else if (page.k === 'join') body = html`<${Plain}><${Join} code=${page.code || code} onIn=${enter} onBack=${home} /></${Plain}>`;
  else if (page.k === 'setup') body = html`<${Plain} scene="room"><${SoloSetup} onBack=${home} onStart=${g => local('solo', g)} /></${Plain}>`;
  else if (page.k === 'solo' || page.k === 'try') body = html`<${LocalScreen} key=${page.k} kind=${page.k} first=${page.g} leave=${home} setup=${() => setPage({ k: 'setup' })} />`;
  else body = html`<${Plain}><${Home} mode=${mode} saved=${left} onResume=${() => setPage({ k: left[0], g: left[1] })} onNew=${() => setSheet('new')} onJoin=${() => setPage({ k: 'join' })}
      onSolo=${() => setPage({ k: 'setup' })} onTry=${() => { sound.load(); setSheet('try'); }} onBook=${() => setSheet('book')} onHelp=${() => setSheet('help')} /></${Plain}>`;
  return html`${body}
    ${sheet === 'new' && html`<${NameSheet} title="开房间" ok="开房间" onOk=${make} onClose=${() => setSheet('')} />`}
    ${sheet === 'try' && html`<${TrySheet} onStart=${g => { setSheet(''); local('try', g); }} onClose=${() => setSheet('')} />`}
    ${sheet === 'book' && html`<${HowTo} onClose=${() => setSheet('')} />`}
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
