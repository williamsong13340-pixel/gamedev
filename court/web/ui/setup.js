// 怎么玩、改规则、手机怎么连。开房间、一部手机玩、自己先试一局都用这里
import { html, useState, Sheet, Switch, Choice } from './lib.js';
import * as art from './art.js';
import { Art } from './table.js';
import { ROLES, POWERS } from './words.js';
import { split, powers, xiangKnows, MIN, MAX, NEED, PILE } from '../core/cards.js';

const COUNTS = Array.from({ length: MAX - MIN + 1 }, (_, i) => MIN + i);
// 几个忠臣、几个奸臣、一个奸相
export function Cast({ n }) {
  const c = split(n);
  return html`<ul class="castline t" aria-label=${`${n} 个人：忠臣 ${c.zhong} 个，奸臣 ${c.chen} 个，奸相 ${c.xiang} 个`}>${['zhong', 'chen', 'xiang'].map(r => html`<li class=${r}><${Art} svg=${art.bust(r)} kind="face" /><span><b>${ROLES[r].name}</b>${c[r]} 个</span></li>`)}</ul>`;
}

// ---------- 怎么玩 ----------
export function HowTo({ n = 6, onClose }) {
  const [k, setK] = useState(n);
  const p = powers(k);
  return html`<${Sheet} title="怎么玩" onClose=${onClose}>
    <p class="lead">皇上病了，大臣们轮流掌印。有人真心办事，有人只想捣乱，最坏的那个就是奸相。</p>
    <h3>身份</h3>
    <${Choice} text="几个人玩" value=${k} set=${setK} options=${COUNTS.map(x => [x, x])} />
    <${Cast} n=${k} />
    <p class="hint">${xiangKnows(k) ? '奸臣和奸相互相认识。忠臣谁也不认识。' : '奸臣认识同伴，也认识奸相。奸相不知道谁是奸臣。忠臣谁也不认识。'}</p>
    <h3>怎么赢</h3>
    <p class="hint">每一轮颁布一道奏折，不是良策，就是奸计。</p>
    <ul><li>忠臣：颁布 ${NEED.good} 道良策，或者把奸相流放。</li><li>奸党（奸臣和奸相）：颁布 ${NEED.bad} 道奸计；或者满三道奸计以后，让奸相当上宰相。</li></ul>
    <h3>一轮怎么走</h3>
    <ol class="how">
      <li><b>提名。</b>掌印的人提名一位宰相。最近一次投票通过的那两个人（掌印的人和宰相），这次不能被提名；只剩五个人或更少时，只有那位宰相不能。</li>
      <li><b>投票。</b>大家一起投赞成或反对，超过一半才通过。没通过，就轮到下一个人掌印。</li>
      <li><b>选奏折。</b>通过以后，掌印的人抽三道奏折，压下一道，剩下两道交给宰相。宰相颁布一道，另一道压下。别人看不到，这时候大家先别说话。</li>
      <li><b>讨论。</b>颁布以后，两个人会说自己看到了什么。可以说真话，也可以说谎。</li>
    </ol>
    <h3>奸计带来的本事</h3>
    <p class="hint">${k} 个人玩的时候，颁布下面这几道奸计，当时掌印的人马上要用一个本事。</p>
    <ul class="powers">${p.map((id, i) => (id ? html`<li><${Art} svg=${art.power(id)} kind="pw" /><span><b>第 ${i + 1} 道：${POWERS[id].name}</b>${POWERS[id].text}</span></li>` : null))}</ul>
    <h3>容易忘的几条</h3>
    <ul><li>一共 ${PILE.good + PILE.bad} 道奏折：${PILE.good} 道良策，${PILE.bad} 道奸计。奸计多得多，所以颁布奸计的不一定是坏人。剩下不到三道，就和压下的一起重新洗。</li>
      <li>连续三次投票没通过，朝局大乱：最上面的一道直接颁布，不给本事。</li>
      <li>满三道奸计以后，每次选出宰相，主持人都会说他是不是奸相。</li>
      <li>满五道奸计以后，宰相可以请求把两道都压下。掌印的人同意就算数，这算一次没通过。</li>
      <li>被流放的人不能再投票，也不能再说话。主持人只说他是不是奸相。</li></ul>
  </${Sheet}>`;
}

// ---------- 规则 ----------
const min = s => (s ? (s < 120 ? `${s} 秒` : `${s / 60} 分钟`) : '不限时');
export function Rules({ rules: r, set, solo, onClose }) {
  const pick = (k, text, options, hint) => html`<${Choice} text=${text} hint=${hint} value=${r[k]} set=${v => set({ [k]: v })} options=${options.map(x => [x, min(x)])} />`;
  const flip = (k, text, hint) => html`<${Switch} on=${r[k]} set=${v => set({ [k]: v })} text=${text} hint=${hint} />`;
  return html`<${Sheet} title="规则" onClose=${onClose}><div class="rules">
    ${pick('nameSec', '讨论和提名多久', [0, 120, 180, 300], '时间到了还没提名，就随机选一个人。')}
    ${!solo && pick('voteSec', '投票多久', [0, 30, 60], '时间到了还没投，算反对。')}
    ${!solo && pick('pickSec', '选奏折、用本事多久', [0, 30, 60], '时间到了还没选，就随机选。')}
    ${flip('record', '可以翻看前面几轮', '关掉以后，谁提名了谁、谁投了什么，都要自己记。')}
    ${!solo && flip('ghost', '被流放的人可以看所有身份')}
  </div></${Sheet}>`;
}

// ---------- 手机怎么连 ----------
export function Help({ onClose }) {
  return html`<${Sheet} title="每人一部手机怎么连" onClose=${onClose}>
    <h3>用安卓 App 开房间</h3>
    <ol><li>装上“谁是奸相”App，打开它。</li><li>打开这部手机的热点，或者连上大家都在用的 WiFi。</li><li>点“开房间”，朋友连上同一个热点或 WiFi，用相机扫二维码。</li></ol>
    <p class="hint">朋友不用装 App，苹果和安卓都可以。开热点几乎不花流量。</p>
    <h3>用电脑开房间</h3>
    <ol><li>双击启动文件，浏览器会自动打开。没打开的话，自己输入窗口里的地址。</li><li>手机和电脑连同一个 WiFi，扫二维码加入。</li></ol>
    <h3>扫码以后打不开</h3>
    <ul><li>看看手机是不是连着同一个热点或 WiFi。</li><li>安卓手机把“移动数据”先关掉再试。</li><li>在微信里打不开，就用相机扫，或者把地址复制到浏览器。</li><li>有的手机热点最多连 5 部设备，人多就改用同一个 WiFi，或者用电脑。</li><li>房主的二维码下面要是有“换一个地址”，点一下，再扫一次。</li></ul>
  </${Sheet}>`;
}
