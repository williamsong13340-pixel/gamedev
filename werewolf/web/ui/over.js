// 一局结束：谁赢了、每个人是什么身份、整局回顾
import { html, cls } from './lib.js';
import { Cut, Icon, Roundel, roleIcon } from './art.js';
import { WIN, WHYWIN, story, no } from './words.js';
import { ROLES, roleName } from '../core/roles.js';

export function Over({ g, children }) {
  const [title, icon] = WIN[g.over.win];
  const tone = g.over.win === 'wolf' ? 'bad' : g.over.win === 'good' ? '' : 'gold';
  return html`<main class="over">
    <${Roundel} tone=${tone}><${Cut} id=${icon} /></${Roundel}>
    <h1>${title}</h1>
    <p class="lead">${WHYWIN[g.over.why] || ''}</p>
    ${g.me && html`<p class=${cls('mine', g.over.seats.includes(g.me.s) && 'won')}>${g.over.seats.includes(g.me.s) ? '你赢了' : '你输了'}</p>`}
    <ul class="cast">${g.seats.map(x => html`<li class=${cls(ROLES[x.role].camp === 'third' ? 'third' : x.camp, g.over.seats.includes(x.s) && 'won')}>
      <span class="n">${x.s}</span><span class="who">${x.name || no(x.s)}${g.me && g.me.s === x.s ? '（我）' : ''}</span>
      <${Icon} id=${roleIcon(x.role)} /><span class="role">${x.first !== x.role ? `${roleName(x.first)}变${roleName(x.role)}` : roleName(x.role)}</span>
      <em>${g.over.seats.includes(x.s) ? '赢' : ''}</em></li>`)}</ul>
    <div class="acts">${children}</div>
    <section class="story"><h2>这局经过</h2>${story(g.log).map(p => html`<h3>${p.title}</h3><ul>${p.items.map(t => html`<li>${t}</li>`)}</ul>`)}</section>
  </main>`;
}
