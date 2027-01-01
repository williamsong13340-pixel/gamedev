// 界面上的说法：身份的附加信息、出局原因、整局回顾
import { roleName } from '../core/roles.js';

export const no = s => `${s} 号`;
const WAKE = { wolves: '法官叫“狼人”，你就睁眼。', nightmare: '法官叫“梦魇”和“狼人”，你都睁眼。', hidden: '法官叫“隐狼”你才睁眼，叫“狼人”别睁眼。', gargoyle: '法官叫“石像鬼”你才睁眼，叫“狼人”别睁眼。' };
// 最要紧的几条：同伴是谁、情侣是谁、自己变了没有。写在牌的上面，手指按着也挡不住
export const KEY = ['mates', 'secret', 'apart', 'unseen', 'infected', 'wild', 'solo', 'wake', 'lover', 'unlinked', 'pair'];
export const people = (list, name = () => '') => list.map(x => `${no(x.s)}${name(x.s) ? ` ${name(x.s)}` : ''}${x.role && x.role !== 'wolf' ? `（${roleName(x.role)}）` : ''}${x.out ? '（已出局）' : ''}`.replaceAll(' ', '\u00a0').replaceAll('（', '\u2060（')).join('、'); // 一个人的号码、名字、身份不拆成两行

export function factText(f, name) {
  switch (f.k) {
    case 'mates': return `${f.list.length ? `你的狼同伴：${people(f.list, name)}` : f.later ? '' : '没有狼同伴和你一起行动。'}${f.later ? '盗贼选完牌，你会多一个狼同伴。' : ''}`;
    case 'unseen': return `这局有${f.list.map(roleName).join('和')}，你不知道是谁。`;
    case 'secret': return `狼人是：${people(f.list, name)}`;
    case 'apart': return '你和其他狼人互相不认识。';
    case 'wake': return WAKE[f.as];
    case 'solo': return `${f.gone}，由你来袭击。`;
    case 'hit': return `第 ${f.r} 夜${f.s ? `袭击了 ${no(f.s)}。` : '没有袭击。'}`;
    case 'infected': return '你被感染了，现在是狼人。';
    case 'wild': return '你的榜样出局了，你现在是狼人。';
    case 'lover': return `你和 ${no(f.s)}是情侣，一个人出局，另一个人也会出局。`;
    case 'unlinked': return '你没有被丘比特选中。';
    case 'pair': return `情侣是 ${no(f.s[0])}和 ${no(f.s[1])}。`;
    case 'idol': return `你的榜样是 ${no(f.s)}。`;
    case 'host': return `${no(f.s)}的阵营赢，你就赢。`;
    case 'potion': return `解药${f.antidote ? '还在' : '用掉了'}，毒药${f.poison ? '还在' : '用掉了'}。`;
    case 'duel': return f.left ? '决斗的机会还在。' : '决斗已经用掉了。';
    case 'seed': return f.left ? '感染的机会还在。' : '感染已经用掉了。';
    case 'curse': return '长老出局了，你不能再用技能。';
    case 'check': return `第 ${f.r} 夜，${no(f.s)}${f.res === 'role' ? `是${roleName(f.role)}` : { wolf: '是狼人', good: '是好人', near: '和身边的人里有狼人', clear: '和身边的人里没有狼人' }[f.res]}。`;
    default: return '';
  }
}

const WHY = {
  knife: '被狼人袭击', poison: '被毒死', hunt: '被狩猎', reflect: '被反伤', dream: '在梦中死亡', charm: '被魅惑带走', love: '殉情',
  exile: '被投票出局', shot: '被带走', bomb: '被炸死', boom: '自爆', duel: '决斗出局',
};
export const OUT = { night: '夜里出局', exile: '投票出局', shot: '被带走', love: '殉情', charm: '跟着出局', dream: '跟着出局', bomb: '被炸', boom: '自爆', duel: '决斗出局' };

export const WIN = {
  good: ['好人阵营获胜', 'village'], wolf: ['狼人阵营获胜', 'wolf-howl'], lovers: ['情侣获胜', 'cupidon-arrow'],
  jester: ['小丑获胜', 'clown'], bomber: ['炸弹人获胜', 'unlit-bomb'], none: ['没有人获胜', 'hasty-grave'],
};
export const WHYWIN = {
  good: '狼人全部出局。', city: '好人全部出局。', god: '神职全部出局。', folk: '平民全部出局。',
  parity: '剩下的好人不比狼人多，已经没有办法翻盘。', lovers: '其他人全部出局。', jester: '小丑被投票出局。', bomber: '炸弹带走了所有人。', none: '没有人活到最后。',
};

// 一条记录变成一句话；不用说的返回空
export function tell(e) {
  const s = e.s;
  switch (e.k) {
    case 'deal': return e.extra ? `两张底牌是${e.extra.map(roleName).join('和')}` : '';
    case 'steal': return `盗贼（${no(e.a)}）换成了${roleName(e.role)}`;
    case 'link': return `丘比特（${no(e.a)}）让 ${no(s[0])}和 ${no(s[1])}成为情侣`;
    case 'idol': return `野孩子（${no(e.a)}）的榜样是 ${no(s)}`;
    case 'host': return `混血儿（${no(e.a)}）选了 ${no(s)}`;
    case 'swap': return `魔术师交换了 ${no(s[0])}和 ${no(s[1])}`;
    case 'fear': return `梦魇恐惧了 ${no(s)}`;
    case 'dream': return `摄梦人让 ${no(s)}梦游`;
    case 'guard': return `守卫守护了 ${no(s)}`;
    case 'knife': return `${e.split ? '狼人选得不一样，最后' : '狼人'}${s ? `袭击了 ${no(s)}` : '没有袭击'}`;
    case 'infect': return `种狼感染了 ${no(s)}`;
    case 'turned': return `${no(s)}变成了狼人`;
    case 'charm': return `狼美人魅惑了 ${no(s)}`;
    case 'save': return `女巫救了 ${no(s)}`;
    case 'poison': return `女巫毒了 ${no(s)}`;
    case 'check': return `${roleName(e.by)}查了 ${no(s)}：${e.res === 'role' ? roleName(e.role) : e.res === 'wolf' ? '狼人' : '好人'}`;
    case 'sniff': return `狐狸闻了 ${no(s)}：${e.res === 'wolf' ? '附近有狼' : '附近没有狼'}`;
    case 'hunt': return `猎魔人狩猎了 ${no(s)}`;
    case 'hex': return `乌鸦诅咒了 ${no(s)}`;
    case 'hush': return `禁言长老禁言了 ${no(s)}`;
    case 'peace': return '昨晚没有人出局';
    case 'dead': return s.map((x, i) => `${no(x)}${WHY[e.why[i]]}`).join('，');
    case 'growl': return '熊咆哮了';
    case 'nogrowl': return '熊没有咆哮';
    case 'shoot': return `${no(e.a)}发动技能，带走 ${no(s)}`;
    case 'vote': {
      const by = {};
      for (const v in e.votes) (by[e.votes[v]] = by[e.votes[v]] || []).push(v);
      return `${e.pk ? '重新投票' : '投票'}：${Object.keys(by).sort((a, b) => (+b ? by[b].length : 0) - (+a ? by[a].length : 0)).map(t => `${by[t].join('、')} ${+t ? `投 ${no(t)}` : '弃票'}`).join('；')}`;
    }
    case 'idiot': return `${no(s)}是白痴，翻牌留在场上`;
    case 'boom': return s ? `${no(e.a)}自爆，带走 ${no(s)}` : `${no(e.a)}自爆`;
    case 'duel': return `骑士（${no(e.a)}）和 ${no(s)}决斗，${e.res === 'wolf' ? '对方是狼人' : '对方不是狼人'}`;
    case 'wild': return `野孩子（${no(s)}）的榜样出局，变成狼人`;
    default: return '';
  }
}
const DAY = ['peace', 'dead', 'growl', 'nogrowl', 'turned', 'shoot', 'vote', 'idiot', 'boom', 'duel', 'wild'];
export function story(log) {
  const parts = [];
  let cur = null;
  const open = title => { cur = { title, items: [] }; parts.push(cur); };
  for (const e of log) {
    if (e.k === 'night') { open(`第 ${e.r} 夜`); continue; }
    const t = tell(e);
    if (!t) continue;
    if (!cur) open('发牌');
    else if (DAY.includes(e.k) && cur.title === `第 ${e.r} 夜`) open(`第 ${e.r} 天`);
    cur.items.push(t);
  }
  return parts.filter(p => p.items.length);
}
