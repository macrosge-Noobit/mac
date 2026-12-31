// კომპანიის შეფასება 1–10: ერთი მომხმარებელი, ერთი ხმა (შეცვლა შესაძლებელია), საკუთარი კომპანია არ ფასდება
import { html } from './html.js';
import { star, redirect } from './views.js';

// საშუალო და რაოდენობა კომპანიაზეც ინახება, რომ ბარათებს ცალკე მოთხოვნა არ დასჭირდეს
export const recount = (db, where, id) => db.prepare(`UPDATE companies SET
  rate_n=(SELECT COUNT(*) FROM ratings r WHERE r.company_id=companies.id),
  rate_avg=(SELECT ROUND(AVG(score), 1) FROM ratings r WHERE r.company_id=companies.id) WHERE ${where}`).bind(id);

export async function rate(ctx, c) {
  const { db, user, form } = ctx, score = String(form.get('score') ?? '');
  if (!user) return redirect(ctx, '/login');
  if (c.status === 'approved' && user.id !== c.user_id && /^([1-9]|10)$/.test(score)) await db.batch([
    // იგივე ქულაზე ხელახლა დაჭერა ჟურნალში არ იწერება
    db.prepare(`INSERT INTO rating_log (company_id, user_id, score, prev, ts)
      SELECT ?1, ?2, ?3, (SELECT score FROM ratings WHERE company_id=?1 AND user_id=?2), ?4
      WHERE NOT EXISTS (SELECT 1 FROM ratings WHERE company_id=?1 AND user_id=?2 AND score=?3)`).bind(c.id, user.id, Number(score), Date.now()),
    db.prepare('INSERT INTO ratings (company_id, user_id, score, ts) VALUES (?, ?, ?, ?) ON CONFLICT(company_id, user_id) DO UPDATE SET score=excluded.score, ts=excluded.ts')
      .bind(c.id, user.id, Number(score), Date.now()),
    recount(db, 'id=?', c.id),
  ]);
  return redirect(ctx, `/company?id=${c.id}#rating`);
}

export const rateBadge = (ctx, c, cls) => c.rate_n ? html`<span class="${cls}" title="${ctx.t('co_rating')}">${star}<b>${Number(c.rate_avg).toFixed(1)}</b> (${c.rate_n})</span>` : '';

export async function ratingPanel(ctx, c) {
  const { db, t, user } = ctx;
  if (c.status !== 'approved') return '';
  const self = user && user.id === c.user_id;
  const mine = user && !self ? (await db.prepare('SELECT score FROM ratings WHERE company_id=? AND user_id=?').bind(c.id, user.id).first())?.score : 0;
  return html`<section class="panel" id="rating"><h2>${t('co_rating')}</h2>
    ${c.rate_n ? html`<p class="rate-sum">${star}<b>${Number(c.rate_avg).toFixed(1)}</b><span class="muted">/ 10 · ${t('rate_count')}: ${c.rate_n}</span></p>` : html`<p class="muted">${t('rate_none')}</p>`}
    ${!user ? html`<p><a class="btn small" href="/login">${t('rate_login')}</a></p>`
      : self ? html`<p class="muted">${t('rate_own')}</p>`
      : html`<p class="muted">${mine ? t('rate_mine') : t('rate_yours')}</p>
        <form method="post" class="rate-row">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => html`<button name="score" value="${n}" class="${mine === n ? 'on' : ''}">${n}</button>`)}</form>`}
  </section>`;
}
