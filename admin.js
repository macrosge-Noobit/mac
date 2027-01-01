// ადმინისტრაციული პანელი
import { html } from './html.js';
import { icon, navIcon, catIcon, ICON_KEYS } from './icons.js';
import { logoImg, removeLogo, fetchLogos } from './logo.js';
import { page, redirect, notFound, all, loc, tree } from './views.js';
import { adminPromos, adminPromoEdit } from './promo.js';
import { adminNews, adminNewsEdit } from './news.js';
import { adminUsers, adminUserEdit } from './users.js';
import { adminRatings } from './ratinglog.js';

const TABS = [['/admin', 'a_overview', 'dashboard'], ['/admin/companies', 'companies', 'building'], ['/admin/categories', 'categories', 'grid'], ['/admin/users', 'a_users', 'users'], ['/admin/pages', 'a_pages', 'file'], ['/admin/settings', 'a_settings', 'sliders']];
const STATUSES = ['pending', 'approved', 'rejected'];
export const SETTING_KEYS = ['tagline_ka', 'tagline_en', 'banner_ka', 'banner_en'];

// გვერდების ჩამოსაშლელში გადატანილი განყოფილებები
const SUB = [['/admin/news', 'news'], ['/admin/ratings', 'a_ratings'], ['/admin/banners', 'a_banners']];

function view(ctx, body) {
  const { t, url } = ctx;
  return page(ctx, t('admin'), html`<h1>${t('admin')}</h1>
    <div class="tabs">${TABS.map(([href, key, ic]) => href === '/admin/pages' ? html`<details class="tab-drop"><summary class="${url.pathname === href || SUB.some(([p]) => url.pathname.startsWith(p)) ? 'on' : ''}">${navIcon(ic)}<span>${t(key)}</span></summary>
      <div class="tab-menu">${PAGES.map(([id]) => html`<a href="/admin/pages?open=${id}" class="${url.searchParams.get('open') === id ? 'cur' : ''}">${t(id)}</a>`)}${SUB.map(([p, key]) => html`<a href="${p}" class="${url.pathname.startsWith(p) ? 'cur' : ''}">${t(key)}</a>`)}</div></details>` : html`<a href="${href}" class="${url.pathname === href || (href !== '/admin' && url.pathname.startsWith(`${href}/`)) ? 'on' : ''}">${navIcon(ic)}<span>${t(key)}</span></a>`)}</div>
    ${body}`);
}
const btn = (ctx, fields, action, label, danger) => html`<form method="post" class="inline">
  ${Object.entries(fields).map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`)}
  <button class="${danger ? 'link danger' : 'btn small'}" name="action" value="${action}" ${danger ? html`onclick="return confirm('${ctx.t('a_confirm')}')"` : ''}>${ctx.t(label)}</button></form> `;
// გადასამოწმებლად: საიდენტიფიკაციო კოდი, აგენტის წყარო და საჯარო რეესტრი
// ნიას ავატარი ბაზაში ინახება (საჯარო კოდში არ არის)
const ICON_RE = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+\/]+=*$/;
const finder = (ctx, c) => c.source ? html`<p class="finder">${ctx.t('a_finder')}: <b>ნია</b></p>` : '';
// სურათი ბრაუზერში მცირდება 192×192-მდე, მთლიანად (მოჭრის გარეშე)
const iconScript = html`<script>
(() => {
  document.querySelectorAll('input[data-icon]').forEach(file => {
  const form = file.form, out = form.elements[file.dataset.icon], save = form.querySelector('button');
  file.addEventListener('change', async () => {
    out.value = ''; save.disabled = true;
    if (!file.files[0]) return;
    try {
      const img = await createImageBitmap(file.files[0]), k = 192 / Math.max(img.width, img.height);
      const c = Object.assign(document.createElement('canvas'), { width: 192, height: 192 }), x = c.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(img, (192 - img.width * k) / 2, (192 - img.height * k) / 2, img.width * k, img.height * k);
      out.value = c.toDataURL('image/webp', 0.85);
      save.disabled = false;
    } catch { alert(file.dataset.bad); }
  });
  });
})();
</script>`;
const check = (ctx, c) => c.source ? html`<p class="muted">${c.tax_id ? html`${ctx.t('tax_id')}: ${c.tax_id} · ` : ''}<a href="${c.source}" target="_blank" rel="noopener noreferrer">${ctx.t('a_source')}</a> · <a href="https://enreg.reestri.gov.ge/" target="_blank" rel="noopener noreferrer">${ctx.t('a_registry')}</a></p>` : '';
const back = ctx => redirect(ctx, ctx.url.pathname + ctx.url.search);

async function setStatus(db, id, action) {
  if (action === 'approve' || action === 'reject')
    await db.prepare('UPDATE companies SET status=? WHERE id=?').bind(action === 'approve' ? 'approved' : 'rejected', id).run();
}

async function companyAction(db, id, action) {
  await setStatus(db, id, action);
  if (action !== 'delete') return;
  await removeLogo(db, id);
  for (const table of ['photos', 'ratings', 'rating_log']) await db.prepare(`DELETE FROM ${table} WHERE company_id=?`).bind(id).run();
  await db.prepare('DELETE FROM companies WHERE id=?').bind(id).run();
}

const categoryMap = async db => new Map((await all(db.prepare('SELECT id, name_ka, name_en FROM categories'))).map(x => [x.id, x]));

// კომპანიის ბარათი: ერთნაირია განსახილველ რიგში და კომპანიების სიაში
const companyCard = (ctx, cats) => c => {
  const { t } = ctx;
  const cat = cats.get(c.category_id);
  return html`<div class="panel adm-co">
    <div class="adm-top"><span class="pill ${c.status}">${t(`status_${c.status}`)}</span></div>
    ${logoImg(c)}
    <div class="adm-body">
      <h3><a href="/company?id=${c.id}">${c.name_ka}</a></h3>
      <p class="muted">${[cat && loc(ctx, cat, 'name'), c.city].filter(Boolean).join(' · ')}</p>
      ${c.owner ? html`<p class="muted">${c.owner}</p>` : ''}
      ${check(ctx, c)}
      ${finder(ctx, c)}
    </div>
    <div class="adm-act">${c.status !== 'approved' ? btn(ctx, { id: c.id }, 'approve', 'approve') : ''}${c.status !== 'rejected' ? btn(ctx, { id: c.id }, 'reject', 'reject') : ''}</div>
    <details class="adm-more"><summary>${t('a_manage')}</summary>
      <div class="adm-pop">
      <div class="adm-links"><a class="btn small ghost" href="/edit?id=${c.id}">${t('edit')}</a><a class="btn small ghost" href="/photos?id=${c.id}">${t('photos')}</a>${btn(ctx, { id: c.id }, 'delete', 'delete', true)}</div></div>
    </details>
  </div>`;
};

async function overview(ctx) {
  const { db, t, form } = ctx;
  if (form) {
    const id = Number(form.get('id')) || 0, action = form.get('action');
    await companyAction(db, id, action);
    return back(ctx);
  }
  await fetchLogos(db);
  const n = await db.prepare(`SELECT (SELECT COUNT(*) FROM companies) companies, (SELECT COUNT(*) FROM companies WHERE status='pending') pending,
    (SELECT COUNT(*) FROM users) users`).first();
  const queue = await all(db.prepare("SELECT co.*, u.email owner FROM companies co LEFT JOIN users u ON u.id=co.user_id WHERE co.status='pending' ORDER BY co.id LIMIT 100"));
  const cats = await categoryMap(db);
  return view(ctx, html`
    <div class="stats">${[['companies', n.companies], ['queue', n.pending], ['a_users', n.users]]
      .map(([k, v]) => html`<div class="panel"><p class="price">${v}</p><p class="muted">${t(k)}</p></div>`)}</div>
    <h2>${t('queue')} (${n.pending})</h2>
    ${queue.length ? '' : html`<p class="muted">${t('empty')}</p>`}
    ${queue.length ? html`<div class="adm-grid">${queue.map(companyCard(ctx, cats))}</div>` : ''}`);
}

async function companies(ctx) {
  const { db, t, form, url } = ctx;
  if (form) {
    const id = Number(form.get('id')) || 0, action = form.get('action');
    await companyAction(db, id, action);
    return back(ctx);
  }
  const s = (url.searchParams.get('q') ?? '').trim().toLowerCase().slice(0, 100);
  const status = url.searchParams.get('status');
  const where = ['1=1'], p = [];
  if (s) { where.push('instr(search_text, ?) > 0'); p.push(s); }
  if (STATUSES.includes(status)) { where.push('status=?'); p.push(status); }
  const w = where.join(' AND '), per = 25;
  const { n } = await db.prepare(`SELECT COUNT(*) n FROM companies WHERE ${w}`).bind(...p).first();
  const pages = Math.max(1, Math.ceil(n / per));
  const cur = Math.min(pages, Math.max(1, parseInt(url.searchParams.get('page'), 10) || 1));
  const rows = await all(db.prepare(`SELECT co.*, u.email owner FROM companies co LEFT JOIN users u ON u.id=co.user_id WHERE ${w} ORDER BY co.id DESC LIMIT ${per} OFFSET ${(cur - 1) * per}`).bind(...p));
  const link = k => { const u = new URL(url); u.searchParams.set('page', k); return u.pathname + u.search; };
  const counts = Object.fromEntries((await all(db.prepare('SELECT status, COUNT(*) n FROM companies GROUP BY status'))).map(r => [r.status, r.n]));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const tab = (key, label, count) => html`<a href="/admin/companies${key ? `?status=${key}` : ''}" class="${(status ?? '') === key ? 'on' : ''}">${label} <b>${count}</b></a>`;
  const cats = await categoryMap(db);
  return view(ctx, html`
    <div class="adm-head"><div class="chips">${tab('', t('a_all'), total)}${STATUSES.map(x => tab(x, t(`status_${x}`), counts[x] ?? 0))}</div>
      <a class="btn split" href="/edit"><span class="ico">${icon('plus')}</span><span>${t('add_company')}</span></a></div>
    <form class="adm-search" method="get">${STATUSES.includes(status) ? html`<input type="hidden" name="status" value="${status}">` : ''}
      <input type="search" name="q" value="${url.searchParams.get('q')}" placeholder="${t('search_ph')}"><button class="btn">${t('search')}</button></form>
    ${s ? html`<p class="muted">${t('found')}: ${n}</p>` : ''}
    ${rows.length ? html`<div class="adm-grid">${rows.map(companyCard(ctx, cats))}</div>` : html`<p class="muted">${t('empty')}</p>`}
    ${pages > 1 ? html`<p class="pager">${cur > 1 ? html`<a href="${link(cur - 1)}">← ${t('prev')}</a>` : ''}<span>${cur} / ${pages}</span>${cur < pages ? html`<a href="${link(cur + 1)}">${t('next')} →</a>` : ''}</p>` : ''}`);
}

async function categories(ctx) {
  const { db, t, form } = ctx;
  if (form) {
    const id = Number(form.get('id')) || 0, action = form.get('action');
    const ka = (form.get('name_ka') ?? '').trim().slice(0, 100), en = (form.get('name_en') ?? '').trim().slice(0, 100);
    const parent = Number(form.get('parent_id')) || null;
    // ქვეკატეგორია ემატება მხოლოდ მთავარ კატეგორიას (ერთი დონე)
    if (action === 'add' && ka && (!parent || await db.prepare('SELECT id FROM categories WHERE id=? AND parent_id IS NULL').bind(parent).first()))
      await db.prepare('INSERT INTO categories (name_ka, name_en, parent_id) VALUES (?, ?, ?)').bind(ka, en || ka, parent).run();
    const ico = ICON_KEYS.includes(form.get('icon')) ? form.get('icon') : null;
    if (action === 'save' && ka) await db.prepare('UPDATE categories SET name_ka=?, name_en=?, icon=COALESCE(?, icon) WHERE id=?').bind(ka, en || ka, ico, id).run();
    // იშლება მხოლოდ ცარიელი კატეგორია (კომპანიებისა და ქვეკატეგორიების გარეშე) და არა ბოლო მთავარი
    if (action === 'delete') await db.prepare(`DELETE FROM categories WHERE id=?1 AND NOT EXISTS (SELECT 1 FROM companies WHERE category_id=?1)
      AND NOT EXISTS (SELECT 1 FROM categories WHERE parent_id=?1)
      AND (parent_id IS NOT NULL OR (SELECT COUNT(*) FROM categories WHERE parent_id IS NULL)>1)`).bind(id).run();
    return back(ctx);
  }
  const rows = await all(db.prepare('SELECT c.*, (SELECT COUNT(*) FROM companies co WHERE co.category_id=c.id) n FROM categories c ORDER BY c.id'));
  const inputs = c => html`<input name="name_ka" value="${c.name_ka}" placeholder="${t('name_ka')}" maxlength="100" required>
    <input name="name_en" value="${c.name_en}" placeholder="${t('name_en')}" maxlength="100">`;
  // იკონი მხოლოდ მთავარ კატეგორიას აქვს
  const picker = c => c.parent_id ? '' : html`<details class="picker"><summary title="${t('a_icon')}"><span class="ico">${icon(catIcon(c))}</span>${t('a_icon')}</summary>
    <div>${ICON_KEYS.map(k => html`<label><input type="radio" name="icon" value="${k}" ${catIcon(c) === k ? 'checked' : ''}><span class="ico">${icon(k)}</span></label>`)}</div></details>`;
  const line = (c, deletable) => html`<div class="row">
    <form method="post" class="inline"><input type="hidden" name="id" value="${c.id}">${picker(c)}${inputs(c)}<button class="btn small" name="action" value="save">${t('save')}</button></form>
    <div><span class="muted">${c.n}</span> ${deletable ? btn(ctx, { id: c.id }, 'delete', 'delete', true) : ''}</div></div>`;
  return view(ctx, html`
    <form method="post" class="panel inline wide">${inputs({})}<button class="btn" name="action" value="add">${t('a_add')}</button></form>
    ${tree(rows).map(c => html`<div class="panel group">
      ${line(c, !c.n && !c.subs.length)}
      <div class="subrows">${c.subs.map(s => line(s, !s.n))}
        <form method="post" class="inline"><input type="hidden" name="parent_id" value="${c.id}">${inputs({})}
          <button class="btn small" name="action" value="add">${t('a_add_sub')}</button></form></div>
    </div>`)}`);
}

const PAGES = [
  ['about', ['about_ka', 'about_en']],
  ['contact', ['contact_ka', 'contact_en', 'contact_phone', 'contact_email', 'address_ka', 'address_en']],
];
const LONG = ['about_ka', 'about_en', 'contact_ka', 'contact_en'];

async function pages(ctx) {
  const { db, t, form } = ctx;
  if (form) {
    const keys = PAGES.find(([id]) => id === form.get('page'))?.[1] ?? [];
    if (keys.length) await db.batch(keys.map(k => db.prepare('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v')
      .bind(k, (form.get(k) ?? '').replace(/\r\n/g, '\n').trim().slice(0, LONG.includes(k) ? 5000 : 200))));
    return redirect(ctx, `/admin/pages?saved=1${keys.length ? `&open=${form.get('page')}` : ''}`);
  }
  const field = k => html`<label>${t(`s_${k}`)}${LONG.includes(k)
    ? html`<textarea name="${k}" rows="6" maxlength="5000">${ctx.settings[k]}</textarea>`
    : html`<input name="${k}" value="${ctx.settings[k]}" maxlength="200">`}</label>`;
  return view(ctx, html`${ctx.url.searchParams.get('saved') ? html`<p class="notice">${t('a_saved')}</p>` : ''}
    ${PAGES.filter(([id]) => !ctx.url.searchParams.get('open') || ctx.url.searchParams.get('open') === id).map(([id, keys]) => html`<details class="panel pg" ${ctx.url.searchParams.get('open') === id ? 'open' : ''}><summary>${navIcon(id === 'about' ? 'file' : 'mail')}<span>${t(id)}</span></summary>
      <form method="post"><input type="hidden" name="page" value="${id}">
      ${keys.map(field)}<button class="btn">${t('save')}</button></form></details>`)}`);
}

const AGENTS = [['nia', 'ნია'], ['taia', 'თაია']];
async function settings(ctx) {
  const { db, t, form } = ctx;
  const icon_key = AGENTS.map(([id]) => `${id}_icon`).find(k => form?.has(k));
  if (icon_key) {
    const icon = String(form.get(icon_key));
    if (form.get('action') === 'remove') await db.prepare('DELETE FROM settings WHERE k=?').bind(icon_key).run();
    else if (icon.length <= 150000 && ICON_RE.test(icon))
      await db.prepare('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(icon_key, icon).run();
    return redirect(ctx, '/admin/settings?saved=1');
  }
  if (form) {
    await db.batch(SETTING_KEYS.map(k => {
      const v = (form.get(k) ?? '').trim().slice(0, 500);
      return db.prepare('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(k, v);
    }));
    return redirect(ctx, '/admin/settings?saved=1');
  }
  return view(ctx, html`<form method="post" class="panel">
    ${ctx.url.searchParams.get('saved') ? html`<p class="notice">${t('a_saved')}</p>` : ''}
    <p class="muted">${t('a_blank')}</p>
    ${SETTING_KEYS.map(k => html`<label>${t(`s_${k}`)}<input name="${k}" value="${ctx.settings[k]}" maxlength="500"></label>`)}
    <button class="btn">${t('save')}</button></form>
    <div class="agents">${AGENTS.map(([id, name]) => { const key = `${id}_icon`, src = ctx.settings[key]; return html`<form method="post" class="panel agent">
      <div class="agent-head">${src ? html`<img src="${src}" alt="" width="72" height="72">` : html`<span class="agent-ph">${[...name][0]}</span>`}
        <div><h2>${name}</h2><p class="muted">${t(`a_${id}_role`)}</p></div></div>
      <label>${t(`a_${key}`)}<input type="file" data-icon="${key}" accept="image/png,image/jpeg,image/webp" data-bad="${t('logo_bad')}"></label>
      <input type="hidden" name="${key}">
      <div class="agent-actions"><button class="btn" disabled>${t('save')}</button>
        ${src ? html`<button class="link danger" name="action" value="remove">${t('delete')}</button>` : ''}</div></form>`; })}</div>
    ${iconScript}`);
}

const guard = fn => ctx => ctx.user?.is_admin ? fn(ctx) : notFound(ctx);
export default {
  '/admin': guard(overview), '/admin/companies': guard(companies), '/admin/categories': guard(categories),
  '/admin/users': guard(ctx => adminUsers(ctx, view)), '/admin/users/edit': guard(ctx => adminUserEdit(ctx, view)), '/admin/ratings': guard(ctx => adminRatings(ctx, view)), '/admin/pages': guard(pages), '/admin/settings': guard(settings),
  '/admin/banners': guard(ctx => adminPromos(ctx, view)), '/admin/banners/edit': guard(ctx => adminPromoEdit(ctx, view)),
  '/admin/news': guard(ctx => adminNews(ctx, view)), '/admin/news/edit': guard(ctx => adminNewsEdit(ctx, view)),
};
