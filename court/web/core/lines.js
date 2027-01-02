// 主持人的台词。引擎只发出台词的编号（例如 "chair:3"），文字和配音都按编号查。
import { MAX, NEED } from './cards.js';
import { VOICE_MS } from './voice-ms.js';

const LINES = {
  deal: '身份已经发好，请每个人看清自己的身份。',
  dealpass: '请依次传手机，每个人看清自己的身份。',
  begin: '皇上病了，大臣们轮流掌印。',
  chair: n => `${n}号掌印，请提名一位宰相。`,
  talk: '提名以前，大家可以先讨论。',
  named: n => `提名${n}号做宰相。`,
  vote: '请大家投票。',
  hands: '请大家想好，数到三，一起比手势。',
  yes: '投票通过。',
  no1: '投票没有通过。',
  no2: '又没有通过。再有一次，朝局就乱了。',
  chaos: '连续三次没有通过，朝局大乱。最上面的奏折直接颁布。',
  clear: n => `${n}号不是奸相。`,
  isxiang: n => `${n}号正是奸相！`,
  draw: '请掌印的人看三道奏折，压下一道。大家先别说话。',
  issue: '请宰相从两道里选一道颁布。',
  ready: '请把手机放回桌子中间。',
  good: n => `颁布良策，第${n}道。`,
  bad: n => `奸计得逞，第${n}道。`,
  danger: '从现在起，奸相当上宰相，奸党就赢。',
  refuse: '从现在起，宰相可以请求把两道都压下。',
  veto: '宰相想把两道都压下，请掌印的人决定。',
  vetoyes: '两道都压下了。',
  vetono: '掌印的人不同意，请宰相颁布一道。',
  peek: '请掌印的人先看接下来的三道奏折。',
  check: '请掌印的人选一个人，查一查底细。',
  checked: n => `${n}号被查了底细。`,
  pass: '请掌印的人把大印交给一个人。',
  exile: '请掌印的人选一个人流放。',
  exiled: n => `${n}号被流放。`,
  notxiang: '这个人不是奸相，游戏继续。',
  wasxiang: '这个人正是奸相！',
  win_good: '忠臣获胜。',
  win_bad: '奸党获胜。',
  ten: '还剩十秒。',
};

export function lineText(key) {
  const [k, a] = String(key).split(':');
  const t = LINES[k];
  if (!t) return '';
  return typeof t === 'function' ? t(a) : t;
}

export const linesText = keys => keys.map(lineText).join('');

// 每句台词念多久（毫秒）。有配音就用配音的真实长度，没有就按字数估算。
export function lineMs(key) {
  return VOICE_MS[key] || 400 + lineText(key).length * 210;
}

export function allLineKeys() {
  const keys = [];
  for (const [k, t] of Object.entries(LINES)) {
    if (typeof t === 'string') keys.push(k);
    else for (let i = 1; i <= (NEED[k] || MAX); i++) keys.push(`${k}:${i}`);
  }
  return keys;
}
