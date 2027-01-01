// 每个身份和互相影响的规则，一条一条测
import test from 'node:test';
import assert from 'node:assert/strict';
import { table, night, day, go, out, win } from './kit.js';
import { rng, seed4 } from './bots.js';
import { newGame, answer, dayAct, dayPower, skip, tick, view, pause, resume, waiting } from '../web/core/engine.js';
import { factText } from '../web/ui/words.js';

const eq = assert.deepEqual;
const asked = (t, k) => t.asked.filter(a => a.k === k);

test('狼人袭击、女巫救人、守卫守护', () => {
  eq(out(night(table('wolf wolf seer witch villager villager'), { knife: 5 })), [5]);
  const t = night(table('wolf wolf seer witch villager villager'), { knife: 5, witch: 'save' });
  eq(out(t), []); assert(t.said.includes('peace'));
  eq(out(night(table('wolf wolf seer guard villager villager'), { knife: 5, guard: 5 })), []);
});
test('又守又救，还是会出局；守卫挡不住毒药', () => {
  eq(out(night(table('wolf wolf witch guard villager villager'), { knife: 5, guard: 5, witch: 'save' })), [5]);
  eq(out(night(table('wolf wolf witch guard villager villager'), { knife: 'skip', guard: 5, witch: 5 })), [5]);
});
test('守卫不能连续两晚守同一人；女巫每晚只能用一瓶、每瓶只能用一次', () => {
  const t = night(table('wolf wolf witch guard villager villager villager'), { knife: 5, guard: 6, witch: 'save' });
  day(t);
  night(t, { knife: 5, guard: 5 });
  assert(!asked(t, 'guard')[0].from.includes(6));
  const w = asked(t, 'witch')[0];
  assert(!w.btns.includes('save')); assert.equal(w.title, '解药已经用掉了');
  eq(out(t), []);
});
test('女巫第一夜能自救，第二夜不能；可以改成一直不能', () => {
  eq(out(night(table('wolf wolf witch seer villager villager'), { knife: 3, witch: 'save' })), []);
  assert(!asked(night(table('wolf wolf witch seer villager villager'), { knife: 3 }), 'witch')[0].btns.includes('') );
  const never = night(table('wolf wolf witch seer villager villager', { witchSelf: 'never' }), { knife: 3 });
  assert(!asked(never, 'witch')[0].btns.includes('save')); eq(out(never), [3]);
  const t = night(table('wolf wolf witch seer villager villager'), {}); day(t); night(t, { knife: 3 });
  assert(!asked(t, 'witch')[0].btns.includes('save'));
});
test('猎人被袭击能开枪，被毒不能；没有技能的人出局也要看手机', () => {
  eq(out(night(table('wolf wolf hunter witch villager villager'), { knife: 3, shoot: 1 })), [1, 3]);
  const t = night(table('wolf wolf hunter witch villager villager'), { witch: 3 });
  eq(out(t), [3]); assert.equal(asked(t, 'shoot').length, 0); assert.equal(asked(t, 'dead').length, 1);
  assert.equal(asked(night(table('wolf wolf hunter witch villager villager'), { knife: 5 }), 'dead').length, 1);
});
test('先判胜负再开枪：猎人是最后一个好人时，不能翻盘', () => {
  const t = night(table('wolf wolf hunter villager villager villager'), { knife: 4 }); day(t, { 1: 5, 2: 5 });
  night(t, { knife: 6 }); // 只剩两只狼和猎人
  assert.equal(win(t), null);
  day(t); night(t, { knife: 3, shoot: 1 });
  assert.equal(win(t), 'wolf'); eq(t.g.over.why, 'city'); assert(t.g.p[1].alive);
});
test('狼王被投出局能带人，自爆不能；白狼王自爆能带人', () => {
  let t = night(table('wolf wolfking seer witch villager villager')); day(t, { 1: 2, 3: 2, 4: 2 }, { shoot: 3 }); eq(out(t), [2, 3]);
  t = night(table('wolf wolfking seer witch villager villager')); dayAct(t.g, 2, 'boom', 0, t.now); const r = t.g.round; go(t, { shoot: 3 }, g => g.round > r); eq(out(t), [2]); assert(!t.said.includes('vote'));
  t = night(table('wolf whitewolf seer witch villager villager')); dayAct(t.g, 2, 'boom', 3, t.now); go(t, {}, g => g.round > 1); eq(out(t), [2, 3]);
});
test('狼美人：投票出局带走被魅惑的人，他不能开枪；决斗出局不带人；不能自爆，狼也不能袭击她', () => {
  let t = night(table('wolf beauty seer hunter villager villager'), { charm: 4 });
  assert(!asked(t, 'knife')[0].from.includes(2)); assert.equal(dayPower(t.g, 2), null);
  day(t, { 1: 2, 3: 2, 5: 2 }, { shoot: 1 }); eq(out(t), [2, 4]);
  t = night(table('wolf beauty seer knight villager villager'), { charm: 5 }); dayAct(t.g, 4, 'duel', 2, t.now); go(t, {}, g => g.round > 1); eq(out(t), [2]);
  t = night(table('wolf beauty seer witch villager villager'), { charm: 5, witch: 2 }); eq(out(t), [2, 5]);
});
test('隐狼：预言家看是好人，熊和狐狸闻不到；同伴不知道他，他知道同伴；同伴出局后由他袭击', () => {
  let t = night(table('wolf hidden seer bear villager villager'), { seer: 2 });
  assert.equal(asked(t, 'told')[0].show.res, 'good');
  assert(!JSON.stringify(view(t.g, 1).me.facts).includes('"s":2')); assert(JSON.stringify(view(t.g, 2).me.facts).includes('"s":1'));
  t = night(table('villager hidden bear villager wolf villager')); assert(t.said.includes('nogrowl'));
  t = night(table('hidden wolf seer witch villager villager')); day(t, { 3: 2, 4: 2, 5: 2 }); night(t, { knife: 5 });
  eq(asked(t, 'knife').map(a => a.s), [1]); eq(out(t), [2, 5]);
});
test('种狼：感染以后不死，变成狼人；守卫守住就感染失败，机会用掉', () => {
  let t = night(table('seed seer guard hunter villager villager'), { knife: 2, infect: 'yes' });
  eq(out(t), []); assert.equal(t.g.p[2].camp, 'wolf'); assert.equal(t.g.p[2].role, 'wolf'); assert(t.said.includes('infected')); assert.equal(asked(t, 'recheck').length, 6);
  day(t); night(t, { knife: 5 }); eq(asked(t, 'knife').map(a => a.s), [1, 2]); eq(out(t), [5]); assert.equal(asked(t, 'infect').length, 0);
  t = night(table('seed seer guard hunter villager villager'), { knife: 2, infect: 'yes', guard: 2 }); assert.equal(t.g.p[2].camp, 'good'); assert(t.g.mem.infected);
});
test('梦魇：被恐惧的预言家不能查；恐惧同伴狼人不能袭击；被恐惧的猎人不能开枪；不能连续恐惧同一人', () => {
  let t = night(table('wolf nightmare seer witch guard villager'), { nightmare: 3 });
  assert.equal(asked(t, 'seer').length, 0); assert.equal(asked(t, 'idle').length, 1);
  day(t); night(t); assert(!asked(t, 'nightmare')[0].from.includes(3));
  t = night(table('wolf nightmare seer witch guard villager'), { nightmare: 1, knife: 6 }); assert.equal(asked(t, 'knife').length, 0); eq(out(t), []);
  t = night(table('wolf nightmare seer hunter guard villager'), { nightmare: 4, knife: 4, shoot: 1 }); eq(out(t), [4]);
});
test('石像鬼：看到具体身份，和狼人互不认识，狼人全出局后由他袭击', () => {
  const t = night(table('wolf gargoyle seer witch villager villager'), { gargoyle: 3 });
  assert.equal(asked(t, 'told')[0].show.role, 'seer'); assert(!JSON.stringify(view(t.g, 1).me.facts).includes('"s":2')); assert(!JSON.stringify(view(t.g, 2).me.facts).includes('"s":1'));
  day(t, { 3: 1, 4: 1, 5: 1 }); night(t, { knife: 5 }); eq(asked(t, 'knife').map(a => a.s), [2]); eq(out(t), [1, 5]);
});
test('恶灵骑士：夜里不死；预言家查他或女巫毒他会出局，只反伤一次，同时发生算预言家', () => {
  eq(out(night(table('wolf evilknight seer witch villager villager'), { seer: 2 })), [3]);
  eq(out(night(table('wolf evilknight seer witch villager villager'), { witch: 2 })), [4]);
  eq(out(night(table('wolf evilknight seer witch villager villager'), { seer: 2, witch: 2 })), [3]);
  const t = night(table('wolf evilknight seer witch villager villager'), { witch: 2 }); day(t); night(t, { seer: 2 }); eq(out(t), [4]);
});
test('恶灵骑士夜里只会殉情：摄梦人当晚出局、狼美人当晚被毒，都带不走他；白天照样会跟着出局', () => {
  eq(out(night(table('wolf evilknight dreamer seer villager villager villager'), { dreamer: 2, knife: 3 })), [3]);
  eq(out(night(table('beauty evilknight seer witch villager villager villager'), { charm: 2, witch: 1 })), [1]);
  const t = night(table('beauty evilknight seer witch villager villager villager'), { charm: 2 }); day(t, { 3: 1, 4: 1, 5: 1 }); eq(out(t), [1, 2]);
  eq(out(night(table('wolf evilknight cupid seer villager villager villager'), { cupid: [2, 4], knife: 4 })), [2, 4]);
});
test('白痴：第一次被投出局翻牌留下，以后不能投票', () => {
  const t = night(table('wolf wolf seer idiot villager villager')); day(t, { 1: 4, 2: 4, 5: 4 }); eq(out(t), []); assert.equal(t.g.p[4].shown, 'idiot');
  night(t); day(t, { 1: 4, 2: 4 }); assert(!asked(t, 'vote').some(a => a.s === 4)); eq(out(t), [4]);
});
test('骑士：决斗赢了直接天黑；输了自己出局，白天继续；只能一次', () => {
  let t = night(table('wolf wolf knight witch villager villager')); dayAct(t.g, 3, 'duel', 1, t.now); go(t, {}, g => g.round > 1); eq(out(t), [1]); assert(!t.said.includes('vote')); assert.equal(dayPower(t.g, 3), null);
  t = night(table('wolf wolf knight witch villager villager')); dayAct(t.g, 3, 'duel', 5, t.now); day(t, { 4: 1, 5: 1, 6: 1 }); eq(out(t), [1, 3]);
});
test('守墓人第二夜起知道被投出局的人是好是坏', () => {
  const t = night(table('wolf wolf gravekeeper witch villager villager')); assert.equal(asked(t, 'gravekeeper').length, 0);
  day(t, { 3: 1, 4: 1, 5: 1 }); night(t); assert.match(asked(t, 'gravekeeper')[0].title, /1 号是狼人/);
});
test('禁言长老：第二天那个人不发言，但可以投票', () => {
  const t = night(table('wolf wolf silencer witch villager villager', { talk: 'turns' }), { silencer: 5 }); assert(t.said.includes('hush:5'));
  day(t, { 5: 1 }); assert(!asked(t, 'speak').some(a => a.s === 5)); assert(asked(t, 'vote').some(a => a.s === 5));
});
test('摄梦人：梦游的人不死；连续两晚会死；摄梦人出局时一起出局', () => {
  let t = night(table('wolf wolf dreamer witch villager villager'), { dreamer: 5, knife: 5 }); eq(out(t), []);
  day(t); night(t, { dreamer: 5 }); eq(out(t), [5]);
  eq(out(night(table('wolf wolf dreamer witch villager villager'), { dreamer: 5, knife: 3 })), [3, 5]);
});
test('魔术师：袭击和查验都落到换过去的人身上；号码只能换一次', () => {
  const t = night(table('wolf wolf magician seer villager villager'), { magician: [1, 5], knife: 5, seer: 5 }); eq(out(t), [1]); assert.equal(asked(t, 'told')[0].show.res, 'wolf');
  day(t); night(t); assert(!asked(t, 'magician')[0].from.some(s => s === 1 || s === 5));
});
test('猎魔人：第二夜起，猎中狼他死，猎错自己死；毒药无效', () => {
  let t = night(table('wolf wolf demonhunter witch villager villager'), { witch: 3 }); eq(out(t), []); assert.equal(asked(t, 'demonhunter').length, 0);
  day(t); night(t, { demonhunter: 1 }); eq(out(t), [1]);
  t = night(table('wolf wolf demonhunter witch villager villager')); day(t); night(t, { demonhunter: 5 }); eq(out(t), [3]);
});
test('乌鸦：被诅咒的人多一票', () => {
  const t = night(table('wolf wolf crow witch villager villager'), { crow: 1 }); day(t, { 3: 1, 2: 4 }); eq(out(t), [1]); assert(t.said.includes('hex:1'));
});
test('驯熊师和狐狸', () => {
  assert(night(table('wolf bear villager wolf seer villager')).said.includes('growl')); assert(night(table('villager bear villager wolf wolf villager')).said.includes('nogrowl'));
  const t = night(table('wolf wolf villager fox villager villager'), { fox: 4 }); assert.equal(asked(t, 'told')[0].show.res, 'clear'); day(t); night(t, { fox: 1 }); assert.equal(asked(t, 'fox').length, 0);
});
test('长老：第一次袭击不死；被投出局后神职失去技能', () => {
  let t = night(table('wolf wolf elder witch villager villager'), { knife: 3 }); eq(out(t), []); day(t); night(t, { knife: 3 }); eq(out(t), [3]);
  t = night(table('wolf wolf elder seer villager villager')); day(t, { 1: 3, 2: 3, 5: 3 }); night(t); assert.equal(asked(t, 'seer').length, 0);
});
test('丘比特：情侣一起出局；一狼一好人时是第三方，别人全出局才赢', () => {
  let t = night(table('wolf wolf cupid seer witch villager'), { cupid: [4, 6], knife: 4 }); eq(out(t), [4, 6]);
  t = night(table('wolf wolf cupid seer witch villager'), { cupid: [1, 6], knife: 4 }); day(t, { 1: 2, 6: 2, 3: 2 }); assert.equal(win(t), null); night(t, { knife: 5 }); assert.equal(win(t), 'lovers'); eq(t.g.over.seats, [1, 3, 6]);
});
test('开局要选人的板子，其他人也要点一下', () => {
  const t = night(table('wolf wolf cupid seer witch villager')); eq(asked(t, 'decoy').map(a => a.s), [1, 2, 4, 5, 6]); eq(asked(t, 'cupid').map(a => a.s), [3]);
  assert.equal(asked(night(table('wolf wolf seer witch villager villager')), 'decoy').length, 0);
});
test('野孩子：榜样出局后变狼人；混血儿：跟着选中的人赢', () => {
  let t = night(table('wolf wildchild seer witch hunter villager'), { wildchild: 6, knife: 6 }); assert.equal(t.g.p[2].camp, 'wolf'); day(t); night(t, { knife: 3 }); eq(asked(t, 'knife').map(a => a.s), [1, 2]);
  t = night(table('wolf halfblood seer witch villager villager'), { halfblood: 1, seer: 2 }); assert.equal(asked(t, 'told')[0].show.res, 'good'); day(t, { 3: 1, 4: 1, 5: 1 }); assert.equal(win(t), 'good'); assert(!t.g.over.seats.includes(2));
});
test('盗贼：底牌有狼必须选狼', () => {
  const t = night(table('wolf thief seer hunter guard villager', {}, 'wolf witch')); assert.equal(asked(t, 'thief').length, 1); assert.equal(t.g.p[2].role, 'wolf');
  assert.throws(() => night(table('wolf thief seer hunter guard villager', {}, 'wolf witch'), { thief: 'c1' }), /必须选它/);
});
test('盗贼、丘比特：开局每个人的步骤和标题都一样，看不出是谁在选', () => {
  for (const t of [table('wolf thief seer hunter guard villager', {}, 'wolf witch'), table('wolf thief cupid hunter guard villager', {}, 'wildchild villager')]) {
    go(t, { thief: 'c0' }, g => g.stage !== 'deal');
    const steps = s => t.asked.filter(a => a.s === s).map(a => `${a.title.replace(/成为情侣|当榜样/, '')}/${a.btns.length}`);
    const kinds = s => t.asked.filter(a => a.s === s).map(a => (['card'].includes(a.k) ? 'card' : ['thief', 'blank'].includes(a.k) ? 'cards' : 'pick')).join();
    for (let s = 2; s <= 6; s++) assert.equal(kinds(s), kinds(1), `${s} 号的步骤不一样：${steps(s)}`);
  }
});
test('小丑被投出局就赢；炸弹人炸死投他的人', () => {
  let t = night(table('wolf wolf jester seer witch hunter')); day(t, { 1: 3, 2: 3, 4: 3 }); assert.equal(win(t), 'jester');
  t = night(table('wolf wolf jester seer witch hunter'), { knife: 3 }); assert.equal(win(t), null);
  t = night(table('wolf wolf bomber seer witch hunter')); day(t, { 1: 3, 6: 3 }, { shoot: 4 }); eq(out(t), [1, 3, 6]);
});
test('胜负：屠城、屠边、狼人追平', () => {
  let t = night(table('wolf wolf seer witch villager villager', { win: 'edge' }), { knife: 5 }); day(t, { 1: 6, 2: 6 }); assert.equal(win(t), 'wolf'); assert.equal(t.g.over.why, 'folk');
  t = night(table('wolf wolf seer guard villager villager'), { knife: 5 }); day(t, { 1: 6, 2: 6 }); assert.equal(win(t), 'wolf'); assert.equal(t.g.over.why, 'parity');
  t = night(table('wolf wolf seer guard villager villager', { parity: false }), { knife: 5 }); day(t, { 1: 6, 2: 6 }); assert.equal(win(t), null);
});
test('平票再投一次，还平就没有人出局；没人投票也没人出局', () => {
  const t = night(table('wolf wolf seer witch villager villager')); day(t, { 1: 3, 3: 1 }); assert(t.said.includes('tie')); assert(t.said.includes('tie2') || t.said.includes('novote')); eq(out(t), []);
  const u = night(table('wolf wolf seer witch villager villager')); day(u); assert(u.said.includes('novote')); eq(out(u), []);
});
test('平票：请他们再发言的时候，桌上就标出是哪几个人', () => {
  const t = night(table('wolf wolf seer witch villager villager')); go(t, { 'vote@1': 3, 'vote@3': 1 }, g => g.stage === 'pk'); eq(view(t.g, 5).pk, [1, 3]);
  go(t, {}, g => g.stage === 'vote'); eq(view(t.g, 5).pk, [1, 3]); go(t, {}, g => g.round === 2 && g.stage === 'vote'); assert.equal(view(t.g, 5).pk, null);
});
test('第一夜不袭击的规则、出局翻牌的规则', () => {
  const t = night(table('wolf wolf hunter hunter hunter hunter', { n1kill: false, open: true })); assert.equal(asked(t, 'meet').length, 2); eq(out(t), []); day(t, { 3: 1, 4: 1, 5: 1 }); assert.equal(t.g.p[1].shown, 'wolf');
});
test('房主跳过时，没操作的人按没有行动处理', () => {
  const t = table('wolf wolf seer witch villager villager'); skip(t.g, 0); assert.notEqual(t.g.stage, 'over'); night(t); eq(out(t), []);
});

test('野孩子：榜样是最后一只狼，被投出去以后游戏继续，野孩子接着当狼', () => {
  const t = night(table('wolf wildchild seer witch hunter villager'), { wildchild: 1 }); day(t, { 2: 1, 3: 1, 4: 1 });
  assert.equal(win(t), null); assert.equal(t.g.p[2].camp, 'wolf'); night(t, { knife: 6 }); eq(asked(t, 'knife').map(a => a.s), [2]); eq(out(t), [1, 6]);
});
test('时间到了：有狼选好了人，别的狼什么都没点，照样袭击', () => {
  for (const roles of ['wolf wolf seer witch villager villager', 'wolf wolf wolf seer witch villager villager villager villager']) {
    for (const over of ['time', 'skip']) {
      const t = table(roles); go(t, {}, g => g.cur && g.cur.id === 'wolves');
      const target = t.g.n; answer(t.g, 1, { id: t.g.no, btn: 'ok', pick: [target] }, t.now);
      if (over === 'skip') skip(t.g, t.now); else { t.now = t.g.cur.until; tick(t.g, t.now); }
      assert.equal(t.g.night.knife, target);
    }
  }
});
test('小丑和炸弹人是别人的情侣时，单独获胜也算他自己赢', () => {
  let t = night(table('wolf wolf cupid jester seer witch villager'), { cupid: [1, 4] }); day(t, { 1: 4, 2: 4, 3: 4, 5: 4 }); assert.equal(win(t), 'jester'); eq(t.g.over.seats, [4]);
  t = night(table('wolf wolf cupid bomber seer witch villager'), { cupid: [1, 4] }); day(t, { 1: 4, 2: 4, 3: 4, 5: 4, 6: 4, 7: 4 }); assert.equal(win(t), 'bomber'); eq(t.g.over.seats, [4]);
});
test('屠边：平民只有混血儿或野孩子时，不会一开局就判狼人赢', () => {
  let t = night(table('wolf wolf halfblood seer witch hunter', { win: 'edge' }), { halfblood: 1 }); assert.equal(win(t), null);
  t = night(table('wolf wolf wildchild seer witch hunter', { win: 'edge' }), { wildchild: 6, knife: 6 }); assert.equal(win(t), null);
});
test('骑士决斗失败：正在发言的情侣跟着出局，就跳过他；平票的两个人都没了，直接天黑', () => {
  let t = table('wolf wolf knight cupid seer villager villager', { talk: 'turns' }); go(t, { cupid: [3, 5], free: 'go' }, g => g.cur && g.cur.id === 'speak' && g.cur.seat === 5);
  dayAct(t.g, 3, 'duel', 6, t.now); go(t, {}, g => g.cur && g.cur.t === 'ask' && g.cur.id !== 'check'); eq(out(t), [3, 5]); assert(![3, 5].includes(t.g.cur.seat));
  t = night(table('wolf wolf knight cupid seer villager villager'), { cupid: [3, 5] });
  for (let s = 1; s <= 7; s++) t.votes = { ...t.votes, [`vote@${s}`]: s === 3 || s === 6 ? 5 : s < 3 ? 3 : 'skip' };
  go(t, { ...t.votes, free: 'go' }, g => g.stage === 'pk' && g.cur && g.cur.id === 'speak'); eq([...t.g.q.at(-1).a].sort(), [3, 5]);
  dayAct(t.g, 3, 'duel', 6, t.now); t.asked = []; go(t, {}, g => g.stage === 'night'); assert.equal(asked(t, 'vote').length, 0); eq(out(t), [3, 5]);
});

test('同时看手机的夜晚：操作完的人还能随便点，不影响别人，大家都好了就天亮', () => {
  const t = table('wolf wolf seer witch villager villager', { pace: 'fast' }); go(t, {}, g => g.cur && g.cur.id === 'wave');
  const tap = (s, btn, pick = []) => answer(t.g, s, { id: t.g.no, btn, pick }, t.now += 100);
  tap(5, 'ok', [1]); assert.equal(view(t.g, 5).ask.k, 'spare'); for (let i = 0; i < 5; i++) tap(5, i % 2 ? 'skip' : 'ok', i % 2 ? [] : [2]);
  tap(6, 'skip'); tap(4, 'skip'); tap(3, 'ok', [1]); assert.equal(view(t.g, 3).ask.title, '1 号是狼人'); tap(3, 'more0'); tap(6, 'skip'); assert.equal(t.g.cur.id, 'wave');
  tap(1, 'ok', [5]); tap(2, 'ok', [5]); t.now += 5000; tick(t.g, t.now); go(t, { witch: 'save' }, g => g.stage === 'free'); eq(out(t), []);
});

test('最后一只狼被毒死的那一晚，袭击的正好是最后一个平民：屠边也算狼人赢；平民是被毒死的就不算', () => {
  const start = () => { const t = night(table('wolf wolf seer witch villager villager', { win: 'edge' }), { knife: 5 }); day(t, { 3: 1, 4: 1, 6: 1 }); return t; };
  let t = night(start(), { knife: 6, witch: 2 }); eq(out(t), [1, 2, 5, 6]); assert.equal(win(t), 'wolf'); assert.equal(t.g.over.why, 'folk');
  t = night(start(), { knife: 3, witch: 2 }); eq(out(t), [1, 2, 3, 5]); assert.equal(win(t), 'good');
});
test('长老被狼王或白狼王带走，神职不受影响；被猎人带走就失去技能', () => {
  let t = night(table('wolf wolfking elder seer witch villager villager'), {}); day(t, { 3: 2, 4: 2, 5: 2 }, { shoot: 3 });
  eq(out(t), [2, 3]); assert.equal(t.g.mem.curse, false); assert(!t.said.includes('elder'));
  t = night(table('wolf whitewolf elder seer witch villager villager'), {}); dayAct(t.g, 2, 'boom', 3, t.now); eq(out(t), [2, 3]); assert.equal(t.g.mem.curse, false);
  t = night(table('wolf wolf elder seer hunter villager villager'), {}); day(t, { 3: 5, 4: 5, 6: 5 }, { shoot: 3 }); eq(out(t), [3, 5]); assert.equal(t.g.mem.curse, true); assert(t.said.includes('elder'));
});
test('当天被禁言的人被投出局，也没有遗言', () => {
  const t = night(table('wolf wolf silencer seer villager villager', { wordsSec: 30 }), { silencer: 5 }); day(t, { 1: 5, 2: 5, 3: 5 }); eq(out(t), [5]); assert(!t.said.includes('words:5'));
  const u = night(table('wolf wolf silencer seer villager villager', { wordsSec: 30 }), { silencer: 6 }); day(u, { 1: 5, 2: 5, 3: 5 }); assert(u.said.includes('words:5'));
});
test('人狼恋的两个情侣都出局以后，丘比特跟好人一起赢', () => {
  const t = night(table('wolf wolf cupid seer witch villager villager'), { cupid: [1, 4] }); day(t, { 3: 1, 5: 1, 6: 1 }); eq(out(t), [1, 4]); assert.equal(win(t), null);
  night(t, {}); day(t, { 3: 2, 5: 2, 6: 2 }); assert.equal(win(t), 'good'); eq(t.g.over.seats, [3, 5, 6, 7]);
});
test('第三方情侣当晚才出局：那一刀不能让狼人获胜。还有好人在就是好人赢，全部出局就没有人赢；早就出局的情侣不影响', () => {
  const love = (pair, rules) => { const t = night(table('wolf wolf cupid seer witch villager', rules), { cupid: pair }); day(t, { 3: 1, 4: 1, 5: 1 }); return night(t, { knife: 6, witch: 2 }); };
  let t = love([2, 4], { win: 'edge' }); eq(out(t), [1, 2, 4, 6]); eq([win(t), t.g.over.seats], ['good', [3, 5, 6]]);
  t = love([1, 4], { win: 'edge' }); eq(out(t), [1, 2, 4, 6]); eq([win(t), t.g.over.why, t.g.over.seats], ['wolf', 'folk', [2]]);
  t = night(table('wolf witch cupid villager villager'), { cupid: [1, 2], knife: 4 }); day(t, { 1: 3, 2: 3, 5: 3 }); night(t, { knife: 5, witch: 1 }); eq(out(t), [1, 2, 3, 4, 5]); eq([win(t), t.g.over.seats], ['none', []]);
});
test('第一夜不能袭击的时候，法官叫狼人互相认识，不说“请选择”', () => {
  const t = table('wolf wolf seer witch villager villager', { n1kill: false }); night(t); assert(t.said.includes('meet') && !t.said.includes('open_wolves'));
  day(t); night(t); assert(t.said.includes('open_wolves') && !t.said.includes('meet'));
});
test('从第二夜开始，预言家点得再快，停顿也和他已经出局时一样长', () => {
  const gaps = dead => { const list = []; for (let i = 0; i < 60; i++) {
    const t = table('wolf wolf seer witch villager villager villager'); t.g.rng = [i, 7, 9, 11]; night(t, { knife: dead ? 3 : 5 }); day(t);
    go(t, {}, g => g.cur && g.cur.t === 'ask' && g.cur.id === 'seer'); const t0 = t.now; go(t, {}, g => g.say.lines[0] === 'close_seer'); list.push(t.now - t0);
  } return [Math.min(...list), Math.max(...list)]; };
  const [a, b] = gaps(false), [c, d] = gaps(true); assert(a >= 5000 && c >= 5000 && Math.abs(a - c) < 900 && Math.abs(b - d) < 900, `${a}-${b} ${c}-${d}`);
});
test('一部手机：都看完身份以后，等有人把手机放好才天黑', () => {
  const t = table('wolf wolf seer witch villager villager', { solo: true }); go(t, {}, g => g.cur && g.cur.id === 'ready'); t.now += 600000; assert.equal(tick(t.g, t.now), false); assert.equal(t.g.stage, 'deal');
  skip(t.g, t.now); assert.equal(t.g.stage, 'night'); assert.equal(t.g.round, 1);
});

test('种狼感染的人同一晚又被毒死：只报他出局，不说有人被感染，也不让大家再看身份', () => {
  for (const pace of ['voice', 'fast']) {
    const t = night(table('seed witch guard hunter villager villager villager', { pace }), { knife: 5, infect: 'yes', witch: 5 }); eq(out(t), [5]); assert.equal(t.g.p[5].camp, 'good'); assert(t.g.mem.infected);
    assert(!t.said.includes('infected')); assert.equal(asked(t, 'recheck').length, 0);
  }
});
test('狼人选着人的时候停过：继续以后手机上还标着他，和时间到了要算的是同一个人', () => {
  const t = table('wolf wolf seer witch villager villager'); go(t, {}, g => g.cur && g.cur.id === 'wolves'); const { g } = t; answer(g, 1, { id: g.no, btn: 'sel', pick: [6] }, t.now);
  eq([view(g, 1).ask.sel, view(g, 2).ask.sel, view(g, 2).ask.live[1].s], [6, 0, 6]); pause(g, t.now); resume(g, t.now + 9000); t.now += 9000; go(t, {}, g => g.cur && g.cur.id === 'wolves');
  eq([view(g, 1).ask.sel, view(g, 2).ask.sel], [6, 0]); tick(g, g.cur.until + 1); assert.equal(g.night.knife, 6);
});
test('狼人最后几秒才选好人，魅惑和感染也至少有 15 秒；时间到了才定下目标，也照样问', () => {
  for (const pace of ['voice', 'fast']) for (const [role, kind] of [['beauty', 'charm'], ['seed', 'infect']]) for (const how of ['late', 'clock', 'skip']) {
    const t = table(`wolf ${role} seer witch hunter villager`, { pace }); go(t, {}, g => g.cur && g.cur.t === 'ask' && view(g, 1).ask?.k === 'knife');
    const g = t.g, end = g.cur.until; answer(g, 1, { id: g.no, btn: 'ok', pick: [6] }, end - 3000); answer(g, 2, { id: g.no, btn: how === 'late' ? 'ok' : 'sel', pick: [6] }, end - 2000);
    if (how === 'clock') assert.equal(tick(g, end), true); if (how === 'skip') skip(g, end - 1000);
    assert.equal(g.night.knife, 6); if (how === 'skip') { assert.notEqual(view(g, 2).ask?.k, kind); continue; }
    assert.equal(view(g, 2).ask.k, kind, `${pace} ${role} ${how}`); assert(g.cur.until >= end + 12000); assert.equal(g.step.until, g.cur.until);
    const late = g.cur.until; tick(g, late); assert.notEqual(view(g, 2).ask?.k, kind); assert(!g.cur || g.cur.until !== late);
  }
});
test('摄梦人没来得及选：随机的人不会是昨晚那个；同时看手机时也不能跳过', () => {
  for (let i = 0; i < 80; i++) {
    const t = table('wolf wolf dreamer demonhunter seer villager', { win: 'city' }); t.g.rng = [i, 5, 7, 9]; night(t, { dreamer: 6, knife: 'skip' }); day(t);
    go(t, {}, g => g.cur && g.cur.t === 'ask' && g.cur.id === 'dreamer'); skip(t.g, t.now); night(t, { knife: 'skip' }); eq(out(t), []);
  }
  const t = table('wolf wolf dreamer demonhunter seer villager', { pace: 'fast' }); go(t, {}, g => view(g, 3).ask?.k === 'dreamer');
  const { ask } = view(t.g, 3); assert.equal(ask.btns.length, 2); assert(ask.btns[1].off); assert.throws(() => answer(t.g, 3, { id: ask.id, btn: ask.btns[1].id, pick: [] }, t.now));
});
test('变成狼人的野孩子也能自爆；梦魇恐惧了隐狼，狼人照样能袭击', () => {
  let t = night(table('wolf wildchild seer witch hunter villager villager'), { wildchild: 6, knife: 6 }); assert.equal(dayPower(t.g, 2).k, 'boom'); dayAct(t.g, 2, 'boom', 0, t.now); eq(out(t), [2, 6]); assert.equal(t.g.p[2].shown, 'wolf');
  t = night(table('wolf wildchild seer witch hunter villager villager'), { wildchild: 6, knife: 7 }); assert.equal(dayPower(t.g, 2), null);
  t = night(table('wolf nightmare hidden seer witch guard villager villager'), { nightmare: 3, knife: 7 }); eq(out(t), [7]);
  t = night(table('wolf nightmare hidden seer witch guard villager villager'), { nightmare: 1, knife: 7 }); eq(out(t), []);
});
test('盗贼还没点就被跳过：拿到丘比特、野孩子、混血儿也会随机选好人', () => {
  for (const [role, has] of [['cupid', g => g.lovers], ['wildchild', g => g.idol], ['halfblood', g => g.host]]) {
    const t = table('wolf wolf thief seer witch villager', {}, `${role} villager`); t.g.rng = [3, 1, 4, 1]; t.g.extra = [role, 'hunter']; skip(t.g, t.now); go(t, {}, g => g.stage === 'night');
    if (t.g.p[3].role === role) assert(has(t.g), `${role} ${JSON.stringify(t.g.p[3])} ${JSON.stringify(t.g.mem)}`);
  }
});

test('同时看手机：女巫出局、药用光、被恐惧以后，她那一步也要等一会儿才天亮', () => {
  const last = (roles, plan, before) => { const list = []; for (let i = 0; i < 40; i++) {
    const t = table(roles, { pace: 'fast' }); t.g.rng = [i, 3, 5, 7]; if (before) before(t.g); go(t, plan, g => g.stage === 'night' && g.cur && g.cur.id === 'wave' && g.say.lines[0] === 'wave' && view(g, 1).ask?.btns.length === 3);
    const t0 = t.now; go(t, plan, g => g.stage === 'dawn'); list.push(t.now - t0); } return Math.min(...list); };
  assert(last('wolf wolf seer witch villager villager', { witch: 'skip' }) < 6000);
  assert(last('wolf wolf seer witch villager villager', {}, g => { g.mem.poison = g.mem.antidote = false; }) > 6000);
  assert(last('wolf wolf seer witch villager villager villager villager', {}, g => { g.p[4].alive = false; g.p[4].out = { r: 1, by: 'night' }; }) > 6000);
  assert(last('wolf nightmare seer witch guard villager villager', { nightmare: 4 }) > 6000);
});
test('第一夜被恐惧的预言家：法官停的时间和平时一样长，听不出来', () => {
  const gap = fear => { const t = table('wolf nightmare seer witch guard villager villager'); go(t, { nightmare: fear }, g => g.cur && g.cur.t === 'ask' && g.cur.id === 'seer'); const t0 = t.now; go(t, {}, g => g.say.lines[0] === 'close_seer'); return t.now - t0; };
  assert(gap(6) > 9000); assert(gap(3) > 9000); // 里面有 4 秒多是法官在说话
});
test('丘比特这类板子发牌时只说几个人看完了，不说是谁；乌鸦诅咒了谁，投票前才看得到', () => {
  let t = table('wolf wolf cupid seer witch villager'); answer(t.g, 6, { id: t.g.no, btn: 'ok', pick: [] }, 0); answer(t.g, 6, { id: t.g.no, btn: 'ok', pick: [1, 2] }, 0); eq(view(t.g, 1).done, [0]);
  t = table('wolf wolf guard seer witch villager'); answer(t.g, 6, { id: t.g.no, btn: 'ok', pick: [] }, 0); eq(view(t.g, 1).done, [6]);
  t = night(table('wolf wolf crow seer witch villager villager'), { crow: 1 }); assert.equal(t.g.stage, 'free'); assert.equal(view(t.g, 5).today.hex, 0); go(t, { free: 'go' }, g => g.cur && g.cur.id === 'vote'); assert.equal(view(t.g, 5).today.hex, 1);
});
test('同时看手机，第二夜：女巫点得再快，也和她已经出局时等得一样久；感染、情侣那两步不说是谁还没看完', () => {
  const last = dead => { const list = []; for (let i = 0; i < 60; i++) {
    const t = table('wolf wolf seer witch villager villager villager', { pace: 'fast', parity: false }); t.g.rng = [i, 3, 5, 7]; night(t, { knife: dead ? 4 : 5 }); day(t);
    go(t, {}, g => g.stage === 'night' && g.cur && g.cur.id === 'wave' && g.say.lines[0] === 'wave'); const t0 = t.now; go(t, {}, g => g.stage === 'dawn'); list.push(t.now - t0); } return [Math.min(...list), Math.max(...list)]; };
  const [a, b] = last(false), [c, d] = last(true); assert(a > 6000 && c > 6000 && Math.abs(a - c) < 900, `${a}-${b} ${c}-${d}`);
  const u = table('seed seer guard hunter villager villager'); go(u, { knife: 5, infect: 'yes' }, g => g.cur && g.cur.id === 'recheck'); answer(u.g, 2, { id: u.g.no, btn: 'ok', pick: [] }, u.now); eq(view(u.g, 6).done, [0]);
});

const waveOpen = () => { const t = table('wolf beauty seer witch hunter villager', { pace: 'fast' }); go(t, {}, g => g.cur && g.cur.t === 'ask' && view(g, 1).ask?.k === 'knife');
  for (const s of [3, 4, 5, 6]) while (view(t.g, s).ask.k !== 'spare') answer(t.g, s, { id: t.g.no, btn: view(t.g, s).ask.btns.find(b => !b.n).id, pick: [] }, t.now); return t; };
test('同时看手机：等狼美人魅惑的时候，别人随便点不会把时间一直往后推', () => {
  const t = waveOpen(), { g } = t, end = g.cur.until; for (const s of [1, 2]) answer(g, s, { id: g.no, btn: 'ok', pick: [6] }, end - 2000);
  const { until } = g.cur; assert.equal(until, end + 13000); for (let k = 1; k < 12; k++) answer(g, 3, { id: g.no, btn: 'skip', pick: [] }, end - 2000 + k * 1000); assert.equal(g.cur.until, until);
});
test('同时看手机：预言家最后几秒才查人，全桌的倒计时不会突然变长，结果在他的身份牌上也有；闭眼听法官时照样多给时间', () => {
  for (const [pace, more] of [['fast', 0], ['voice', 11000]]) {
    const t = table('wolf wolf seer witch villager villager', { pace }); go(t, {}, g => g.cur && g.cur.t === 'ask' && view(g, 3).ask?.k === 'seer');
    const { g } = t, end = g.step.until; answer(g, 3, { id: g.no, btn: 'ok', pick: [1] }, end - 4000); assert.equal(view(g, 3).ask.title, '1 号是狼人');
    assert.equal(view(g, 6).step.until, end + more, pace); tick(g, g.cur.until); assert(view(g, 3).me.facts.some(f => f.k === 'check' && f.s === 1 && f.res === 'wolf'));
  }
});
test('同时看手机：只剩石像鬼一只狼，最后几秒才查人，看完结果照样有时间袭击', () => {
  const t = night(table('wolf gargoyle seer villager villager villager villager', { pace: 'fast' }), { knife: 'skip' }); day(t, { 3: 1, 4: 1, 5: 1 }); go(t, {}, g => g.round === 2 && g.cur && g.cur.id === 'wave');
  const { g } = t, end = g.step.until; let k = view(g, 2).ask; assert.equal(k.k, 'gargoyle'); answer(g, 2, { id: g.no, btn: 'ok', pick: [7] }, end - 3000); assert.equal(view(g, 2).ask.k, 'told'); assert.equal(g.step.until, end + 12000);
  answer(g, 2, { id: g.no, btn: 'ok', pick: [] }, end - 500); k = view(g, 2).ask; assert.equal(k.k, 'knife'); answer(g, 2, { id: g.no, btn: 'ok', pick: [6] }, end + 4000); go(t, {}, g => g.stage !== 'night'); assert(!g.p[6].alive);
});
test('同时看手机：时间到了狼人还没统一，多出来的 15 秒里每部手机的按钮还是一样多', () => {
  const t = waveOpen(), { g } = t; answer(g, 2, { id: g.no, btn: 'ok', pick: [6] }, t.now); answer(g, 1, { id: g.no, btn: 'sel', pick: [6] }, t.now); assert.equal(tick(g, g.cur.until), true);
  assert.equal(view(g, 2).ask.k, 'charm'); eq([1, 2, 3, 4, 5, 6].map(s => view(g, s).ask?.btns.length), [2, 2, 2, 2, 2, 2]);
  const { until } = g.cur; assert.equal(tick(g, until), true); assert.notEqual(g.cur && g.cur.id === 'wave' && view(g, 2).ask?.k, 'charm'); // 第二次到点就真的结束
});
test('摄梦人没来得及选：昨晚梦游的人被魔术师换了号码，也不会被系统害死', () => {
  for (let i = 0; i < 80; i++) for (const swap of [null, [6, 7]]) { const t = table('wolf wolf dreamer magician seer villager villager'); t.g.rng = seed4(rng(i)); night(t, { dreamer: 6, knife: 'skip', ...(swap && { magician: swap }) }); day(t);
    go(t, {}, g => g.cur && g.cur.t === 'ask' && g.cur.id === 'dreamer'); skip(t.g, t.now); night(t, { knife: 'skip' }); eq(out(t), []); }
});
test('有盗贼的板子：丘比特、野孩子、混血儿还在看空牌就被跳过，也会随机选好人', () => {
  for (const [role, has] of [['cupid', g => g.lovers], ['wildchild', g => g.idol], ['halfblood', g => g.host]]) { const t = table(`wolf thief ${role} seer hunter villager`, {}, 'guard villager'); answer(t.g, 3, { id: t.g.no, btn: 'ok', pick: [] }, 5000); skip(t.g, 6000); assert(has(t.g), role); }
});
test('夜里停过再继续：先请大家闭眼，过几秒才重新叫人，不会马上露出画面；连着停几次也只说一遍', () => {
  const t = table('wolf wolf seer witch villager villager', { solo: true }); const { g } = t; go(t, {}, x => x.cur && x.cur.id === 'ready'); skip(g, t.now); go(t, { knife: 6 }, x => waiting(x).includes(4)); const first = view(g, 4).ask; assert.equal(first.k, 'witch');
  for (let i = 0; i < 4; i++) { pause(g, t.now + 900); t.now += 60000; resume(g, t.now); eq(waiting(g), []); eq(g.say.lines, ['night']); assert.throws(() => answer(g, 4, { id: first.id, btn: 'save', pick: [] }, t.now)); }
  let n = 0; const id = g.say.id; go(t, {}, x => { n = x.say.id - id; return waiting(x).includes(4); }); assert.equal(n, 1); eq(g.say.lines, ['open_witch']); eq(view(g, 4).ask.title, first.title);
  night(t, { witch: 'save' }); eq(out(t), []);
  const u = table('wolf wolf seer witch villager villager', { pace: 'fast' }); go(u, {}, x => x.stage === 'night' && waiting(x).length > 3); const k = view(u.g, 1).ask.id; pause(u.g, u.now); resume(u.g, u.now + 5000); assert.equal(view(u.g, 1).ask.id, k); // 一起看手机的时候没人闭眼，接着来
});
test('丘比特：没被选中的人也会看到一句话；没有别的狼同伴的说法不会骗人', () => {
  const t = table('wolf wolf cupid seer witch villager'); go(t, { cupid: [1, 2] }, g => g.cur && g.cur.id === 'link'); const has = s => view(t.g, s).me.facts.map(f => f.k);
  for (const s of [4, 5, 6]) assert(has(s).includes('unlinked')); for (const s of [1, 2]) assert(has(s).includes('lover') && !has(s).includes('unlinked')); assert(has(3).includes('pair')); go(t, {}, g => g.stage === 'night'); assert(!has(6).includes('unlinked'));
});
test('发牌时挑人的那一步：凑数的人和真要选的人，按钮一样，小字都只有一行', () => {
  for (const role of ['cupid', 'wildchild', 'halfblood']) {
    const { g } = table(`wolf wolf ${role} seer witch villager`); for (const s of g.order) answer(g, s, { id: g.no, btn: 'ok', pick: [] }, 0);
    const asks = g.order.map(s => view(g, s).ask); eq(asks.map(a => a.k), ['decoy', 'decoy', role, 'decoy', 'decoy', 'decoy']);
    for (const a of asks) { assert(a.hint.length > 9 && a.hint.length < 20, a.hint); eq(a.btns.map(b => b.n), asks[2].btns.map(b => b.n)); if (role !== 'cupid') eq(a.btns, asks[2].btns); } // 选两个人的时候，按钮上写的都是“就选几号和几号”
  }
});
test('发牌时有人选一个、有人选两个：凑数的手机两种都有，看不出谁是真的', () => {
  let odd = 0; const ones = {}; const r = rng(7);
  for (let k = 0; k < 300; k++) {
    const g = newGame({ names: [1, 2, 3, 4, 5, 6, 7, 8].map(String), roles: 'wolf wolf cupid wildchild seer witch villager villager'.split(' '), now: 0, seed: seed4(r) });
    for (const s of g.order) answer(g, s, { id: g.no, btn: 'ok', pick: [] }, 0);
    const fake = []; for (const s of g.order) { const { k, btns } = view(g, s).ask; if (k === 'decoy') { fake.push(btns[0].n); ones[s] = (ones[s] || 0) + (btns[0].n === 1); } else assert.equal(btns[0].n, k === 'cupid' ? 2 : 1); }
    assert.equal(fake.length, 6); odd += new Set(fake).size === 1;
  }
  assert(odd < 25, String(odd)); for (const s in ones) assert(ones[s] > 70 && ones[s] < 155, `${s}:${ones[s]}`);
});
test('平票以后：再发言时标出平票的人；重新投票时写明只能投谁', () => {
  const t = table('wolf wolf seer witch villager villager', { talk: 'turns' }); night(t, { knife: 'skip' }); const votes = { 'vote@1': 2, 'vote@2': 1, 'vote@3': 2, 'vote@4': 1 };
  go(t, votes, g => g.cur && g.cur.id === 'vote'); assert.equal(view(t.g, 3).ask.hint, ''); go(t, votes, g => g.stage === 'pk' && g.cur && g.cur.id === 'speak'); eq(view(t.g, 3).pk, [1, 2]);
  go(t, votes, g => g.cur && g.cur.id === 'vote'); eq(waiting(t.g), [3, 4, 5, 6]); const { ask } = view(t.g, 3); assert(ask.title.startsWith('重新投票') && ask.hint.includes('1、2 号'), ask.title + ask.hint); eq(ask.from, [1, 2]);
});
test('出局的人看手机：后面还要说遗言的，不写“请保持安静”', () => {
  const hint = (t, plan) => { go(t, plan, g => g.cur && g.cur.id === 'check'); const a = view(t.g, 6).ask; assert.equal(a.k, 'dead'); return a.hint; };
  const first = wordsSec => hint(table('wolf wolf hunter seer witch villager', { wordsSec }), { knife: 6 }); assert(!first(60).includes('保持安静')); assert(first(0).includes('保持安静'));
  const t = table('wolf wolf hunter seer witch villager villager', { wordsSec: 60 }); night(t, { knife: 'skip' }); day(t); assert(hint(t, { knife: 6 }).includes('保持安静')); // 第二夜起没有遗言
});

// ---------- 狼人队：互相认识、选得不一样、隐狼和石像鬼自己的回合 ----------
const fact = (g, s, k) => view(g, s).me.facts.find(f => f.k === k);
const step = (t, id, r = 1) => go(t, {}, g => g.round === r && g.cur && g.cur.t === 'ask' && g.cur.id === id);
const dark = roles => { const t = table(roles, { solo: true }); go(t, {}, g => g.cur && g.cur.id === 'ready'); skip(t.g, t.now); return t; }; // 一部手机：看完身份，放好手机，天黑
// 某一夜法官按顺序说了什么（只留叫人的那几句）
const calls = (t, plan) => { night(t, plan); return t.said.filter(k => /^(stay|open|first|look|close)_|^meet$/.test(k)); };

test('两只狼：牌上和轮到他们的时候，都写着同伴是几号，座位上也标出来', () => {
  const t = table('wolf wolfking seer witch villager villager');
  eq([fact(t.g, 1, 'mates').list, fact(t.g, 2, 'mates').list], [[{ s: 2, role: 'wolfking', out: false }], [{ s: 1, role: 'wolf', out: false }]]);
  assert.match(factText(fact(t.g, 1, 'mates'), s => `玩家${s}`).replaceAll('\u00a0', ' ').replaceAll('\u2060', ''), /^你的狼同伴：2 号 玩家2（狼王）$/);
  for (const s of [3, 4, 5, 6]) assert(!['mates', 'wake', 'unseen', 'secret'].some(k => fact(t.g, s, k)));
  step(t, 'wolves'); eq(t.g.say.lines, ['first_wolves']);
  for (const [s, m] of [[1, 2], [2, 1]]) { const { ask } = view(t.g, s); eq(ask.team, { text: '你的狼同伴', list: [m] }); eq(ask.marks, { [m]: '狼同伴' }); assert.match(ask.hint, new RegExp(`^${m} 号还没选。`)); }
  for (const s of [0, 3, 4, 5, 6]) assert.equal(view(t.g, s).ask, undefined);
  // 大家同时看手机：写在小字里，不多出一行，座位下面也不加字
  const f = table('wolf wolf seer witch villager villager', { pace: 'fast' }); step(f, 'wave'); const { ask } = view(f.g, 1);
  assert(!ask.team && !ask.marks); assert.match(ask.hint, /^同伴是 2 号，/); assert(!fact(f.g, 1, 'wake'));
  answer(f.g, 1, { id: f.g.no, btn: 'ok', pick: [5] }, f.now); assert.match(view(f.g, 1).ask.hint, /^等 2 号选。/);
  const m = table('wolf nightmare seer witch guard villager', { pace: 'fast' }); step(m, 'wave'); assert.match(view(m.g, 2).ask.hint, /^同伴是 1 号。/); // 免得恐惧了自己的同伴
});

test('两只狼选得不一样：两边都看得到、一点就能改成一样；时间快到了再留 15 秒', () => {
  const t = step(table('wolf wolf seer witch villager villager'), 'wolves'), { g } = t; const tap = (s, btn, pick = []) => answer(g, s, { id: g.no, btn, pick }, t.now);
  tap(2, 'sel', [6]); assert.match(view(g, 1).ask.hint, /^2 号想选 6 号。/); eq(view(g, 1).ask.join, 0);
  tap(2, 'ok', [6]); assert.match(view(g, 1).ask.hint, /^2 号选了 6 号。/); assert.equal(view(g, 1).ask.join, 6); // 我还没选：替我标上 6 号
  assert.equal(view(g, 2).ask.title, '你选了 6 号'); assert.match(view(g, 2).ask.hint, /^等 1 号选。/);
  t.now = g.cur.until - 4000; tap(1, 'ok', [5]); assert.equal(g.step.until, t.now + 15000);
  for (const [s, mine, other] of [[1, 5, 6], [2, 6, 5]]) { const { ask } = view(g, s); assert.equal(ask.title, '你们选的不一样'); assert.equal(ask.join, other); assert.equal(ask.mine, mine); assert.match(ask.hint, /时间到了还不一样，就随机挑一个/); }
  const end = g.step.until; t.now += 9000; tap(1, 'ok', [4]); assert.equal(g.step.until, end); // 只多给一次，不能一直拖
  tap(1, 'ok', [6]); assert.equal(g.night.knife, 6); assert.notEqual(g.cur.id, 'wolves'); eq([fact(g, 1, 'hit').s, fact(g, 2, 'hit').s], [6, 6]); assert(!fact(g, 3, 'hit'));
  // 不限时：说清楚选成一样才会继续
  const n = step(table('wolf wolf seer witch villager villager', { nightSec: 0 }), 'wolves'); answer(n.g, 1, { id: n.g.no, btn: 'skip' }, 0); answer(n.g, 2, { id: n.g.no, btn: 'ok', pick: [5] }, 0);
  assert.match(view(n.g, 1).ask.hint, /2 号选了 5 号，你不想袭击。\n选成一样的，才会继续。/); assert.match(view(n.g, 2).ask.hint, /1 号今晚不想袭击，你选了 5 号。/); eq([view(n.g, 1).ask.join, view(n.g, 2).ask.join], [5, 0]);
  tick(n.g, 1e9); assert.equal(n.g.cur.id, 'wolves');
  // 选了“今晚不袭击”，等同伴的时候说法也要对
  const w = step(table('wolf wolf seer witch villager villager'), 'wolves'); answer(w.g, 1, { id: w.g.no, btn: 'skip' }, w.now); assert.equal(view(w.g, 1).ask.hint, '等 2 号选。想袭击，就点一个号码。');
});

test('时间到了还不一样：两只狼随机挑一个，三只狼按多数；回顾里写明，狼人自己也知道袭击了谁', () => {
  const got = new Set();
  for (let i = 0; i < 40; i++) {
    const t = step(table('wolf wolf seer witch villager villager'), 'wolves'), { g } = t; g.rng = seed4(rng(i));
    answer(g, 1, { id: g.no, btn: 'ok', pick: [5] }, t.now); answer(g, 2, { id: g.no, btn: 'ok', pick: [6] }, t.now); tick(g, g.cur.until);
    got.add(g.night.knife); assert.equal(g.log.find(e => e.k === 'knife').split, true); assert.equal(fact(g, 2, 'hit').s, g.night.knife); assert.match(factText(fact(g, 2, 'hit')), /^第 1 夜袭击了 [56] 号。$/);
  }
  eq([...got].sort(), [5, 6]);
  const t = step(table('wolf wolf wolf seer witch hunter villager villager villager'), 'wolves'), { g } = t;
  answer(g, 1, { id: g.no, btn: 'ok', pick: [8] }, t.now); answer(g, 2, { id: g.no, btn: 'ok', pick: [9] }, t.now); answer(g, 3, { id: g.no, btn: 'ok', pick: [9] }, t.now);
  assert.match(view(g, 1).ask.hint, /^2、3 号选了 9 号，你选了 8 号。\n时间到了就按多数算，一样多就随机挑一个。$/); assert.equal(view(g, 1).ask.join, 9); tick(g, g.cur.until); assert.equal(g.night.knife, 9);
});

test('隐狼：法官每一夜都先请他继续闭眼，再单独叫他；他认识狼人，狼人不认识他', () => {
  const t = table('wolf hidden bear witch hunter villager');
  eq(fact(t.g, 2, 'secret').list, [{ s: 1, out: false }]); eq(fact(t.g, 1, 'mates').list, []); eq(fact(t.g, 1, 'unseen').list, ['hidden']);
  step(t, 'wolves'); eq(t.g.say.lines, ['stay_hidden', 'open_wolves']); assert(view(t.g, 1).ask); assert(!view(t.g, 2).ask); assert(!JSON.stringify(view(t.g, 1).ask).includes('隐狼'));
  step(t, 'hidden'); const { ask } = view(t.g, 2); assert.equal(ask.title, '今晚不用你动手'); eq(ask.team, { text: '狼人是', list: [1] }); eq(ask.marks, { 1: '狼人' }); assert(!view(t.g, 1).ask);
  // 关掉“隐狼知道谁是狼人”：牌上和他的回合里都不说
  const n = step(table('wolf hidden bear witch hunter villager', { hiddenSees: false }), 'hidden'); const v = view(n.g, 2); assert(!v.ask.team && !v.ask.marks); assert(!v.me.facts.some(f => f.list)); assert(fact(n.g, 2, 'apart')); assert.match(v.ask.hint, /互相不认识/);
  const h = JSON.parse(JSON.stringify(n.g)); for (const k of ['role', 'first', 'camp', 'pack']) [h.p[1][k], h.p[6][k]] = [h.p[6][k], h.p[1][k]]; eq(view(h, 2), v);
});

test('隐狼：狼人都出局以后，在自己的回合里袭击；法官说的话和以前一模一样，叫狼人的时候照样等一会儿', () => {
  for (const pace of ['voice', 'fast']) {
    const t = table('wolf hidden seer witch hunter villager villager', { pace }); const one = calls(t, {}); day(t, { 3: 1, 4: 1, 5: 1 }, { shoot: 'skip' });
    eq(fact(t.g, 2, 'secret').list, [{ s: 1, out: true }]); assert(fact(t.g, 2, 'solo'));
    if (pace === 'voice') { step(t, 'wolves', 2); eq(Object.keys(t.g.cur.items), []); assert(t.g.cur.min - t.g.say.at > 9000); step(t, 'hidden', 2); assert.match(view(t.g, 2).ask.hint, /其他狼人都出局了/); }
    const two = calls(t, { knife: 7 }); eq(asked(t, 'knife').map(a => a.s), [2]); eq(out(t), [1, 7]);
    if (pace === 'voice') { const all = ['stay_hidden', 'open_wolves', 'close_wolves', 'open_hidden', 'close_hidden', 'open_witch', 'close_witch', 'open_seer', 'close_seer']; eq(one, all); eq(two, all.slice(4)); } else eq([...one, ...two], []);
  }
});

test('石像鬼：狼人都出局以后，在自己的回合里先查再袭击；和隐狼都在的时候，石像鬼先接手，他也出局了才轮到隐狼', () => {
  let t = night(table('wolf gargoyle seer witch hunter villager villager'), { gargoyle: 3 }); assert(t.said.includes('stay_gargoyle')); day(t, { 3: 1, 4: 1, 5: 1 });
  step(t, 'gargoyle', 2); assert.match(view(t.g, 2).ask.hint, /查完由你来袭击/); night(t, { gargoyle: 7, knife: 7 }); eq(t.asked.filter(a => a.s === 2).map(a => a.k).slice(0, 3), ['gargoyle', 'told', 'knife']); eq(out(t), [1, 7]);
  t = table('wolf gargoyle hidden seer witch hunter villager villager villager'); night(t); assert(t.said.includes('stay_both')); day(t, { 4: 1, 5: 1, 6: 1 });
  night(t, { knife: 9 }); eq(asked(t, 'knife').map(a => a.s), [2]); eq(asked(t, 'hidden').map(a => a.s), [3]); eq(out(t), [1, 9]); assert.match(factText(fact(t.g, 2, 'solo')), /^一起行动的狼人都出局了/); assert(!fact(t.g, 3, 'solo'));
  day(t, { 4: 2, 5: 2, 6: 2 }); night(t, { knife: 8 }); eq(asked(t, 'knife').map(a => a.s), [3]); eq(out(t), [1, 2, 8, 9]);
});

test('独来独往的狼说法要准：从头到尾只有他一只狼、第一夜不能袭击、亮过身份的不再提醒', () => {
  let t = step(table('gargoyle seer witch hunter villager villager'), 'gargoyle'); assert.equal(view(t.g, 1).ask.hint, '没有狼人和你一起行动，查完由你来袭击。');
  t = step(table('gargoyle seer witch hunter villager villager', { n1kill: false }), 'gargoyle'); assert.equal(view(t.g, 1).ask.hint, '每个人只能查一次。'); night(t, { gargoyle: 2 }); eq(asked(t, 'knife'), []);
  t = table('hidden gargoyle seer witch hunter villager villager'); eq(fact(t.g, 1, 'unseen').list, ['gargoyle']); assert(!fact(t.g, 1, 'secret') && !fact(t.g, 2, 'unseen')); step(t, 'hidden'); assert.match(view(t.g, 1).ask.hint, /^还有别的狼人在场。/);
  t = table('wolf hidden gargoyle seer witch hunter villager villager villager', { open: true }); eq(fact(t.g, 1, 'unseen').list, ['hidden', 'gargoyle']); night(t); day(t, { 4: 2, 5: 2, 6: 2 }); eq(fact(t.g, 1, 'unseen').list, ['gargoyle']);
  for (const roles of ['wolf hidden gargoyle seer witch hunter villager villager villager', 'hidden seer witch hunter villager villager', 'gargoyle seer witch hunter villager villager']) { const { g } = table(roles); for (const s of g.order) for (const f of view(g, s).me.facts) assert(!/undefined|^$/.test(factText(f)), f.k); }
});

test('夜里操作完了、法官还没叫下一个：手机上说“你操作完了”，暂停再继续也一样；别人看不出来', () => {
  const t = step(table('wolf hidden bear witch hunter villager'), 'wolves'), { g } = t; assert(!view(g, 1).set); answer(g, 1, { id: g.no, k: 'knife', btn: 'ok', pick: [3] }, t.now); eq(g.order.map(s => !!view(g, s).set), [true, false, false, false, false, false]); assert(!view(g, 0).set);
  pause(g, t.now + 500); resume(g, t.now + 60500); t.now += 60500; for (let i = 0; i < 20 && !(g.cur.t === 'ask' && g.cur.id === 'wolves'); i++) { t.now = g.cur.until; tick(g, t.now); } assert(view(g, 1).set && !view(g, 1).ask); assert.equal(g.night.knife, 3);
  const s = step(dark('wolf wolf seer witch villager villager'), 'wolves'); for (const x of [1, 2]) { assert(!view(s.g, 0).set); answer(s.g, x, { id: s.g.no, btn: 'ok', pick: [5] }, s.now); } assert(view(s.g, 0).set);
  const f = step(table('wolf wolf seer witch villager villager', { pace: 'fast' }), 'wave'); answer(f.g, 5, { id: f.g.no, btn: 'ok', pick: [1] }, f.now); assert(!view(f.g, 5).set); // 大家同时看手机时不用这句
});

test('两只狼同时改主意：先到的定下来，慢的那一下不会变成狼美人的魅惑', () => {
  const t = step(table('wolf beauty seer witch guard villager'), 'wolves'), { g } = t; const tap = (s, k, pick) => answer(g, s, { id: g.no, k, btn: 'ok', pick: [pick] }, t.now);
  tap(1, 'knife', 5); tap(2, 'knife', 6); tap(1, 'knife', 6); assert.equal(g.night.knife, 6); assert.equal(view(g, 2).ask.k, 'charm');
  assert.throws(() => tap(2, 'knife', 5), /刚刚换了/); assert.equal(view(g, 2).ask.k, 'charm'); tap(2, 'charm', 3); assert.equal(g.night.charm, 3);
  // 大家同时看手机：慢的那一下什么也不发生，也不弹提示
  const f = step(table('wolf wolf seer witch guard villager', { pace: 'fast' }), 'wave'); for (const [s, p] of [[1, 5], [2, 6], [1, 6]]) answer(f.g, s, { id: f.g.no, k: 'knife', btn: 'ok', pick: [p] }, f.now);
  const was = JSON.stringify(f.g); answer(f.g, 2, { id: f.g.no, k: 'knife', btn: 'ok', pick: [5] }, f.now); assert.equal(JSON.stringify(f.g), was); assert.equal(f.g.night.knife, 6);
});

test('石像鬼查人查得慢，也有至少 15 秒选人袭击；一直不查也会问他；法官跳过就不问了', () => {
  const start = () => step(table('gargoyle seer witch villager villager'), 'gargoyle'); const ans = (t, btn, pick = []) => answer(t.g, 1, { id: t.g.no, btn, pick }, t.now); const k = t => (view(t.g, 1).ask || {}).k;
  let t = start(); t.now = t.g.cur.until - 2000; ans(t, 'skip'); assert.equal(k(t), 'knife'); assert.equal(t.g.step.until, t.now + 15000); ans(t, 'ok', [3]); assert.equal(t.g.night.knife, 3);
  t = start(); t.now = t.g.cur.until - 2000; ans(t, 'ok', [2]); assert.equal(k(t), 'told'); t.now = t.g.cur.until - 1000; ans(t, 'ok'); assert.equal(k(t), 'knife'); assert.equal(t.g.step.until, t.now + 15000);
  t = start(); ans(t, 'ok', [2]); t.now = t.g.cur.until; tick(t.g, t.now); assert.equal(k(t), 'knife'); assert.equal(t.g.step.until, t.now + 15000); // 一直在看结果
  t = start(); t.now = t.g.cur.until; tick(t.g, t.now); assert.equal(k(t), 'knife'); t.now = t.g.cur.until; tick(t.g, t.now); assert.equal(k(t), undefined); assert.equal(t.g.night.knife, 0); // 一直没碰手机
  t = start(); skip(t.g, t.now); assert.notEqual((t.g.cur || {}).id, 'gargoyle');
  // 点“查看 2 号”的时候时间刚好到了：这一下不能变成袭击 2 号
  t = start(); const { ask } = view(t.g, 1); t.now = t.g.cur.until; tick(t.g, t.now); assert.throws(() => answer(t.g, 1, { id: ask.id, k: ask.k, btn: 'ok', pick: [2] }, t.now), /刚刚换了/); assert.equal(k(t), 'knife'); assert.equal(t.g.night.knife, 0);
});

test('大家同时看手机：不用动手的狼人也写明随便点一下，按钮和别人一样', () => {
  const at = (roles, rules) => step(table(roles, { pace: 'fast', ...rules }), 'wave').g; const like = (g, s) => { const { ask } = view(g, s), other = view(g, g.n).ask; eq([ask.btns.map(b => b.text), ask.from.length], [other.btns.map(b => b.text), other.from.length]); assert.match(ask.hint, /随便点一下就好。$/); assert(!ask.marks); return ask.hint; };
  assert.equal(like(at('wolf hidden bear hunter knight villager'), 2), '狼人是 1 号。随便点一下就好。'); assert.match(like(at('wolf hidden bear hunter knight villager', { hiddenSees: false }), 2), /^还有狼人在场。/);
  assert.match(like(at('hidden bear hunter knight villager', { n1kill: false }), 1), /^从第二夜开始/); assert.equal(like(at('wolf wolf bear hunter knight villager', { n1kill: false }), 1), '同伴是 2 号。随便点一下就好。');
});

test('第一夜不能袭击：几只狼先认识同伴；只有一只的时候不说“互相认识”；隐狼是唯一的狼也说得通', () => {
  let t = step(table('wolf wolf seer witch villager villager', { n1kill: false }), 'wolves'); eq(t.g.say.lines, ['meet']); eq(view(t.g, 1).ask.team.list, [2]);
  t = step(table('wolf hidden bear witch hunter villager', { n1kill: false }), 'wolves'); eq(t.g.say.lines, ['stay_hidden', 'look_wolves']); assert.match(view(t.g, 1).ask.hint, /从第二夜开始/);
  t = table('hidden seer witch hunter villager villager', { n1kill: false }); night(t); assert(!t.said.some(k => /wolves|meet/.test(k))); assert.equal(asked(t, 'hidden')[0].title, '第一夜不能袭击'); day(t); night(t, { knife: 6 }); eq(out(t), [6]);
});

test('新来的狼同伴：被感染的人、榜样出局的野孩子，和老狼人互相都看得到', () => {
  let t = night(table('seed seer guard hunter villager villager villager'), { knife: 7, infect: 'yes' }); eq([fact(t.g, 7, 'mates').list[0].s, fact(t.g, 1, 'mates').list[0].s], [1, 7]); assert(!fact(t.g, 7, 'hit')); assert.equal(fact(t.g, 1, 'hit').s, 7);
  day(t); step(t, 'wolves', 2); eq(t.g.say.lines, ['open_wolves']); eq([view(t.g, 1).ask.team.list, view(t.g, 7).ask.team.list], [[7], [1]]);
  t = night(table('wolf wildchild seer witch hunter villager villager'), { wildchild: 6, knife: 6 }); day(t); step(t, 'wolves', 2); eq([view(t.g, 1).ask.team.list, view(t.g, 2).ask.team.list], [[2], [1]]);
  // 同伴出局以后，不再写在“同伴”里，牌上写着已出局
  t = night(table('wolf wolf seer witch hunter villager villager')); day(t, { 3: 2, 4: 2, 5: 2 }); step(t, 'wolves', 2); assert(!view(t.g, 1).ask.team); assert.equal(view(t.g, 1).ask.hint, '狼同伴都出局了，由你决定。'); assert.match(factText(fact(t.g, 1, 'mates')), /已出局/);
});

test('盗贼还没选完牌：狼人看到“还会多一个狼同伴”，选完就看到是谁', () => {
  const t = table('thief wolf seer witch hunter villager', {}, 'wolf guard'), { g } = t; eq([fact(g, 2, 'mates').list, fact(g, 2, 'mates').later], [[], true]); assert.match(factText(fact(g, 2, 'mates')), /^盗贼选完牌，你会多一个狼同伴。$/);
  answer(g, 1, { id: g.no, btn: 'ok' }, 0); answer(g, 1, { id: g.no, btn: 'c0' }, 0); eq([fact(g, 2, 'mates').list.map(x => x.s), fact(g, 2, 'mates').later], [[1], false]);
});

test('盗贼还没选完牌：隐狼和石像鬼的牌上不说“由你来袭击”，选完再按实际情况写', () => {
  for (const [role, spare, solo] of [['hidden', 'wolf guard', false], ['gargoyle', 'wolf guard', false], ['hidden', 'gargoyle guard', false], ['gargoyle', 'hidden guard', true], ['hidden', 'guard bear', true]]) {
    const t = table(`thief ${role} seer witch hunter villager`, {}, spare), { g } = t; if (/wolf|hidden|gargoyle/.test(spare)) assert(!fact(g, 2, 'solo'), `${role} ${spare}`);
    answer(g, 1, { id: g.no, btn: 'ok' }, 0); answer(g, 1, { id: g.no, btn: 'c0' }, 0); assert.equal(!!fact(g, 2, 'solo'), solo, `${role} ${spare} 选完以后`);
  }
});

test('一部手机：桌上的手机写着所有睁眼的狼人，点一次就算大家同意', () => {
  const t = step(dark('wolf wolf seer witch villager villager'), 'wolves'); const { ask } = view(t.g, 1);
  eq(ask.team, { text: '睁眼的狼人', list: [1, 2] }); eq(ask.marks, { 1: '狼人', 2: '狼人' }); assert.match(ask.hint, /点一次就算大家都同意/);
  const m = step(dark('wolf nightmare seer witch guard villager'), 'nightmare'); eq(view(m.g, 2).ask.team, { text: '你的狼同伴', list: [1] }); // 这时候只有梦魇睁着眼
});
