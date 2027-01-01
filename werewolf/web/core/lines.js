// 法官的台词。引擎只发出台词的编号（例如 "speak:3"），文字和配音都按编号查。
import { ROLES, NIGHT_ORDER } from './roles.js';
import { VOICE_MS } from './voice-ms.js';

export const MAX_SEATS = 10;

const CALL = {
  magician: ['魔术师请睁眼，请选择要交换的两个号码。', '魔术师请闭眼。'],
  nightmare: ['梦魇请睁眼，请选择要恐惧的人。', '梦魇请闭眼。'],
  dreamer: ['摄梦人请睁眼，请选择今晚梦游的人。', '摄梦人请闭眼。'],
  guard: ['守卫请睁眼，请选择要守护的人。', '守卫请闭眼。'],
  gargoyle: ['石像鬼请睁眼，请选择要查看的人。', '石像鬼请闭眼。'],
  wolves: ['狼人请睁眼，请选择要袭击的人。', '狼人请闭眼。'],
  hidden: ['隐狼请睁眼，请看手机。', '隐狼请闭眼。'],
  witch: ['女巫请睁眼，请选择要不要用药。', '女巫请闭眼。'],
  seer: ['预言家请睁眼，请选择要查验的人。', '预言家请闭眼。'],
  psychic: ['通灵师请睁眼，请选择要查看的人。', '通灵师请闭眼。'],
  fox: ['狐狸请睁眼，请选择要闻的人。', '狐狸请闭眼。'],
  demonhunter: ['猎魔人请睁眼，请选择要不要狩猎。', '猎魔人请闭眼。'],
  crow: ['乌鸦请睁眼，请选择要诅咒的人。', '乌鸦请闭眼。'],
  silencer: ['禁言长老请睁眼，请选择要禁言的人。', '禁言长老请闭眼。'],
  gravekeeper: ['守墓人请睁眼，请查看手机上的结果。', '守墓人请闭眼。'],
};

const LINES = {
  deal: '身份牌已经发好，请每个人看清自己的身份。',
  dealpass: '请依次传手机，每个人看清自己的身份。',
  link: '丘比特已经选好了情侣，请每个人再看一次手机。',
  night: '天黑了，请闭眼。',
  first_wolves: '狼人请睁眼，先互相认识一下，再选择要袭击的人。',
  meet: '狼人请睁眼，互相认识一下。',
  look_wolves: '狼人请睁眼，请看手机。',
  stay_hidden: '隐狼请继续闭眼。',
  stay_gargoyle: '石像鬼请继续闭眼。',
  stay_both: '隐狼和石像鬼请继续闭眼。',
  nightfast: '天黑了，请每个人在手机上行动。',
  wave: '请继续看手机，还有下一步。',
  dawn: '天亮了，请睁眼。',
  dawnfast: '天亮了。',
  peace: '昨晚是平安夜，没有人死亡。',
  died: n => `昨晚，${n}号玩家死亡。`,
  deaths: n => `昨晚，有${n}名玩家死亡。`,
  num: n => `${n}号玩家。`,
  infected: '昨晚有人被感染，请每个人看一眼自己的身份。',
  growl: '今天早上，熊咆哮了。',
  nogrowl: '今天早上，熊没有咆哮。',
  hush: n => `${n}号玩家今天被禁言。`,
  hex: n => `${n}号玩家被乌鸦诅咒，多算一票。`,
  check: n => `请${n}号玩家看手机。`,
  shoot: n => `${n}号玩家发动技能。`,
  out: n => `${n}号玩家出局。`,
  also: n => `${n}号玩家跟着出局。`,
  words: n => `请${n}号玩家发表遗言。`,
  talk: '现在开始发言。',
  speak: n => `请${n}号玩家发言。`,
  free: '现在开始自由讨论。',
  vote: '发言结束，请投票。',
  exile: n => `${n}号玩家被投票出局。`,
  tie: '平票。',
  pk: '请平票的玩家再发言一次。',
  revote: '请重新投票。',
  tie2: '还是平票，今天没有人出局。',
  tie0: '平票，今天没有人出局。',
  novote: '没有人投票，今天没有人出局。',
  idiot: n => `${n}号玩家是白痴，翻牌留在场上。`,
  bomb: '炸弹爆炸了。',
  elder: '长老出局，神职失去技能。',
  boom: n => `${n}号玩家自爆。`,
  duel: n => `${n}号玩家是骑士，发起决斗。`,
  duelwin: '决斗成功，对方是狼人。',
  duellose: '决斗失败，对方不是狼人。',
  over: '游戏结束。',
  win_good: '好人阵营获胜。',
  win_wolf: '狼人阵营获胜。',
  win_lovers: '情侣获胜。',
  win_jester: '小丑获胜。',
  win_bomber: '炸弹人获胜。',
  win_none: '没有人获胜。',
  ten: '还剩十秒。',
  pause: '游戏暂停。',
  resume: '游戏继续。',
  hello: '你好，我是法官。准备好就开始吧。',
};

for (const id of NIGHT_ORDER) {
  LINES[`open_${id}`] = CALL[id][0];
  LINES[`close_${id}`] = CALL[id][1];
}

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
    else if (k === 'deaths') for (let i = 2; i <= MAX_SEATS; i++) keys.push(`${k}:${i}`);
    else for (let i = 1; i <= MAX_SEATS; i++) keys.push(`${k}:${i}`);
  }
  return keys;
}

// 夜里叫人时，界面上显示的名字
export const stepName = id => (id === 'wolves' ? '狼人' : ROLES[id] ? ROLES[id].name : '');
