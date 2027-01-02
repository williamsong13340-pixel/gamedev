// 界面上的说法：自己看到过的、每一轮的经过、输赢的原因
import { KIND_NAME, CAMP_NAME, POWERS, ROLES, TITLES } from '../core/cards.js';

export const no = s => `${s} 号`;
const NB = '\u00a0';
// 一个人的号码和名字不拆成两行
export const who = (s, name) => `${no(s)}${name ? ` ${name}` : ''}`.replaceAll(' ', NB);
export const list = arr => arr.join('、');
export const titleOf = e => TITLES[e.kind][e.title][0];

// 几道奏折写成一句：良策一道，奸计两道
const NUM = ['', '一道', '两道', '三道'];
export function pile(cards) {
  const n = k => cards.filter(c => c === k).length;
  const [a, b] = [n('good'), n('bad')];
  if (!a || !b) return `${cards.length > 1 ? `${NUM[cards.length]}` : ''}${KIND_NAME[a ? 'good' : 'bad']}`;
  return `${NUM[a]}良策和${NUM[b]}奸计`;
}

// 同伴：写在身份牌上面，按着牌的手挡不住
export function mateText(me, name) {
  if (me.role === 'zhong') return '';
  if (me.lone) return '奸臣知道你是谁，你不知道他们是谁。';
  return `你的同伴：${list(me.mates.map(m => `${who(m.s, name(m.s))}${m.role === 'xiang' ? '（奸相）' : ''}`.replaceAll('（', '\u2060（')))}`;
}

// 自己亲眼看到过的
export function factText(f) {
  switch (f.k) {
    case 'drew': return f.held === undefined ? '' : `你掌印，抽到${pile(f.cards)}，压下了${KIND_NAME[f.cards[f.held]]}，交给 ${no(f.aide)}${pile(f.cards.filter((_, i) => i !== f.held))}。`;
    case 'got': return `你做宰相，${no(f.chair)}给了你${pile(f.cards)}${f.chose !== undefined ? `，你颁布了${KIND_NAME[f.cards[f.chose]]}` : f.veto === 'yes' ? '，都压下了' : ''}。`;
    case 'peek': return `你先看到了接下来的三道：${f.cards.map(c => KIND_NAME[c]).join('、')}。`;
    case 'check': return `你查了 ${no(f.s)}：${f.camp === 'bad' ? '是奸党的人' : '是忠臣'}。`;
    default: return '';
  }
}

// 一轮的经过，给记录页用：[标题, 内容]
export const votesOf = e => { const yes = Object.keys(e.votes || {}).filter(s => e.votes[s]); const nos = Object.keys(e.votes || {}).filter(s => !e.votes[s]); return { yes, nos, text: `${yes.length} 比 ${nos.length}` }; };
export function powerText(e) {
  const p = e.power;
  if (!p) return '';
  switch (p.k) {
    case 'peek': return `${no(e.chair)}先看了接下来的三道奏折。`;
    case 'check': return p.s ? `${no(e.chair)}查了 ${no(p.s)}的底细。` : `${no(e.chair)}要查一个人的底细。`;
    case 'pass': return p.s ? `${no(e.chair)}把大印交给 ${no(p.s)}。` : '';
    case 'exile': return p.s ? `${no(e.chair)}流放了 ${no(p.s)}。` : '';
    default: return '';
  }
}

// 结束以后公开的经过
export function secretText(e) {
  const x = e.secret;
  if (!x) return [];
  const out = [];
  if (x.held !== undefined) {
    const left = x.cards.filter((_, i) => i !== x.held);
    out.push({ s: e.chair, text: `${no(e.chair)}抽到${pile(x.cards)}，压下了${KIND_NAME[x.cards[x.held]]}。`, lie: x.cards[x.held] === 'good' && left.includes('bad') });
    if (x.chose !== undefined) out.push({ s: e.aide, text: `${no(e.aide)}拿到${pile(x.hand)}，颁布了${KIND_NAME[x.hand[x.chose]]}。`, lie: x.hand[x.chose] === 'bad' && x.hand.includes('good') });
    else if (e.veto === 'yes') out.push({ s: e.aide, text: `${no(e.aide)}拿到${pile(x.hand)}，请求都压下。`, lie: false });
  }
  if (x.peek) out.push({ s: e.chair, text: `${no(e.chair)}先看到的三道是${pile(x.peek)}。`, lie: false });
  if (x.camp) out.push({ s: e.chair, text: `${no(e.chair)}查到 ${no(e.power.s)}${x.camp === 'bad' ? '是奸党的人' : '是忠臣'}。`, lie: false });
  return out;
}

export const WHY = { laid: { good: '五道良策都颁布了。', bad: '六道奸计都得逞了。' }, exile: { good: '被流放的正是奸相。' }, elected: { bad: '奸相当上了宰相。' } };
export const WIN = { good: '忠臣获胜', bad: '奸党获胜' };
export const roleText = r => ROLES[r].tip;
export const powerName = k => (k ? POWERS[k].name : '');
export { KIND_NAME, CAMP_NAME, ROLES, TITLES, POWERS };
