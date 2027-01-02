// 锣、鼓、惊堂木、拨弦：全部用代码现算，不用录音文件
// 每个函数：(ctx, 接到哪里, 什么时候开始) → 正在响的声源，停的时候用

// 锣：几个互相不成整数倍的音叠在一起，高的先散，低的后散
function gong(ctx, to, at, f, len, vol) {
  return [[1, 1], [1.52, 0.6], [2.03, 0.55], [2.71, 0.34], [3.37, 0.26], [4.19, 0.16], [5.43, 0.1]].map(([k, v], i) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(f * k * 1.025, at);
    o.frequency.exponentialRampToValueAtTime(f * k, at + 0.3);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol * v * 0.42, at + 0.006 + i * 0.004);
    g.gain.exponentialRampToValueAtTime(0.0006, at + len / (1 + i * 0.3));
    o.connect(g).connect(to);
    o.start(at);
    o.stop(at + len);
    return o;
  });
}

let hiss = null; // 一秒杂音，鼓皮和木头都用它
function noise(ctx, to, at, { type, hz, q = 1, len, vol }) {
  if (!hiss || hiss.sampleRate !== ctx.sampleRate) {
    hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  s.buffer = hiss;
  f.type = type;
  f.frequency.value = hz;
  f.Q.value = q;
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0005, at + len);
  s.connect(f).connect(g).connect(to);
  s.start(at, Math.random() * 0.5, len);
  return s;
}
function thump(ctx, to, at, from, hz, len, vol) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.setValueAtTime(from, at);
  o.frequency.exponentialRampToValueAtTime(hz, at + len * 0.35);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0006, at + len);
  o.connect(g).connect(to);
  o.start(at);
  o.stop(at + len);
  return o;
}
// 大鼓
const drum = (ctx, to, at, vol = 0.7) => [thump(ctx, to, at, 170, 62, 0.5, vol), noise(ctx, to, at, { type: 'lowpass', hz: 900, len: 0.07, vol: vol * 0.45 })];
// 惊堂木：啪的一声
const clap = (ctx, to, at, vol = 0.8) => [noise(ctx, to, at, { type: 'bandpass', hz: 1750, q: 0.9, len: 0.055, vol }), thump(ctx, to, at, 420, 190, 0.09, vol * 0.55)];
// 拨一根弦（像古筝）
function pluck(ctx, to, at, hz, vol = 0.34, len = 1.5) {
  const sr = ctx.sampleRate;
  const b = ctx.createBuffer(1, Math.floor(sr * len), sr);
  const d = b.getChannelData(0);
  const n = Math.round(sr / hz);
  const ring = new Float32Array(n);
  let low = 0;
  for (let i = 0; i < n; i++) { low = low * 0.45 + (Math.random() * 2 - 1) * 0.55; ring[i] = low; }
  for (let i = 0; i < d.length; i++) {
    const k = i % n;
    d[i] = ring[k] * Math.min(1, (d.length - i) / 2000);
    ring[k] = (ring[k] + ring[(k + 1) % n]) * 0.4985;
  }
  const s = ctx.createBufferSource();
  const g = ctx.createGain();
  s.buffer = b;
  g.gain.value = vol;
  s.connect(g).connect(to);
  s.start(at);
  return s;
}
const run = (ctx, to, at, notes, gap, vol) => notes.map((hz, i) => pluck(ctx, to, at + i * gap, hz, vol));

// 每句台词配什么声音。这些台词的录音开头留了空白，见 tools/voice.py 的 LEAD
export const FX = {
  begin: (c, o, t) => gong(c, o, t, 98, 3, 0.6),
  yes: (c, o, t) => [...clap(c, o, t, 0.6), ...run(c, o, t + 0.1, [392, 587.3], 0.11, 0.26)],
  no1: (c, o, t) => [...drum(c, o, t, 0.5), ...drum(c, o, t + 0.17, 0.38)],
  no2: (c, o, t) => [...drum(c, o, t, 0.55), ...drum(c, o, t + 0.17, 0.42)],
  chaos: (c, o, t) => [0, 0.14, 0.27, 0.39, 0.5].flatMap((d, i) => drum(c, o, t + d, 0.36 + i * 0.07)),
  good: (c, o, t) => [...clap(c, o, t), ...run(c, o, t + 0.14, [293.7, 392, 440, 587.3], 0.1, 0.3)],
  bad: (c, o, t) => [...clap(c, o, t), ...gong(c, o, t + 0.08, 73, 2.4, 0.55), ...drum(c, o, t + 0.08, 0.6)],
  isxiang: (c, o, t) => gong(c, o, t, 69, 2.6, 0.6),
  wasxiang: (c, o, t) => gong(c, o, t, 104, 2.4, 0.5),
  exiled: (c, o, t) => [...drum(c, o, t, 0.65), ...drum(c, o, t + 0.24, 0.65)],
  win_good: (c, o, t) => [...gong(c, o, t, 131, 3, 0.4), ...run(c, o, t + 0.15, [293.7, 392, 440, 587.3, 784], 0.1, 0.3)],
  win_bad: (c, o, t) => [...gong(c, o, t, 65, 3.4, 0.65), ...drum(c, o, t, 0.6), ...drum(c, o, t + 0.45, 0.5)],
};
