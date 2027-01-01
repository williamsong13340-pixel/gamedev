// 法官的声音：放录好的台词；没加载好就用手机自带的朗读；字幕一直都有
import { lineMs, linesText } from '../core/lines.js';

let ctx = null;
let out = null;
let pack = null; // { INDEX, bytes }
let loading = null;
let wind = null;
const cache = new Map();
let live = []; // 正在放的
let turn = 0;

export function load() {
  if (!loading) {
    loading = import('./voice.js').then(m => {
      const s = atob(m.DATA);
      const bytes = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
      pack = { INDEX: m.INDEX, bytes };
    }).catch(e => { loading = null; console.error(e); });
  }
  return loading;
}

// 能不能出声变了（比如来电话、刷新页面），告诉界面
let changed = () => {};
export const watch = f => { changed = f; return () => { changed = () => {}; }; };

// 浏览器要求：必须在手指点击的时候调用一次，才能出声
export function unlock() {
  const A = window.AudioContext || window.webkitAudioContext;
  if (!A) return;
  if (!ctx) {
    ctx = new A();
    out = ctx.createGain();
    out.connect(ctx.destination);
    ctx.onstatechange = () => changed();
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* 只有苹果有 */ }
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {}); else changed();
}
// 同一个浏览器开了两个法官页面（电脑上重新启动过）：只让刚点过的那个出声，另一个会显示“打开声音”
let bell = null;
try {
  bell = new BroadcastChannel('ww');
  bell.onmessage = () => { if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); };
} catch (e) { /* 有的浏览器没有，或者不让用，不影响别的 */ }
export const claim = () => { if (bell) bell.postMessage(1); };
export const audible = () => (ctx ? ctx.state === 'running' : !(window.AudioContext || window.webkitAudioContext));

function clip(key) {
  if (cache.has(key)) return cache.get(key);
  const at = pack && pack.INDEX[key];
  if (!at) return Promise.resolve(null);
  const buf = pack.bytes.slice(at[0], at[0] + at[1]).buffer;
  const p = new Promise(ok => { ctx.decodeAudioData(buf, ok, () => ok(null)); });
  cache.set(key, p);
  return p;
}

export function hush() {
  turn++;
  for (const s of live) try { s.stop(); } catch (e) { /* 已经停了 */ }
  live = [];
  if (window.speechSynthesis) speechSynthesis.cancel();
}

// lines 从 ago 毫秒以前就该开始念了（刷新页面或者网络慢的时候会大于 0）
export async function speak(lines, ago = 0) {
  hush();
  if (!ctx || !lines.length) return;
  const mine = turn;
  const t0 = performance.now() - ago;
  const wait = load();
  if (!pack) await Promise.race([wait, new Promise(r => { setTimeout(r, 1500); })]);
  if (mine !== turn) return;
  if (!pack) { read(linesText(lines)); return; }
  const bufs = await Promise.all(lines.map(clip));
  if (mine !== turn) return;
  const base = ctx.currentTime;
  const passed = performance.now() - t0;
  let at = 0;
  lines.forEach((k, i) => {
    const b = bufs[i];
    const lead = at - passed;
    at += lineMs(k) + 120;
    if (!b || lead < -b.duration * 1000 * 0.6) return;
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.connect(out);
    s.start(base + Math.max(0, lead) / 1000, lead < -300 ? -lead / 1000 : 0);
    live.push(s);
  });
}

function read(text) {
  const syn = window.speechSynthesis;
  if (!syn) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-CN';
  const v = syn.getVoices().find(x => /zh[-_](CN|Hans)|cmn/i.test(x.lang));
  if (v) u.voice = v;
  u.rate = 0.95;
  syn.speak(u);
}

// 夜里的风声：盖住点屏幕和挪动的声音
export function night(on) {
  if (!ctx) return;
  if (!wind) {
    if (!on) return;
    const len = ctx.sampleRate * 5;
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    let v = 0;
    for (let i = 0; i < len; i++) { v = v * 0.985 + (Math.random() * 2 - 1) * 0.06; d[i] = v; }
    for (let i = 0; i < 4000; i++) { const k = i / 4000; d[i] = d[i] * k + d[len - 4000 + i] * (1 - k); }
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.loop = true;
    src.loopEnd = (len - 4000) / ctx.sampleRate;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 420;
    band.Q.value = 0.7;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    for (const [hz, depth, to] of [[0.07, 190, band.frequency], [0.11, 0.25, null]]) {
      const lfo = ctx.createOscillator();
      const amt = ctx.createGain();
      lfo.frequency.value = hz;
      amt.gain.value = depth;
      lfo.connect(amt);
      if (to) amt.connect(to);
      lfo.start();
    }
    src.connect(band);
    band.connect(gain);
    gain.connect(ctx.destination);
    src.start();
    wind = gain;
  }
  wind.gain.setTargetAtTime(on ? 0.5 : 0, ctx.currentTime, on ? 1.6 : 0.5);
}
