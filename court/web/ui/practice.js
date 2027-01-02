// 自己先试一局：电脑大臣什么时候行动、说什么，还有给真人的提示。不碰网页，可以直接测试
import { answer, view, waiting } from '../core/engine.js';
import { NEED, DANGER, TRIES } from '../core/cards.js';
import { lineMs } from '../core/lines.js';
import { decide, claims } from '../core/bots.js';
import { no } from './words.js';

// 电脑大臣什么时候行动：等主持人说完，再想一会儿
let plan = null;
export function drive(g, t = Date.now(), r = Math.random) {
  if (g.paused || g.over) return false;
  const e = g.past[g.past.length - 1];
  // 奏折颁布以后、查到底细以后，他们会说自己看到了什么
  const mark = e && (e.kind && g.stage === 'laid' ? `${e.r}a` : e.power && e.power.s && e.secret && e.secret.camp ? `${e.r}b` : '');
  let moved = false;
  if (mark && g.spoke !== mark) {
    g.spoke = mark;
    const check = mark.endsWith('b');
    g.chat = [...(check ? g.chat.filter(c => c.s !== e.chair) : []), ...claims(check ? e : { ...e, power: null }, s => g.p[s].role !== 'zhong', g.human, r)];
    moved = true;
  }
  if (['vote', 'draw'].includes(g.stage) && g.chat.length) { g.chat = []; moved = true; }
  const list = waiting(g).filter(s => s !== g.human);
  if (!list.length) return moved;
  if (!plan || plan.no !== g.no || plan.began !== g.began) {
    const quiet = Math.max(t, g.say.at + g.say.lines.reduce((ms, l) => ms + lineMs(l) + 120, 0));
    const wait = { deal: [0, 900], vote: [500, 3500], name: [2500, 4500] }[g.stage] || [1500, 3000];
    plan = { no: g.no, began: g.began, at: Object.fromEntries(list.map(s => [s, (g.stage === 'deal' ? t : quiet) + wait[0] + r() * (wait[1] - wait[0])])) };
  }
  for (const s of list) if (t >= plan.at[s]) { const v = view(g, s); answer(g, s, { id: g.no, k: v.ask.k, ...decide(v, r) }, t); return true; }
  return moved;
}

// 每一步的提示：只在这种玩法里有。只用他自己看得到的东西（view）
export function coach(v) {
  const { me, ask } = v;
  const evil = me.camp === 'bad';
  const danger = v.laid.bad.length >= DANGER;
  const third = v.fails === TRIES - 1; // 再有一次没通过，就朝局大乱
  const boss_ = me.role === 'xiang' ? me : me.mates.find(m => m.role === 'xiang');
  if (!me.alive) return '看他们怎么玩完这一局，也可以点右上角的菜单结束。';
  if (v.stage === 'laid' || v.stage === 'over') return '';
  if (!ask) return v.tell ? '真的玩的时候，这段时间大家会讨论：上一轮的两个人说自己看到了什么，大家猜谁在说谎。' : '';
  const cards = ask.cards || [];
  const good = cards.filter(c => c === 'good').length;
  const same = !good || good === cards.length;
  const pal = me.mates.some(m => (ask.from || []).includes(m.s)); // 有没有同伴可以选：可能不知道是谁，可能是上一任，也可能被流放了
  switch (ask.k) {
    case 'name':
      if (!evil) return danger ? '已经有三道奸计了：选到奸相，奸党马上就赢。选一个你信得过的人。' : `选一个你觉得可靠的人。${v.barred.length && !v.past.some(e => e.chair === me.s && e.r !== v.round) ? '写着“上一任”的人现在不能选。' : ''}`;
      return danger && boss_ && ask.from.includes(boss_.s) ? `已经有三道奸计了。让 ${no(boss_.s)}当上宰相，你们马上就赢。` : pal ? '你是奸党：可以提名同伴，也可以先装好人，提名别人。' : '你是奸党：先装好人，提名一个大家信得过的人。';
    case 'vote':
      if (evil && danger && boss_ && v.aide === boss_.s) return '投赞成：奸相当上宰相，你们马上就赢。';
      if (!evil && danger && v.aide !== me.s && !v.seats.find(x => x.s === v.aide).cleared) return third ? `没通过，就直接颁布最上面的一道；通过了，${no(v.aide)}要是奸相，奸党马上就赢。` : `想一想：${no(v.aide)}会不会是奸相？他是的话，通过以后奸党马上就赢。`;
      return third ? '这次再不通过，就会直接颁布最上面的一道，多半是奸计。' : `赞成，就让${[v.chair, v.aide].includes(me.s) ? '你们' : '他们'}两个去选奏折。反对，就换下一个人掌印。`;
    case 'draw':
      if (same) return `三道都是${good ? '良策' : '奸计'}，压下哪道都一样。`;
      return !evil ? '你是忠臣：压下奸计，把良策留给宰相。' : good === 2 ? '你可以压下一道良策，把奸计留给宰相。' : '你可以压下良策，再说自己抽到三道奸计。做多了会被怀疑。';
    case 'issue': {
      const [lastGood, lastBad] = ['good', 'bad'].map(k => v.laid[k].length === NEED[k] - 1); // 再颁布一道就分胜负
      const refuse = ask.btns.some(b => b.id === 'veto');
      if (evil && good < 2) return lastBad ? '颁布奸计，奸党就赢了。' : same ? '两道都是奸计，颁布哪道都一样。' : lastGood ? '颁布奸计：颁布了良策，忠臣就赢了。' : '你可以颁布奸计，再说他给你的两道都是奸计。';
      if (evil) return !lastGood ? '两道都是良策，颁布哪道都一样。' : refuse ? '两道都是良策，颁布了忠臣就赢。可以点“请求都压下”试试。' : '两道都是良策，颁布了忠臣就赢，没办法了。';
      if (good) return lastGood ? '颁布良策，忠臣就赢了。' : same ? '两道都是良策，颁布哪道都一样。' : '你是忠臣：颁布良策。';
      return !lastBad ? '两道都是奸计，没办法，只能颁布一道。大家会怀疑你。' : refuse ? '两道都是奸计，颁布哪道奸党都会赢。点“请求都压下”。' : '两道都是奸计，他又不同意都压下，没办法了。';
    }
    case 'veto': { // 交给宰相的是哪两道，掌印的人自己知道
      const f = me.facts[me.facts.length - 1];
      const hand = f.cards.filter((_, i) => i !== f.held);
      if (!evil) return hand.includes('good') ? '你给了他一道良策，他却想都压下：别同意。' : `你给他的两道都是奸计，颁布哪道奸党都会赢。${third ? '同意的话，最上面的一道还可能是良策。' : '同意都压下。'}`;
      return hand.includes('bad') ? '不同意的话，他就得颁布一道，奸党可能马上就赢。' : '你给他的两道都是良策。同意的话，就不用颁布了。';
    }
    case 'peek': return '记住这三道：下一个掌印的人就会抽到它们。';
    case 'check': return evil ? '你是奸党：查完以后，可以说真话，也可以冤枉他。' : '查一个你最拿不准的人。';
    case 'told': return '这个结果只有你知道。真的玩的时候，你可以告诉大家，也可以不说。';
    case 'pass': return !evil ? '交给你最信得过的人。' : pal ? '可以交给同伴，也可以交给一个容易骗的人。' : '可以交给一个容易骗的人。';
    case 'exile': return evil ? '流放一个忠臣，你们就更占上风。' : '流放你觉得最像奸相的人。流放对了，忠臣马上就赢。';
    default: return '';
  }
}
