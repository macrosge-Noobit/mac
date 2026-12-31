// ადმინი → შეფასებები: ვინ რომელი კომპანია შეაფასა (ქულის შეცვლაც ცალკე ჩანაწერია)
import { html } from './html.js';
import { all } from './views.js';

// თბილისის დრო (UTC+4)
const when = ms => new Date(ms + 4 * 3600e3).toISOString().replace(/^(\d+)-(\d+)-(\d+)T(\d\d:\d\d).*/, '$3.$2.$1 $4');

export async function adminRatings(ctx, view) {
  const { db, t, url } = ctx;
  const q = (url.searchParams.get('q') ?? '').trim().toLowerCase().slice(0, 100);
  const from = `FROM rating_log l JOIN users u ON u.id=l.user_id JOIN companies c ON c.id=l.company_id LEFT JOIN users o ON o.id=c.user_id
    WHERE ?1='' OR instr(lower(u.email), ?1) OR instr(ifnull(u.username,''), ?1) OR instr(c.search_text, ?1) OR instr(lower(c.name_ka), ?1)`;
  const per = 30;
  const { n } = await db.prepare(`SELECT COUNT(*) n ${from}`).bind(q).first();
  const pages = Math.max(1, Math.ceil(n / per));
  const cur = Math.min(pages, Math.max(1, parseInt(url.searchParams.get('page'), 10) || 1));
  const rows = await all(db.prepare(`SELECT l.*, u.email, u.username, c.name_ka, o.email owner, o.username owner_name ${from}
    ORDER BY l.ts DESC, l.id DESC LIMIT ${per} OFFSET ${(cur - 1) * per}`).bind(q));
  const link = k => { const x = new URL(url); x.searchParams.set('page', k); return x.pathname + x.search; };
  return view(ctx, html`
    <form class="adm-search" method="get"><input type="search" name="q" value="${q}" placeholder="${t('rl_search')}"><button class="btn">${t('search')}</button></form>
    <p class="muted">${t('rl_total')}: ${n}</p>
    ${rows.length ? html`<div class="panel rl"><table>
      <thead><tr><th>${t('rl_date')}</th><th>${t('rl_who')}</th><th>${t('rl_company')}</th><th>${t('rl_score')}</th></tr></thead>
      <tbody>${rows.map(r => html`<tr>
        <td data-l="${t('rl_date')}">${when(r.ts)}</td>
        <td data-l="${t('rl_who')}"><a href="/admin/users/edit?id=${r.user_id}">${r.username || r.email}</a>${r.username ? html`<small>${r.email}</small>` : ''}</td>
        <td data-l="${t('rl_company')}"><a href="/company?id=${r.company_id}">${r.name_ka}</a><small>${t('rl_owner')}: ${r.owner_name || r.owner || '—'}</small></td>
        <td data-l="${t('rl_score')}">${r.prev ? html`<span class="muted">${r.prev} → </span>` : ''}<b>${r.score}</b></td></tr>`)}</tbody></table></div>`
      : html`<p class="muted">${t('empty')}</p>`}
    ${pages > 1 ? html`<p class="pager">${cur > 1 ? html`<a href="${link(cur - 1)}">← ${t('prev')}</a>` : ''}<span>${cur} / ${pages}</span>${cur < pages ? html`<a href="${link(cur + 1)}">${t('next')} →</a>` : ''}</p>` : ''}`);
}
