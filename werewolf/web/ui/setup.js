// 选板子、配身份、改规则。开房间和一部手机玩都用这里
import { html, cls, useState, useRef, useLayoutEffect, Sheet, Switch, Choice } from './lib.js';
import { Icon, Cut, roleIcon } from './art.js';
import { Deck } from './table.js';
import { BOARDS, OTHER_COUNTS, deckCount } from '../core/boards.js';
import { ROLES, ROLE_IDS, CAMP_NAME } from '../core/roles.js';
import { checkDeck } from '../core/engine.js';

export const boardName = (id, n) => (id === 'custom' ? '自己配的身份' : id === 'random' ? '随机身份' : n !== 6 ? `${n} 人局` : (BOARDS.find(b => b.id === id) || BOARDS[0]).name);
export const boardRoles = (id, n, custom) => (id === 'custom' ? custom : id === 'random' ? [] : n === 6 ? (BOARDS.find(b => b.id === id) || BOARDS[0]).roles : OTHER_COUNTS[n]);

// 现在选的板子：一小块预览
export const BoardCard = ({ cfg, onOpen, children }) => html`<section class="patch board-now">
  <div class="line1"><h2>${boardName(cfg.board, cfg.n)}</h2>${onOpen && html`<button class="btn line small" onClick=${onOpen}>换身份和规则</button>`}</div>
  ${cfg.board === 'random' ? html`<p class="hint">开始以后才知道有哪些身份。</p>` : html`<${Deck} list=${deckCount(cfg.roles)} />`}
  ${children}
</section>`;

function Custom({ n, roles, save }) {
  const [deck, setDeck] = useState(roles);
  const count = id => deck.filter(r => r === id).length;
  const set = (id, d) => {
    const i = deck.indexOf(id);
    if (d > 0) setDeck([...deck, id]);
    else if (i >= 0) setDeck([...deck.slice(0, i), ...deck.slice(i + 1)]);
  };
  const bad = checkDeck(deck, n);
  return html`<div class="custom">
    ${['wolf', 'good', 'third'].map(camp => html`<h3>${CAMP_NAME[camp]}</h3><ul>${ROLE_IDS.filter(id => ROLES[id].camp === camp).map(id => html`<li class=${cls(count(id) && 'has')}>
      <${Icon} id=${roleIcon(id)} /><span><b>${ROLES[id].name}</b><small>${ROLES[id].tip}</small></span>
      <button class="step" aria-label=${`减少${ROLES[id].name}`} disabled=${!count(id)} onClick=${() => set(id, -1)}>−</button><i>${count(id)}</i>
      <button class="step" aria-label=${`增加${ROLES[id].name}`} disabled=${count(id) >= ROLES[id].max} onClick=${() => set(id, 1)}>+</button></li>`)}</ul>`)}
    <div class="dock"><p>${bad || '可以开始了。'}</p><button class="btn" disabled=${!!bad} onClick=${() => save(deck)}>就用这副</button></div>
  </div>`;
}

const min = s => (s ? `${s / 60} 分钟` : '不限时');
export function Rules({ rules: r, set, solo }) {
  const pick = (k, text, options, hint) => html`<${Choice} text=${text} hint=${hint} value=${r[k]} set=${v => set({ [k]: v })} options=${options} />`;
  const flip = (k, text, hint) => html`<${Switch} on=${r[k]} set=${v => set({ [k]: v })} text=${text} hint=${hint} />`;
  return html`<div class="rules">
    ${!solo && pick('pace', '夜里怎么进行', [['voice', '闭眼听法官'], ['fast', '一起看手机']], r.pace === 'fast' ? '所有人同时操作，没有技能的人也有一道小题，不用闭眼，快很多。' : '法官一个一个叫，叫到谁谁睁眼看手机。')}
    ${pick('talk', '白天怎么说话', [['turns', '轮流发言'], ['free', '自由讨论']])}
    ${r.talk === 'turns' ? pick('talkSec', '每人发言多久', [[60, '1 分钟'], [90, '1 分半'], [120, '2 分钟'], [0, '不限时']]) : pick('freeSec', '讨论多久', [[180, min(180)], [240, min(240)], [360, min(360)], [0, '不限时']])}
    ${pick('wordsSec', '遗言', [[0, '不要遗言'], [30, '30 秒'], [60, '1 分钟']], '第一夜出局的人、白天被投票出局的人，还有被他们带走的人，都有遗言。')}
    ${pick('nightSec', '夜里每一步多久', [[30, '30 秒'], [45, '45 秒'], [60, '1 分钟'], [0, '不限时']])}
    ${!solo && pick('voteSec', '投票多久', [[20, '20 秒'], [40, '40 秒'], [60, '1 分钟'], [0, '不限时']])}
    ${pick('witchSelf', '女巫能救自己吗', [['first', '只有第一夜'], ['never', '不能'], ['always', '一直可以']])}
    ${pick('win', '狼人怎么算赢', [['city', '好人全部出局'], ['edge', '神职或平民有一边全部出局']])}
    ${flip('parity', '没有悬念时提前结束', '狼人不比好人少，而且好人没有能翻盘的技能，直接算狼人赢。')}
    ${flip('open', '出局时翻开身份')}
    ${flip('n1kill', '第一夜狼人可以袭击')}
    ${flip('hiddenSees', '隐狼知道谁是狼人', '狼人不知道谁是隐狼。关掉以后，隐狼也不知道谁是狼人。')}
    ${!solo && flip('ghost', '出局的人可以看所有身份', '从下一夜开始。')}
  </div>`;
}

export function Setup({ cfg, change, solo, onClose }) {
  const [tab, setTab] = useState('board');
  const [own, setOwn] = useState(false);
  useLayoutEffect(() => { const e = document.querySelector('.sheet-body'); if (e) e.scrollTop = 0; }, [own, tab]); // 换了一页，从头看起
  const { n } = cfg;
  const item = (id, name, text, list) => html`<button class=${cls('board', cfg.board === id && 'on')} aria-pressed=${cfg.board === id} onClick=${() => { if (id === 'custom') setOwn(true); else change({ board: id, n }); }}>
    <b>${name}</b><span>${text}</span>${list && html`<${Deck} list=${list} />`}</button>`;
  if (own) return html`<${Sheet} title=${`自己配 ${n} 个人的身份`} onClose=${() => setOwn(false)}><${Custom} n=${n} roles=${cfg.roles.length ? cfg.roles : boardRoles('classic', n)} save=${roles => { change({ board: 'custom', n, roles }); onClose(); }} /></${Sheet}>`;
  return html`<${Sheet} title="身份和规则" onClose=${onClose}>
    <div class="tabs" role="tablist">${[['board', '身份'], ['rules', '规则']].map(([k, t]) => html`<button role="tab" aria-selected=${tab === k} onClick=${() => setTab(k)}>${t}</button>`)}</div>
    ${tab === 'rules' ? html`<${Rules} rules=${cfg.rules} set=${rules => change({ rules })} solo=${solo} />` : html`<div class="boards">
      <${Choice} text="几个人玩" value=${n} set=${x => change({ n: x, board: ['custom', 'random'].includes(cfg.board) ? 'classic' : cfg.board })} options=${[5, 6, 7, 8, 9, 10].map(x => [x, x])} />
      ${n === 6 ? ['入门', '进阶', '热闹'].map(tag => html`<h3>${tag}</h3>${BOARDS.filter(b => b.tag === tag).map(b => item(b.id, b.name, b.text, deckCount(b.roles)))}`) : item('std', `${n} 人局`, '常用的搭配。', deckCount(OTHER_COUNTS[n]))}
      <h3>其他</h3>
      ${item('random', '随机身份', '每局都不一样，开始以后才知道有哪些身份。')}
      ${item('custom', '自己配', '从 32 个身份里随便选。', cfg.board === 'custom' ? deckCount(cfg.roles) : null)}
    </div>`}
  </${Sheet}>`;
}

// ---------- 身份图鉴 ----------
export function Book({ onClose, only }) {
  const [id, setId] = useState('');
  const ids = only || ROLE_IDS;
  const at = useRef(0); // 看完一个身份，回到列表里刚才的地方
  const box = () => document.querySelector('.sheet-body') || {};
  useLayoutEffect(() => { box().scrollTop = id ? 0 : at.current; }, [id]);
  if (id) {
    const r = ROLES[id];
    return html`<${Sheet} title=${r.name} onClose=${() => setId('')}><article class=${cls('entry', r.camp)}><${Cut} id=${r.icon} /><p class="camp">${CAMP_NAME[r.camp]}</p><p class="lead">${r.tip}</p><ul>${r.rule.map(t => html`<li>${t}</li>`)}</ul></article></${Sheet}>`;
  }
  return html`<${Sheet} title=${only ? '这局有哪些身份' : `${ids.length} 个身份`} onClose=${onClose}>
    ${['wolf', 'good', 'third'].map(camp => { const list = ids.filter(x => ROLES[x].camp === camp); return list.length ? html`<h3>${CAMP_NAME[camp]}</h3><ul class=${cls('book', camp)}>${list.map(x => html`<li><button onClick=${() => { at.current = box().scrollTop; setId(x); }}><${Cut} id=${roleIcon(x)} /><span>${ROLES[x].name}</span></button></li>`)}</ul>` : null; })}
    <p class="hint credit">图标来自 game-icons.net，作者 Lorc、Delapouite 等，CC BY 3.0。</p>
  </${Sheet}>`;
}
