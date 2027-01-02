// 画都在 draw.js 里（木版年画：刻线、套色，画过的会记住）。这里换成规则里的叫法，再把版框交给样式用
import * as draw from './draw.js';

export { figure, bust, unknown, ground, cardBack, memorial, emblem, voteSeal, stamp, seal, pointing, cracker, gong, sign, beast, hero, scene, side, weight, hands } from './draw.js';
// 座位上的人。look：held 掌印，named 提名的人，past 现在不能选，gone 被流放；small：格子小，只画脸
export const person = (s, look = '', small = false) => draw.person(s, { sky: { held: 'y', named: 'r' }[look] || 'g', plain: look === 'past', out: look === 'gone', face: small });
export const empty = draw.emptySeat;
const LOOK = { check: 'look', pass: 'point' }; // 规则里叫 check、pass，画里叫 look、point
export const power = k => draw.power(LOOK[k] || k);

// 印出来的边框和按钮：做成图片，样式里用 border-image 拉开
const uri = s => `url("data:image/svg+xml,${encodeURIComponent(s)}")`;
export function frames(root = document.documentElement) {
  for (const c of 'yrgpwk') root.style.setProperty(`--pl-${c}`, uri(draw.plate(c)));
  root.style.setProperty('--pl-none', uri(draw.plate('', { paper: '', line: 2.5 })));
  for (const c of 'yrg') root.style.setProperty(`--fr-${c}`, uri(draw.frame(c)));
}
