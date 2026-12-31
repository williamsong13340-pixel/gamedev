// 配置（板子）：6 人的现成搭配、其他人数的推荐搭配、随机搭配。
import { ROLES, ROLE_IDS } from './roles.js';

const R = s => s.split(' ').flatMap(x => { const [id, n] = x.split('*'); return Array(+(n || 1)).fill(id); });

// tag：入门 / 进阶 / 热闹
export const BOARDS = [
  { id: 'classic', tag: '入门', name: '预女双神', text: '最经典的六人局，第一次玩选它。', roles: R('wolf*2 seer witch villager*2') },
  { id: 'guard', tag: '入门', name: '守夜人', text: '没有毒药，靠守卫挡刀。', roles: R('wolf*2 seer guard villager*2') },
  { id: 'openhunter', tag: '入门', name: '明牌猎人', text: '出局时翻开身份，节奏快。', roles: R('wolf*2 seer hunter villager*2'), rules: { open: true } },
  { id: 'king', tag: '进阶', name: '狼王追捕', text: '把狼王投出去，他会带走一个人。', roles: R('wolf wolfking seer witch villager*2') },
  { id: 'knight', tag: '进阶', name: '骑士对决', text: '白狼王和骑士，白天随时会出事。', roles: R('wolf whitewolf seer knight guard villager') },
  { id: 'beauty', tag: '进阶', name: '美人心计', text: '狼美人出局，会带走被魅惑的人。', roles: R('wolf beauty seer witch hunter villager') },
  { id: 'nightmare', tag: '进阶', name: '噩梦之夜', text: '梦魇每晚让一个人用不了技能。', roles: R('wolf nightmare seer witch guard villager') },
  { id: 'infect', tag: '进阶', name: '一狼起步', text: '开局只有一只种狼，他能把别人变成狼。', roles: R('seed seer guard hunter villager*2') },
  { id: 'bear', tag: '进阶', name: '熊与隐狼', text: '熊每天早上报信，但闻不出隐狼。', roles: R('wolf hidden bear witch hunter villager') },
  { id: 'evil', tag: '进阶', name: '恶灵古堡', text: '第一个查他或毒他的人会出局。', roles: R('wolf evilknight seer witch hunter villager') },
  { id: 'dream', tag: '进阶', name: '梦中猎魔', text: '摄梦人护人，猎魔人开枪。', roles: R('wolf*2 dreamer demonhunter seer villager') },
  { id: 'magic', tag: '进阶', name: '偷天换日', text: '魔术师夜里换号码，谁中刀说不准。', roles: R('wolf*2 magician seer witch villager') },
  { id: 'clown', tag: '热闹', name: '小丑来了', text: '有人一心想被投出去，别上当。', roles: R('wolf*2 jester seer witch hunter') },
  { id: 'love', tag: '热闹', name: '丘比特之箭', text: '一狼一好人成了情侣，就变成第三方。', roles: R('wolf*2 cupid seer witch villager') },
  { id: 'child', tag: '热闹', name: '野孩子', text: '榜样出局，好人就变成狼。', roles: R('wolf wildchild seer witch hunter villager') },
  { id: 'thief', tag: '热闹', name: '盗贼换牌', text: '八张牌六个人，两张底牌由盗贼挑。', roles: R('wolf*2 thief seer witch hunter guard villager') },
  { id: 'hunters', tag: '热闹', name: '四大猎人', text: '两只狼对四个猎人，第一夜不袭击。', roles: R('wolf*2 hunter*4'), rules: { open: true, n1kill: false } },
];

export const OTHER_COUNTS = {
  5: R('wolf seer witch villager*2'),
  7: R('wolf*2 seer witch hunter villager*2'),
  8: R('wolf*2 wolfking seer witch hunter villager*2'),
  9: R('wolf*3 seer witch hunter villager*3'),
  10: R('wolf*2 wolfking seer witch hunter guard villager*3'),
};

// 随机搭配：先定狼人数量，再抽神职，剩下的是平民，避免冲突的组合
export function randomDeck(n, random = Math.random) {
  const take = (arr, k) => {
    const a = [...arr];
    const out = [];
    while (out.length < k && a.length) out.push(a.splice(Math.floor(random() * a.length), 1)[0]);
    return out;
  };
  const wolves = n <= 5 ? 1 : n <= 8 ? 2 : 3;
  const special = take(['wolfking', 'whitewolf', 'beauty', 'hidden', 'nightmare', 'evilknight', 'gargoyle'], random() < 0.75 ? 1 : 0);
  const pack = [...special, ...Array(wolves - special.length).fill('wolf')];
  const check = take(['seer', 'seer', 'seer', 'psychic', 'fox'], 1);
  const strong = take(['witch', 'witch', 'hunter', 'guard', 'knight', 'demonhunter', 'dreamer'], 1);
  const extra = take(['hunter', 'guard', 'knight', 'idiot', 'bear', 'gravekeeper', 'silencer', 'crow', 'magician', 'elder', 'dreamer', 'cupid', 'wildchild', 'halfblood', 'jester'].filter(x => !strong.includes(x)), n <= 5 ? 0 : n <= 6 ? 1 : 2);
  const deck = [...pack, ...check, ...strong, ...extra];
  while (deck.length < n) deck.push('villager');
  return sortDeck(deck);
}

export const sortDeck = roles => [...roles].sort((a, b) => ROLE_IDS.indexOf(a) - ROLE_IDS.indexOf(b));
export function deckCount(roles) {
  const m = new Map();
  for (const r of sortDeck(roles)) m.set(r, (m.get(r) || 0) + 1);
  return [...m].map(([id, n]) => ({ id, n, role: ROLES[id] }));
}
