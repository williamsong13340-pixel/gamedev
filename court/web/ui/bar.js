// 最上面一条：第几轮，房主的暂停、跳过，菜单
import { html, useState, useEffect, useRef, toast, Confirm } from './lib.js';
import * as art from './art.js';
import { Art } from './table.js';

const Tool = ({ k, text, onClick }) => html`<button class="tool" onClick=${onClick}><${Art} svg=${art.sign(k)} kind="sign" />${text}</button>`;

// 跳过会怎样，每一步不一样
const SKIP = { deal: '还没看身份的人，这一步直接过去。', name: '会随机提名一个人。', vote: '还没投的人算反对。', draw: '会随机压下一道。', issue: '会随机颁布一道。', veto: '算不同意。', peek: '掌印的人还没看的话，这一步直接过去。', told: '掌印的人还没看的话，这一步直接过去。', check: '会随机查一个人。', pass: '按座位顺序，由下一个人掌印。', exile: '会随机流放一个人。' };
export function TopBar({ title, g, run, noskip, onMenu }) {
  const [ask, setAsk] = useState(null); // 正在问要不要跳过哪一步
  const last = useRef(0);
  const skip = at => { if (Date.now() - last.current > 900) { last.current = Date.now(); run('skip', { at }); } }; // 连点两下只算一下
  const risk = g && g.step && SKIP[g.step.id];
  useEffect(() => { if (ask && g && g.at !== ask.at) { setAsk(null); toast('已经到下一步了，不用跳过'); } }, [g && g.at]);
  return html`<header class="bar"><h1>${title}</h1><div>
    ${run && g && !g.over && html`<${Tool} k=${g.paused ? 'play' : 'pause'} text=${g.paused ? '继续' : '暂停'} onClick=${() => run(g.paused ? 'resume' : 'pause')} />
      ${!g.paused && !noskip && html`<${Tool} k="skip" text="跳过" onClick=${() => (risk ? setAsk({ at: g.at, text: risk }) : skip(g.at))} />`}`}
    <${Tool} k="menu" text="菜单" onClick=${onMenu} /></div>
    ${ask && html`<${Confirm} title="跳过这一步？" text=${ask.text} yes="跳过" onYes=${() => skip(ask.at)} onClose=${() => setAsk(null)} />`}
  </header>`;
}
