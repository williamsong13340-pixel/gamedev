// 进房间之前和等人的时候：首页、加入、等候室
import { html, cls, useState, useEffect, useMemo, store, native, toast, Sheet } from './lib.js';
import * as art from './art.js';
import { Art, Face, Name } from './table.js';
import { Cast, HowTo, Rules, Help } from './setup.js';
import { post, net } from './net.js';
import { configure } from '../core/config.js';
import { MIN, MAX } from '../core/cards.js';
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
  return html`<svg class="qr" viewBox=${`-3 -3 ${n + 6} ${n + 6}`} role="img" aria-label=${`二维码：${text}`} shape-rendering="crispEdges"><rect x="-3" y="-3" width=${n + 6} height=${n + 6} fill="#fff" /><path d=${d} fill="#1a1512" /></svg>`;
}

// ---------- 首页 ----------
export function Home({ mode, saved, onNew, onJoin, onSolo, onTry, onResume, onBook, onHelp }) {
  const server = mode === 'server';
  return html`<main class="home">
    <h1>谁是奸相</h1><p class="sub t">手机当主持，五到十个人就能玩</p>
    <${Art} svg=${art.hero()} kind="hero" />
    <div class="cloth">
      ${saved && html`<button class="btn wide" onClick=${onResume}>继续上一局</button>`}
      ${server && html`<button class=${cls('btn wide', saved && 'bare')} onClick=${onNew}>开房间，每人一部手机</button>`}
      ${server && !native ? html`<div class="two"><button class="btn bare" onClick=${onJoin}>加入房间</button><button class="btn bare" onClick=${onSolo}>只用一部手机玩</button></div>`
        : html`<button class=${cls('btn wide', (saved || server) && 'bare')} onClick=${onSolo}>${server ? '只用一部手机玩' : '开始，一部手机轮流用'}</button>`}
      <button class="btn bare" onClick=${onTry}>自己先试一局，和电脑玩</button>
      <nav><button class="link t" onClick=${onBook}>怎么玩</button><button class="link t" onClick=${onHelp}>${server ? '手机怎么连' : '想每人用自己的手机？'}</button></nav>
    </div>
  </main>`;
}

const NameBox = ({ value, set, onEnter }) => html`<label class="field"><span class="t">你的名字</span><input value=${value} maxlength="8" autocomplete="off" enterkeyhint="done" placeholder="最多 8 个字" onInput=${e => set(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter') onEnter(); }} /></label>`;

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
      if (d.busy) setSeats(d.seats); else if (d.same) { setSeats(null); setSame(true); } else onIn(d); // 名单开着的时候，那一局可能刚好结束了
    } catch (e) { toast(e.message); }
    setBusy(false);
  };
  return html`<main class="page join">
    <${Art} svg=${art.beast('bite')} kind="emblem" />
    ${seats ? html`<div class="title"><h1 class="kz">这局已经开始</h1><p class="t">你是哪一位？房主同意以后就能接着玩。名单里没有你，就点“先旁观”。</p></div>
      <div class="pick">${[...seats].sort((a, b) => (b.name === name.trim()) - (a.name === name.trim()) || a.on - b.on).map(x => html`<button class=${cls('btn name', x.name !== name.trim() && 'line')} disabled=${busy} onClick=${() => go(x.s)}>${x.s} 号 ${x.name}${x.on ? '' : html`<small>掉线了</small>`}</button>`)}</div><div class="acts col"><button class="link t" disabled=${busy} onClick=${() => go(0, false, true)}>名单里没有我，先旁观</button></div>`
    : same ? html`<div class="title"><h1 class="kz">有人叫这个名字</h1><p class="t">房间里已经有一位“${name.trim()}”。是你换了手机，或者换了浏览器吗？</p></div>
      <div class="acts col"><button class="btn" disabled=${busy} onClick=${() => go(0, true)}>是我，接着用原来的座位</button><button class="btn line" onClick=${() => { setSame(false); setName(''); }}>不是我，换个名字</button></div>`
    : html`<div class="title"><h1 class="kz">加入房间</h1>${first && html`<p class="t">房间号 ${first}</p>`}</div><div class="form">
      ${!first && html`<label class="field"><span class="t">房间号</span><input value=${code} inputmode="numeric" maxlength="4" autocomplete="off" placeholder="4 位数字" onInput=${e => setCode(e.target.value.replace(/\D/g, ''))} /></label>`}
      <${NameBox} value=${name} set=${setName} onEnter=${() => go()} />
      <button class="btn wide" disabled=${busy} onClick=${() => go()}>加入</button></div>`}
    <button class="link t" onClick=${onBack}>回首页</button>
  </main>`;
}

// ---------- 朋友要扫的地址 ----------
let chosen = ''; // 房主换过的地址：等候室和玩的时候的二维码用同一个
export function useAddress(active) {
  const [d, set] = useState(null);
  const [, redraw] = useState(0);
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
  const k = Math.max(0, list.indexOf(chosen));
  return { url: list[k] || '', more: list.length > 1, next: () => { chosen = list[(k + 1) % list.length]; redraw(x => x + 1); }, ready: !!d || !local };
}

// ---------- 等候室 ----------
// 座位跟着人数走：来一个人多一个座位，走一个人后面的往前挪
export function Lobby({ s, run, start }) {
  const { room } = s;
  const { me, host } = room;
  const [sheet, setSheet] = useState('');
  const [out, setOut] = useState(null);
  const addr = useAddress(host);
  const link = addr.url ? `${addr.url}/?r=${room.code}` : '';
  const at = seat => room.members.find(m => m.seat === seat);
  const count = room.members.filter(m => m.seat).length;
  const missing = Math.max(0, MIN - count);
  const idle = room.members.filter(m => !m.seat);
  const half = Math.ceil(room.n / 2);
  const tap = m => { if (!m) { if (!me.seat) run('sit', { seat: count + 1 }); } else if (m.id === me.id) setSheet('name'); else if (host || me.seat) setOut(m); else toast('这个座位有人了'); };
  const Chair = seat => {
    const m = at(seat);
    const tag = m && (!m.on ? '掉线了' : m.host ? '房主' : '');
    return html`<button key=${seat} class=${cls('seat', !m && 'empty', m && m.id === me.id && 'me', m && !m.on && 'past', (m || !me.seat) && 'can')} disabled=${!m && !!me.seat} onClick=${() => tap(m)} aria-label=${m ? `${seat} 号 ${m.name}${tag ? `，${tag}` : ''}` : `${seat} 号空位`}>
      ${m ? html`<${Face} s=${seat} look=${m.on ? '' : 'past'} small=${room.n > 8} />` : html`<span class="pic"><${Art} svg=${art.empty()} kind="person" /></span>`}
      ${tag && html`<em class="tag t">${tag}</em>`}<span class="who"><b class="kz">${seat}</b><${Name} text=${m ? m.name : me.seat ? '空位' : '坐这里'} /></span></button>`;
  };
  const seats = Array.from({ length: room.n }, (_, i) => i + 1);
  const size = Math.min(MAX, Math.max(MIN, count));
  return html`<main class=${cls('table lobby', room.n > 6 && 'many', room.n > 8 && 'crowd')}>
    <div class="ring">
      <div class="side left">${seats.slice(0, half).map(Chair)}</div>
      <div class="mid">
        ${host ? (link ? html`<button class="scan" onClick=${() => setSheet('qr')} aria-label="放大二维码"><${QR} text=${link} /></button><p class="t"><b>用相机扫码入座</b></p><p class="addr t">${addr.url.replace('http://', '')}<br />房间号 ${room.code}</p>
            <p class="t">${addr.more && html`<button class="link" onClick=${addr.next}>换一个地址</button>`}<button class="link" onClick=${() => setSheet('help')}>连不上？</button></p>`
          : html`<p class="t big">${addr.ready ? '还没有网络。请打开热点，或者连上 WiFi。' : '正在找网络'}</p>${addr.ready && html`<button class="link t" onClick=${() => setSheet('help')}>怎么连？</button>`}`)
          : html`<p class="code"><span class="t">房间号</span><b class="kz">${room.code}</b></p><p class="t big">${missing ? `还差 ${missing} 个人` : `等 ${room.hostName}开始`}</p>`}
      </div>
      <div class="side right">${seats.slice(half).reverse().map(Chair)}</div>
    </div>
    <div class="panel">
      ${native && host && !link && html`<div class="acts"><button class="btn bare" onClick=${() => native.openHotspotSettings()}>打开热点</button><button class="btn bare" onClick=${() => native.openWifiSettings()}>选 WiFi</button></div>`}
      <${Cast} n=${size} />
      <p class="hint t">按大家坐的顺序排好座位，点别人可以和他换。${idle.length ? `没有座位：${idle.map(m => m.name).join('、')}。` : ''}</p>
      ${host ? html`<div class="acts"><button class="btn wide" disabled=${!!missing} onClick=${start}>${missing ? `还差 ${missing} 个人` : `${count} 个人，开始`}</button></div>`
        : html`<p class="hint t">每一轮：掌印的人提名宰相，大家投票。通过了，他们两个颁布一道良策或者奸计。</p><p class="idle t">${me.seat ? `你坐 ${me.seat} 号。等 ${room.hostName}开始。` : count < MAX ? '你现在是旁观。点空位坐下。' : '座位满了，你先旁观。'}</p>`}
      <div class="foot"><button class="link t" onClick=${() => setSheet('how')}>怎么玩</button>${host && html`<button class="link t" onClick=${() => setSheet('rules')}>规则</button><button class="link t" onClick=${() => (me.seat || count < MAX ? run('sit', { seat: me.seat ? 0 : count + 1 }) : toast('座位满了'))}>${me.seat ? '我不玩' : '我也玩'}</button>`}</div>
    </div>
    ${sheet === 'qr' && html`<${Sheet} title=${`房间 ${room.code}`} onClose=${() => setSheet('')}><div class="qr-big"><${QR} text=${link} /></div><p class="lead">${link}</p><p class="hint">先连上同一个热点或 WiFi，再用手机相机扫。</p></${Sheet}>`}
    ${sheet === 'help' && html`<${Help} onClose=${() => setSheet('')} />`}
    ${sheet === 'how' && html`<${HowTo} n=${size} onClose=${() => setSheet('')} />`}
    ${sheet === 'rules' && html`<${Rules} rules=${room.rules} set=${rules => { run('setup', { rules }); store.set('rules', configure(room.rules, rules)); }} onClose=${() => setSheet('')} />`}
    ${sheet === 'name' && html`<${NameSheet} title="改名字" ok="好" was=${me.name} onOk=${name => { run('name', { name }); setSheet(''); }} onClose=${() => setSheet('')} />`}
    ${out && html`<${Sheet} title=${`${out.seat} 号`} onClose=${() => setOut(null)}><p class="lead"><b>${out.name}</b></p><div class="acts col">
      ${!!me.seat && html`<button class="btn" onClick=${() => { setOut(null); run('sit', { seat: out.seat, swap: out.id }); }}>和他换座位</button>`}
      ${host && html`<button class="btn line" onClick=${() => { setOut(null); run('kick', { id: out.id }); }}>请他离开</button>`}</div>
      ${host && html`<p class="hint">离开以后，可以重新扫码进来。</p>`}</${Sheet}>`}
  </main>`;
}
