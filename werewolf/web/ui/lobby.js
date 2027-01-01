// 进房间之前和等人的时候：首页、加入、等候室
import { html, cls, useState, useEffect, useMemo, useRef, store, native, toast, Sheet } from './lib.js';
import { Hero, Edge, SeatArt, Roundel, Cut } from './art.js';
import { BoardCard, Setup } from './setup.js';
import { post, net } from './net.js';
import { configure } from '../core/config.js';
import qrcode from '../vendor/qrcode.js';

// ---------- 二维码 ----------
export function QR({ text }) {
  const [n, d] = useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(text);
    q.make();
    const k = q.getModuleCount();
    let p = '';
    for (let r = 0; r < k; r++) for (let c = 0; c < k; c++) {
      let w = 0;
      while (c + w < k && q.isDark(r, c + w)) w++;
      if (w) { p += `M${c} ${r}h${w}v1h-${w}z`; c += w; }
    }
    return [k, p];
  }, [text]);
  return html`<svg class="qr" viewBox=${`-3 -3 ${n + 6} ${n + 6}`} role="img" aria-label=${`二维码：${text}`} shape-rendering="crispEdges"><rect x="-3" y="-3" width=${n + 6} height=${n + 6} fill="#fff" /><path d=${d} fill="#10244b" /></svg>`;
}

// ---------- 首页 ----------
export function Home({ mode, saved, onNew, onJoin, onSolo, onResume, onBook, onHelp }) {
  return html`<main class="home">
    <${Edge} />
    <${Hero} />
    <div class="title"><h1>狼人杀</h1><p>手机当法官，六个人就能玩</p></div>
    <div class="acts col">
      ${saved && html`<button class="btn" onClick=${onResume}>继续上一局</button>`}
      ${mode === 'server' && html`<button class=${cls('btn', saved && 'line')} onClick=${onNew}>开房间，每人一部手机</button>`}
      ${mode === 'server' && !native && html`<button class="btn line" onClick=${onJoin}>加入房间</button>`}
      <button class=${cls('btn', (saved || mode === 'server') && 'line')} onClick=${onSolo}>${mode === 'server' ? '只用一部手机玩' : '开始，一部手机轮流用'}</button>
    </div>
    <nav><button onClick=${onBook}>32 个身份</button><button onClick=${onHelp}>${mode === 'server' ? '手机怎么连' : '想每人用自己的手机？'}</button></nav>
    <${Edge} />
  </main>`;
}

export function Help({ onClose }) {
  return html`<${Sheet} title="每人一部手机怎么连" onClose=${onClose}>
    <h3>用安卓 App 开房间</h3>
    <ol><li>装上“狼人杀法官”App，打开它。</li><li>打开这部手机的热点，或者连上大家都在用的 WiFi。</li><li>点“开房间”，朋友连上同一个热点或 WiFi，用相机扫二维码。</li></ol>
    <p class="hint">朋友不用装 App，苹果和安卓都可以。开热点几乎不花流量。</p>
    <h3>用电脑开房间</h3>
    <ol><li>双击启动文件，浏览器会自动打开。没打开的话，自己输入窗口里的地址。</li><li>手机和电脑连同一个 WiFi，扫二维码加入。</li></ol>
    <h3>扫码以后打不开</h3>
    <ul><li>看看手机是不是连着同一个热点或 WiFi。</li><li>安卓手机把“移动数据”先关掉再试。</li><li>在微信里打不开，就用相机扫，或者把地址复制到浏览器。</li><li>有的手机热点最多连 5 部设备，人多就改用同一个 WiFi，或者用电脑。</li></ul>
  </${Sheet}>`;
}

const NameBox = ({ value, set, onEnter }) => html`<label class="field"><span>你的名字</span><input value=${value} maxlength="8" autocomplete="off" enterkeyhint="done" placeholder="最多 8 个字" onInput=${e => set(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter') onEnter(); }} /></label>`;

export function NameSheet({ title, ok, was, onOk, onClose }) {
  const [name, setName] = useState(was || store.get('name', ''));
  const go = () => { const v = name.trim(); if (!v) { toast('先写个名字'); return; } store.set('name', v); onOk(v); };
  return html`<${Sheet} title=${title} onClose=${onClose}><${NameBox} value=${name} set=${setName} onEnter=${go} /><div class="acts"><button class="btn" onClick=${go}>${ok}</button></div></${Sheet}>`;
}

export function Join({ code: first, onIn, onBack }) {
  const [code, setCode] = useState(first || '');
  const [name, setName] = useState(store.get('name', ''));
  const [seats, setSeats] = useState(null);
  const [same, setSame] = useState(false); // 房间里已经有人叫这个名字
  const [busy, setBusy] = useState(false);
  const go = async (seat, me, watch) => {
    if (!/^\d{4}$/.test(code)) { toast('房间号是 4 位数字'); return; }
    const v = name.trim();
    if (!v) { toast('先写个名字'); return; }
    store.set('name', v);
    setBusy(true);
    try {
      const d = await post('/api/join', { r: code, name: v, seat, me, watch });
      if (d.busy) setSeats(d.seats); else if (d.same) setSame(true); else onIn(d);
    } catch (e) { toast(e.message); }
    setBusy(false);
  };
  return html`<main class="home join">
    <${Edge} />
    <div class="small-hero"><${Roundel}><${Cut} id="wolf-howl" /></${Roundel}></div>
    ${seats ? html`<div class="title"><h1>这局已经开始</h1><p>你是哪一位？法官同意以后就能接着玩。名单里没有你，就点最下面的“旁观”。</p></div>
      <div class="acts col">${[...seats].sort((a, b) => (b.name === name.trim()) - (a.name === name.trim()) || a.on - b.on).map(x => html`<button class=${cls('btn', x.name !== name.trim() && 'line')} disabled=${busy} onClick=${() => go(x.s)}>${x.s} 号 ${x.name}${x.on ? '' : '（掉线了）'}</button>`)}<button class="btn text" disabled=${busy} onClick=${() => go(0, false, true)}>名单里没有我，先旁观</button></div>`
    : same ? html`<div class="title"><h1>已经有一位${name.trim()}</h1><p>是你换了手机，或者换了浏览器吗？</p></div>
      <div class="acts col"><button class="btn" disabled=${busy} onClick=${() => go(0, true)}>是我，接着用原来的座位</button><button class="btn line" onClick=${() => { setSame(false); setName(''); }}>不是我，换个名字</button></div>`
    : html`<div class="title"><h1>加入房间</h1></div><div class="form">
      ${!first && html`<label class="field"><span>房间号</span><input value=${code} inputmode="numeric" maxlength="4" autocomplete="off" placeholder="4 位数字" onInput=${e => setCode(e.target.value.replace(/\D/g, ''))} /></label>`}
      <${NameBox} value=${name} set=${setName} onEnter=${() => go()} />
      <button class="btn" disabled=${busy} onClick=${() => go()}>加入</button></div>`}
    <nav><button onClick=${onBack}>回首页</button></nav>
    <${Edge} />
  </main>`;
}

// ---------- 朋友要扫的地址 ----------
export function useAddress(active) {
  const [d, set] = useState(null);
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    let live = true;
    const ask = () => net().then(x => { if (live) set(x); }).catch(() => {});
    ask();
    const t = setInterval(ask, 4000);
    return () => { live = false; clearInterval(t); };
  }, [active]);
  const local = /^(localhost|127\.|\[::1\])/.test(location.host);
  const urls = d && d.urls && d.urls.length ? d.urls : [];
  const list = local ? urls : [location.origin, ...urls.filter(u => u !== location.origin)];
  const k = list.length ? i % list.length : 0;
  return { url: list[k] || '', kind: local && d && d.names ? d.names[k] : '', more: list.length > 1, next: () => setI(i + 1), ready: !!d || !local };
}

// ---------- 等候室 ----------
export function Lobby({ s, run, start }) {
  const { room } = s;
  const { me, host } = room;
  const [sheet, setSheet] = useState('');
  const [out, setOut] = useState(null);
  const addr = useAddress(host);
  const link = addr.url ? `${addr.url}/?r=${room.code}` : '';
  const at = seat => room.members.find(m => m.seat === seat);
  const missing = Array.from({ length: room.n }, (_, i) => at(i + 1)).filter(m => !m).length;
  const idle = room.members.filter(m => !m.seat);
  const half = Math.ceil(room.n / 2);
  const tap = (seat, m) => {
    if (!m) run('sit', { seat });
    else if (m.id === me.id) setSheet('name');
    else if (host || me.seat) setOut(m);
    else toast('这个座位有人了');
  };
  const Chair = seat => {
    const m = at(seat);
    return html`<button key=${seat} class=${cls('seat', m ? 'can' : 'empty', m && m.id === me.id && 'me', m && !m.on && 'dead')} onClick=${() => tap(seat, m)} aria-label=${m ? `${seat} 号 ${m.name}` : `${seat} 号空位，点一下坐这里`}>
      <span class="no"><${SeatArt} /><b>${seat}</b></span><span class="nm">${m ? m.name : '坐这里'}</span>
      <span class="tags">${m && (!m.on ? html`<i class="mute">掉线</i>` : m.host ? html`<i>法官</i>` : null)}</span></button>`;
  };
  const seats = Array.from({ length: room.n }, (_, i) => i + 1);
  const free = seats.find(x => !at(x));
  return html`<main class="table lobby">
    <div class=${cls('ring', room.n > 6 && 'many')}>
      <div class="side">${seats.slice(0, half).map(Chair)}</div>
      <div class="mid">
        ${host ? (link ? html`<button class="scan" onClick=${() => setSheet('qr')} aria-label="放大二维码"><${QR} text=${link} /></button><p class="caption">用相机扫码入座</p>`
          : html`<div class="nonet"><${Cut} id="old-lantern" /><p class="caption">${addr.ready ? '还没有网络。请打开热点，或者连上 WiFi。' : '正在找网络'}</p></div>`)
          : html`<${Roundel}><b class="big code">${room.code}</b><span class="small">房间号</span></${Roundel}><p class="caption">${missing ? `还差 ${missing} 个人` : `等 ${room.hostName}开始`}</p>`}
      </div>
      <div class="side">${seats.slice(half).reverse().map(Chair)}</div>
    </div>
    <div class="panel">
      <p class="hint">按大家坐的顺序选座位，点别人可以和他换。${idle.length ? `没有座位：${idle.map(m => m.name).join('、')}` : ''}</p>
      ${host && html`<p class="addr"><b>${addr.url.replace('http://', '') || '没有地址'}</b><span>房间号 ${room.code}</span>
        ${addr.more && html`<button onClick=${addr.next}>换一个地址</button>`}<button onClick=${() => setSheet('help')}>连不上？</button></p>`}
      ${native && host && html`<div class="row"><button class="btn line small" onClick=${() => native.openHotspotSettings()}>打开热点</button><button class="btn line small" onClick=${() => native.openWifiSettings()}>选 WiFi</button></div>`}
      <${BoardCard} cfg=${room} onOpen=${host ? () => setSheet('setup') : null} />
      ${host ? html`<button class="btn wide" disabled=${!!missing} onClick=${start}>${missing ? `还差 ${missing} 个人` : '发牌，开始'}</button>
        <button class="btn text" onClick=${() => (me.seat || free ? run('sit', { seat: me.seat ? 0 : free }) : toast('座位满了。先把人数加一个，或者请一位离开'))}>${me.seat ? '我不坐座位，只当法官' : '我也要坐一个座位'}</button>`
        : html`<p class="idle">${me.seat ? `你坐 ${me.seat} 号。等 ${room.hostName}发牌。` : missing ? '你现在是旁观。点一个空位坐下。' : `没有空位了，你先旁观。想一起玩，请 ${room.hostName}把人数加一个。`}</p>`}
    </div>
    ${sheet === 'qr' && html`<${Sheet} title=${`房间 ${room.code}`} onClose=${() => setSheet('')}><div class="qr-big"><${QR} text=${link} /></div><p class="lead">${link}</p><p class="hint">先连上同一个热点或 WiFi，再用手机相机扫。</p></${Sheet}>`}
    ${sheet === 'help' && html`<${Help} onClose=${() => setSheet('')} />`}
    ${sheet === 'setup' && html`<${Setup} cfg=${room} change=${p => { run('setup', p); try { store.set('cfg', configure(room, p)); } catch (e) { /* 房间会说哪里不对 */ } }} onClose=${() => setSheet('')} />`}
    ${sheet === 'name' && html`<${NameSheet} title="改名字" ok="好" was=${me.name} onOk=${name => { run('name', { name }); setSheet(''); }} onClose=${() => setSheet('')} />`}
    ${out && html`<${Sheet} title=${`${out.seat} 号 ${out.name}`} onClose=${() => setOut(null)}><div class="acts col">
      ${!!me.seat && html`<button class="btn" onClick=${() => { setOut(null); run('sit', { seat: out.seat, swap: out.id }); }}>和他换座位</button>`}
      ${host && html`<button class="btn line" onClick=${() => { setOut(null); run('kick', { id: out.id }); }}>请他离开</button>`}</div>
      ${host && html`<p class="hint">离开以后，可以重新扫码进来。</p>`}</${Sheet}>`}
  </main>`;
}
