// 画都在 draw.js 里（木版年画：刻线、套色）。这里记住画过的，免得每次刷新画面都重新算一遍；再把版框交给样式用
import * as draw from './draw.js';

const kept = new Map();
const keep = (name, f) => (...a) => { const k = `${name}|${a.map(x => (typeof x === 'object' ? JSON.stringify(x) : x)).join('|')}`; if (!kept.has(k)) kept.set(k, f(...a)); return kept.get(k); };

const LOOK = { check: 'look', pass: 'point' }; // 规则里叫 check、pass，画里叫 look、point
export const person = keep('person', draw.person); // 座位上的人：person(座位号, { plain, sky })
export const figure = keep('figure', draw.figure); // 身份牌上的人：zhong / chen / xiang
export const bust = keep('bust', draw.bust); // 只有头，给小图用
export const ground = keep('ground', draw.ground);
export const cardBack = keep('cardBack', draw.cardBack);
export const memorial = keep('memorial', draw.memorial); // good / bad / back
export const emblem = keep('emblem', draw.emblem); // true 良策，false 奸计
export const power = keep('power', k => draw.power(LOOK[k] || k));
export const voteSeal = keep('voteSeal', draw.voteSeal);
export const stamp = keep('stamp', draw.stamp);
export const seal = keep('seal', draw.seal);
export const hat = keep('hat', draw.hat);
export const pointing = keep('pointing', draw.pointing);
export const cracker = keep('cracker', draw.cracker);
export const gong = keep('gong', draw.gong);
export const sign = keep('sign', draw.sign);
export const beast = keep('beast', draw.beast);
export const hero = keep('hero', draw.hero);
export const scene = keep('scene', k => { try { return draw.scene(k); } catch (e) { return draw.scene({ goodwin: 'good', badwin: 'bad' }[k] || 'bad'); } });

// 印出来的边框和按钮：做成图片，样式里用 border-image 拉开
const uri = s => `url("data:image/svg+xml,${encodeURIComponent(s)}")`;
export function frames(root = document.documentElement) {
  for (const c of 'yrgpwk') root.style.setProperty(`--pl-${c}`, uri(draw.plate(c)));
  root.style.setProperty('--pl-none', uri(draw.plate('', { paper: '', line: 2.5 })));
  for (const c of 'yrg') root.style.setProperty(`--fr-${c}`, uri(draw.frame(c)));
}

// 下面几样还在画，先用别的顶着
export const gone = keep('gone', s => (draw.gone ? draw.gone(s) : draw.person(s, { plain: true })));
export const side = keep('side', c => (draw.side ? draw.side(c) : draw.emblem(c === 'good')));
export const empty = keep('empty', s => (draw.empty ? draw.empty(s) : ''));
