// კომპანიის გვერდი: სავიზიტო, ინფორმაცია და მარჯვენა მენიუ
import { html } from './html.js';
import { mapFrame } from './map.js';
import { phoneList } from './phones.js';
import { icon, navIcon, catIcon } from './icons.js';
import { logoImg } from './logo.js';
import { gallery } from './photos.js';
import { card, loc, all } from './views.js';
import { promo } from './promo.js';
import { ratingPanel, rateBadge } from './rating.js';

const notice = msg => html`<p class="notice">${msg}</p>`;

export async function companyView(ctx, c, photos, own) {
  const { db, t } = ctx;
  const about = loc(ctx, c, 'about');
  const site = c.website && /^https?:\/\//i.test(c.website) ? c.website : '';
  const phones = phoneList(c.phone).map(p => { const n = p.replace(/(?!^\+)\D/g, ''); return html`<span class="phone-no">${n.length >= 5 ? html`<a href="tel:${n}">${p}</a>` : p}</span>`; });
  const mail = /^[^@\s?&]+@[^@\s?&]+\.[^@\s?&]+$/.test(c.email ?? '') ? c.email : '';
  // ზუსტი კოორდინატები უპირატესია; თუ არ არის, რუკა მისამართით იძებნება
  const place = c.geo || (c.address ? `${c.address}, ${c.city ?? ''}` : '');
  const map = place ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}` : '';
  const similar = await all(db.prepare(`SELECT * FROM companies WHERE status='approved' AND category_id=? AND id<>?
    ORDER BY id DESC LIMIT 3`).bind(c.category_id, c.id));

  const action = (href, ic, label, main, out) => html`<a class="co-act${main ? ' main' : ''}" href="${href}" ${out ? html`target="_blank" rel="noopener nofollow"` : ''}>${ic}<span>${label}</span></a>`;
  const row = (ic, label, value) => value ? html`<li>${ic}<div><small>${label}</small><div>${value}</div></div></li>` : '';
  const info = [
    row(navIcon('pin'), t('city'), c.city),
    row(navIcon('pin'), t('address'), c.address),
    row(icon('phone'), t('phone'), phones.length ? phones : ''),
    row(navIcon('mail'), t('email'), c.email && (mail ? html`<a href="mailto:${mail}">${c.email}</a>` : c.email)),
    row(navIcon('globe'), t('website'), site && html`<a href="${site}" rel="noopener nofollow" target="_blank">${site.replace(/^https?:\/\/|\/$/g, '')}</a>`),
    row(navIcon('file'), t('tax_id'), c.tax_id),
  ];

  return html`<div class="co-page">
    <div class="co-hero">
      <div class="co-band"></div>
      <div class="co-id">${logoImg(c)}
        <div><h1>${loc(ctx, c, 'name')}</h1>
          <p class="co-tags">${c.top_id ? html`<a href="/search?cat=${c.top_id}">${loc(ctx, c, 'top')}</a>` : ''}
            <a href="/search?cat=${c.category_id}">${icon(catIcon({ id: c.category_id, icon: c.cat_icon }))}${loc(ctx, c, 'cat')}</a>${c.city ? html`<span>${navIcon('pin')}${c.city}</span>` : ''}${rateBadge(ctx, c, 'co-rate')}</p></div></div>
    </div>
    ${c.status !== 'approved' ? notice(t(`status_${c.status}`)) : ''}
    <div class="co-cols">
      <div class="co-main">
        ${about ? html`<section class="panel" id="about"><h2>${t('co_about')}</h2><p class="co-text">${about}</p></section>` : ''}
        ${photos.length ? html`<section class="panel" id="photos">${gallery(ctx, photos)}</section>` : ''}
        ${await ratingPanel(ctx, c)}
      </div>
      <aside class="co-side">
        <section class="panel co-contacts" id="contacts"><h2>${t('co_contacts')}</h2><ul class="co-info">${info}</ul>
          ${place ? mapFrame(ctx, place) : ''}
          ${map || own ? html`<nav class="co-menu">
            ${map ? action(map, navIcon('pin'), t('co_map'), false, true) : ''}
            ${own ? html`<div class="co-own">${action(`/edit?id=${c.id}`, navIcon('edit'), t('edit'))}${action(`/photos?id=${c.id}`, navIcon('image'), t('photos'))}</div>` : ''}
          </nav>` : ''}
        </section>
        ${promo(ctx, 'box')}
      </aside>
    </div>
    ${similar.length ? html`<h2>${t('co_similar')}</h2><div class="list">${similar.map(s => card(ctx, s))}</div>` : ''}
  </div>`;
}
