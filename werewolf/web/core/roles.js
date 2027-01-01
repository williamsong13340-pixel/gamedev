// 所有身份的资料。引擎只认 id；名字、说明、图标都从这里取。
//
// camp  开局时的阵营：wolf 狼人 / good 好人 / third 第三方
// kind  屠边时算哪一边：wolf / god 神 / folk 民 / third（都不算）
// seen  预言家看到的结果（不写就按 camp：wolf → 狼人，其他 → 好人）
// max   一局最多几张
// night 夜里会被法官叫醒
// once  只在发牌后选一次（第一夜之前，在自己手机上完成）
// tip   一句话说明（发牌时显示），rule 详细规则（图鉴里显示）

export const CAMP_NAME = { wolf: '狼人阵营', good: '好人阵营', third: '第三方' };

export const ROLES = {
  // ---------- 狼人阵营 ----------
  wolf: {
    name: '狼人', camp: 'wolf', kind: 'wolf', max: 4, icon: 'wolf-head', boom: true,
    tip: '每晚选一个人袭击，有同伴就一起选。',
    rule: ['每晚和狼同伴一起选一个人袭击，也可以不袭击，或者袭击自己人。轮到狼人时，手机上会写着同伴是谁、选了谁。',
      '几只狼要选同一个人。选得不一样，手机会提醒你们改；时间到了还不一样，就按多数算，一样多就随机挑一个。',
      '白天发言时可以自爆：自己出局，当天不再投票，直接天黑。'],
  },
  wolfking: {
    name: '狼王', camp: 'wolf', kind: 'wolf', max: 1, icon: 'crowned-skull', boom: true, shoots: true,
    tip: '被投票出局时，可以带走一个人。',
    rule: ['夜里和狼同伴一起袭击。',
      '被投票出局、被猎人射中、或者被自己人袭击出局时，可以带走一名玩家。',
      '被毒死、殉情、决斗出局、梦中死亡或自爆时，不能带人。'],
  },
  whitewolf: {
    name: '白狼王', camp: 'wolf', kind: 'wolf', max: 1, icon: 'moon-claws', boom: true, boomTakes: true,
    tip: '白天发言时可以自爆，并带走一个人。',
    rule: ['夜里和狼同伴一起袭击。',
      '白天发言时可以自爆并带走一名玩家，然后直接天黑。',
      '用其他方式出局时不能带人。'],
  },
  beauty: {
    name: '狼美人', camp: 'wolf', kind: 'wolf', max: 1, icon: 'dagger-rose', noSelfKnife: true,
    tip: '每晚魅惑一个人。你出局时，他跟着出局。',
    rule: ['夜里和狼同伴一起袭击，然后魅惑一名玩家，不能连续两晚魅惑同一人。',
      '狼美人被投票、被枪杀或被毒死时，最后一个被魅惑的人一起出局，而且不能发动技能。',
      '在骑士决斗中出局时，不会带走被魅惑的人。',
      '不能自爆，狼人也不能袭击她。'],
  },
  hidden: {
    name: '隐狼', camp: 'wolf', kind: 'wolf', max: 1, icon: 'sheep', seen: 'good', lone: true, quiet: true,
    tip: '预言家查你是好人。狼人不知道你是谁。',
    rule: ['预言家和守墓人看到的结果都是“好人”，驯熊师和狐狸也发现不了。',
      '夜里不跟狼人一起睁眼，法官会单独叫你。你知道谁是狼人，他们不知道你是谁（可以在规则里改成互相都不知道）。',
      '其他狼人全部出局后，从下一夜开始，由你在自己的回合里袭击。',
      '不能自爆。'],
  },
  seed: {
    name: '种狼', camp: 'wolf', kind: 'wolf', max: 1, icon: 'werewolf', boom: true,
    tip: '整局一次：把被袭击的人变成狼人。',
    rule: ['夜里和狼同伴一起袭击。',
      '整局一次，可以把当晚被袭击的人感染成狼人：他不会死，失去原来的技能，从下一夜开始和狼人一起行动。',
      '天亮时法官会宣布有人被感染，但不说是谁。',
      '如果那个人当晚被守卫守住，感染无效，机会也用掉了。'],
  },
  nightmare: {
    name: '梦魇', camp: 'wolf', kind: 'wolf', max: 1, icon: 'evil-moon', boom: true, night: true,
    tip: '每晚早早行动，让一个人当晚不能用技能。',
    rule: ['每晚恐惧一名玩家，他当晚不能使用技能。不能连续两晚恐惧同一人。魔术师比你先行动，所以不受影响。',
      '如果恐惧到一起袭击的狼同伴，当晚狼人不能袭击。',
      '被恐惧的猎人如果当晚被袭击出局，不能开枪。',
      '然后和狼同伴一起袭击。'],
  },
  gargoyle: {
    name: '石像鬼', camp: 'wolf', kind: 'wolf', max: 1, icon: 'gargoyle', lone: true, night: true,
    tip: '每晚看清一个人的具体身份。你和狼人互不认识。',
    rule: ['每晚单独睁眼，查看一名玩家的具体身份，不能重复查同一人。',
      '和其他狼人互相不认识，夜里不要跟着狼人睁眼。',
      '一起睁眼的狼人全部出局后，从下一夜开始，由你在自己的回合里袭击。',
      '不能自爆。'],
  },
  evilknight: {
    name: '恶灵骑士', camp: 'wolf', kind: 'wolf', max: 1, icon: 'black-knight-helm', noSelfKnife: true,
    tip: '夜里不会死。第一个查你或毒你的人会出局。',
    rule: ['夜里和狼同伴一起袭击。夜里受到的任何伤害都无效，只能在白天让他出局（情侣殉情除外）。',
      '整局一次反伤：预言家查验他，或者女巫毒他，那个人天亮时出局。同一晚又被查又被毒，出局的是预言家。',
      '不能自爆，狼人也不能袭击他。'],
  },

  // ---------- 神职 ----------
  seer: {
    name: '预言家', camp: 'good', kind: 'god', max: 1, icon: 'crystal-ball', night: true,
    tip: '每晚查一个人是好人还是狼人。',
    rule: ['每晚选择一名玩家，得知他是好人还是狼人。'],
  },
  witch: {
    name: '女巫', camp: 'good', kind: 'god', max: 1, icon: 'potion-ball', night: true,
    tip: '一瓶解药救人，一瓶毒药害人，各用一次。',
    rule: ['有一瓶解药和一瓶毒药，整局各用一次，每晚最多用一瓶。',
      '解药没用掉之前，每晚能看到谁被狼人袭击。用掉以后就看不到了。',
      '能不能用解药救自己，由房间规则决定。'],
  },
  hunter: {
    name: '猎人', camp: 'good', kind: 'god', max: 4, icon: 'crossbow', shoots: true,
    tip: '出局时可以带走一个人。被毒死不行。',
    rule: ['被狼人袭击、被投票出局、或者被枪带走时，可以选择带走一名玩家。',
      '被毒死、殉情、被炸死或梦中死亡时，不能开枪。'],
  },
  guard: {
    name: '守卫', camp: 'good', kind: 'god', max: 1, icon: 'bordered-shield', night: true,
    tip: '每晚守护一个人，不能连续两晚守同一人。',
    rule: ['每晚守护一名玩家，让他不被狼人袭击。可以守自己，也可以不守。',
      '不能连续两晚守同一个人。',
      '如果同一晚女巫又对他用了解药，两个效果抵消，他还是会出局。',
      '挡不住毒药和枪。'],
  },
  idiot: {
    name: '白痴', camp: 'good', kind: 'god', max: 1, icon: 'jester-hat',
    tip: '被投票出局时翻牌活下来，但以后不能投票。',
    rule: ['第一次被投票出局时，翻开身份牌留在场上，以后照常发言，但不能再投票。',
      '被袭击、被毒、被枪杀时照常出局。'],
  },
  knight: {
    name: '骑士', camp: 'good', kind: 'god', max: 1, icon: 'mounted-knight',
    tip: '白天可以和一个人决斗一次，查出他是不是狼。',
    rule: ['整局一次：白天发言时翻牌，和一名玩家决斗。',
      '对方是狼人，对方出局，直接天黑。',
      '对方不是狼人，骑士出局，白天继续。'],
  },
  gravekeeper: {
    name: '守墓人', camp: 'good', kind: 'god', max: 1, icon: 'hasty-grave', night: true,
    tip: '每晚得知白天被投出局的人是好人还是狼人。',
    rule: ['从第二夜开始，每晚得知前一个白天被投票出局的人是好人还是狼人。'],
  },
  silencer: {
    name: '禁言长老', camp: 'good', kind: 'god', max: 1, icon: 'silence', night: true,
    tip: '每晚选一个人，他第二天不能说话。',
    rule: ['每晚可以选一名玩家，他第二天只能比手势、不能说话，但可以投票。天亮时法官会宣布。',
      '不能连续两晚禁言同一个人。'],
  },
  dreamer: {
    name: '摄梦人', camp: 'good', kind: 'god', max: 1, icon: 'dream-catcher', night: true,
    tip: '每晚让一个人梦游，他当晚不会受伤。',
    rule: ['每晚必须选一名其他玩家梦游，他当晚不会死，也不知道自己在梦游。',
      '连续两晚选同一个人，他会在梦中死亡，而且不能发动技能。',
      '摄梦人夜里出局时，当晚梦游的人一起出局。'],
  },
  magician: {
    name: '魔术师', camp: 'good', kind: 'god', max: 1, icon: 'top-hat', night: true,
    tip: '夜里交换两个人的号码，一整夜都有效。',
    rule: ['每晚最先行动，可以交换两名玩家的号码（可以包括自己），也可以不换。',
      '当晚所有对其中一人使用的技能，都会落到另一个人身上。天亮后恢复。',
      '每个号码整局只能被交换一次。'],
  },
  psychic: {
    name: '通灵师', camp: 'good', kind: 'god', max: 1, icon: 'third-eye', night: true,
    tip: '每晚看清一个人的具体身份。',
    rule: ['每晚选择一名玩家，得知他的具体身份。'],
  },
  demonhunter: {
    name: '猎魔人', camp: 'good', kind: 'god', max: 1, icon: 'winchester-rifle', night: true,
    tip: '从第二夜起狩猎：猎中狼他死，猎错你死。',
    rule: ['从第二夜开始，每晚可以狩猎一名玩家，也可以不行动。',
      '对方是狼人，天亮时对方出局；不是狼人，天亮时猎魔人出局。',
      '女巫的毒药对猎魔人无效。'],
  },
  crow: {
    name: '乌鸦', camp: 'good', kind: 'god', max: 1, icon: 'raven', night: true,
    tip: '每晚诅咒一个人，他第二天多一票。',
    rule: ['每晚可以诅咒一名玩家，他第二天被投票时多算一票（至少要有一个人投他）。投票前法官会宣布。',
      '不能连续两晚诅咒同一个人。'],
  },
  bear: {
    name: '驯熊师', camp: 'good', kind: 'god', max: 1, icon: 'bear-head',
    tip: '天亮时，如果你身边有狼，熊会咆哮。',
    rule: ['每天天亮时，如果驯熊师还在场，而且左右两边最近的在场玩家里有狼人，法官会宣布“熊咆哮了”。',
      '发现不了隐狼。'],
  },
  fox: {
    name: '狐狸', camp: 'good', kind: 'god', max: 1, icon: 'fox-head', night: true,
    tip: '每晚闻三个相邻的人里有没有狼。',
    rule: ['每晚选一名玩家，得知他和他左右两边的在场玩家里有没有狼人。',
      '如果三个人里没有狼，狐狸以后就不能再用这个技能。',
      '发现不了隐狼。'],
  },
  elder: {
    name: '长老', camp: 'good', kind: 'god', max: 1, icon: 'beard',
    tip: '第一次被狼人袭击不会死。',
    rule: ['第一次被狼人袭击时不会出局，第二次才会。',
      '如果长老是好人弄出局的（投票、女巫毒药、猎人开枪），所有神职从此失去技能。'],
  },

  // ---------- 平民 ----------
  villager: {
    name: '平民', camp: 'good', kind: 'folk', max: 6, icon: 'farmer',
    tip: '没有技能，靠听发言和投票找出狼人。',
    rule: ['没有特殊技能。认真听发言，把狼人投出去。'],
  },

  // ---------- 第三方和会变阵营的 ----------
  cupid: {
    name: '丘比特', camp: 'good', kind: 'god', max: 1, icon: 'cupidon-arrow', once: true,
    tip: '开局选两个人成为情侣，一人出局另一人跟着出局。',
    rule: ['发牌后选两名玩家成为情侣，可以包括自己。情侣会知道对方是谁。',
      '一名情侣出局，另一名立刻殉情，而且不能发动技能。',
      '如果情侣是一狼一好人，他们和丘比特变成第三方：其他人全部出局时，他们获胜。',
      '第三方的两个情侣都出局以后，丘比特回到好人阵营。'],
  },
  wildchild: {
    name: '野孩子', camp: 'good', kind: 'folk', max: 1, icon: 'paw-print', once: true, boom: true,
    tip: '开局选一个榜样。榜样出局，你就变成狼人。',
    rule: ['发牌后选一名玩家当榜样，对方不知道。',
      '榜样还在场时，你是好人。榜样出局后，你变成狼人，从下一夜开始和狼人一起行动，白天也可以自爆。'],
  },
  halfblood: {
    name: '混血儿', camp: 'good', kind: 'folk', max: 1, icon: 'yin-yang', seen: 'good', once: true,
    tip: '开局选一个人，他的阵营赢，你就赢。',
    rule: ['发牌后选一名玩家，他所在的阵营获胜，你就获胜。你不知道他的身份，他也不知道你选了他。',
      '预言家查你永远是好人。'],
  },
  thief: {
    name: '盗贼', camp: 'good', kind: 'folk', max: 1, icon: 'robber', once: true,
    tip: '开局从两张多出来的牌里选一张当身份。',
    rule: ['这一局会多放两张身份牌。发牌后，盗贼从剩下的两张里选一张，成为那个身份。',
      '两张里如果有狼人阵营的牌，必须选狼人阵营的。'],
  },
  jester: {
    name: '小丑', camp: 'third', kind: 'third', max: 1, icon: 'clown',
    tip: '想办法让大家把你投出去，你就赢了。',
    rule: ['没有技能。白天被投票出局，小丑单独获胜，游戏结束。',
      '用其他方式出局就输了。'],
  },
  bomber: {
    name: '炸弹人', camp: 'third', kind: 'third', max: 1, icon: 'unlit-bomb',
    tip: '被投出局时，投你的人全部一起出局。',
    rule: ['被投票出局时，所有投他的人一起出局，而且不能发动技能。',
      '如果这样一来场上没有人了，炸弹人单独获胜。',
      '用其他方式出局时，什么都不会发生。'],
  },
};

export const ROLE_IDS = Object.keys(ROLES);

// 夜里法官叫人的顺序（只叫本局有的）。wolves 表示所有一起袭击的狼人。
// 隐狼和石像鬼不跟大家一起，各有自己的回合：其他狼人都出局以后，也在自己的回合里袭击，所以都排在女巫前面。
export const NIGHT_ORDER = ['magician', 'nightmare', 'dreamer', 'guard', 'gargoyle', 'wolves', 'hidden',
  'witch', 'seer', 'psychic', 'fox', 'demonhunter', 'crow', 'silencer', 'gravekeeper'];

export const roleName = id => (ROLES[id] ? ROLES[id].name : '');
