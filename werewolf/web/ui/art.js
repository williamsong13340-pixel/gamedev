// 蓝印花布的花纹：全部用程序画，由叶形刀口、圆点和断开的弧线组成
import { html } from '../vendor/preact.js';
import { cls } from './lib.js';
import { ICONS } from './icons.js';
import { DECO, DOTS } from './deco.js';
import { ROLES } from '../core/roles.js';

const TAU = Math.PI * 2;
const f = n => +n.toFixed(1);

// 一片叶子：从 (x,y) 朝 a 方向长 len，最宽 w。a = 0 朝上，顺时针
function leafAt(x, y, a, len, w) {
  const s = Math.sin(a);
  const c = -Math.cos(a);
  const p = (t, k) => `${f(x + s * len * t - c * k)} ${f(y + c * len * t + s * k)}`;
  return `M${p(0, 0)}C${p(0.25, w * 0.55)} ${p(0.72, w * 0.75)} ${p(1, 0)}C${p(0.72, -w * 0.75)} ${p(0.25, -w * 0.55)} ${p(0, 0)}Z`;
}
const polar = (a, r) => [Math.sin(a) * r, -Math.cos(a) * r];
export const petals = (n, r0, r1, w, { from = 0, to = n, phase = 0, x = 0, y = 0 } = {}) => {
  let d = '';
  for (let i = from; i < to; i++) { const a = (i / n) * TAU + phase; const [px, py] = polar(a, r0); d += leafAt(x + px, y + py, a, r1 - r0, w); }
  return d;
};
export const beads = (n, r, phase = 0, x = 0, y = 0) => {
  let d = '';
  for (let i = 0; i < n; i++) { const [px, py] = polar((i / n) * TAU + phase, r); d += `M${f(x + px)} ${f(y + py)}h0`; }
  return d;
};
export const arcs = (n, r, fill = 0.72, phase = 0) => {
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + phase;
    const h = (TAU / n) * fill * 0.5;
    d += `M${polar(a - h, r).map(f).join(' ')}A${r} ${r} 0 0 1 ${polar(a + h, r).map(f).join(' ')}`;
  }
  return d;
};
const once = make => { let v; return () => v || (v = make()); };

// 普通剪影，用在小地方
export const Icon = ({ id }) => html`<svg class="icon" viewBox="0 0 512 512" aria-hidden="true"><path d=${ICONS[id]} /></svg>`;
// 带镂空花纹的剪影，用在大地方
export const Cut = ({ id, class: c }) => {
  const d = DECO[id];
  return html`<svg class=${cls('cut', c)} viewBox="0 0 512 512" aria-hidden="true"><path d=${ICONS[id]} /><path class="k" d=${d[0]} />
    ${DOTS.map((w, i) => d[i + 1] && html`<path class="kd" stroke-width=${w} d=${d[i + 1]} />`)}</svg>`;
};
export const roleIcon = role => ROLES[role].icon;

// ---------- 中间的团花：一圈花瓣同时是倒计时 ----------
const N = 40;
const ringBeads = once(() => beads(60, 97));
const ringAll = once(() => petals(N, 80, 93, 4.4));
const ringArcs = once(() => arcs(20, 75));
const ringIn = once(() => beads(40, 70));
export function Roundel({ left = 1, tone, class: c, children }) {
  const lit = Math.max(0, Math.min(N, Math.ceil(left * N)));
  return html`<div class=${cls('roundel', c, tone && `t-${tone}`)}>
    <svg viewBox="-100 -100 200 200" aria-hidden="true">
      <path class="bd" stroke-width="2.6" d=${ringBeads()} />
      ${lit < N && html`<path class="off" d=${ringAll()} />`}
      <path d=${lit === N ? ringAll() : petals(N, 80, 93, 4.4, { from: N - lit })} />
      <path class="ln" stroke-width="1.6" d=${ringArcs()} />
      <path class="bd" stroke-width="1.8" d=${ringIn()} />
    </svg>
    <div class="in">${children}</div>
  </div>`;
}

// ---------- 首页的大团花 ----------
const hero = once(() => ({
  lotus: petals(24, 113, 146, 13), tips: beads(24, 139, TAU / 48), veins: petals(24, 119, 137, 3.6),
  arc: arcs(24, 108, 0.7), leaf: petals(48, 95, 104.5, 4), bead: beads(48, 91, TAU / 96),
}));
export const Hero = () => {
  const h = hero();
  return html`<div class="hero"><svg class="turn" viewBox="-150 -150 300 300" aria-hidden="true">
      <path d=${h.lotus} /><path class="k" d=${h.veins} /><path class="bd" stroke-width="5" d=${h.tips} /><path class="ln" stroke-width="2" d=${h.arc} />
    </svg><svg class="back" viewBox="-150 -150 300 300" aria-hidden="true"><path d=${h.leaf} /><path class="bd" stroke-width="2.8" d=${h.bead} /></svg>
    <${Cut} id="wolf-howl" /></div>`;
};

// ---------- 花边 ----------
const edge = once(() => {
  const x = 22;
  return {
    leaf: petals(8, 2.6, 8.2, 4.2, { x, y: 15 }) + leafAt(5, 21, 0.75, 13, 5) + leafAt(39, 21, -0.75, 13, 5),
    dot: `M${x} 15h0M0 9h0M44 9h0M0 21h0M44 21h0`,
    line: Array.from({ length: 8 }, (_, i) => `M${i * 5.5 + 2.75} 1.6h0M${i * 5.5 + 2.75} 28.4h0`).join(''),
  };
});
// 放在页面最外层一次，花边用 url(#edge) 引用
export const Defs = () => {
  const e = edge();
  return html`<svg class="defs" width="0" height="0" aria-hidden="true"><defs>
    <pattern id="edge" width="44" height="30" patternUnits="userSpaceOnUse"><path d=${e.leaf} fill="var(--ink)" /><path d=${e.dot} stroke="var(--ink)" stroke-width="3" stroke-linecap="round" /><path d=${e.line} stroke="var(--ink)" stroke-width="2" stroke-linecap="round" /></pattern>
  </defs></svg>`;
};
export const Edge = ({ class: c }) => html`<svg class=${cls('edge', c)} width="100%" height="30" aria-hidden="true"><rect width="100%" height="30" fill="url(#edge)" /></svg>`;

// ---------- 身份牌 ----------
const corner = once(() => petals(5, 5, 27, 9, { phase: -TAU / 40, x: 14, y: 14, from: 1, to: 4 }) + petals(6, 2.4, 6.6, 3.4, { x: 14, y: 14 }));
const W = 250;
const H = 350;
const frame = once(() => {
  let d = '';
  const step = 9.6;
  for (let x = 34; x <= W - 34; x += (W - 68) / Math.round((W - 68) / step)) d += `M${f(x)} 11h0M${f(x)} ${H - 11}h0`;
  for (let y = 34; y <= H - 34; y += (H - 68) / Math.round((H - 68) / step)) d += `M11 ${f(y)}h0M${W - 11} ${f(y)}h0`;
  return d;
});
const Corners = () => [`translate(4 4)`, `translate(${W - 4} 4) scale(-1 1)`, `translate(4 ${H - 4}) scale(1 -1)`, `translate(${W - 4} ${H - 4}) scale(-1 -1)`]
  .map(t => html`<path transform=${t} d=${corner()} />`);
const backArt = once(() => {
  const x = W / 2;
  const y = H / 2;
  let small = '';
  for (let r = 0; r < 9; r++) for (let c = 0; c < 6; c++) {
    const px = 35 + c * 36 + (r % 2 ? 18 : 0);
    const py = 35 + r * 35;
    if (px > W - 30 || Math.hypot(px - x, py - y) < 92 || (r % 8 === 0 && c % 5 === 0)) continue; // 四个角上有大花，不放小花
    small += petals(6, 2.6, 8, 4, { x: px, y: py });
  }
  return {
    leaf: small + petals(16, 46, 76, 11, { x, y }) + petals(12, 12, 33, 9, { x, y }),
    dot: beads(16, 72, TAU / 32, x, y) + beads(24, 40, 0, x, y), mid: `M${x} ${y}h0`,
  };
});
export const CardBack = () => {
  const b = backArt();
  return html`<svg class="card-art" viewBox=${`0 0 ${W} ${H}`} aria-hidden="true"><path class="bd" stroke-width="3" d=${frame()} /><${Corners} /><path d=${b.leaf} /><path class="bd" stroke-width="4" d=${b.dot} /><path class="bd" stroke-width="13" d=${b.mid} /></svg>`;
};
export const CardFace = ({ role, children }) => html`<svg class="card-art" viewBox=${`0 0 ${W} ${H}`} aria-hidden="true"><path class="bd" stroke-width="3" d=${frame()} /><${Corners} /></svg>
  <div class="card-in"><${Cut} id=${ROLES[role].icon} /><h3>${ROLES[role].name}</h3>${children}</div>`;

export const BlankFace = () => html`<svg class="card-art" viewBox=${`0 0 ${W} ${H}`} aria-hidden="true"><path class="bd" stroke-width="3" d=${frame()} /><${Corners} /></svg>
  <div class="card-in"><${Cut} id="card-pick" /><h3>空牌</h3><p class="tip">这一步和你无关，随便选一张就行。</p></div>`;

// 座位号外面开的花
const bloom = once(() => petals(14, 24.5, 32, 5.2));
const ring20 = once(() => beads(22, 27));
export const SeatArt = () => html`<svg viewBox="-34 -34 68 68" aria-hidden="true"><path class="bloom" d=${bloom()} /><path class="bd ring" stroke-width="2.4" d=${ring20()} /><circle class="disc" r="22" /></svg>`;
