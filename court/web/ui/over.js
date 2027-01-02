// 一局结束：谁赢了、每个人的真实身份、每一轮到底发生了什么
import { html, cls } from './lib.js';
import * as art from './art.js';
import { Art, Name } from './table.js';
import { WIN, WHY, KIND_NAME, ROLES, who, votesOf, secretText, titleOf, powerText } from './words.js';

export function Over({ g, children }) {
  const { win, why, seats } = g.over;
  const name = s => (g.seats.find(x => x.s === s) || {}).name;
  const x = g.seats.find(p => p.role === 'xiang');
  const won = g.me && seats.includes(g.me.s);
  const me = g.me && g.me.s;
  return html`<main class=${cls('over', win)}>
    <h1 class="kz">${WIN[win]}</h1>
    <p class="lead t">${why === 'laid' ? WHY.laid[win] : WHY[why][win]}${why === 'exile' || why === 'elected' ? '' : `奸相是 ${who(x.s, x.name)}。`}${g.me ? html`<b class="mine">${won ? '你赢了' : '你输了'}</b>` : ''}</p>
    <${Art} svg=${art.scene(`${win}win`)} kind="scene" />
    <ul class=${cls('cast', g.n > 8 ? 'five' : g.n > 6 && 'four')} style=${`--across:${g.n > 8 ? 5 : g.n > 6 ? 4 : 3}`}>${g.seats.map(p => html`<li class=${cls(p.role, me === p.s && 'me')}>
      <${Art} svg=${art.bust(p.role)} kind="face" />${!p.alive && html`<i class="t">流放</i>`}<em class="kz">${ROLES[p.role].name}</em><span class="who"><b class="kz">${p.s}</b><${Name} text=${p.name || '号'} /></span></li>`)}</ul>
    <div class="acts">${children}</div>
    <section class="story t"><h2 class="kz">每一轮的真相</h2><p class="hint">红底的是动了手脚：手里有奸计，却压下了良策。</p>
      <ol>${g.past.filter(e => e.aide).map(e => html`<li><h3>第 ${e.r} 轮<span>${who(e.chair, name(e.chair))}掌印，${who(e.aide, name(e.aide))}${e.pass ? '做宰相' : '没通过'}${e.votes ? `（${votesOf(e).text}）` : ''}</span></h3>
        ${secretText(e).map(t => html`<p class=${cls(t.lie && 'lie')}>${t.text}</p>`)}
        ${e.kind && html`<p class=${cls('out', e.kind)}><b>${KIND_NAME[e.kind]}：${titleOf(e)}</b>${e.chaos ? '（朝局大乱，直接颁布）' : ''}</p>`}
        ${e.power && e.power.k !== 'peek' && e.power.k !== 'check' && powerText(e) && html`<p>${powerText(e)}</p>`}</li>`)}</ol></section>
  </main>`;
}
