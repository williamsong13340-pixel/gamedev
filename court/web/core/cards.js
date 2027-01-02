// 身份、奏折、本事：数字和文字都在这里。规则怎么走见 engine.js

export const MIN = 5;
export const MAX = 10;

// 另外总有一个奸相
const SPLIT = { 5: [3, 1], 6: [4, 1], 7: [4, 2], 8: [5, 2], 9: [5, 3], 10: [6, 3] };
export const split = n => ({ zhong: SPLIT[n][0], chen: SPLIT[n][1], xiang: 1 });
export const rolesFor = n => [...Array(SPLIT[n][0]).fill('zhong'), ...Array(SPLIT[n][1]).fill('chen'), 'xiang'];
// 5、6 个人：奸臣和奸相互相认识。7 个人以上：奸臣都认识奸相，奸相不知道谁是奸臣
export const xiangKnows = n => n <= 6;

export const ROLES = {
  zhong: { name: '忠臣', camp: 'good', tip: '推行良策，找出奸相。' },
  chen: { name: '奸臣', camp: 'bad', tip: '保护奸相，推行奸计。' },
  xiang: { name: '奸相', camp: 'bad', tip: '装成忠臣。三道奸计以后，当上宰相就赢。' },
};
export const ROLE_IDS = ['zhong', 'chen', 'xiang'];
export const CAMP_NAME = { good: '忠臣', bad: '奸党' };

// ---------- 奏折 ----------
export const PILE = { good: 6, bad: 11 }; // 一共 17 道
export const NEED = { good: 5, bad: 6 }; // 颁布到这么多就赢
export const DANGER = 3; // 奸计到这么多，奸相当上宰相就赢
export const REFUSE = 5; // 奸计到这么多，宰相可以请求把两道都压下
export const TRIES = 3; // 连续这么多次没通过，朝局大乱
export const HAND = 3;

// 抽到的时候只知道是良策还是奸计；颁布的时候才有名字，这样没法拿名字去对账
export const TITLES = {
  good: [
    ['开仓放粮', '饿肚子的人喝上了粥。'],
    ['修堤防洪', '今年的大水没有进城。'],
    ['兴办学堂', '穷孩子也能识字了。'],
    ['减免赋税', '家家户户松了一口气。'],
    ['平反冤案', '关了三年的人回家了。'],
    ['选拔贤才', '会做事的人有了位置。'],
  ],
  bad: [
    ['加征重税', '连下蛋的母鸡也要交税。'],
    ['卖官鬻爵', '谁给的钱多，谁就当官。'],
    ['大修园林', '国库空了，假山高了。'],
    ['排挤忠良', '说真话的人被赶走了。'],
    ['私通外敌', '边关的地图不见了。'],
    ['克扣军饷', '将士们只剩下稀粥。'],
    ['伪造圣旨', '皇上并不知道这件事。'],
    ['虚报灾情', '赈灾的银子进了自家。'],
    ['私铸钱币', '铜钱一掰就断。'],
    ['强占民田', '农夫的地换了主人。'],
    ['科场舞弊', '状元不会写自己的名字。'],
  ],
};
export const KIND_NAME = { good: '良策', bad: '奸计' };

// ---------- 奸计带来的本事 ----------
// 第几道奸计给什么本事，看人数。都由当时掌印的人来用
const BOARD = {
  small: ['', '', 'peek', 'exile', 'exile', ''],
  middle: ['', 'check', 'pass', 'exile', 'exile', ''],
  large: ['check', 'check', 'pass', 'exile', 'exile', ''],
};
export const powers = n => BOARD[n <= 6 ? 'small' : n <= 8 ? 'middle' : 'large'];
export const POWERS = {
  peek: { name: '先看奏折', text: '掌印的人先看接下来的三道奏折。' },
  check: { name: '查底细', text: '掌印的人看一个人是忠臣还是奸党。' },
  pass: { name: '传印', text: '掌印的人指定下一个掌印的人。' },
  exile: { name: '流放', text: '掌印的人让一个人离开游戏。' },
};
