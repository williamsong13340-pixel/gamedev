// 一局结束：谁赢了、每个人的真实身份、每一轮到底发生了什么
import { html, cls } from './lib.js';
import * as art from './art.js';
import { Art } from './table.js';
import { WIN, WHY, KIND_NAME, ROLES, no, who, votesOf, secretText, titleOf, powerText } from './words.js';

export function Over({ g, children }) {
  const { win, why, seats } = g.over;
  const name = s => (g.seats.find(x => x.s === s) || {}).name;
  const x = g.seats.find(p => p.role === 'xiang');
  const won = g.me && seats.includes(g.me.s);
  return html`<main class=${cls('over', win)}>
    <header><div class="trio">${win === 'good' ? html`<${Art} svg=${art.figure('zhong')} kind="figure" />` : html`<${Art} svg=${art.figure('chen')} kind="figure" /><${Art} svg=${art.figure('xiang')} kind="figure" />`}</div>
      <h1>${WIN[win]}</h1><p class="lead">${why === 'laid' ? WHY.laid[win] : WHY[why][win]}${why === 'exile' || why === 'elected' ? '' : `奸相是 ${who(x.s, x.name)}。`}</p>
      ${g.me && html`<p class=${cls('mine', won && 'won')}>${won ? '你赢了' : '你输了'}</p>`}</header>
    <ul class="cast">${g.seats.map(p => html`<li class=${cls(ROLES[p.role].camp, p.role, seats.includes(p.s) && 'won')}>
      <${Art} svg=${art.figure(p.role)} kind="face" /><span class="n">${p.s}</span><span class="who">${p.name || no(p.s)}${g.me && g.me.s === p.s ? '（我）' : ''}</span><b>${ROLES[p.role].name}</b>${!p.alive ? html`<i>被流放</i>` : seats.includes(p.s) ? html`<i class="win">赢</i>` : html`<i></i>`}</li>`)}</ul>
    <div class="acts">${children}</div>
    <section class="story"><h2>每一轮的真相</h2><p class="hint">红字是动了手脚：手里有良策，却没有让它颁布。</p>
      <ol>${g.past.filter(e => e.aide).map(e => html`<li><h3>第 ${e.r} 轮<span>${who(e.chair, name(e.chair))}掌印，${who(e.aide, name(e.aide))}${e.pass ? '做宰相' : '没通过'}${e.votes ? `（${votesOf(e).text}）` : ''}</span></h3>
        ${secretText(e).map(t => html`<p class=${cls(t.lie && 'lie')}>${t.text}</p>`)}
        ${e.kind && html`<p class=${cls('out', e.kind)}><b>${KIND_NAME[e.kind]}：${titleOf(e)}</b>${e.chaos ? '（朝局大乱，直接颁布）' : ''}</p>`}
        ${e.power && e.power.k !== 'peek' && e.power.k !== 'check' && powerText(e) && html`<p>${powerText(e)}</p>`}</li>`)}</ol></section>
  </main>`;
}
