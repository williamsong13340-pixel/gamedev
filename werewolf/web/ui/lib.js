// 界面公用的小工具
import { html, useEffect, useRef } from '../vendor/preact.js';

export { html, render, useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from '../vendor/preact.js';
export const cls = (...a) => a.filter(Boolean).join(' ');

// 本机存东西；有的环境不让存，就先记在网页里，关掉网页才忘
const kept = {};
export const store = {
  get(k, d) { try { const v = k in kept ? kept[k] : localStorage.getItem(`ww.${k}`); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { const t = JSON.stringify(v); try { localStorage.setItem(`ww.${k}`, t); delete kept[k]; } catch (e) { kept[k] = t; } },
  del(k) { delete kept[k]; try { localStorage.removeItem(`ww.${k}`); } catch (e) { /* 同上 */ } },
};

// 画面刚换的半秒里不接受点击，免得连点两下点到了下一步（比如查验结果一闪就没了）
export function useFresh(key, ms = 450) {
  const at = useRef(null);
  if (!at.current || at.current.key !== key) at.current = { key, t: performance.now() };
  return () => performance.now() - at.current.t > ms;
}

// 安卓 App 里会有这个对象
export const native = window.AppNative || null;

// ---------- 提示条 ----------
let showToast = () => {};
export const toast = text => showToast(text);
export const onToast = f => { showToast = f; };

// ---------- 手机的返回键 ----------
// 需要拦住返回键的时候，先在浏览历史里垫一步；按下返回键就会触发 popstate（见 app.js）
export const guard = () => { try { if (!(history.state && history.state.in)) history.pushState({ in: 1 }, ''); } catch (e) { /* 有的网页环境不让用，就算了 */ } };
const sheets = [];
export const closeSheet = () => { const f = sheets[sheets.length - 1]; if (f) f(); return !!f; };

// ---------- 从下面滑出来的面板 ----------
export function Sheet({ title, onClose, children }) {
  const box = useRef(null);
  const close = useRef(null);
  close.current = onClose;
  useEffect(() => {
    const back = document.activeElement;
    if (box.current) box.current.focus();
    const shut = () => close.current();
    const key = e => { if (e.key === 'Escape') shut(); };
    addEventListener('keydown', key);
    sheets.push(shut);
    guard();
    return () => { sheets.splice(sheets.indexOf(shut), 1); removeEventListener('keydown', key); if (back && back.focus) back.focus({ preventScroll: true }); };
  }, []);
  return html`<div class="sheet-wrap" onClick=${e => { if (e.target === e.currentTarget) onClose(); }}>
    <section class="sheet" role="dialog" aria-modal="true" aria-label=${title} tabindex="-1" ref=${box}>
      <header><h2>${title}</h2><button class="x" onClick=${onClose} aria-label="关闭"><svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg></button></header>
      <div class="sheet-body">${children}</div>
    </section>
  </div>`;
}

// 需要再问一次的操作
export function Confirm({ title, text, yes, no = '取消', bad, onYes, onClose }) {
  const ready = useFresh(title, 250); // 刚弹出来的一瞬间不算：没人能这么快看完再点
  return html`<${Sheet} title=${title} onClose=${onClose}>
    ${text && html`<p class="lead">${text}</p>`}
    <div class="row">
      <button class="btn line" onClick=${() => ready() && onClose()}>${no}</button>
      <button class=${cls('btn', bad && 'bad')} onClick=${() => { if (!ready()) return; onClose(); onYes(); }}>${yes}</button>
    </div>
  </${Sheet}>`;
}

export const Switch = ({ on, set, text, hint }) => html`<label class="switch">
  <span><b>${text}</b>${hint && html`<small>${hint}</small>`}</span>
  <input type="checkbox" role="switch" checked=${on} onChange=${e => set(e.target.checked)} /><i aria-hidden="true"></i>
</label>`;

export const Choice = ({ text, hint, value, set, options }) => html`<fieldset class="choice">
  <legend><b>${text}</b>${hint && html`<small>${hint}</small>`}</legend>
  <div>${options.map(([v, t]) => html`<button type="button" class=${cls('chip', v === value && 'on')} aria-pressed=${v === value} onClick=${() => set(v)}>${t}</button>`)}</div>
</fieldset>`;

export const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
