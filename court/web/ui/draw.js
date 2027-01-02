// 谁是奸相 · 木版年画
// Every function returns an SVG markup string. No dependencies, no ids, no filters. Results are cached by argument.
//
// people    person(n, {sky, plain, out, face})   n 1..10. sky: ground colour behind (y r g p w), so the robe differs from it.
//                                                plain: key lines only, cannot be chosen now. out: sent into exile. face: crop for small seats
//           emptySeat()  unknown()               a free chair; a face nobody knows yet
//           figure(role)  bust(role)  ground(role)   zhong | chen | xiang: whole figure, head only, pattern behind the figure
//           side(camp, n)                        good | bad: person n opens the robe and shows the heart
// things    cardBack()  memorial(kind)  emblem(good)  seal()  hat()  voteSeal(yes, text)  stamp(yes)  weight(text)  hands(ink)
//           power(k)  cracker(lit)  gong()  sign(k)  pointing()  beast(mood)
// pictures  hero()  scene(kind)                  good bad exile chaos: any box from 372 x 300 to 372 x 560. goodwin badwin: 360 x 200
// for CSS   plate(ink)  frame(ink)  COLOR        blocks for border-image
//
// How a picture is made, as in the workshop:
//   cut()   one knife line: a centre line with a width at every point, chopped into short straight facets
//   area()  one flat ink area, same point language
//   print() one pull of the blocks: bare paper, then yellow, red, green, the purple that is printed over two
//           other inks, then the black key block. Every colour block sits a little off register.
//
// Point language: "x,y,w x,y,w x,y! ..."  w is the line width there (left out = interpolated), ! makes a hard corner.

const INK = {
  w: 'var(--zhi,#fff0d2)', y: 'var(--huang,#f9b418)', r: 'var(--hong,#ee4c1f)',
  g: 'var(--lv,#22a37c)', p: 'var(--zi,#6d2b7d)', k: 'var(--mo,#1b1110)',
};
// how far each colour block is off, in drawing units
const OFF = { y: [-2.2, 1.6], r: [2.4, 1.5], g: [1.6, -2], p: [-1.6, -1.4], k: [0, 0], w: [0, 0] };

const n1 = v => Math.round(v * 10) / 10;
const num = v => String(v).replace(/^(-?)0\./, '$1.');
// a closed shape as SVG path data, in relative steps: half the size of absolute points
const loop = q => {
  let x = n1(q[0][0]), y = n1(q[0][1]), d = `M${num(x)} ${num(y)}l`;
  for (let i = 1; i < q.length; i++) {
    const u = n1(q[i][0]), v = n1(q[i][1]), a = num(n1(u - x)), b = num(n1(v - y)); x = u; y = v;
    if (a !== '0' || b !== '0') d += (a[0] === '-' ? '' : ' ') + a + (b[0] === '-' ? '' : ' ') + b;
  }
  return d + 'z';
};
// the same picture is asked for again and again: draw it once
const memo = f => { const seen = new Map(); return (...a) => { const k = JSON.stringify(a); if (!seen.has(k)) seen.set(k, f(...a)); return seen.get(k); }; };
const parse = s => typeof s !== 'string' ? s : s.trim().split(/\s+/).map(t => {
  const c = t.endsWith('!'); const [x, y, w] = (c ? t.slice(0, -1) : t).split(',').map(Number);
  return { x, y, w, c };
});

// Catmull-Rom through the points, sampled every `step` units. Corners stop the curve on both sides.
function spline(pts, closed, step) {
  const n = pts.length, out = [], m = closed ? n : n - 1;
  const at = i => closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < m; i++) {
    const b = at(i), c = at(i + 1), a = b.c ? b : at(i - 1), d = c.c ? c : at(i + 2);
    const k = Math.max(1, Math.round(Math.hypot(c.x - b.x, c.y - b.y) / step));
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      const f = q => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3);
      out.push({ x: f('x'), y: f('y'), w: b.w + (c.w - b.w) * (t2 * (3 - 2 * t)) });
    }
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}
const path = q => {
  let a = 0; for (let i = 0; i < q.length; i++) { const [x, y] = q[i], [u, v] = q[(i + 1) % q.length]; a += x * v - u * y; }
  if (a < 0) q = q.slice().reverse();               // one winding for everything, so shapes can share a path
  return loop(q);
};
const widths = pts => {                             // fill in the widths that were left out
  const known = pts.map((p, i) => p.w === undefined ? -1 : i).filter(i => i >= 0);
  if (!known.length) pts.forEach(p => { p.w = 4; });
  else pts.forEach((p, i) => {
    if (p.w !== undefined) return;
    const a = known.filter(k => k < i).pop(), b = known.find(k => k > i);
    p.w = a === undefined ? pts[b].w : b === undefined ? pts[a].w : pts[a].w + (pts[b].w - pts[a].w) * (i - a) / (b - a);
  });
  return pts;
};

export function cut(s, { grow = 0, step = 5, chop = .4 } = {}) {
  const q = spline(widths(parse(s).map(p => ({ ...p }))), false, step), L = [], R = [], n = q.length;
  q.forEach((p, i) => {
    const a = q[Math.max(0, i - 1)], b = q[Math.min(n - 1, i + 1)];
    let tx = b.x - a.x, ty = b.y - a.y; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    const h = Math.max(.15, (p.w + grow) / 2), e = i === 0 ? -1 : i === n - 1 ? 1 : 0, c = e * h * chop, g = e * grow / 2;
    L.push([p.x - ty * h + tx * (c + g), p.y + tx * h + ty * (c + g)]);
    R.push([p.x + ty * h - tx * (c - g), p.y - tx * h - ty * (c - g)]);
  });
  return path(L.concat(R.reverse()));
}
export const area = (s, step = 5) => path(spline(parse(s), true, step).map(p => [p.x, p.y]));

// mirror across x = 0, and shorthands for things that exist twice
const flip = s => parse(s).map(p => ({ ...p, x: -p.x }));
const cut2 = (s, o) => cut(s, o) + cut(flip(s), o);
const area2 = (s, st) => area(s, st) + area(flip(s), st);
// right half of a symmetric outline, from the top centre round to the bottom centre
const sym = (s, st) => { const r = parse(s), l = r.slice(1, -1).reverse().map(p => ({ ...p, x: -p.x })); return area(r.concat(l), st); };
const symcut = (s, o) => { const r = parse(s); return cut(r.slice(1).reverse().map(p => ({ ...p, x: -p.x })).concat(r), o); };
const disc = (x, y, r, k = 11, a0 = .2) => path(Array.from({ length: k }, (_, i) => { const a = a0 + i / k * Math.PI * 2; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; }));
const ring = (x, y, r, w, k = 14) => disc(x, y, r + w / 2, k) + loop(Array.from({ length: k }, (_, i) => { const t = .2 - i / k * Math.PI * 2; return [x + Math.cos(t) * (r - w / 2), y + Math.sin(t) * (r - w / 2)]; }));

const put = (s, x = 0, y = 0, k = 1, m = 1, rot = 0) => { const c = Math.cos(rot) * k, t = Math.sin(rot) * k; return parse(s).map(p => ({ ...p, x: x + (p.x * c - p.y * t) * m, y: y + p.x * t + p.y * c, w: p.w === undefined ? undefined : p.w * Math.min(1.4, .45 + .55 * k) })); };

// strands of hair from a root line to a tip line
function hair(root, tip, n, { w = 1.25, bend = 0, sag = .5, tipw = .5 } = {}) {
  const A = spline(parse(root), false, 2), B = spline(parse(tip), false, 2), pick = (q, t) => q[Math.round(t * (q.length - 1))];
  let d = '';
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? .5 : i / (n - 1), a = pick(A, t), b = pick(B, t), a2 = pick(A, Math.min(1, t + 1 / n)), a3 = pick(A, Math.max(0, t - 1 / n));
    const gap = Math.hypot(a2.x - a3.x, a2.y - a3.y) / 2 * w + 1;
    const mx = a.x + (b.x - a.x) * sag + bend * (t - .5) * 2, my = a.y + (b.y - a.y) * .5;
    d += cut([{ x: a.x, y: a.y, w: gap }, { x: mx, y: my, w: gap * .86 }, { x: b.x, y: b.y, w: tipw }], { step: 9 });
  }
  return d;
}

// one pull: { base, y, r, g, p, w, k, over } -> markup. `over` is carved out of the black afterwards: [[ink, path]].
// The bare paper below everything is shifted up and left, the inks down and right: that leaves a sliver of paper
// on one side of every shape and lets the ink run past its line on the other.
const move = (o, d) => o[0] || o[1] ? ` transform="translate(${n1(o[0] * d)} ${n1(o[1] * d)})"` : '';
export function print({ base = '', y = '', r = '', g = '', p = '', w = '', k = '', over = [] }, d = 1) {
  const one = (ink, path, o = OFF[ink]) => path ? `<path fill="${INK[ink]}"${move(o, d)} d="${path}"/>` : '';
  const all = base || y + r + g + p + w;
  return (all ? `<path fill="${INK.w}" stroke="${INK.w}" stroke-width="2.5" stroke-linejoin="round"${move([-2.4, -1.8], d)} d="${all}"/>` : '')
    + one('y', y) + one('r', r) + one('g', g)
    + (p ? one('r', p, [3.4, 2.2]) + one('g', p, [-3.4, -2.2]) + one('p', p, [0, 0]) : '')
    + one('w', w) + one('k', k) + over.map(([ink, path]) => one(ink, path, [0, 0])).join('');
}
export const svg = (vb, body, cls = '', label = '') =>
  `<svg viewBox="${vb}" class="${cls}"${label ? ` role="img" aria-label="${label}"` : ' aria-hidden="true"'} xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
const g = (t, body) => `<g transform="${t}">${body}</g>`;

/* ---------- the head: one family, many faces ---------- */
// drawn around x = 0; hat band at y -36..2, chin near y 110, hat top near y -112
// A feature is { ink: path } or a function that returns it; symmetrical ones use the *2 helpers.

const FACE = {   // [ right half of the outline, right half of the line ]
  square: ['0,-12! 74,0! 78,30 76,62 62,92 30,108 0,111', '74,-2,4 78,30,7 76,62,8 62,92,8 30,108,7 0,111,5'],
  long: ['0,-12! 66,0! 71,28 64,60 42,92 16,118 0,122', '66,-2,4 71,28,6 64,60,7 42,92,8 16,118,7 0,122,5'],
  pear: ['0,-12! 64,0! 74,32 92,66 82,98 40,114 0,116', '64,-2,4 74,32,6 92,66,8 82,98,9 40,114,8 0,116,6'],
  round: ['0,-12! 70,0! 77,32 72,68 50,96 22,107 0,109', '70,-2,4 77,32,6 72,68,8 50,96,8 22,107,7 0,109,5'],
};
const iris = (x, y, r, dx = 0, dy = 0) => disc(x + dx, y + dy, r) + disc(-x + dx, y + dy, r);
const glint = (x, y, s, dx = 0, dy = 0) => [['w', disc(x + dx - s, y + dy - s, s * .85, 5) + disc(-x + dx - s, y + dy - s, s * .85, 5)]];
const EYE = {
  stare: () => ({
    w: area2('10,48 22,33 37,29 53,34 63,46 53,58 37,62 21,59'),
    k: iris(36, 46, 11.5) + cut2('7,51,3 20,34,7 37,27,9 55,33,8 65,46,5 72,50,1') + cut2('12,55,2 23,62,3.5 38,65,4.5 53,61,3.5 62,52,2') + cut2('24,72,1.5 40,76,3.5 57,68,1.5'),
    over: glint(36, 46, 4),
  }),
  sly: (dx = 10) => ({
    w: area2('10,50 20,43 37,41 54,43 65,50 54,60 37,63 20,60'),
    k: iris(36, 50, 9.5, dx, 1) + cut2('5,50,3 16,41,8 37,37,11 57,41,9 70,52,2') + cut2('12,56,2 24,64,4 40,66,5 56,62,4 65,54,2')
      + cut2('12,33,1.5 34,25,3.5 60,31,1.5') + cut2('22,73,1.5 40,78,4 58,71,1.5') + cut2('30,84,1 42,87,2.5 54,82,1'),
    over: glint(36, 50, 3.2, dx, 1),
  }),
  plain: (dx = 0, dy = 0) => ({
    w: area2('12,48 23,37 38,34 53,38 62,48 52,58 37,61 23,58'),
    k: iris(37, 47, 10.5, dx, dy) + cut2('8,51,3 21,37,7 38,31,9 55,36,7 66,48,3') + cut2('15,56,1.5 26,62,3.5 40,63,4 54,59,2'),
    over: glint(37, 47, 3.6, dx, dy),
  }),
  happy: () => ({ k: cut2('10,56,3 21,42,8 37,36,10 53,42,8 65,56,3') + cut2('60,62,1.5 72,60,3 80,64,1') }),
  lady: (dx = 0) => ({
    w: area2('12,50 24,39 40,37 56,44 64,50! 52,58 36,60 22,57'),
    k: iris(38, 48, 10, dx) + cut2('8,53,3 22,38,8 40,33,10 58,40,8 78,40,1') + cut2('18,58,1.5 34,62,3 52,59,1.5') + cut2('66,49,2 74,52,3 80,50,.5'),
    over: glint(38, 48, 3.4, dx),
  }),
  slit: (dx = 0) => ({
    p: area2('6,54 20,36 44,24 74,22! 78,34 62,54 36,64 16,62'),
    w: area2('12,55! 26,45 46,38 68,34! 62,48 44,57 26,60'),
    k: iris(40, 47, 7.5, dx) + cut2('4,58,2 14,52,8 30,41,11 50,33,10 72,28,6 84,20,1') + cut2('14,60,2 30,63,5 48,59,5 64,48,3 72,38,1.5') + cut2('24,73,1.5 42,74,4 60,66,3 72,56,1'),
    over: glint(40, 47, 2.6, dx),
  }),
};
const BROW = {
  bar: () => ({ k: area2('11,10! 34,3 58,1! 76,-6! 69,5! 82,7! 69,13! 74,20! 56,18 34,18 12,24!') }),
  shifty: () => ({ k: area('10,22! 24,10 44,3 64,7 82,-2! 72,12 62,16! 44,12 26,18 12,29!') + area('-9,33! -24,27 -42,25 -60,18 -80,20! -66,26 -58,31! -42,35 -24,37 -10,40!') }),
  thin: () => ({ k: cut2('13,23,3 30,10,6 50,8,6 70,18,1') }),
  worry: () => ({ k: cut2('10,8,6 26,10,11 46,18,9 66,30,2') }),
  old: () => ({ w: area2('10,22! 20,6 44,0 68,8 84,26 88,46! 76,40 72,30! 56,22 36,24 20,32!'), k: cut2('10,22,4 20,6,5 44,0,6 68,8,6 84,26,5 89,48,3') + cut2('10,23,4 20,31,5 36,24,4 56,22,4 72,30,4 76,41,4 89,47,2') + cut2('28,14,1.5 48,10,3 64,16,1.5') }),
  hook: () => ({ k: area2('8,32! 22,14 42,6 60,8 72,2 76,-10 68,-20! 84,-14 88,2 78,16 62,20! 70,26! 52,20 36,22 20,32 10,42!') }),
};
const NOSE = {
  small: () => ({ k: cut('-11,68,2 -5,76,5 2,78,6 9,74,4 11,67,1.5') }),
  long: () => ({ k: cut('-6,36,1.5 -9,54,4 -14,66,5 -8,77,6 2,78,6 10,72,3') }),
  garlic: () => ({ k: cut2('11,58,2 19,63,5 20,73,6 10,79,3') + cut('-12,78,2 0,85,6 12,78,2') + cut2('7,34,1.5 6,48,3') }),
  patch: () => ({ w: area('0,28 17,30 23,50 22,70 0,76 -22,70 -23,50 -17,30'), k: cut2('10,62,2 16,66,4 15,74,5 7,79,2') + cut('-9,78,1.5 2,86,7 11,78,1.5') + cut('-5,36,1.5 -7,50,3 -4,60,1.5') }),
  hook: () => ({ k: cut2('10,58,2 22,61,6 27,70,7 19,78,4 10,77,1.5') + cut2('0,91,5 6,84,5 13,77,1.5') + cut2('8,36,2 9,50,3.5') }),
};
const MOUTH = {
  none: () => ({}),
  lips: () => ({ r: area('-15,92! -7,86 0,89! 7,86 15,92! 8,100 0,102 -8,100'), k: cut('-18,92,1 -8,94,4 0,92,3 8,94,4 18,92,1') }),
  smile: () => ({ r: area('-20,88! 0,94 20,88! 12,101 0,104 -12,101'), k: cut('-30,82,2 -18,89,6 0,94,6 18,89,6 30,82,2') + cut('-12,101,1.5 0,105,4 12,101,1.5') }),
  oh: () => ({ k: disc(0, 95, 11, 9), over: [['r', area('-6,99 0,96 6,99 0,104')]] }),
  wail: () => ({ k: area('-21,92! -13,81 0,78 13,81 21,92! 23,108 11,121 0,123 -11,121 -23,108'), over: [['w', area('-12,86! 12,86! 9,94! -9,94!')], ['r', area('-13,113 0,104 13,113 6,119 -6,119')]] }),
  flat: () => ({ k: cut('-20,94,2 -6,92,6 8,93,6 22,90,1.5') + cut('-7,102,1 2,104,3.5 10,101,1') }),
  sulk: () => ({ k: cut('-22,100,2 -12,92,5 0,90,7 12,92,5 22,100,2') + cut('-7,102,1 0,104,3.5 7,102,1') }),
  teeth: () => ({ w: area('-9,100! 9,100! 9,113! 1,114! 0,101 -1,114! -9,113!'), k: cut('-30,98,1.5 -14,101,5 2,100,6 22,97,5 40,86,1.5') + cut('0,100,3 0,115,3') + cut('-9.5,101,3 -9,113,3 0,115,4 9,113,3 9.5,101,3') }),
  grin: () => ({ w: area('-62,76! -36,92 0,96 36,92 62,76! 52,98 26,111 0,114 -26,111 -52,98'), k: symcut('0,97,6 34,93,6 60,77,7 70,62,2') + symcut('0,115,7 26,113,7 52,100,6 64,76,3') + cut('0,95,3.5 0,114,3.5') + cut2('15,95,3.5 14,113,3') + cut2('30,92,3.5 28,110,3') + cut2('45,86,3.5 42,104,2.5') }),
};
const HAT = {
  // a plain dome
  round: {
    back: sym('0,-104! 28,-101 52,-86 62,-46! 0,-50!'), front: sym('0,-80! 36,-76 62,-58 74,-26! 0,-38!'),
    over: [['w', cut2('18,-96,1 25,-88,4 27,-80,1') + cut2('38,-90,1 46,-79,4 50,-68,1') + cut2('22,-70,1 28,-58,4 30,-44,1') + cut2('46,-64,1 54,-50,4 58,-38,1')]],
  },
  // hair, two buns
  buns: {
    back: disc(-44, -66, 30, 14) + disc(44, -66, 30, 14) + sym('0,-64! 40,-58 74,-20! 0,-20!'), front: sym('0,-54! 30,-52 62,-36 80,4! 78,34! 68,14! 40,-4 0,-16!'),
    over: [['w', cut2('30,-82,1 44,-88,4 60,-78,1') + cut2('28,-66,1 44,-72,4 62,-62,1') + cut2('10,-46,1 34,-40,4 58,-22,1') + cut2('8,-34,1 32,-28,4 60,-8,1')]],
  },
  // hair, one tall knot
  knot: {
    back: sym('0,-122! 26,-118 40,-98 30,-74 24,-56! 0,-50!'), front: sym('0,-62! 34,-58 66,-38 82,4! 80,40! 69,16! 44,-6 0,-20!'),
    over: [['w', cut('-20,-108,1 -4,-112,4 18,-104,1') + cut('-26,-92,1 -4,-97,4 24,-88,1') + cut2('6,-54,1 34,-46,4 62,-20,1') + cut2('6,-40,1 32,-33,4 66,-2,1')]],
  },
  // flat and square: nothing to hide
  square: {
    back: sym('0,-114! 46,-113! 58,-101! 64,-50! 0,-56!'), front: sym('0,-88 34,-86 60,-70 74,-26! 0,-38!'),
    over: [['w', cut2('20,-108,1 22,-98,3.5 20,-92,1') + cut2('36,-107,1 40,-94,4 41,-85,1') + cut2('50,-98,1 53,-84,3.5 55,-76,1') + cut2('24,-78,1 27,-62,4 26,-46,1') + cut2('40,-74,1 46,-60,4 48,-42,1') + cut2('54,-64,1 60,-50,3.5 63,-36,1')]],
  },
  // soft, and it leans
  slouch: {
    back: area('-50,-46! -56,-78 -36,-104 -4,-112 34,-104 58,-78 60,-46!'), front: area('-74,-26! -66,-58 -34,-78 6,-84 46,-76 68,-56 74,-26! 0,-38!'),
    over: [['y', cut('-38,-60,1 -12,-71,4 16,-74,4 44,-68,1') + cut('-30,-90,1 -6,-100,4 24,-98,1')], ['w', cut2('50,-56,1 58,-46,3.5 62,-34,1')]],
  },
  // three points, like a small crown
  peak: {
    back: sym('0,-126! 10,-108 22,-100 40,-114! 48,-96 62,-84 62,-46! 0,-50!'), front: sym('0,-90! 12,-78 30,-72 50,-78! 64,-58 74,-26! 0,-38!'),
    over: [['y', cut2('12,-98,1 26,-90,4 42,-100,1') + cut2('14,-66,1 32,-60,4.5 50,-66,1') + cut2('20,-50,1 38,-46,3.5 60,-50,1')]],
  },
};
Object.assign(HAT, {
  // no hat: hair pulled up into a knot
  topknot: {
    back: sym('0,-116! 15,-113 24,-98 17,-78! 0,-74!'), front: sym('0,-66! 34,-62 65,-40 81,4! 80,42! 69,14! 44,-10 0,-24!'),
    over: [['w', cut('-12,-104,1 -1,-107,3.5 11,-101,1') + cut2('8,-60,1 14,-46,4 15,-30,1') + cut2('26,-56,1 38,-42,4.5 42,-18,1') + cut2('46,-46,1 60,-26,4.5 68,2,1')], ['r', area('-21,-88! 21,-88! 19,-76! -19,-76!')]],
  },
  // somebody took the hat away
  messy: {
    back: disc(2, -84, 17, 9) + cut('-6,-92,8 -20,-112,5 -40,-112,.5') + cut('3,-96,8 10,-120,5 -2,-134,.5') + cut('10,-92,8 30,-108,5 48,-102,.5') + cut('14,-84,6 34,-84,4 46,-76,.5'), front: sym('0,-66! 34,-62 65,-40 81,4! 80,42! 69,14! 44,-10 0,-24!') + cut('-46,-20,7 -58,8,5 -52,34,.5') + cut('14,-26,7 20,-6,5 14,14,.5') + cut('72,20,6 84,52,5 78,80,.5') + cut('-74,20,6 -90,46,5 -88,72,.5'),
    over: [['w', cut2('8,-60,1 14,-46,4 15,-30,1') + cut2('26,-56,1 38,-42,4.5 42,-18,1') + cut2('46,-46,1 60,-26,4.5 68,2,1')]],
  },
  // hair, two big loops
  loops: {
    back: ring(-37, -88, 25, 15, 16) + ring(37, -88, 25, 15, 16) + sym('0,-72! 36,-64 74,-20! 0,-20!'), front: sym('0,-58! 32,-54 64,-38 81,4! 79,40! 68,14! 40,-8 0,-18!'),
    over: [['w', cut2('8,-50,1 32,-44,4 58,-22,1') + cut2('8,-36,1 32,-31,4 62,-6,1') + cut2('17,-98,1 30,-111,3.5 46,-110,1') + cut2('56,-98,1 60,-84,3.5 52,-70,1')]],
  },
  // the tall square cap of a scholar
  cap: {
    back: sym('0,-112! 58,-121! 68,-113! 66,-50! 0,-56!') + area2('58,-44! 84,-28 98,12 96,70! 80,74! 80,22 64,-4!'), front: sym('0,-102! 50,-107! 74,-22! 0,-36!'),
    over: [['y', cut2('63,-109,3 69,-66,4 72,-34,2') + cut2('88,2,1 91,34,4 88,66,2')], ['w', cut('0,-98,3 0,-60,4') + cut2('14,-97,1 22,-74,4 24,-42,1') + cut2('32,-99,1 44,-74,4 50,-36,1') + area('-11,-58! 11,-58! 11,-34! -11,-34!')], ['g', area('-7,-54! 7,-54! 7,-38! -7,-38!')]],
  },
  // a helmet: spike, flaps with scales
  helm: {
    back: sym('0,-112! 6,-104 9,-94! 0,-90!') + sym('0,-98! 30,-92 58,-66 70,-30! 0,-40!'), front: sym('0,-88! 32,-82 60,-58 78,-20! 0,-34!') + area2('66,-26! 90,-10 106,26 108,82! 92,92! 78,84! 78,40 70,10!'),
    over: [['y', cut('0,-86,4 0,-40,5') + cut2('18,-80,2 30,-58,5 34,-36,3') + cut2('84,4,1 94,12,4 102,10,1') + cut2('84,26,1 94,34,4 104,31,1') + cut2('84,48,1 94,56,4 105,53,1') + cut2('84,70,1 94,78,4 105,75,1') + area2('46,-64! 54,-57! 50,-47! 41,-54!')]],
  },
  // white hair and a bun: drawn, not filled
  silver: {
    draw: [() => print({ w: disc(0, -90, 29, 14), k: ring(0, -90, 29, 6.5, 15) + cut('-18,-98,1 -4,-106,4 14,-102,1') + cut('-20,-86,1 0,-92,4 20,-86,1') + cut('-16,-74,1 0,-78,4 16,-74,1') }) + print({ y: area('-54,-112! -48,-118! 58,-66! 54,-58!'), k: cut('-56,-114,5 58,-60,6') }, .6) + print({ r: disc(-54, -116, 9, 9), k: ring(-54, -116, 9, 5, 10) }, .6),
      () => print({ w: sym('0,-62! 34,-58 66,-38 82,4! 80,42! 69,16! 44,-8 0,-22!'), k: symcut('0,-63,6 34,-59,7 67,-38,8 84,4,8 81,44,3') + symcut('0,-21,5 44,-7,6 69,17,6 80,43,3') + cut2('6,-56,1 12,-42,4 11,-28,1') + cut2('22,-54,1 33,-38,4.5 35,-16,1') + cut2('42,-48,1 55,-28,4.5 60,-2,1') + cut2('60,-36,1 71,-14,4 75,18,1') })],
  },
});
const reach = (s, k) => parse(s).map(p => ({ ...p, x: p.x > 50 ? 50 + (p.x - 50) * k : p.x }));
const flower = (x, y, r, ink = 'r', n = 5) => {
  let petals = '', lines = '';
  for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + i / n * Math.PI * 2, px = x + Math.cos(a) * r * .62, py = y + Math.sin(a) * r * .62; petals += disc(px, py, r * .46, 9); lines += ring(px, py, r * .46, r * .17, 9); }
  return print({ [ink]: petals, k: lines }, .7) + print({ y: disc(x, y, r * .3, 7), k: ring(x, y, r * .3, r * .16, 8) }, .4);
};
const WING = {   // k < 1 pulls the wings in, for small sizes
  none: () => '',
  oval: (k = 1) => {
    const d = area2(reach('52,-62! 84,-74 118,-76 138,-66 136,-52 112,-46 80,-48 52,-50!', k));
    return print({ base: d, k: d, over: [['y', cut2(reach('66,-58,1.5 94,-62,5 124,-62,1.5', k))]] });
  },
  droop: (k = 1) => {
    const d = area2(reach('52,-60! 86,-62 112,-44 122,-10 118,22! 104,20! 98,-8 84,-34 52,-42!', k));
    return print({ base: d, k: d, over: [['y', cut2(reach('66,-52,1.5 92,-46,4 108,-18,5 111,12,1.5', k))]] });
  },
  bar: (k = 1) => {
    const d = area2(reach('54,-70! 110,-71 168,-80! 176,-77! 174,-58! 166,-57! 110,-51 54,-50!', k));
    return print({ base: d, k: d, over: [['y', cut2(reach('64,-60,1.5 112,-61,5 164,-69,2', k))]] });
  },
  coin: (k = 1) => {
    const c = (x, y) => print({ y: disc(x, y, 29, 18), k: ring(x, y, 27, 8, 18) + ring(x, y, 15.5, 2.5, 14) + area(`${x - 9},${y - 9}! ${x + 9},${y - 8}! ${x + 8},${y + 9}! ${x - 8},${y + 8}!`) });
    return print({ k: cut(reach('46,-58,8 74,-68,7 84,-54,6 94,-62,6 106,-58,6', k).map(p => ({ ...p, x: -p.x }))) + cut(reach('46,-58,8 74,-52,7 84,-66,6 94,-60,6 104,-76,6', k)) }) + c(-50 - 74 * k, -58) + c(50 + 72 * k, -82);
  },
  // two curved blades: the knife behind the smile
  blade: (k = 1) => {
    const d = area2(reach('44,-46! 60,-62 92,-74 126,-92 152,-120 166,-146! 174,-118 168,-88 148,-60 118,-40 84,-28 56,-24!', k));
    return print({ base: d, k: d, over: [['y', cut2(reach('70,-44,1.5 100,-54,6 134,-76,8 158,-112,1', k))], ['w', cut2(reach('78,-34,1 110,-45,3.5 142,-66,1', k))]] }) + print({ y: disc(64, -38, 12, 10) + disc(-64, -38, 12, 10), k: ring(64, -38, 12, 6, 10) + ring(-64, -38, 12, 6, 10) });
  },
};
const BEARD = {
  none: () => '',
  // white, for the old ones: bare paper with a few cuts
  white: () => print({ w: area('-74,46! -68,78 -50,98 -28,92! 0,100 28,92! 50,98 68,78 74,46! 80,90 74,140 50,178 26,166! 0,200! -26,166! -50,178 -74,140 -80,90'), k: cut2('75,44,3 80,90,7 74,140,7 50,179,5 26,165,4 0,202,4') + cut2('70,70,2 50,99,5 28,91,4 2,101,3') + cut2('12,112,1 14,140,5 6,176,1') + cut2('34,106,1 40,136,5 34,160,1') + cut2('58,100,1 62,128,5 54,160,1') }),
  tuft: () => print({ k: hair('-20,106 0,110 20,106', '-14,150 0,160 14,150', 5, { w: 1.3 }) }),
  curls: () => { let d = '', p = ''; for (const [x, y, r] of [[-76, 54, 15], [-74, 80, 16], [-56, 102, 17], [-30, 116, 17], [0, 120, 18]]) for (const m of x ? [1, -1] : [1]) { p += disc(x * m, y, r + 3, 11); d += spiral(x * m, y, r, { w: 6, dir: -m, a: 1.5, turns: 1.4 }); } return print({ base: p, k: p, over: [['w', d]] }); },
  broom: () => print({ k: hair('-76,40 -70,80 -44,100 0,106 44,100 70,80 76,40', '-88,120 -82,176 -40,190 0,192 40,190 82,176 88,120', 19, { w: 1.2, bend: 8 }) }),
  wisp: () => print({ k: cut('-3,118,6 -6,136,8 2,154,6 -3,178,1') + cut('5,118,5 8,138,6 16,156,1') + cut('-9,116,4 -16,134,5 -14,150,1') }),
  three: () => print({ k: hair('-15,112 0,116 15,112', '-22,196 -4,212 10,204', 6, { w: 1.5, sag: .2, bend: 10 }) + hair('-88,70 -74,104', '-96,168 -78,186', 4, { w: 1.5, sag: -.3 }) + hair('74,104 88,70', '78,186 96,168', 4, { w: 1.5, sag: -.3 }) }),
};
const halo = (ink, w, d) => `<path fill="${INK[ink]}" stroke="${INK[ink]}" stroke-width="${w}" stroke-linejoin="round" d="${d}"/>`;
const STACHE = {
  none: () => '',
  brush: () => print({ k: area2('0,82! 14,80 34,86 46,98! 34,98 30,104! 16,98 0,97!') }),
  handle: () => print({ k: cut2('1,86,6 18,82,11 38,88,9 54,84,6 60,72,1') }),
  drop: () => print({ k: cut2('2,85,5 20,83,10 38,92,9 48,112,6 50,134,1') }),
  white: () => print({ w: area2('0,84! 20,80 44,90 60,112! 40,106 20,100 0,98!'), k: cut2('0,83,5 20,79,6 44,89,6 61,113,3') + cut2('60,112,3 40,106,5 20,100,5 0,98,4') }),
  walrus: ink => { const d = area2('0,86! 20,80 44,88 66,104 82,132! 66,124 60,136! 46,120 38,130! 24,112 0,104!'); return halo(ink, 7, d) + print({ k: d }); },
  whisker: () => print({ k: cut('3,89,4 24,86,8 46,94,7 64,112,5 86,118,4 104,108,1') + cut('-3,89,4 -22,87,8 -42,97,7 -58,116,5 -78,126,4 -98,120,1') + cut('20,91,2 38,104,4 46,124,1') + cut('-18,92,2 -34,107,4 -40,128,1') }),
  curl: () => print({ k: cut2('1,90,5 18,82,9 36,86,5 48,80,1') }),
};
const CHEEK = x => print({ r: disc(-x, 76, 13, 12) + disc(x, 76, 13, 12) }, .5);
const MARK = {
  none: () => ({}),
  lines: () => ({ k: cut2('26,80,1 42,85,4 60,76,1') + cut2('22,91,1 36,99,3.5 52,95,1') + cut('-16,10,1 0,13,3 16,10,1') }),
  frown: () => ({ k: cut2('3,12,1 5,24,3 4,32,1') + cut('-22,-1,1 0,4,2.5 22,-1,1') }),
  flame: () => ({ p: area('0,0! 7,16 4,28 0,38! -4,28 -7,16'), k: '' }),
};

const band = () => print({ y: sym('0,-38! 74,-28! 80,4! 0,-9!'), k: symcut('0,-38,5 40,-35,6 76,-27,7') + symcut('0,-9,6 44,-5,7 82,5,8') + cut2('77,-30,6 82,6,6') + cut2('26,-34,3 27,-10,4') + cut2('50,-31,3 53,-6,4') + area2('36,-28! 44,-20! 38,-12! 31,-20!') + area2('62,-24! 69,-15! 65,-6! 58,-16!') })
  + print({ r: area('0,-52! 15,-27! 0,-3! -15,-27!'), k: cut2('0,-54,6 17,-27,6 0,-1,6'), over: [['y', disc(0, -27, 6, 7)]] }, .7);

export function head(o = {}) {
  const { face = 'square', skin = 'r', eye = ['stare'], brow = 'bar', nose = 'garlic', mouth = 'none', mark = 'none', hat = 'square', wing = 'bar', beard = 'broom', stache = 'walrus', reach: k = 1, cheek = false, strap = true, extra = '' } = o;
  const F = FACE[face], H = HAT[hat], ears = area2('70,18! 84,9 96,16 98,34 90,52 78,62 70,54!');
  const earl = cut2('73,20,3 85,10,6 97,18,7 98,36,7 90,53,6 77,64,3') + cut2('82,26,2 89,30,4 86,42,3 79,46,1.5');
  return WING[wing](k) + (H.draw ? H.draw[0]() : print({ base: H.back, k: H.back }))
    + print({ [skin]: sym(F[0]) + sym('0,-34! 48,-28! 74,2! 0,2!') + ears, k: earl + cut2(F[1]) })
    + (H.draw ? H.draw[1]() : print({ base: H.front, k: H.front, over: H.over })) + (strap ? band() : '')
    + (cheek ? CHEEK(face === 'long' ? 42 : 51) : '') + print(MARK[mark](), .6) + print(NOSE[nose](), .6) + print(EYE[eye[0]](eye[1]), .5) + print(MOUTH[mouth](), .6) + print(BROW[brow](), .6)
    + BEARD[beard]() + STACHE[stache](skin) + extra;
}
export const ROLE_HEAD = {
  zhong: {},
  chen: { face: 'long', skin: 'y', eye: ['sly', 11], brow: 'shifty', nose: 'patch', mouth: 'teeth', hat: 'slouch', wing: 'coin', beard: 'wisp', stache: 'whisker' },
  xiang: { face: 'pear', skin: 'w', eye: ['slit', 0], brow: 'hook', nose: 'hook', mouth: 'grin', hat: 'peak', wing: 'blade', beard: 'three', stache: 'curl' },
};

/* ---------- small things they carry ---------- */
const spiral = (x, y, r, { turns = 1.6, dir = 1, a = 0, w = 5 } = {}) => {
  const q = []; for (let i = 0; i <= 14; i++) { const t = i / 14, A = a + dir * t * turns * Math.PI * 2, R = r * (1 - t * .86); q.push({ x: x + Math.cos(A) * R, y: y + Math.sin(A) * R, w: w * (1 - t * .55) }); }
  return cut(q, { step: 6 });
};
// hands are always bare paper and always too small
const HAND = {
  hold: { s: '-14,-15 2,-18 15,-14 18,0 14,15 0,19 -14,15 -18,0', k: cut('-15,-14,4 2,-18,6 16,-13,6 18,1,6 14,15,6 0,19,6 -14,15,5 -18,0,4 -15,-14,4') + cut('-2,-7,1.5 8,-8,3.5 17,-6,3') + cut('-3,1,1.5 8,1,3.5 18,2,3') + cut('-2,9,1.5 7,10,3.5 15,10,3') },
  point: { s: '-26,-12! -6,-16 8,-14 36,-13 42,-7 36,-1 14,1! 17,8 11,17 -6,18 -26,13!', k: cut('-26,-13,4 -6,-16,6 8,-14,5 36,-13,6 42,-7,6 36,-1,5 14,1,4 4,2,2') + cut('14,2,4 17,9,5 11,17,6 -6,18,6 -26,13,4') + cut('2,9,1.5 10,9,3 16,8,2') + cut('-10,-15,2 -2,-6,4 8,-4,4 14,-7,1.5') },
  palm: { s: '-15,22! -18,4 -15,-12 -12,-26 -6,-32 2,-34 9,-31 14,-22 17,-6 15,10 12,22!', k: cut('-15,23,4 -18,4,6 -15,-12,5 -12,-26,5 -6,-32,5 2,-34,5 9,-31,5 14,-22,6 17,-6,6 15,10,6 12,23,4') + cut('-7,-27,3 -8,-8,1.5') + cut('0,-30,3.5 0,-9,1.5') + cut('8,-26,3 7,-8,1.5') + cut('-16,4,2 -6,0,3.5 -2,10,1.5') },
};
const hand = (kind, x = 0, y = 0, rot = 0, sx = 1, sc = 1) => g(`translate(${x} ${y}) rotate(${rot}) scale(${sx * sc} ${sc})`, print({ w: area(HAND[kind].s), k: HAND[kind].k }));
export const pointing = memo(() => svg('-30 -22 76 46', hand('point'), 'pointing'));
const coin = (x, y, r) => ring(x, y, r, r * .28, 14) + area(`${x - r * .3},${y - r * .3}! ${x + r * .32},${y - r * .28}! ${x + r * .28},${y + r * .32}! ${x - r * .3},${y + r * .28}!`);

// a curl of cloud, the pattern every robe is made of
const cloud = (x, y, k = 1, m = 1, rot = 0) => ({
  a: area(put('-44,12! -30,-2 -34,-16 -20,-26 -6,-20 6,-34 26,-32 34,-16 30,-2 48,4 50,18 36,24 18,18 4,26 -14,18 -26,22!', x, y, k, m, rot)),
  k: cut(put('-46,13,1 -28,0,5 -33,-16,6 -18,-27,6 -5,-18,5 -8,-8,4 -16,-9,2', x, y, k, m, rot)) + cut(put('-7,-20,3 6,-35,6 27,-33,7 35,-15,7 24,-2,6 12,-7,5 13,-18,4 21,-18,2', x, y, k, m, rot))
    + cut(put('31,-3,3 48,3,6 51,18,6 36,25,5 30,16,3', x, y, k, m, rot)) + cut(put('36,25,3 18,18,5 4,27,5 -14,18,4 -28,23,1', x, y, k, m, rot)),
});

/* ---------- the three figures ---------- */
const mask = () => {   // the loyal face, without the man
  const F = FACE.square;
  return print({ g: area('-70,-18! -98,2 -92,40 -124,84 -110,134! -96,132! -106,88 -74,44 -80,8!') + area('70,-18! 92,-14 104,8 124,10! 126,24! 96,24 78,4!'), k: cut('-68,-20,5 -99,1,6 -93,40,5 -125,84,6 -111,136,4') + cut('-95,133,4 -105,88,5 -74,46,4') + cut('70,-20,5 92,-15,6 104,7,6 126,9,5') + cut('127,24,4 96,26,6 78,6,4') })
    + print({ r: sym('0,-26! 70,-20! 78,30 76,62 62,92 30,108 0,111'), k: symcut('0,-27,9 74,-21,10') + cut2('72,-22,6 79,30,10 77,62,10 62,92,9') })
    + print(NOSE.garlic(), .6) + print(EYE.stare(), .5) + print(BROW.bar(), .6) + BEARD.broom() + STACHE.walrus('r');
};
const FIG = {
  zhong() {
    const c1 = cloud(104, 148, .74, 1, .5), c2 = cloud(-104, 148, .74, -1, .5);
    const body = print({ r: sym('0,100 40,98 84,104! 136,128 168,178 178,272! 0,272!'), k: cut2('70,102,5 136,127,9 169,178,9 179,275,8') })
      + print({ y: c1.a + c2.a, k: c1.k + c2.k }, .8)
      + print({ y: disc(128, 226, 29, 16) + disc(-128, 226, 29, 16), k: ring(128, 226, 29, 7, 16) + ring(-128, 226, 29, 7, 16) + spiral(128, 226, 17, { w: 8, a: 2.4 }) + spiral(-128, 226, 17, { w: 8, a: .7, dir: -1 }) + cut2('86,196,1 97,226,6 90,272,3') + cut2('163,206,1 166,242,5 162,272,2') }, .8);
    const cuffs = print({ g: area2('43,200! 66,193! 74,236 68,274! 44,274! 39,236'), k: cut2('43,198,6 39,236,7 44,276,6') + cut2('66,191,6 75,236,7 69,276,6') + cut2('42,200,6 67,193,7'), over: [['y', cut2('50,210,2 47,236,6 52,272,3') + cut2('60,207,2 62,236,6 61,272,3')]] });
    const tablet = print({ w: sym('0,116 14,118! 21,272! 0,272!'), k: symcut('0,115,6 15,117,7 22,276,8') + cut('0,130,1 1,168,4 0,208,1') });
    return body + head(ROLE_HEAD.zhong) + cuffs + tablet + hand('hold', 30, 236, 0, -1, 1.05) + hand('hold', -30, 236, 0, 1, 1.05);
  },
  chen() {
    const cs = [[-112, 150, 20], [-30, 184, 20], [26, 240, 20], [-146, 216, 20]];
    const body = print({ g: area('-44,104! -96,112 -140,140 -166,200 -172,272! 172,272! 160,182 130,136 84,112 40,106!'), k: cut('-44,104,4 -96,111,8 -140,140,9 -166,200,8 -173,274,8') })
      + print({ y: cs.map(c => disc(...c, 16)).join(''), k: cs.map(c => coin(c[0], c[1], c[2] - 2)).join('') }, .8)
      + print({ w: area('-36,104! -6,140 4,152! 16,138 40,106! 30,98! 0,124 -28,98!'), k: cut('-40,102,5 -14,132,6 6,156,4') + cut('44,102,5 22,130,6 2,154,4') }, .7);
    const paper = print({ p: area('-112,192! -60,178! -50,254! -102,270!'), k: cut('-114,192,7 -60,177,7') + cut('-60,175,7 -49,256,8') + cut('-49,255,7 -103,271,7') + cut('-113,190,8 -102,272,8'), over: [['y', cut('-97,193,2 -87,262,3') + cut('-79,189,2 -69,257,3')]] });
    const left = `<path fill="${INK.g}" d="${area('-150,188! -128,202 -98,210 -80,212! -74,244 -84,274! -156,274!')}"/>` + print({ k: cut('-148,180,1 -126,201,7 -98,211,6 -80,211,6') + cut('-81,209,7 -73,244,8 -84,276,7') + cut('-132,222,1 -116,246,6 -120,270,1') }) + hand('hold', -70, 228, -12, 1, 1.05);
    const right = print({ g: area('84,112! 130,136 160,182 172,272! 112,272! 74,240 60,206! 102,188 108,150!'), p: area('60,150! 108,146! 113,176 96,202 58,210! 52,178'), k: cut('104,112,2 134,136,9 161,180,9 173,274,8') + cut('59,148,6 50,178,7 57,212,7') + cut('56,211,7 92,204,8 114,178,8 109,143,6') + cut('57,209,6 74,240,8 110,276,8') + cut('124,160,1 140,198,8 138,242,1') + cut('84,222,1 104,244,6 130,256,1'), over: [['y', cut('70,160,1 66,180,4 70,198,1') + cut('84,158,1 82,178,4 86,194,1') + cut('98,156,1 98,172,4 100,184,1')]] });
    const halo = print({ r: disc(0, 8, 132, 30), k: ring(0, 8, 130, 9, 30) + ring(0, 8, 114, 3.5, 28) });
    return halo + body + g('rotate(-7)', head(ROLE_HEAD.chen)) + paper + left + right + hand('palm', 84, 127, 10, 1, 1.08);
  },
  xiang() {
    const c1 = cloud(108, 146, .84, 1, .5), c2 = cloud(-44, 150, .6, -1, .1), c3 = cloud(128, 240, .9, 1, .1);
    const body = print({ p: sym('0,100 66,104! 130,128 166,184 178,272! 0,272!'), k: cut2('60,103,4 130,127,9 167,184,9 179,275,8') })
      + print({ y: c1.a + c2.a, k: c1.k + c2.k }, .8)
      + print({ y: disc(-14, 244, 33, 18), k: ring(-14, 244, 33, 8, 18) + ring(-14, 244, 22, 3, 14) });
    const left = print({ p: area('-154,214! -100,222! -84,274! -182,274!'), k: cut('-158,203,7 -162,230,6 -182,276,8') + cut('-98,212,7 -94,236,6 -84,276,8') + cut('-134,246,1 -138,262,5 -148,276,2') })
      + print({ g: area('-158,206! -98,214! -95,236! -161,229!'), k: cut('-160,205,7 -97,213,7') + cut('-162,229,7 -94,237,7') + cut('-159,203,7 -162,231,7') + cut('-98,211,7 -95,239,7') + cut('-138,208,4 -138,232,4') + cut('-117,210,4 -116,234,4') }, .7) + hand('hold', -126, 196, 6, 1, 1.1);
    const right = print({ p: area('60,158! 116,140 166,180 178,272! 86,272! 80,236 68,210!'), k: cut('70,154,3 96,145,6 124,142,2') + cut('80,210,6 86,240,8 90,276,8') })
      + print({ g: area('50,162! 74,153! 88,208! 64,216!'), k: cut('50,160,7 63,218,7') + cut('74,151,7 89,210,7') + cut('49,162,7 76,152,7') + cut('62,217,7 90,207,7') + cut('54,181,4 78,173,4') + cut('58,199,4 83,191,4') }, .7) + print({ y: c3.a, k: c3.k }, .8);
    return body + head(ROLE_HEAD.xiang) + g('translate(-124 94) rotate(-7) scale(.53)', mask()) + left + right + hand('hold', 30, 184, 10, -1, 1.1) + print({ k: cut('4,196,6 0,212,5 -8,226,.5') + cut('12,200,6 12,216,5 6,230,.5') + cut('20,200,5 24,214,4 22,224,.5') });
  },
};
/* ---------- the people at the table: ten plain faces that give nothing away ---------- */
// every outline is different: hat with oval wings, two buns, long white beard, fat cheeks, tall knot,
// helmet, square cap and glasses, silver bun, bare topknot, two loops
const PEOPLE = [
  { face: 'round', eye: ['plain', 7], brow: 'thin', nose: 'garlic', mouth: 'flat', beard: 'tuft', stache: 'handle', hat: 'square', wing: 'oval' },
  { face: 'round', eye: ['lady', -8], brow: 'thin', nose: 'small', mouth: 'lips', beard: 'none', stache: 'none', hat: 'buns', wing: 'none', strap: false, extra: 'pair' },
  { face: 'long', eye: ['plain', 0, 3], brow: 'old', nose: 'long', mouth: 'flat', beard: 'white', stache: 'white', hat: 'round', wing: 'none' },
  { face: 'pear', eye: ['happy'], brow: 'thin', nose: 'garlic', mouth: 'smile', beard: 'none', stache: 'none', hat: 'round', wing: 'droop' },
  { face: 'long', eye: ['lady', 8], brow: 'thin', nose: 'small', mouth: 'smile', beard: 'none', stache: 'none', hat: 'knot', wing: 'none', strap: false, extra: 'side' },
  { face: 'square', eye: ['plain', -3], brow: 'worry', nose: 'garlic', mouth: 'sulk', beard: 'curls', stache: 'brush', hat: 'helm', wing: 'none', strap: false, extra: 'tassel' },
  { face: 'long', eye: ['plain', -6], brow: 'worry', nose: 'long', mouth: 'flat', beard: 'wisp', stache: 'drop', hat: 'cap', wing: 'none', strap: false, extra: 'glasses' },
  { face: 'pear', eye: ['happy'], brow: 'thin', nose: 'small', mouth: 'flat', mark: 'lines', beard: 'none', stache: 'none', hat: 'silver', wing: 'none', strap: false, extra: 'drops' },
  { face: 'square', eye: ['plain', 7], brow: 'bar', nose: 'small', mouth: 'smile', beard: 'none', stache: 'none', hat: 'topknot', wing: 'none', strap: false },
  { face: 'round', eye: ['lady', 0], brow: 'worry', nose: 'small', mouth: 'oh', beard: 'none', stache: 'none', hat: 'loops', wing: 'none', strap: false, extra: 'comb' },
];
const drops = ink => print({ [ink]: disc(-92, 72, 9, 9) + disc(92, 72, 9, 9), k: ring(-92, 72, 9, 5, 10) + ring(92, 72, 9, 5, 10) }, .6);
const EXTRA = {
  pair: ink => flower(-62, -34, 22, ink) + flower(62, -34, 22, ink),
  side: ink => flower(-52, -44, 27, ink, 6) + print({ y: disc(66, -32, 9, 8) + disc(74, -14, 7, 8), k: cut('30,-52,3 52,-44,5 66,-32,4 74,-14,3 74,6,1') + ring(66, -32, 9, 4, 8) + ring(74, -14, 7, 4, 8) }, .6),
  tassel: () => print({ r: area('0,-90! 15,-95 21,-108 13,-119 0,-123 -14,-119 -21,-107 -15,-95'), k: cut('0,-89,5 16,-95,6 22,-108,6 13,-120,6 0,-124,5 -15,-120,6 -22,-107,6 -15,-94,6 0,-89,5') + cut('-3,-118,1 -5,-106,4 -2,-95,1') + cut('8,-116,1 9,-105,3.5 5,-96,1') }),
  glasses: () => print({ k: ring(-37, 47, 27, 7, 18) + ring(37, 47, 27, 7, 18) + cut('-11,42,4 0,37,6 11,42,4') + cut2('63,42,6 76,36,5') }, .5),
  drops: () => drops('g'),
  comb: ink => print({ y: sym('0,-66! 30,-58 40,-40! 20,-44 0,-46!'), k: symcut('0,-67,5 30,-59,6 42,-38,6') + symcut('0,-45,5 20,-43,5 42,-38,4') + cut2('12,-62,2 13,-48,3') + cut2('24,-58,2 26,-46,3') }, .7) + print({ [ink]: disc(0, -62, 10, 9), k: ring(0, -62, 10, 5, 10) }, .6) + drops(ink),
};
// n from 1. sky = colour of the sheet behind, so the robe can differ from it.
// plain = key block only, nothing printed in colour: for people who cannot be chosen now
// out   = sent into exile: a pale second pull without fresh ink, hat gone, head in the board
const ROBE = { y: 'rg', r: 'gy', g: 'ry', p: 'yg', w: 'rg' };
const BARE = '--huang:var(--zhi,#fff0d2);--hong:var(--zhi,#fff0d2);--lv:var(--zhi,#fff0d2)', PALE = '--mo:#9a8e80;' + BARE;
const plankBoard = () => print({ y: area('-116,101! 116,97! 120,158! -118,162!'), k: bar(-120, 101, 120, 97, 8) + bar(-122, 162, 124, 158, 9) + bar(-117, 98, -119, 165, 8) + bar(117, 94, 121, 161, 9) + bar(-118, 131, -104, 131, 3) + bar(104, 128, 119, 128, 3) }) + word('流', -74, 130, 52) + word('放', 76, 127, 52);
const personBody = (n, { plain = false, out = false, ink = 'r', more = {} } = {}) => {
  const p = { ...PEOPLE[(n - 1) % 10], ...more }, bare = plain || out;
  const o = { ...p, skin: 'w', cheek: !bare, reach: .68, extra: p.extra ? EXTRA[p.extra](bare ? 'w' : ink === 'r' ? 'y' : 'r') : '' };
  const d = sym('0,92! 44,96! 92,112 124,150 134,200 136,300! 0,300!');
  const body = print({ [bare ? 'w' : ink]: d, k: cut2('40,96,4 92,111,9 124,150,9 134,200,9 136,300,8') + cut2('84,128,1 98,150,7 102,190,1') + cut2('40,190,1 46,220,6 44,260,1') })
    + print({ w: area('-40,92! -6,132 4,146! 14,130 44,94! 30,90! 0,112 -28,90!'), k: cut('-44,90,5 -10,130,7 6,150,4') + cut('48,92,5 20,124,7 2,148,4') }, .7);
  if (!out) return plain ? `<g style="${BARE}">${body + head(o)}</g>` : body + head(o);
  const own = ['buns', 'knot', 'loops', 'silver'].includes(p.hat);   // her own hair stays, the flowers go
  const h = head({ ...o, hat: own ? p.hat : 'messy', wing: 'none', strap: false, mouth: p.mouth === 'none' ? 'none' : 'sulk', extra: p.extra === 'glasses' ? EXTRA.glasses() : own ? print({ k: cut('-50,-30,7 -62,0,5 -56,30,.5') }) : '' });
  return `<g style="${PALE}">${body}</g>` + plankBoard() + `<g style="${PALE}">${h}</g>`;
};
// face: the crop for small seats. The face always fits, hat and robe show as far as the seat allows.
export const person = memo((n, { plain = false, out = false, sky = 'g', face = false } = {}) => svg(face ? out ? '-124 -50 248 216' : '-100 -70 200 190' : '-122 -128 244 292', personBody(n, { plain, out, ink: ROBE[sky][n % 2] }), 'person' + (plain ? ' plain' : '') + (out ? ' out' : '')).replace('<svg', `<svg overflow="visible" preserveAspectRatio="xMidY${face ? 'Mid' : 'Max'} meet"`));

// nobody here yet: a chair, key lines only
export const emptySeat = memo(() => svg('-122 -128 244 292', print({ w: area('-104,56! -96,20 -84,-30 -50,-70 0,-84 50,-70 84,-30 96,20 104,56! 88,58! 80,24 68,-20 40,-52 0,-64 -40,-52 -68,-20 -80,24 -88,58!') + rect(-20, -64, 40, 148) + area('-104,84! 104,84! 112,110! -112,110!') + rect(-100, 110, 14, 190) + rect(86, 110, 14, 190) + area('-86,110! 86,110! 86,132! 60,126 0,122 -60,126 -86,132!'),
  k: symcut('0,-85,8 51,-71,9 86,-30,9 98,20,9 106,58,7') + symcut('0,-63,5 40,-51,6 67,-20,6 79,24,6 87,60,5') + cut2('86,58,6 97,66,7 106,56,6') + bar(-20, -62, -20, 84, 6) + bar(20, -62, 20, 84, 6) + bar(-94, 62, -94, 84, 8) + bar(94, 62, 94, 84, 8)
    + bar(-108, 84, 108, 84, 8) + bar(-116, 110, 116, 110, 9) + bar(-105, 82, -114, 112, 7) + bar(105, 82, 114, 112, 7) + bar(-100, 110, -100, 300, 8) + bar(-86, 112, -86, 300, 6) + bar(86, 112, 86, 300, 6) + bar(100, 110, 100, 300, 8) + cut('-86,133,6 -60,126,6 0,122,6 60,126,6 86,133,6')
    + spiral(-1, -22, 12, { w: 5 }) + spiral(1, 22, 12, { w: 5, dir: -1, a: 3.1 }) + bar(-20, -42, 20, -42, 3.5) + bar(-20, 46, 20, 46, 3.5) }), 'person empty', '空位').replace('<svg', '<svg preserveAspectRatio="xMidYMax meet"'));

const WORD = { zhong: '忠臣', chen: '奸臣', xiang: '奸相' };
export const figure = memo(role => svg('-180 -150 360 420', FIG[role](), 'fig', WORD[role]).replace('<svg', '<svg preserveAspectRatio="xMidYMax meet"'));
// head only, wings pulled in: stays clear at 60 px and below
export const bust = memo(role => svg('-128 -142 256 256', role === 'chen' ? g('translate(0 4) rotate(-7)', head({ ...ROLE_HEAD.chen, reach: .66 })) : role === 'xiang' ? head({ ...ROLE_HEAD.xiang, reach: .62 }) + g('translate(-90 74) rotate(-10) scale(.5)', mask()) : head({ ...ROLE_HEAD.zhong, reach: .6 }), 'bust', WORD[role]));

// somebody, but who? hat and a question mark
export const unknown = memo(() => svg('-128 -142 256 256', WING.oval(.68) + print({ base: HAT.round.back, k: HAT.round.back }) + print({ w: sym(FACE.round[0]) + area2('70,18! 84,9 96,16 98,34 90,52 78,62 70,54!'), k: cut2('73,20,3 85,10,6 97,18,7 98,36,7 90,53,6 77,64,3') + cut2(FACE.round[1]) }) + print({ base: HAT.round.front, k: HAT.round.front, over: HAT.round.over }) + band() + word('？', 6, 56, 108), 'bust', '不知道是谁'));

/* ---------- lettering: the title face `Kezi`, set as live text ---------- */
const word = (t, x, y, size, ink = 'k', o = '') => `<text x="${x}" y="${n1(y + size * .38)}" font-size="${size}" text-anchor="middle" font-family="Kezi,serif" fill="${INK[ink]}"${o}>${t}</text>`;

/* ---------- beasts: door knockers and the knobs of the seals ---------- */
// mood: bite (holds a ring), yes, no. dx turns the eyes.
export const beastBody = (mood = 'bite', dx = 0) => {
  let mp = '', ml = '';
  for (let i = 0; i < 9; i++) { const a = (168 + i * 25.5) * Math.PI / 180, x = Math.cos(a) * 50, y = Math.sin(a) * 47 - 2; mp += disc(x, y, 18, 11); ml += spiral(x, y, 16, { w: 6.5, turns: 1.35, dir: i < 4 ? -1 : 1, a: a }); }
  const ears = area2('40,-34! 58,-58 66,-46 58,-26!');
  const eyes = mood === 'yes'
    ? { k: cut2('7,-2,3 14,-14,7 24,-17,8 34,-12,7 39,0,3') }
    : { w: disc(-21, -6, 15, 12) + disc(21, -6, 15, 12), k: ring(-21, -6, 15, 6, 13) + ring(21, -6, 15, 6, 13) + disc(-21 + dx, -5, 6.5, 8) + disc(21 + dx, -5, 6.5, 8) };
  const brow = mood === 'no' ? cut2('3,-14,8 18,-26,9 42,-34,4') : mood === 'yes' ? cut2('6,-24,4 22,-33,8 40,-28,3') : cut2('5,-25,5 20,-32,9 40,-24,4');
  const mouth = mood === 'yes' ? print({ r: area('-28,24! 0,32 28,24! 18,42 0,48 -18,42'), k: symcut('0,32,6 28,24,7 38,14,2') + symcut('0,49,6 18,43,6 29,24,3') }, .5)
    : mood === 'no' ? print({ r: area('-4,32! 14,30! 16,48 6,56 -4,48'), k: cut('-32,40,3 -18,30,7 0,28,8 18,30,7 32,40,3') + cut('-5,31,5 -5,48,6 6,57,6 17,48,6 15,30,5') + cut('5,34,1 6,48,3') }, .5)
    : print({ k: symcut('0,26,8 24,24,8 38,10,3'), w: area2('8,28! 18,27! 15,40!') }, .5);
  return print({ g: mp, k: ml }) + print({ y: ears, k: cut2('40,-36,4 58,-59,6 67,-46,6 58,-25,4') }) + print({ y: sym('0,-40! 28,-38 46,-16 46,12 32,34 0,42'), k: cut2('46,-16,3 48,12,7 33,35,8 0,43,7') }, .8)
    + print({ r: sym('0,0! 12,3 20,14 10,22 0,20'), k: cut2('5,-8,2 7,2,3') + cut2('0,21,6 10,23,6 21,14,6 13,3,3') }, .5) + mouth + print({ ...eyes, k: eyes.k + brow }, .4);
};
const knocker = dx => print({ y: ring(0, 62, 36, 13, 18), k: ring(0, 62, 43, 5, 18) + ring(0, 62, 29, 5, 16) }, .7) + beastBody('bite', dx);
export const beast = memo((mood, dx) => svg('-80 -76 160 180', mood === 'bite' ? knocker(dx) : beastBody(mood, dx), 'beast'));

/* ---------- the two emblems ---------- */
// one ear of grain along a curved stem: outline with teeth, and the cuts between the kernels
const ear = (s, w, from = .34, n = 7) => {
  const q = spline(parse(s), false, 1.5), A = [], B = [], a0 = Math.floor(from * (q.length - 1)); let cuts = '';
  for (let i = 0; i <= n * 2; i++) {
    const t = i / (n * 2), j = Math.min(q.length - 2, Math.round(a0 + t * (q.length - 1 - a0))), p = q[j], e = q[j + 1], l = Math.hypot(e.x - p.x, e.y - p.y) || 1, tx = (e.x - p.x) / l, ty = (e.y - p.y) / l;
    const h = w * (i % 2 ? 1 : .6) * Math.min(1, .55 + t * 2) * Math.min(1, (1 - t) * 3 + .1), up = i % 2 ? w * .45 : 0;
    A.push([p.x - ty * h + tx * up, p.y + tx * h + ty * up]); B.push([p.x + ty * h + tx * up, p.y - tx * h + ty * up]);
    if (i % 2 === 0 && i > 0 && i < n * 2) for (const m of [1, -1]) cuts += cut([{ x: p.x - tx * w * .5, y: p.y - ty * w * .5, w: 1 }, { x: p.x - ty * h * m * 1.05, y: p.y + tx * h * m * 1.05, w: 3 }], { step: 9 });
  }
  return [path(A.concat(B.reverse())), cuts];
};
const edged = (d, ink, w = 7) => `<path fill="${INK.k}" stroke="${INK.k}" stroke-width="${w}" stroke-linejoin="round" d="${d}"/><path fill="${INK[ink]}" d="${d}"/>`;
const STEMS = ['0,16 0,-14 0,-54', '2,16 12,-16 31,-48', '-2,16 -12,-16 -31,-48', '4,16 24,-6 57,-21', '-4,16 -24,-6 -57,-21'];
const sheafBody = () => print({ y: area('-9,10! 9,10! 15,28 28,50! 15,46! 9,54! 0,47! -9,54! -15,46! -28,50! -15,28'), k: cut2('10,10,5 15,28,6 30,52,4') + cut('0,22,2 0,46,4') + cut2('5,22,1.5 12,44,4') + cut2('28,51,3 15,47,4 9,55,4 0,48,4') }, .7)
  + STEMS.slice().reverse().map(c => { const [o, k] = ear(c, 11.5); return edged(o, 'y', 8) + `<path fill="${INK.k}" d="${cut(parse(c).map((p, j) => ({ ...p, w: [6, 4, 1][j] }))) + k}"/>`; }).join('')
  + print({ r: area('-15,6! 15,6! 16,19! -16,19!'), k: cut('-17,6,5 17,5,5') + cut('-17,19,5 18,19,5') + cut('-16,4,5 -17,21,5') + cut('16,4,5 17,21,5') }, .6);
const ratBody = () => print({ w: disc(-51, -15, 25, 14) + disc(51, -15, 25, 14), k: ring(-51, -15, 24, 7, 15) + ring(51, -15, 24, 7, 15) }) + print({ r: disc(-52, -14, 13, 10) + disc(52, -14, 13, 10) }, .5)
  + print({ k: cut2('30,-50,5 46,-58,5 54,-50,4 62,-60,4') }) + print({ y: disc(-68, -62, 14, 12) + disc(68, -62, 14, 12), k: ring(-68, -62, 14, 6, 13) + ring(68, -62, 14, 6, 13) + disc(-68, -62, 4, 4) + disc(68, -62, 4, 4) }, .5)
  + print({ w: sym('0,-36! 26,-32 42,-12 38,14 22,38 10,52! 0,54'), k: cut2('41,-16,4 39,14,7 23,38,8 8,54,6') })
  + print({ base: sym('0,-82! 22,-79 34,-62 40,-38! 0,-46!'), k: sym('0,-82! 22,-79 34,-62 40,-38! 0,-46!'), over: [['y', cut2('6,-66,1 20,-62,4 32,-56,1')]] }) + print({ y: sym('0,-50! 41,-41! 45,-26! 0,-36!'), k: symcut('0,-50,5 41,-42,6') + symcut('0,-36,6 47,-25,7') + cut2('44,-43,5 47,-24,5') + cut2('15,-47,4 16,-34,4') + cut2('30,-44,4 32,-30,4') }, .6)
  + print({ w: area2('7,2 18,-8 34,-9! 32,4 18,10'), k: disc(-17, 1, 5.5, 8) + disc(23, 1, 5.5, 8) + cut2('3,5,3 15,-9,8 36,-13,4') + cut2('9,9,1.5 20,12,4 33,5,2') + cut2('12,20,1 24,19,3.5 31,12,1') }, .4)
  + print({ w: area('-9,54! 9,54! 8,72! 1,73! 0,56 -1,73! -8,72!'), k: cut('-9.5,54,4 -8,74,4') + cut('9.5,54,4 8,74,4') + cut('0,55,3.5 0,74,3.5') + cut('-9,73,4 9,73,4') }, .5)
  + print({ r: disc(0, 50, 9, 10), k: ring(0, 50, 9, 5, 11) + cut2('13,40,2 36,34,4 64,22,.5') + cut2('14,46,2 38,46,4 66,42,.5') + cut2('13,52,2 34,58,4 58,64,.5') }, .5);
export const emblem = memo(good => svg('-64 -64 128 128', good ? sheafBody() : g('translate(0 6) scale(.76)', ratBody()), 'emblem ' + (good ? 'good' : 'bad')));

/* ---------- memorials: a folded paper, its folds at the side ---------- */
// 良策 is a whole sheet. The rats have been at 奸计: a corner is gone.
const coins = (x, y, n) => { let d = '', k = ''; for (let i = 0; i < n; i++) { d += disc(x, y + i * 9, 9, 10); k += ring(x, y + i * 9, 8, 4, 10); } return print({ y: d, k }, .5); };
// a straight knife line, a little heavier in the middle
const bar = (x1, y1, x2, y2, w = 5) => cut([{ x: x1, y: y1, w: w * .9 }, { x: (x1 + x2) / 2 + (y2 - y1) * .004, y: (y1 + y2) / 2 + (x2 - x1) * .004, w: w * 1.12 }, { x: x2, y: y2, w: w * .95 }], { step: 40, chop: .2 });
const box = (x, y, w, h, t = 5) => bar(x - t / 2, y, x + w + t / 2, y, t) + bar(x + t / 2, y + h, x + w + t / 2, y + h, t * 1.15) + bar(x, y - t / 2, x, y + h + t / 2, t) + bar(x + w, y - t / 2, x + w, y + h + t / 2, t * 1.1);
const rect = (x, y, w, h) => area(`${x},${y}! ${x + w},${y}! ${x + w},${y + h}! ${x},${y + h}!`);
const BITE = '52,138,5 43,143,5 38,153,5 42,163,4', BITE2 = '43,161,4 33,163,5 27,171,5 29,182,4', BITE3 = '30,180,4 19,181,5 13,189,5 14,199,4', BITE4 = '15,197,4 6,200,5 1,207,5 2,216,4';
export const memorial = memo((kind) => {
  const bad = kind === 'bad', good = kind === 'good', h = bad ? 132 : 205;
  const shape = bad ? area('-50,0! 50,0! 50,139! 42,143 37,153 41,163! 32,164 26,172 28,182! 18,182 12,190 13,200! 5,202 1,208 2,214! -50,214! -50,120! -44,116 -42,109 -45,103! -50,100!') : rect(-50, 0, 100, 214);
  const fold = (x, y, t) => print({ w: rect(x, y, 10, h - t), k: bar(x - 4, y, x + 12, y, 3.5) + bar(x + 10, y - 2, x + 10, y + h - t, 4) + bar(x + 11, y + h - t, x - 4, y + h - t + 4, 4) }, .6);
  const edge = bad
    ? bar(-53, 0, 53, 0, 5.5) + bar(50, -2, 50, 140, 5.5) + cut(BITE) + cut(BITE2) + cut(BITE3) + cut(BITE4) + bar(4, 214, -53, 214, 6) + bar(-50, 217, -50, 119, 5.5) + cut('-52,121,4 -44,116,5 -42,109,5 -45,102,4') + cut('-44,104,4 -47,101,4 -52,99,4') + bar(-50, 101, -50, -3, 5.5)
    : box(-50, 0, 100, 214, 5.5);
  const page = print({ [good ? 'g' : bad ? 'p' : 'r']: shape, k: edge });
  let pic;
  if (good) pic = print({ k: cut('-46,172,1 -20,163,4 12,170,5 47,160,1') + cut('-46,186,1 -14,177,5 20,184,4 47,174,1') + cut('-46,199,1 -18,191,4 14,198,5 47,188,1') }) + print({ y: disc(33, 78, 10, 12), k: ring(33, 78, 10, 4.5, 12) }, .6) + g('translate(-1 120) scale(.8)', sheafBody());
  else if (bad) pic = coins(-36, 158, 6) + coins(-16, 176, 4) + g('translate(0 110) scale(.64)', ratBody());
  else pic = print({ k: bar(-50, 176, 50, 176, 6) }) + print({ y: disc(0, 176, 16, 12), k: coin(0, 176, 14) }, .7);
  const label = good ? print({ y: rect(-41, 10, 82, 46), k: box(-41, 10, 82, 46, 4.5) }, .8) + word('良策', 0, 33, 36)
    : bad ? print({ k: area('-43,8! 43,7! 43,58! -43,57!') }) + word('奸计', 0, 33, 36, 'y')
    : print({ y: rect(-24, 22, 48, 118), k: box(-24, 22, 48, 118, 5) }, .8) + word('奏', 0, 54, 38) + word('折', 0, 104, 38);
  return svg('-58 -16 130 240', fold(60, -10, 12) + fold(51, -5, 5) + page + pic + label, 'memorial ' + kind, good ? '良策' : bad ? '奸计' : '奏折');
});

/* ---------- seals ---------- */
const paw = (x, y, m = 1) => print({ y: area(put('-14,-10 0,-15 13,-9 16,4! 13,13 5,10! 1,14 -4,10! -11,13 -16,4!', x, y, 1, m)), k: cut(put('-16,5,4 -14,-10,6 0,-15,6 13,-9,6 16,5,4', x, y, 1, m)) + cut(put('-16,4,4 -11,13,6 -5,9,4', x, y, 1, m)) + cut(put('-5,10,4 1,14,6 6,9,4', x, y, 1, m)) + cut(put('5,10,4 13,13,6 16,4,4', x, y, 1, m)) }, .7);
// the great seal of the realm
const sealBody = () => print({ r: area('-58,-6! -66,18 -58,48 -66,76! -54,78! -46,48 -52,18 -46,-4!') + area('58,-6! 68,20 58,46 62,72! 50,74! 46,46 54,18 46,-4!'), k: cut('-59,-8,5 -67,18,6 -59,48,6 -68,79,5') + cut('-45,-5,5 -51,18,6 -45,48,5 -53,80,4') + cut('59,-8,5 69,20,6 59,46,6 63,75,5') + cut('45,-5,5 53,18,6 45,46,5 49,76,4') })
  + print({ y: area('-34,-8! 34,-8! 44,8! -44,8!') + area('-48,8! 48,8! 50,50! -50,50!'), r: rect(-51, 50, 102, 11), k: cut('-34,-9,6 34,-9,6') + cut('-35,-10,6 -46,9,6') + cut('35,-10,6 46,9,6') + bar(-52, 8, 52, 8, 7) + bar(-49, 5, -52, 62, 7) + bar(49, 5, 52, 62, 7) + bar(-50, 49, 50, 49, 6) + bar(-55, 62, 55, 62, 8)
    + cut('-36,39,4 -36,19,5') + cut('-38,19,5 -14,19,5') + cut('-16,18,5 -16,40,5') + cut('-27,38,5 -14,38,5') + cut('-26,29,5 -26,40,4') + cut('36,39,4 36,19,5') + cut('38,19,5 14,19,5') + cut('16,18,5 16,40,5') + cut('27,38,5 14,38,5') + cut('26,29,5 26,40,4') + bar(0, 17, 0, 41, 5) })
  + g('translate(0 -36) scale(.62)', beastBody('yes'));
export const seal = memo(() => svg('-74 -84 148 154', sealBody(), 'seal', '掌印'));

// the two voting seals. 赞成: a square block, its beast laughs. 反对: a round block, its beast puts its tongue out.
const ROUND = '-84,44 -80,16 -58,-2 -28,-10 0,-12 28,-10 58,-2 80,16 84,44 78,70 56,88 28,96 0,98 -28,96 -56,88 -78,70';
export const voteSeal = memo((yes, text = yes ? '赞成' : '反对') => svg('-96 -82 192 186', yes
  ? g('translate(0 -28) scale(.74)', beastBody('yes'))
    + print({ r: area('-84,-6! -70,-12! 72,-12! 84,-3! 86,88! 74,96! -76,96! -86,86!'), k: bar(-72, -12, 72, -12, 8) + bar(-87, -2, -70, -14, 7) + bar(70, -14, 86, -1, 7) + bar(-85, -6, -87, 88, 8) + bar(85, -5, 87, 88, 9) + bar(-89, 85, -74, 97, 8) + bar(89, 86, 72, 97, 9) + bar(-78, 96, 76, 96, 10) })
    + paw(-60, -11, -1) + paw(60, -11) + word(text, 0, 45, text.length > 1 ? 72 : 96)
  : g('translate(0 -28) scale(.74)', beastBody('no', 3))
    + print({ base: area(ROUND), k: area(ROUND), over: [['w', cut('-72,34,1 -60,12,4 -34,2,1') + cut('72,54,1 62,74,4 38,86,1')]] })
    + paw(-50, -6, -1) + paw(50, -6) + word(text, 0, 45, text.length > 1 ? 64 : 92, 'y'), yes ? 'vs yes' : 'vs no', text));
// what the seals leave on the paper: a block and an oval
export const stamp = memo(yes => svg('-62 -34 124 68', g(`rotate(${yes ? -3 : 3})`, yes
  ? `<path fill="${INK.r}" d="${area('-58,-24! -52,-30! 53,-29! 58,-23! 57,25! 52,30! -51,29! -58,24!')}"/><path fill="${INK.k}" d="${box(-51, -23, 102, 46, 3.5)}"/>` + word('赞成', 0, 0, 42)
  : `<path fill="${INK.k}" d="${area('-60,0 -52,-20 -28,-30 0,-32 28,-30 52,-20 60,0 52,20 28,30 0,32 -28,30 -52,20', 9)}"/><path fill="none" stroke="${INK.y}" stroke-width="2.4" d="${area('-53,0 -46,-15 -25,-24 0,-26 25,-24 46,-15 53,0 46,15 25,24 0,26 -25,24 -46,15', 9)}"/>` + word('反对', 0, 0, 38, 'y')), 'stamp ' + (yes ? 'yes' : 'no'), yes ? '赞成' : '反对'));

// the chancellor's hat, without anybody under it yet
const hatBody = () => print({ base: HAT.square.back, k: HAT.square.back }) + WING.bar(.72) + print({ base: HAT.square.front, k: HAT.square.front, over: HAT.square.over }) + band();
export const hat = memo(() => svg('-142 -122 284 136', hatBody(), 'hat', '宰相'));

/* ---------- powers on the scheme track, 100 x 100 ---------- */
const slip = (x, y, w = 24, h = 40, ink = 'w') => print({ [ink]: rect(x, y, w, h), k: box(x, y, w, h, 5) }, .6);
const bigEye = (x, y, k = 1, dx = 0) => g(`translate(${x} ${y}) scale(${k})`, print({ w: area('-42,2! -22,-16 2,-22 24,-15 44,3! 24,18 0,22 -22,17'), k: cut('-46,6,3 -24,-16,9 2,-23,12 26,-15,9 48,6,3') + cut('-38,7,3 -20,18,6 0,23,7 22,18,6 40,7,3') + disc(dx, -1, 12, 11), over: [['w', disc(dx - 4, -5, 4, 5)]] }, .8));
const boot = () => print({ k: area('-16,-34! 12,-34! 14,0 20,10 42,14 46,26! -18,26!'), base: area('-16,-34! 12,-34! 14,0 20,10 42,14 46,26! -18,26!'), over: [['w', cut('-6,-26,1 -4,-6,4 2,12,1')]] }) + print({ w: rect(-19, 27, 67, 10), k: bar(-22, 38, 50, 38, 6) + bar(-20, 26, -20, 40, 5) + bar(48, 26, 48, 40, 5) }, .6);
const POWER = {
  peek: () => slip(-40, 8) + slip(-12, 8) + slip(16, 8) + bigEye(0, -16, .98),
  look: () => print({ w: area('-30,2! 30,2! 32,22 18,42 0,48 -18,42 -32,22'), k: cut('-31,4,5 -32,22,6 -18,42,7 0,49,7 18,42,7 32,22,6 31,4,5') + disc(-13, 18, 7, 9) + disc(13, 18, 7, 9) + cut('-24,10,2 -13,5,5 -3,11,2') + cut('24,10,2 13,5,5 3,11,2') + cut('-8,36,3 0,34,5 8,36,3') }, .7) + g('translate(4 -6) rotate(13) scale(.46)', hatBody()),
  point: () => g('translate(-2 26) scale(.6)', sealBody()) + g('translate(-4 -30) scale(1.06)', hand('point')),
  exile: () => g('translate(24 -24) rotate(28) scale(.33)', hatBody()) + g('translate(-14 12) rotate(-24)', boot()) + print({ k: cut('14,2,1 24,-2,5 32,-10,1') + cut('-44,-18,1 -38,-2,5 -40,16,1') }),
  veto: () => g('rotate(-14)', slip(-34, 4, 26, 42)) + g('rotate(12)', slip(8, 4, 26, 42)) + g('translate(0 -8) rotate(180) scale(1.25)', hand('palm')),
  end: () => g('translate(0 6) scale(.42)', head({ ...ROLE_HEAD.xiang, reach: .5, beard: 'none' })),
};
const POWERNAME = { peek: '先看奏折', look: '查底细', point: '传印', exile: '流放', veto: '都压下', end: '奸党获胜' };
export const power = memo(k => svg('-52 -52 104 104', POWER[k](), 'power ' + k, POWERNAME[k]));

/* ---------- the closed card: a gate, two leaves, two knockers that keep an eye on your neighbours ---------- */
const leaf = m => {   // drawn for the left leaf, hinge at x 0, seam at x 180
  let y = '', k = '';
  for (let r = -4; r <= 4; r++) for (const x of [34, 90, 146]) { if (Math.abs(r) < 2 && x > 34) continue; const Y = 300 + r * 68; y += disc(x, Y, 15, 11); k += ring(x, Y, 15, 7, 12) + cut([{ x: x - 7, y: Y - 1, w: 1 }, { x: x - 3, y: Y - 6, w: 3.5 }, { x: x + 3, y: Y - 7, w: 1 }]); }
  const grain = [[14, 40, 190], [62, 120, 330], [118, 20, 150], [64, 380, 560], [120, 440, 590], [170, 60, 200], [168, 420, 570], [14, 400, 560]].map(([x, a, b], i) => cut([{ x, y: a, w: .6 }, { x: x + (i % 2 ? 3 : -3), y: (a + b) / 2, w: 2.6 }, { x: x + 1, y: b, w: .6 }], { step: 30 })).join('');
  const body = `<path fill="${INK.r}" d="${rect(-10, -60, 200, 720)}"/>` + print({ k: bar(62, -60, 62, 660, 4) + bar(118, -60, 118, 660, 4) + grain }) + print({ y, k }, .8);
  return svg('0 0 180 600', (m < 0 ? g('translate(180 0) scale(-1 1)', body) : body) + g(`translate(${m < 0 ? 76 : 104} 288) scale(.98)`, knocker(m < 0 ? 6 : -6)) + `<path fill="${INK.k}" d="${m < 0 ? bar(2, -60, 2, 660, 7) : bar(178, -60, 178, 660, 7)}"/>`, 'leaf ' + (m < 0 ? 'rt' : 'lt')).replace('<svg', `<svg preserveAspectRatio="${m < 0 ? 'xMinYMid' : 'xMaxYMid'} slice"`);
};
export const cardBack = memo(() => leaf(1) + leaf(-1));

/* ---------- what is printed behind a figure, 360 x 600, anchored at the bottom ---------- */
const flame = (x, y, k, m = 1, ink = 'p') => print({ [ink]: area(put('0,0! -26,-14 -34,-46 -18,-74 -22,-104! -4,-88 4,-62! 14,-84 10,-120! 34,-90 38,-50 28,-18!', x, y, k, m)), k: cut(put('0,-10,1 -12,-34,4 -6,-60,1', x, y, k, m)) + cut(put('12,-10,1 20,-40,4 16,-70,1', x, y, k, m)) }, .8);
const GROUND = {
  zhong: () => [[62, 92, 1.15, 1, 0], [300, 60, 1.25, -1, 0], [30, 250, .9, 1, 0], [338, 262, .9, -1, 0], [180, 22, .8, 1, 0]].map(a => { const c = cloud(...a); return print({ g: c.a, k: c.k }); }).join(''),
  chen: () => [[40, 60, 24], [120, 22, 18], [308, 44, 27], [226, 74, 17], [344, 300, 20], [16, 300, 20]].map(c => print({ r: disc(...c, 16), k: coin(c[0], c[1], c[2] - 2) })).join(''),
  xiang: () => [[20, 560, 1.9, 1], [340, 560, 1.9, -1], [84, 580, 1.5, -1], [276, 580, 1.5, 1], [46, 330, .8, 1], [320, 320, .8, -1]].map(a => flame(...a)).join(''),
};
export const ground = memo(role => svg('0 0 360 600', GROUND[role](), 'ground').replace('<svg', '<svg preserveAspectRatio="xMidYMin slice"'));

/* ---------- printed blocks for CSS border-image: 60 x 60, slice 20. Real colours, a data URI cannot read variables ---------- */
export const COLOR = { w: '#fff0d2', y: '#f9b418', r: '#ee4c1f', g: '#22a37c', p: '#6d2b7d', k: '#1b1110' };
const pts = q => 'M' + q.map(p => p.join(' ')).join('L') + 'Z';
const plaque = (e, n) => [[e + n, e], [60 - e - n, e], [60 - e - n + .6, e + n * .55], [60 - e, e + n], [60 - e, 60 - e - n], [60 - e - n * .9, 60 - e - n * .5], [60 - e - n, 60 - e], [e + n, 60 - e], [e + n * .6, 60 - e - n + .5], [e, 60 - e - n], [e, e + n], [e + n * .9, e + n * .6]];
// ink: fill, line: key line width, off: how far the colour is out of register
export function plate(ink, { line = 4.5, off = 2, notch = 6, paper = 'w', key = 'k' } = {}) {
  const o = plaque(2.5, notch), i = plaque(2.5 + line, notch - 1).map(([x, y], j) => [n1(x + [.4, -.3, 0, .6, .2, 0, -.4, .4, 0, -.6, .3, 0][j]), n1(y + [.5, -.4, 0, .3, -.5, 0, -.7, .5, 0, -.3, .4, 0][j])]);
  const c = plaque(2.5 + line * .5, notch), s = (q, dx, dy) => pts(q.map(([x, y]) => [n1(x + dx), n1(y + dy)]));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" viewBox="0 0 60 60">`
    + (paper ? `<path fill="${COLOR[paper]}" d="${s(o, -1, -.8)}"/>` : '') + (ink ? `<path fill="${COLOR[ink]}" d="${s(c, line * .5 + off, line * .5 + off * .8)}"/>` : '')
    + `<path fill="${COLOR[key]}" fill-rule="evenodd" d="${pts(o) + pts(i)}"/></svg>`;
}
// a picture frame: line, colour band, line
export function frame(ink) {
  const a = plaque(0, 7), b = plaque(4, 6), c = plaque(10.5, 5), d = plaque(14.5, 4);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" viewBox="0 0 60 60"><path fill="${COLOR.k}" fill-rule="evenodd" d="${pts(a) + pts(b)}"/><path fill="${COLOR.w}" fill-rule="evenodd" d="${pts(b) + pts(c)}"/><path fill="${COLOR[ink]}" fill-rule="evenodd" d="${pts(b.map(([x, y]) => [x + 1.2, y + 1])) + pts(c.map(([x, y]) => [x + 1.2, y + 1]))}"/><path fill="${COLOR.k}" fill-rule="evenodd" d="${pts(c) + pts(d)}"/></svg>`;
}

/* ---------- small signs ---------- */
// a firecracker: three failed votes and the court blows up
export const cracker = memo(lit => svg('-20 -34 40 68', (lit ? print({ y: path(Array.from({ length: 16 }, (_, i) => { const a = i / 16 * Math.PI * 2, r = i % 2 ? 11 : 22; return [Math.cos(a) * r, -12 + Math.sin(a) * r * 1.05]; })), k: path(Array.from({ length: 16 }, (_, i) => { const a = i / 16 * Math.PI * 2, r = i % 2 ? 11 : 22; return [Math.cos(a) * r, -12 + Math.sin(a) * r * 1.05]; })) }) : '')
  + print({ [lit ? 'r' : 'w']: area('-9,-12! 9,-12! 10,28! -10,28!'), k: bar(-10, -12, 10, -12, 4) + bar(-10, -13, -10, 30, 4.5) + bar(10, -13, 10, 30, 4.5) + bar(-12, 29, 12, 29, 5) + bar(-10, 1, 10, 1, 3) + bar(-10, 17, 10, 17, 3) + cut('0,-13,3 -2,-22,3.5 5,-30,1') }, .6) + (lit ? print({ y: path(Array.from({ length: 14 }, (_, i) => { const a = i / 14 * Math.PI * 2, r = i % 2 ? 6 : 14; return [Math.cos(a) * r, -17 + Math.sin(a) * r]; })) }, .1) : ''), 'cracker'));
export const gong = memo(() => svg('-36 -36 72 72', print({ y: disc(-3, 4, 25, 18), k: ring(-3, 4, 24, 7, 18) + ring(-3, 4, 11, 3, 12) }, .8) + print({ r: disc(17, -15, 9, 10), k: ring(17, -15, 9, 5, 10) + cut('22,-20,6 33,-31,6') }, .5), 'gong'));
const SIGN = {
  pause: () => rect(-15, -17, 11, 34) + rect(4, -17, 11, 34),
  play: () => area('-13,-18! 17,0! -13,18!'),
  skip: () => area('-18,-17! 2,0! -18,17!') + area('0,-17! 15,-3! 15,3! 0,17! 3,0!') + rect(13, -18, 7, 36),
  menu: () => rect(-18, -17, 36, 8) + rect(-18, -4, 36, 8) + rect(-18, 9, 36, 8),
};
export const sign = memo(k => svg('-22 -22 44 44', `<path fill="currentColor" d="${SIGN[k]()}"/>`, 'sign'));

/* ---------- pictures ---------- */
// a sleeve that comes from somewhere on the left; an arm is a sleeve with a hand that points right
const sleeve = (ink, cuff = 'y') => print({ [ink]: area('-44,-22! -90,-40 -170,-52! -170,60! -120,62 -74,46 -44,26!'), k: cut('-42,-22,5 -90,-41,7 -172,-53,6') + cut('-42,26,5 -74,47,7 -120,63,8 -172,61,6') + cut('-62,-8,1 -96,-12,5 -140,-10,1') + cut('-70,18,1 -104,24,5 -146,20,1') })
  + print({ [cuff]: area('-46,-25! -26,-20! -24,19! -44,29!'), k: cut('-47,-27,6 -25,-20,6') + cut('-25,-22,6 -23,21,6') + cut('-24,19,6 -45,30,6') + cut('-46,-27,6 -44,31,6') }, .7);
const arm = (ink, cuff) => sleeve(ink, cuff) + hand('point');
const place = (x, y, k, body, m = 1, rot = 0) => g(`translate(${x} ${y}) rotate(${rot}) scale(${n1(k * m * 100) / 100} ${k})`, body);
const keyPattern = (x0, x1, y, h = 22, s = 30) => { let d = ''; for (let x = x0; x < x1; x += s) d += cut(`${x + 2},${y + h},4 ${x + 2},${y},4`) + cut(`${x},${y},4 ${x + s - 7},${y},4`) + cut(`${x + s - 8},${y - 1},4 ${x + s - 8},${y + h - 7},4`) + cut(`${x + s - 7},${y + h - 7},4 ${x + 9},${y + h - 7},4`) + cut(`${x + 10},${y + h - 6},4 ${x + 10},${y + 8},4`) + cut(`${x + 9},${y + 8},4 ${x + 17},${y + 8},3`) + cut(`${x},${y + h},4 ${x + s + 2},${y + h},4`); return d; };

// Everybody points at somebody. One of them wears a mask: look at the second red face.
export const hero = memo(() => {
  const P = (n, ink, more) => personBody(n, { ink, more });
  const robe = (ink, x = '') => print({ [ink]: sym('0,96! 46,98! 100,116 134,156 146,300! 0,300!'), k: cut2('42,98,4 100,115,9 134,156,9 147,302,8') + cut2('92,140,1 108,166,7 112,210,1') + x });
  const loyal = robe('r') + head(ROLE_HEAD.zhong);
  const sly = robe('g') + g('rotate(-4)', head({ ...ROLE_HEAD.chen, reach: .8 }));
  const boss = robe('p') + head({ ...ROLE_HEAD.xiang, beard: 'none', reach: .84 }) + g('translate(-15 -2) rotate(-5) scale(.9)', mask());
  const sky = [[-166, -44, .86, 1, 0], [168, -50, .86, -1, 0]].map(a => { const c = cloud(...a); return print({ r: c.a, k: c.k }); }).join('');
  // the last row only shows on tall phones, see style.css
  const far = place(-172, 76, .56, P(1, 'r')) + place(184, 68, .56, P(9, 'r')) + place(4, 44, .56, P(3, 'g'));
  const tableTop = print({ g: rect(-250, 448, 500, 60), k: bar(-250, 446, 250, 446, 9) + keyPattern(-246, 250, 458, 20, 28) });
  return svg('-230 -90 460 576', `<g class="far">${sky + far}</g>`
    + place(-214, 214, .68, P(6, 'g')) + place(216, 210, .68, P(4, 'r'))
    + place(-20, 146, .66, arm('r', 'w'), 1, -8) + place(22, 112, .66, arm('g', 'w'), -1, 24)
    + place(-90, 158, .68, P(2, 'r', { eye: ['lady', 9] })) + place(86, 156, .68, P(10, 'g'))
    + place(-136, 300, .78, sly) + place(138, 298, .78, boss)
    + place(0, 284, .92, loyal)
    + place(-102, 392, .92, arm('g', 'y'), 1, -27) + place(103, 392, .92, arm('p', 'y'), -1, 27)
    + tableTop + place(0, 426, .72, sealBody()), 'hero').replace('<svg', '<svg preserveAspectRatio="xMidYMax slice"');
});

// Two public moments with the same plan: for 良策 the grain runs down to the people, for 奸计 the coins run up to the rat.
const bowl = ink => print({ [ink]: area('-60,170! -44,40 -34,12! -14,22! -10,170!') + area('60,170! 44,40 34,12! 14,22! 10,170!'), k: cut2('34,11,6 45,42,8 61,172,8') + cut2('14,22,5 10,60,6 9,172,6') + cut2('28,48,1 32,86,6 30,130,1') })
  + print({ y: area('-31,-8! -18,-26 0,-33 18,-26 31,-8!'), k: symcut('0,-34,6 18,-27,6 33,-7,6') + cut('-10,-22,1 -5,-18,4 -4,-12,1') + cut('6,-26,1 10,-21,4 10,-14,1') })
  + print({ [ink === 'r' ? 'w' : 'r']: area('-38,-9! 38,-9! 30,14 15,25! -15,25! -30,14'), k: bar(-42, -9, 42, -9, 7) + cut2('39,-9,6 30,15,7 14,26,6') + bar(-17, 26, 17, 26, 6) + cut('-24,2,1 0,7,4 24,2,1') }, .8)
  + [1, -1].map(m => print({ w: area(put('20,4! 36,-4 46,2 46,16 36,24 22,22!', 0, 0, 1, m)), k: cut(put('19,3,4 36,-5,6 47,2,6 47,16,6 36,25,6 21,22,4', 0, 0, 1, m)) + cut(put('21,10,1.5 31,9,3', 0, 0, 1, m)) + cut(put('21,16,1.5 32,16,3', 0, 0, 1, m)) }, .6)).join('');
// a head from behind, and one of the townspeople seen from behind: 1 holds up a bowl, 0 holds up a coin
const nape = (knot = '') => print({ w: area2('52,-64! 66,-74 78,-66 80,-46 72,-28 58,-22!'), k: cut2('53,-62,3 66,-75,6 79,-67,7 81,-46,7 72,-27,7 58,-20,4') })
  + print({ base: sym('0,-128 36,-122 58,-98 64,-60 56,-22 34,2 0,10') + knot, k: sym('0,-128 36,-122 58,-98 64,-60 56,-22 34,2 0,10') + knot, over: [['w', cut('0,-118,1 2,-60,5 0,4,1') + cut2('18,-114,1 28,-60,5 18,-4,1') + cut2('38,-102,1 48,-62,5 40,-20,1')]] });
const KNOT = { wild: disc(4, -138, 20, 9) + cut('-6,-146,9 -24,-166,6 -46,-164,.5') + cut('6,-150,9 12,-178,6 0,-194,.5') + cut('16,-144,9 38,-160,6 58,-150,.5'), one: disc(0, -140, 22, 11), two: disc(-36, -124, 24, 11) + disc(36, -124, 24, 11) };
const folk = (x, y, ink, knot, gets) => place(x, y, 1, (gets ? g('translate(0 -148)', bowl(ink))
  : print({ [ink]: area('8,-4! 6,-60 12,-112! 44,-108! 50,-50 58,20!'), k: cut('8,0,6 6,-60,8 11,-114,7') + cut('45,-110,7 51,-50,9 60,22,9') + cut('26,-90,1 28,-56,6 24,-20,1') }) + print({ y: disc(26, -160, 24, 14), k: coin(26, -160, 22) }, .8) + hand('hold', 27, -124, -90, 1, 1.15))
  + print({ [ink]: sym('0,2! 34,6! 62,26 72,62 76,260! 0,260!'), k: cut2('30,4,5 62,26,9 73,62,9 78,262,9') + cut2('46,70,1 52,110,6 48,170,1') }) + print({ k: area('-20,-14! 20,-14! 24,8! -24,8!') }) + g('scale(.56)', nape(KNOT[knot])));
const TOWN = [[-196, 'g', 'one'], [196, 'r', 'two'], [-100, 'r', 'two'], [100, 'g', 'one'], [0, 'y', 'one']];
const kernels = (list) => list.map(([x, y, r]) => area(put('-9,0! -3,-4.5 4,-4 9,0! 4,4 -3,4.5', x, y, 1, 1, r))).join('');
const plank = m => {   // a gate leaf, swung open towards us
  const q = s => put(s, 0, 0, 1, m); let y = '', k = '';
  for (const [x, yy, r] of [[116, 176, 9], [150, 171, 11], [116, 218, 9], [150, 219, 11], [116, 262, 9], [150, 268, 11], [116, 306, 9], [150, 317, 11]]) { y += disc(x * m, yy, r, 10); k += ring(x * m, yy, r, 5, 10); }
  return print({ r: area(q('92,152! 178,136! 178,366! 92,332!')), k: cut(q('90,153,7 180,135,8')) + cut(q('178,132,9 178,370,10')) + cut(q('180,367,9 90,331,8')) + cut(q('92,149,7 92,336,7')) + cut(q('133,146,3.5 133,348,4')) }) + print({ y, k }, .6);
};
const SCENE = {
  good() {
    const roof = sym('0,18! 52,20! 58,34! 96,58 148,92 196,112 236,104! 244,120! 226,146! 0,150!');
    const ribs = cut2('14,40,2 18,90,6 20,132,2') + cut2('44,42,2 58,92,6 64,130,2') + cut2('74,58,2 96,96,6 106,130,2') + cut2('112,82,2 134,106,5 148,130,2') + cut2('152,104,2 172,118,5 188,132,2');
    const wall = print({ w: rect(-212, 146, 424, 240), k: cut2('212,140,8 212,400,9') + cut2('178,190,4 212,190,4') + cut2('178,236,4 212,236,4') + cut2('178,284,4 212,284,4') + cut2('178,332,4 212,332,4') + cut2('196,190,4 196,236,4') + cut2('196,284,4 196,332,4') });
    const K = []; for (let i = 0; i < 9; i++) for (let j = -7; j <= 7; j++) { const t = i / 8, x = j * (11 + t * 24) + (i % 2 ? 9 : 0), y = 344 + i * 31 + Math.abs(j) * (4 - t * 3); if (Math.abs(x) < 78 + t * 260) K.push([x, y, 1.57 - j * (.09 - t * .05)]); }
    const flow = print({ y: sym('0,318! 88,326! 104,352 150,384 214,398 260,402! 260,660! 0,660!'), k: cut2('88,322,7 104,352,9 150,384,9 214,398,9 262,402,8') + cut2('56,352,1 74,392,7 124,430,8 196,446,7 250,448,2') + cut2('26,390,1 44,444,7 96,486,8 170,504,7 250,508,2') + kernels(K) });
    const inside = print({ y: rect(-92, 146, 184, 200), k: kernels([[-74, 168, .3], [-70, 200, -.5], [-78, 232, .8], [-66, 262, -.2], [-80, 292, .5], [74, 172, -.4], [68, 204, .6], [79, 234, -.7], [67, 268, .2], [80, 298, -.5], [-56, 160, 1.2], [54, 162, -1]]) });
    const sleeves = print({ r: area2('18,262! 60,268 92,284! 98,326! 60,336 18,330!'), k: cut2('50,264,4 78,275,8 96,284,6') + cut2('96,327,6 70,337,8 50,338,5') }) + print({ g: area2('84,278! 98,282! 104,328! 88,334!'), k: cut2('83,276,6 99,282,6') + cut2('87,335,6 105,328,6') + cut2('84,275,5 88,336,5') + cut2('98,280,6 104,330,6') }, .7) + hand('hold', 112, 303, 0, -1, 1.1) + hand('hold', -112, 303, 0, 1, 1.1);
    return wall + inside + plank(1) + plank(-1) + sleeves + print({ base: roof, k: roof, over: [['y', ribs], ['w', cut2('0,26,4 48,27,3')]] }) + print({ y: disc(0, 12, 17, 12), k: ring(0, 12, 17, 7, 12) })
      + flow + place(0, 232, .76, head({ ...ROLE_HEAD.zhong, reach: .1, wing: 'none' })) 
      + TOWN.map(([x, ink, knot]) => folk(x, x % 200 ? 622 : 610, ink, knot, 1)).join('');
  },
  bad() {
    const robe = print({ r: sym('0,218! 56,222 116,246 156,300 180,420 190,780! 0,780!'), k: cut2('52,221,5 116,245,10 157,300,10 181,420,10 191,782,9') + cut2('118,280,1 134,316,8 140,362,1') });
    const tail = print({ w: area('146,322! 196,300 208,254 190,216 194,178 218,160! 224,170! 210,186 208,216 226,258 214,314 160,348!'), k: cut('146,320,4 196,299,7 208,254,7 190,216,6 194,178,6 220,158,3') + cut('159,349,4 214,315,7 227,258,7 209,216,6 211,187,5 226,168,3') });
    let cd = '', ck = ''; for (const [x, y] of [[-88, 268], [-46, 262], [0, 259], [46, 262], [88, 268], [-62, 250], [-20, 243], [24, 244], [66, 251]]) { cd += disc(x, y, 21, 14); ck += coin(x, y, 19); }
    const heap = print({ y: cd, k: ck });
    const box = print({ y: area('-124,272! 124,272! 106,414! -106,414!'), k: bar(-132, 272, 132, 272, 11) + cut('-124,266,9 -106,418,9') + cut('124,266,9 106,418,10') + bar(-112, 414, 112, 414, 11) + cut('-98,286,4 -84,400,4') + cut('98,286,4 84,400,4') + bar(-98, 287, 98, 287, 4) + bar(-86, 399, 86, 399, 4) }) + word('税', 0, 340, 98);
    const give = (x, y, k, m, r) => place(x, y, k, arm('w', 'w') + print({ y: disc(62, -8, 20, 14), k: coin(62, -8, 18) }), m, r);
    const fly = [[-170, 196, 16], [-206, 250, 13], [-184, 44, 15], [190, 62, 13], [-212, 128, 10]].map(c => print({ y: disc(...c, 13), k: coin(c[0], c[1], c[2] - 1) })).join('');
    return tail + robe + fly + place(0, 134, 1.5, ratBody()) + heap + box + hand('hold', -84, 272, 4, 1, 1.3) + hand('hold', 84, 272, -4, -1, 1.3)
      + give(-182, 356, .96, 1, -26) + give(186, 362, .96, -1, 26) + TOWN.map(([x, ink, knot]) => folk(x, x % 200 ? 640 : 622, ink === 'r' ? 'w' : ink, knot, 0)).join('');
  },
  // somebody is thrown out of the city. We only see him from behind: nobody in particular, no side given away.
  exile() {
    const hill = print({ g: area('-262,520! -262,372! -226,340 -196,330 -150,364 -112,388 -60,372 -10,408 40,388 84,340 122,302 150,314 176,346 206,308 232,290 262,298! 262,520!'), k: cut('-264,372,8 -226,340,9 -196,330,8 -150,364,8 -112,388,6') + cut('-130,384,2 -60,372,7 -10,408,8 40,388,8 84,340,9 122,302,9 150,314,8 186,360,5') + cut('168,352,2 206,308,8 232,290,9 264,298,9') + cut('112,330,1 124,360,7 122,398,1') + cut('228,318,1 236,348,7 232,388,1') + cut('-202,354,1 -192,380,7 -196,414,1') });
    let bricks = '', teeth = '', tl = '';
    for (let r = 0; r < 9; r++) { const y = 490 + r * 30; bricks += bar(-262, y, 262, y, 3.5); for (let x = -250 + (r % 2 ? 26 : 0); x < 262; x += 52) bricks += bar(x, y, x, y + 30, 3.5); }
    for (let x = -250; x < 262; x += 62) { teeth += rect(x, 450, 36, 42); tl += bar(x, 490, x, 448, 7) + bar(x - 3, 450, x + 39, 450, 7) + bar(x + 36, 448, x + 36, 490, 7); }
    const wall = print({ w: teeth + rect(-262, 490, 524, 290), k: tl + bar(-262, 490, 262, 490, 8) + bricks });
    let sd = '', sk = ''; for (const x of [22, 58, 102, 138]) for (const y of [622, 664, 706]) { sd += disc(x, y, 10, 10); sk += ring(x, y, 10, 5, 10); }
    const arch = '-12,780! -12,640 6,588 42,556 80,546 118,556 154,588 172,640 172,780!';
    const gate = print({ base: area(arch), k: area(arch) }) + print({ r: area('8,780! 8,646 22,604 50,578 76,571! 76,780!') + area('84,780! 84,571! 110,578 138,604 152,646 152,780!') }, .4) + print({ y: sd, k: sk }, .6) + print({ y: ring(66, 690, 12, 5, 12) + ring(94, 690, 12, 5, 12), k: '' }, .4);
    const star = Array.from({ length: 24 }, (_, i) => { const a = i / 24 * Math.PI * 2 - .2, q = i % 2 ? 78 : i % 4 ? 136 : 114; return [-6 + Math.cos(a) * q, 292 + Math.sin(a) * q]; });
    const burst = `<path fill="${INK.y}" stroke="${INK.k}" stroke-width="9" stroke-linejoin="bevel" d="${path(star)}"/>`;
    const leg = print({ g: area('-62,-190! 38,-190! 20,-50! -24,-44!'), k: cut('-64,-192,7 -24,-42,6') + cut('40,-192,7 20,-48,6') + cut('-20,-160,1 -8,-110,5 -6,-66,1') }, .5) + print({ y: area('-30,-56! 26,-62! 26,-36! -26,-30!'), k: cut('-32,-56,5 28,-62,5') + cut('-28,-29,5 28,-36,5') + cut('-30,-58,5 -26,-28,5') + cut('26,-64,5 26,-34,5') }, .5) + boot();
    const back = print({ k: area('-32,-6! -58,20 -60,62! 60,62! 58,20 32,-6!') })
      + print({ y: area('-60,40! -104,30 -150,-10 -176,-52! -214,-20! -190,44 -130,98 -76,116!') + area('60,40! 100,26 140,-18 160,-62! 200,-36! 186,34 132,96 76,116!'), k: cut('-58,40,4 -104,30,9 -150,-10,9 -178,-54,8') + cut('-214,-18,8 -190,44,9 -130,98,9 -76,118,5') + cut('-179,-56,7 -217,-18,7') + cut('58,40,4 100,26,9 140,-18,9 161,-64,8') + cut('201,-34,8 186,34,9 132,96,9 76,118,5') + cut('158,-65,7 204,-34,7') + cut('-166,2,1 -140,34,7 -110,54,1') + cut('158,-6,1 134,28,7 108,46,1') })
      + [[8, 250, 14], [84, 236, -30]].map(([x, y, r]) => place(x, y, 1.2, boot(), 1, r)).join('')
      + print({ y: area('-60,36! 0,26 60,36! 92,92 112,160 124,226! 60,250 0,244 -70,256 -120,226! -112,160 -92,92'), k: cut('-58,36,5 0,26,6 58,36,5') + cut('60,34,6 92,92,10 112,160,10 126,228,9') + cut('-60,34,6 -92,92,10 -112,160,10 -122,228,9') + cut('-122,226,8 -70,257,9 0,245,8 60,251,9 126,226,8') + cut('0,150,2 4,196,8 -2,238,2') + cut('-56,160,1 -62,204,7 -74,238,1') + cut('58,160,1 66,202,7 80,232,1') })
      + print({ g: area('-104,120! 0,134 104,120! 110,142! 0,156 -110,142!'), k: cut('-106,119,6 0,133,7 106,119,6') + cut('-112,143,6 0,157,7 112,143,6') + cut('-30,126,4 -30,152,4') + cut('30,126,4 30,152,4') }, .7)
      + nape(KNOT.wild) + hand('palm', -200, -62, -34, 1, 1.35) + hand('palm', 190, -76, 30, -1, 1.35);
    return hill + burst + place(84, 168, .62, back, 1, 18) + wall + gate + place(-58, 340, 1.85, leg, 1, -114)
      + place(-116, 88, .72, WING.oval(.9) + print({ base: HAT.round.back, k: HAT.round.back }) + print({ base: HAT.round.front, k: HAT.round.front, over: HAT.round.over }) + band(), 1, -24);
  },
  // three votes in a row failed: everybody fights
  chaos() {
    const Y = 232, star = (r, n, f) => path(Array.from({ length: n * 2 }, (_, i) => { const a = i / (n * 2) * Math.PI * 2 - .1, q = i % 2 ? r * f : r * (i % 4 ? 1 : .84); return [Math.cos(a) * q, Y + Math.sin(a) * q]; }));
    const bang = `<path fill="${INK.y}" d="${star(300, 13, .68)}"/><path fill="${INK.r}" stroke="${INK.k}" stroke-width="7" stroke-linejoin="bevel" d="${star(236, 13, .72)}"/>`;
    const limb = (x, y, r, k, ink, m = 1, kind = 'hold') => place(x, y, k, sleeve(ink, 'w') + hand(kind, kind === 'palm' ? 2 : -4, 0, kind === 'palm' ? 90 : 0, 1, 1.5), m, r);
    const kick = (x, y, r, ink, m = 1) => place(x, y, 1.15, print({ [ink]: area('-30,-110! 24,-110! 16,-30! -20,-28!'), k: cut('-31,-112,6 -20,-26,6') + cut('25,-112,6 16,-28,6') + cut('-8,-90,1 -3,-64,5 -3,-40,1') }, .6) + boot(), m, r);
    const who = (n, x, y, r, more) => place(x, y, .66, head({ ...PEOPLE[n - 1], skin: 'w', cheek: true, reach: .68, extra: PEOPLE[n - 1].extra ? EXTRA[PEOPLE[n - 1].extra]('y') : '', ...more }), 1, r);
    let pd = disc(0, Y, 70, 20), pk = '', pc = '';
    for (const a of [-1.5, -.72, 0, .74, 1.5, 2.3, 3.1, 3.9]) {
      const d = 66, r = 39, x = Math.cos(a) * d, y = Y + Math.sin(a) * d, q = []; pd += disc(x, y, r, 16);
      for (let i = -6; i <= 6; i++) { const t = a + i * .21; q.push({ x: x + Math.cos(t) * r, y: y + Math.sin(t) * r, w: 10 - Math.abs(i) * .9 }); }
      pk += cut(q); pc += spiral(x + Math.cos(a) * 9, y + Math.sin(a) * 9, r * .46, { w: 7, turns: 1.1, a: a + .6, dir: Math.cos(a) < 0 ? 1 : -1 });
    }
    const dust = print({ w: pd, k: pk + pc });
    // the three firecrackers of the failed votes have gone off
    const fuse = (x, r) => place(x, Y + 11, 1.6, print({ r: area('-10,-16! 10,-16! 11,28! -11,28!'), k: bar(-11, -16, 11, -16, 4) + bar(-11, -17, -11, 30, 4.5) + bar(11, -17, 11, 30, 5) + bar(-13, 29, 13, 29, 5) + bar(-11, -2, 11, -2, 3) + bar(-11, 16, 11, 16, 3) + cut('0,-17,3.5 -3,-27,4 5,-36,1') }, .6), 1, r);
    const pop = `<path fill="${INK.y}" stroke="${INK.k}" stroke-width="7" stroke-linejoin="bevel" d="${path(Array.from({ length: 26 }, (_, i) => { const a = i / 26 * Math.PI * 2, q = i % 2 ? 51 : i % 4 ? 84 : 71; return [Math.cos(a) * q, Y + Math.sin(a) * q]; }))}"/>` + fuse(-31, -24) + fuse(33, 22) + fuse(0, -2);
    const memo = (x, y, r, k) => place(x, y, k, print({ w: rect(-30, -56, 60, 112), k: box(-30, -56, 60, 112, 7) + bar(-14, -40, -14, 40, 6) + bar(2, -40, 2, 26, 6) + bar(17, -40, 17, 36, 6) }), 1, r);
    // behind the desk: three pairs of feet that used to be officials
    const c1 = cloud(-150, 642, 1.3, 1, 0), c2 = cloud(150, 642, 1.3, -1, 0);
    const desk = g('rotate(-2.5 0 560)', print({ r: rect(-280, 566, 560, 220), k: bar(-280, 580, 280, 580, 7) + cut2('232,600,1 226,660,7 232,760,2') + cut2('66,600,1 60,670,7 66,760,2') }) + print({ y: c1.a + c2.a, k: c1.k + c2.k }, .8)
      + print({ g: rect(-280, 532, 560, 42), k: bar(-280, 530, 280, 530, 10) + bar(-280, 576, 280, 576, 9) + keyPattern(-270, 270, 541, 22, 29) }));
    return bang + limb(-206, 318, -30, .7, 'g') + limb(206, 322, 30, .7, 'y', -1, 'palm')
      + kick(-74, 372, 200, 'g') + kick(6, 396, 178, 'y', -1) + kick(82, 368, 158, 'g', -1)
      + who(3, -166, 236, -76, { eye: ['stare'] }) + who(10, 157, 234, 74, { eye: ['stare'] })
      + who(7, -114, 124, -38, { mouth: 'wail', stache: 'none', beard: 'none' }) + who(5, 116, 122, 38, { mouth: 'wail', eye: ['stare'], brow: 'hook' }) + who(4, 0, 84, -3, { eye: ['stare'], mouth: 'wail', brow: 'hook' })
      + dust + pop + memo(-196, 446, 24, .78) + memo(198, 440, -20, .78) + desk + place(-142, 502, .74, sealBody(), 1, -17) + memo(150, 524, 78, .74) + place(166, 498, .5, hatBody(), 1, 14);
  },
  // the loyal side wins: his straight hat is a shoulder pole, grain on one end, the rat on the other
  goodwin() {
    const clouds = [[-96, -94, .62, 1, 0], [104, -96, .62, -1, 0], [-206, -84, .6, -1, 0], [210, -84, .6, 1, 0]].map(a => { const c = cloud(...a); return print({ y: c.a, k: c.k }); }).join('');
    const robe = print({ r: sym('0,92! 70,96 140,118 190,156! 0,170!'), k: cut2('66,94,5 140,117,10 194,158,9') });
    const rope = print({ k: bar(-164, -50, -164, 6, 5) });
    const rat = place(172, 56, .66, ratBody(), 1, 180) + print({ r: area('150,-10! 194,-10! 206,16! 138,16!'), k: bar(148, -10, 196, -10, 6) + cut('149,-12,6 137,18,6') + cut('195,-12,6 207,18,6') }, .7) + print({ w: area('166,-50! 180,-50! 180,-10! 164,-10!'), k: bar(165, -50, 164, -8, 5) + bar(180, -50, 181, -8, 5) }, .6) + print({ y: rect(158, -46, 30, 9), k: box(158, -46, 30, 9, 4) }, .5);
    return clouds + robe + rope + place(-164, 50, 1, sheafBody()) + g('translate(-6 0)', rat)
      + place(0, 4, .98, WING.bar(1.05) + head({ ...ROLE_HEAD.zhong, eye: ['happy'], wing: 'none', mouth: 'none' }));
  },
  // the schemers win: the mask is off, the seal is his
  badwin() {
    const fire = [[-190, 128, 1.1, 1], [190, 128, 1.1, -1], [-128, 134, .8, -1], [128, 134, .8, 1]].map(a => flame(...a, 'y')).join('');
    const robe = print({ p: sym('0,92! 66,96 136,112 190,150! 0,170!'), k: cut2('60,94,5 136,111,10 194,152,9') });
    const cs = [[-196, -84, 17], [-150, -14, 13], [-204, 2, 14], [204, -4, 14], [150, -96, 12]].map(c => print({ y: disc(...c, 13), k: coin(c[0], c[1], c[2] - 1) })).join('');
    return fire + cs + robe + place(0, 2, .96, head({ ...ROLE_HEAD.xiang, beard: 'none' }))
      + place(-150, 62, .62, mask(), 1, -16) + place(150, 74, .8, sealBody(), 1, 8) + hand('hold', -112, 88, 8, 1, 1.25) + hand('hold', 112, 92, -8, -1, 1.25);
  },
};
// One framing for every phone: full width, and whatever height there is. At 372 x 300 you see 387 of the 720 units.
// All faces, hats and the joke sit inside those 387; taller boxes show more story above (good) or below (the others).
const VIEW = { good: ['-240 -27 480 720', 'Mid'], bad: ['-240 0 480 720', 'Min'], exile: ['-240 0 480 720', 'Min'], chaos: ['-240 0 480 720', 'Min'], goodwin: ['-222 -122 444 246', 'Mid'], badwin: ['-222 -122 444 246', 'Mid'] };
export const scene = memo(kind => svg(VIEW[kind][0], SCENE[kind](), 'scene ' + kind).replace('<svg', `<svg preserveAspectRatio="xMidY${VIEW[kind][1]} slice"`));

// a paperweight with a beast on it: this one is not going anywhere
export const weight = memo((text = '压下') => svg('-84 -66 168 104', g('translate(0 -14) scale(.66)', beastBody('no', -2))
  + print({ base: area('-78,0! -70,-7! 70,-7! 78,0! 78,30! 70,37! -70,37! -78,30!'), k: area('-78,0! -70,-7! 70,-7! 78,0! 78,30! 70,37! -70,37! -78,30!'), over: [['y', bar(-68, 30, 68, 30, 2.5) + bar(-68, 0, -36, 0, 2.5) + bar(36, 0, 68, 0, 2.5)]] })
  + paw(-50, -3, -1) + paw(50, -3) + word(text, 0, 15, 32, 'y'), 'weight', text));

// the player's own two hands on the edge of the desk, always the same
export const hands = memo(ink => svg('-190 -44 380 92', print({ k: rect(-260, 30, 520, 60) }) + [1, -1].map(m => place(-104 * m, 8, 1.2, print({ [ink]: area('-34,24! -74,10 -150,16! -150,80! 24,80! 20,38!'), k: cut('-30,22,5 -74,9,8 -152,15,8') + cut('-52,38,1 -74,48,6 -96,50,1') }) + print({ y: area('-38,10! 16,14! 20,36! -36,34!'), k: cut('-40,9,6 18,13,6') + cut('-38,35,6 22,37,6') + cut('-38,7,5 -36,38,5') + cut('16,11,6 20,40,6') }, .7) + hand('hold', -11, -5, -4, 1, 1.15), m)).join(''), 'hands').replace('<svg', '<svg preserveAspectRatio="xMidYMax slice"'));

// what is in his heart? The person who was looked at opens the robe. Same robe, same face, same light for both answers.
// loyal: one whole red heart between two ears of grain. schemer: a black heart, gnawed through, somebody lives in it.
export const side = memo((camp, n = 0) => {
  const good = camp === 'good';
  const robe = print({ g: sym('0,44! 46,48! 112,76 160,126 200,290! 0,290!'), k: cut2('42,48,5 112,75,10 161,126,10 202,292,9') });
  const shirt = print({ w: sym('0,48! 26,52! 74,104 104,164 96,226 84,290! 0,290!') });
  const lapel = print({ y: area2('18,46! 42,44! 92,100 122,164 112,228 102,292! 78,292! 88,226 98,166 70,108'), k: cut2('43,42,7 93,100,8 123,164,8 113,228,8 103,294,7') + cut2('17,45,6 70,108,7 98,166,7 88,226,7 77,294,6') });
  const sleeves = print({ g: area2('124,206! 150,176 176,168! 196,292! 134,292! 140,250 126,212'), k: cut2('122,208,3 150,175,8 178,166,4') + cut2('126,212,6 140,250,8 134,292,6') }) + print({ w: area2('110,178! 130,164! 150,194! 128,212!'), k: cut2('109,178,6 131,163,6') + cut2('130,162,6 151,195,6') + cut2('151,194,6 127,213,6') + cut2('110,176,6 129,214,6') }, .7) + hand('hold', 110, 168, 24, -1, 1.25) + hand('hold', -110, 168, -24, 1, 1.25);
  const H = '0,-40! 16,-60 42,-66 64,-48 68,-16 50,20 24,48 0,70!';
  const L = '0,-42,9 16,-61,11 43,-67,12 66,-49,12 70,-16,12 51,21,12 24,49,11 0,72,9';
  let heart;
  if (good) heart = ['-6,80 -62,62 -84,6 -66,-52', '6,80 62,62 84,6 66,-52'].map(c => { const [o, k] = ear(c, 12, .2, 9); return edged(o, 'y', 8) + `<path fill="${INK.k}" d="${cut(parse(c).map((p, j) => ({ ...p, w: [7, 5, 4, 1][j] }))) + k}"/>`; }).join('')
    + g('scale(.86)', print({ r: sym(H), k: symcut(L) }) + word('忠', 0, 0, 88));
  else {
    const hole = disc(32, 22, 27, 13);
    const d = area('0,-40! -16,-60 -42,-66 -64,-48 -68,-16 -50,20 -24,48 0,72! 24,52 52,26 68,2! 52,2 44,-10 54,-18 42,-30 52,-40 46,-56 34,-64 16,-60');
    heart = g('scale(.98)', print({ w: area('10,48! 40,66 78,62 96,38 88,16 104,0! 110,8! 100,20 108,42 84,74 40,80 4,66!'), k: cut('10,46,4 40,65,6 78,61,6 95,38,6 87,16,5 106,-2,3') + cut('4,68,5 40,81,6 84,75,6 109,42,6 101,20,5 112,9,3') })
      + print({ base: d, k: d, over: [['w', disc(-22, 34, 5, 7)]] }) + word('奸', -18, -20, 72, 'y')) + `<path fill="${INK.r}" d="${hole}"/>` + place(32, 25, .36, ratBody());
  }
  return svg(n ? '-140 -150 280 420' : '-150 36 300 234', robe + shirt + lapel + g('translate(0 180)', heart) + sleeves + (n ? g('translate(0 -42) scale(.8)', head({ ...PEOPLE[(n - 1) % 10], skin: 'w', cheek: true, reach: .68, extra: PEOPLE[(n - 1) % 10].extra ? EXTRA[PEOPLE[(n - 1) % 10].extra]('r') : '' })) : ''), 'side ' + camp, good ? '忠臣一边' : '奸党一边').replace('<svg', '<svg overflow="visible" preserveAspectRatio="xMidYMax meet"');
});
