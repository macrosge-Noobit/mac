// კომპანიის გვერდი: სავიზიტო, ინფორმაცია და მარჯვენა მენიუ
import { html } from './html.js';
import { icon, navIcon, catIcon } from './icons.js';
import { logoImg } from './logo.js';
import { gallery } from './photos.js';
import { card, loc, activePlan, star, all } from './views.js';
import { promo } from './promo.js';
import { ratingPanel, rateBadge } from './rating.js';

const notice = msg => html`<p class="notice">${msg}</p>`;

export async function companyView(ctx, c, photos, own) {
  const { db, t } = ctx;
  const plan = activePlan(c), about = loc(ctx, c, 'about');
  const site = c.website && plan !== 'free' && /^https?:\/\//i.test(c.website) ? c.website : '';
  const tel = (c.phone ?? '').split(/[,;\/]/)[0].replace(/(?!^\+)\D/g, '');
  const mail = /^[^@\s?&]+@[^@\s?&]+\.[^@\s?&]+$/.test(c.email ?? '') ? c.email : '';
  const map = c.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${c.address}, ${c.city ?? ''}`)}` : '';
  const similar = await all(db.prepare(`SELECT * FROM companies WHERE status='approved' AND category_id=? AND id<>?
    ORDER BY CASE WHEN plan='premium' AND plan_until>=? THEN 1 ELSE 0 END DESC, id DESC LIMIT 3`).bind(c.category_id, c.id, ctx.today));

  const action = (href, ic, label, main, out) => html`<a class="co-act${main ? ' main' : ''}" href="${href}" ${out ? html`target="_blank" rel="noopener nofollow"` : ''}>${ic}<span>${label}</span></a>`;
  const row = (ic, label, value) => value ? html`<li>${ic}<div><small>${label}</small><div>${value}</div></div></li>` : '';
  const info = [
    row(navIcon('pin'), t('city'), c.city),
    row(navIcon('pin'), t('address'), c.address),
    row(icon('phone'), t('phone'), c.phone && (tel ? html`<a href="tel:${tel}">${c.phone}</a>` : c.phone)),
    row(navIcon('mail'), t('email'), c.email && (mail ? html`<a href="mailto:${mail}">${c.email}</a>` : c.email)),
    row(navIcon('globe'), t('website'), site && html`<a href="${site}" rel="noopener nofollow" target="_blank">${site.replace(/^https?:\/\/|\/$/g, '')}</a>`),
    row(navIcon('file'), t('tax_id'), c.tax_id),
  ];

  return html`<div class="co-page">
    <div class="co-hero">
      <div class="co-band"></div>
      <div class="co-id">${logoImg(c)}
        <div><h1>${loc(ctx, c, 'name')}${plan === 'premium' ? html` <span class="co-star" role="img" aria-label="${t('plan_premium')}" title="${t('plan_premium')}">${star}</span>` : ''}</h1>
          <p class="co-tags">${c.top_id ? html`<a href="/search?cat=${c.top_id}">${loc(ctx, c, 'top')}</a>` : ''}
            <a href="/search?cat=${c.category_id}">${icon(catIcon({ id: c.category_id, icon: c.cat_icon }))}${loc(ctx, c, 'cat')}</a>${c.city ? html`<span>${navIcon('pin')}${c.city}</span>` : ''}${rateBadge(ctx, c, 'co-rate')}</p></div></div>
    </div>
    ${c.status !== 'approved' ? notice(t(`status_${c.status}`)) : ''}
    <div class="co-cols">
      <div class="co-main">
        ${about ? html`<section class="panel" id="about"><h2>${t('co_about')}</h2><p class="co-text">${about}</p></section>` : ''}
        <section class="panel" id="contacts"><h2>${t('co_contacts')}</h2><ul class="co-info">${info}</ul></section>
        ${photos.length ? html`<section class="panel" id="photos">${gallery(ctx, photos)}</section>` : ''}
        ${await ratingPanel(ctx, c)}
      </div>
      <aside class="co-side">
        <nav class="panel co-menu">
          ${tel ? action(`tel:${tel}`, icon('phone'), t('co_call'), true) : ''}
          ${mail ? action(`mailto:${mail}`, navIcon('mail'), t('co_write')) : ''}
          ${site ? action(site, navIcon('globe'), t('co_site'), false, true) : ''}
          ${map ? action(map, navIcon('pin'), t('co_map'), false, true) : ''}
          <div class="co-jump">${about ? html`<a href="#about">${t('co_about')}</a>` : ''}<a href="#contacts">${t('co_contacts')}</a>${photos.length ? html`<a href="#photos">${t('photos')}</a>` : ''}${c.status === 'approved' ? html`<a href="#rating">${t('co_rating')}</a>` : ''}</div>
          ${own ? html`<div class="co-own">${action(`/edit?id=${c.id}`, navIcon('edit'), t('edit'))}${action(`/photos?id=${c.id}`, navIcon('image'), t('photos'))}</div>` : ''}
        </nav>
        ${promo(ctx, 'box')}
      </aside>
    </div>
    ${similar.length ? html`<h2>${t('co_similar')}</h2><div class="list">${similar.map(s => card(ctx, s))}</div>` : ''}
  </div>`;
}
