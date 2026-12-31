import { icon } from './icons.js';
import { html, raw } from './html.js';
import config from './config.js';
import { logoImg } from './logo.js';
import { promo } from './promo.js';

export const today = () => new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10); // თბილისის დრო
export const activePlan = c => (c.plan !== 'free' && c.plan_until >= today()) ? c.plan : 'free';
// პრემიუმ ბარათის ვარსკვლავი (Lucide star, ISC)
export const star = raw('<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01Z"/></svg>');
export const loc = (ctx, row, f) => row[`${f}_${ctx.lang}`] || row[`${f}_ka`] || '';

export function page(ctx, title, body, status = 200) {
  return new Response(String(layout(ctx, title, body)), { status, headers: ctx.headers });
}
export function redirect(ctx, to) {
  const h = new Headers(ctx.headers);
  h.set('location', to);
  return new Response(null, { status: 303, headers: h });
}
export const notFound = ctx => page(ctx, '', html`<p>${ctx.t('nothing')}</p>`, 404);
export const all = async st => (await st.all()).results;

/** მთავარი კატეგორიები თავისი ქვეკატეგორიებით */
export const tree = cats => cats.filter(c => !c.parent_id).map(c => ({ ...c, subs: cats.filter(s => s.parent_id === c.id) }));
export function catOptions(ctx, cats, selected) {
  const opt = (c, prefix) => html`<option value="${c.id}" ${String(selected) === String(c.id) ? 'selected' : ''}>${prefix}${loc(ctx, c, 'name')}</option>`;
  return tree(cats).map(c => [opt(c, ''), c.subs.map(s => opt(s, '\u00a0\u00a0\u00a0— '))]);
}

export function layout(ctx, title, body) {
  const { t, lang, user, url } = ctx;
  const other = new URL(url);
  other.searchParams.set('lang', lang === 'ka' ? 'en' : 'ka');
  return html`<!doctype html>
<html lang="${lang}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title ? `${title} — ` : ''}${config.siteName}</title>
<meta name="description" content="${t('tagline')}">
<link rel="stylesheet" href="/assets/style.css?v=37">
</head><body>
<header><div class="wrap bar">
  <a class="logo" href="/"><img src="/assets/logo.svg?v=2" alt="" width="46" height="46"><span class="brand"><b>Macros</b><small>${t('brand_sub')}</small></span></a>
  <nav>
    <a href="/news">${t('news')}</a>
    ${user ? html`<a href="/my">${t('my_companies')}</a>
      ${user.is_admin ? html`<a href="/admin">${t('admin')}</a>` : ''}
      <form method="post" action="/logout"><button class="link">${t('logout')}</button></form>`
    : html`<a href="/login">${t('login')}</a><a class="btn small split" href="/register"><span class="ico">${icon('user-plus')}</span><span>${t('register')}</span></a>`}
    <a class="lang" href="${other.pathname + other.search}">${lang === 'ka' ? 'EN' : 'ქარ'}</a>
  </nav>
</div></header>
<main class="wrap">${ctx.settings[`banner_${lang}`] ? html`<p class="notice">${ctx.settings[`banner_${lang}`]}</p>` : ''}${promo(ctx, 'top')}${body}${promo(ctx, 'bottom')}</main>
<footer><div class="wrap">
  <div class="foot">
    <div><a class="logo" href="/"><img src="/assets/logo.svg?v=2" alt="Macros" width="64" height="64"></a><p>${t('tagline')}</p></div>
    <nav>${[['/search', 'companies'], ['/news', 'news'], ['/packages', 'packages'], ['/about', 'about'], ['/contact', 'contact']].map(([href, key]) =>
      html`<a href="${href}" class="${url.pathname === href ? 'on' : ''}">${t(key)}</a>`)}</nav>
  </div>
  <div class="copy">© ${today().slice(0, 4)} ${config.siteName}</div>
</div></footer>
</body></html>`;
}

export function searchForm(ctx, cats, cities) {
  const { t, url } = ctx, q = url.searchParams;
  return html`<form class="search" action="/search" method="get">
  <input name="q" value="${q.get('q') ?? ''}" placeholder="${t('search_ph')}" aria-label="${t('search')}">
  <select name="cat" aria-label="${t('category')}"><option value="">${t('all_categories')}</option>
    ${catOptions(ctx, cats, q.get('cat'))}
  </select>
  <select name="city" aria-label="${t('city')}"><option value="">${t('all_cities')}</option>
    ${cities.map(c => html`<option ${q.get('city') === c ? 'selected' : ''}>${c}</option>`)}
  </select>
  <button class="btn split"><span class="ico">${icon('search')}</span><span>${t('search')}</span></button>
</form>`;
}

export function card(ctx, c) {
  const plan = activePlan(c);
  return html`<a class="card ${plan}" href="/company?id=${c.id}">${plan === 'premium' ? html`<span class="card-star" role="img" aria-label="${ctx.t('plan_premium')}" title="${ctx.t('plan_premium')}">${star}</span>` : ''}
  ${logoImg(c)}<div>
  <h3>${loc(ctx, c, 'name')}${plan === 'standard' ? html` <em>${ctx.t(`plan_${plan}`)}</em>` : ''}</h3>
  <p>${c.city}${c.address ? `, ${c.address}` : ''}</p>
  ${c.phone ? html`<p>${c.phone}</p>` : ''}
  ${c.rate_n ? html`<p class="card-rate" title="${ctx.t('co_rating')}">${star}<b>${Number(c.rate_avg).toFixed(1)}</b> (${c.rate_n})</p>` : ''}
  </div>
</a>`;
}
