// კომპანიის შეფასება 1–10: ერთი მომხმარებელი, ერთი ხმა (შეცვლა შეუძლებელია), საკუთარი კომპანია არ ფასდება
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
    // მხოლოდ პირველი შეფასება იწერება (ჟურნალშიც)
    db.prepare(`INSERT INTO rating_log (company_id, user_id, score, prev, ts)
      SELECT ?1, ?2, ?3, NULL, ?4
      WHERE NOT EXISTS (SELECT 1 FROM ratings WHERE company_id=?1 AND user_id=?2)`).bind(c.id, user.id, Number(score), Date.now()),
    db.prepare('INSERT INTO ratings (company_id, user_id, score, ts) VALUES (?, ?, ?, ?) ON CONFLICT(company_id, user_id) DO NOTHING')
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
  const avg = c.rate_n ? Number(c.rate_avg).toFixed(1) : '';
  return html`<section class="panel rating" id="rating"><h2>${star}<span>${t('co_rating')}</span></h2>
    <div class="rate-sum">
      <div class="rate-box${avg ? '' : ' none'}"><b>${avg || '—'}</b><small>/ 10</small></div>
      <div class="rate-info">
        <span>${avg ? html`${t('rate_count')}: <b>${c.rate_n}</b>` : t('rate_none')}</span>
        <div class="rate-bar"><i style="width:${avg ? Math.round(c.rate_avg * 10) : 0}%"></i></div>
      </div>
    </div>
    <div class="rate-act">${!user ? html`<a class="btn small" href="/login">${t('rate_login')}</a>`
      : self ? html`<p class="muted">${t('rate_own')}</p>`
      : html`<p class="muted">${mine ? html`${t('rate_mine')}: <b>${mine}</b>` : t('rate_yours')}</p>
        <form method="post" class="rate-row">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => mine
          ? html`<button type="button" class="${mine === n ? 'on' : ''}" disabled>${n}</button>`
          : html`<button name="score" value="${n}" data-q="${t('rate_confirm').replace('{n}', n)}" onclick="return confirm(this.dataset.q)">${n}</button>`)}</form>
        <div class="rate-scale"><span>${t('rate_low')}</span><span>${t('rate_high')}</span></div>`}</div>
  </section>`;
}
