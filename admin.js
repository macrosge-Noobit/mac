// ადმინისტრაციული პანელი
import { html } from './html.js';
import { icon, navIcon, catIcon, ICON_KEYS } from './icons.js';
import { logoImg, removeLogo, fetchLogos } from './logo.js';
import { page, redirect, notFound, all, loc, activePlan, tree } from './views.js';
import { adminPromos, adminPromoEdit } from './promo.js';
import { adminNews, adminNewsEdit } from './news.js';
import { adminUsers, adminUserEdit } from './users.js';

const TABS = [['/admin', 'a_overview', 'dashboard'], ['/admin/companies', 'companies', 'building'], ['/admin/categories', 'categories', 'grid'], ['/admin/users', 'a_users', 'users'], ['/admin/news', 'news', 'news'], ['/admin/banners', 'a_banners', 'image'], ['/admin/pages', 'a_pages', 'file'], ['/admin/settings', 'a_settings', 'sliders']];
const STATUSES = ['pending', 'approved', 'rejected'];
const PLANS = ['free', 'standard', 'premium'];
export const SETTING_KEYS = ['tagline_ka', 'tagline_en', 'banner_ka', 'banner_en', 'payment_ka', 'payment_en', 'price_standard', 'price_premium'];

function view(ctx, body) {
  const { t, url } = ctx;
  return page(ctx, t('admin'), html`<h1>${t('admin')}</h1>
    <div class="tabs">${TABS.map(([href, key, ic]) => html`<a href="${href}" class="${url.pathname === href || (href !== '/admin' && url.pathname.startsWith(`${href}/`)) ? 'on' : ''}">${navIcon(ic)}<span>${t(key)}</span></a>`)}</div>
    ${body}`);
}
const btn = (ctx, fields, action, label, danger) => html`<form method="post" class="inline">
  ${Object.entries(fields).map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`)}
  <button class="${danger ? 'link danger' : 'btn small'}" name="action" value="${action}" ${danger ? html`onclick="return confirm('${ctx.t('a_confirm')}')"` : ''}>${ctx.t(label)}</button></form> `;
// გადასამოწმებლად: საიდენტიფიკაციო კოდი, აგენტის წყარო და საჯარო რეესტრი
// ნიას ავატარი ბაზაში ინახება (საჯარო კოდში არ არის) და მხოლოდ ადმინს უჩანს
const ICON_RE = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+\/]+=*$/;
const badge = (ctx, c) => c.source ? html`<span class="btn small nia-tag">${ctx.settings.nia_icon ? html`<img src="${ctx.settings.nia_icon}" alt="" width="28" height="28">` : ''}ნია</span> ` : '';
// სურათი ბრაუზერში მცირდება 192×192-მდე, მთლიანად (მოჭრის გარეშე)
const iconScript = html`<script>
(() => {
  const file = document.querySelector('#nia-file'), form = file.form, out = form.elements.nia_icon, save = form.querySelector('button');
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
})();
</script>`;
const check = (ctx, c) => c.source ? html`<p class="muted">${c.tax_id ? html`${ctx.t('tax_id')}: ${c.tax_id} · ` : ''}<a href="${c.source}" target="_blank" rel="noopener noreferrer">${ctx.t('a_source')}</a> · <a href="https://enreg.reestri.gov.ge/" target="_blank" rel="noopener noreferrer">${ctx.t('a_registry')}</a></p>` : '';
const back = ctx => redirect(ctx, ctx.url.pathname + ctx.url.search);

async function setStatus(db, id, action) {
  if (action === 'approve' || action === 'reject')
    await db.prepare('UPDATE companies SET status=? WHERE id=?').bind(action === 'approve' ? 'approved' : 'rejected', id).run();
}

async function overview(ctx) {
  const { db, t, form } = ctx;
  if (form) {
    const id = Number(form.get('id')) || 0, action = form.get('action');
    await setStatus(db, id, action);
    if (action === 'activate') {
      const c = await db.prepare('SELECT * FROM companies WHERE id=?').bind(id).first();
      if (c?.plan_request) {
        const from = activePlan(c) === c.plan_request ? c.plan_until : ctx.today;
        await db.prepare("UPDATE companies SET plan=plan_request, plan_until=date(?, '+1 month'), plan_request=NULL WHERE id=?").bind(from, id).run();
      }
    }
    if (action === 'dismiss') await db.prepare('UPDATE companies SET plan_request=NULL WHERE id=?').bind(id).run();
    return back(ctx);
  }
  await fetchLogos(db);
  const n = await db.prepare(`SELECT (SELECT COUNT(*) FROM companies) companies, (SELECT COUNT(*) FROM companies WHERE status='pending') pending,
    (SELECT COUNT(*) FROM users) users, (SELECT COUNT(*) FROM companies WHERE plan<>'free' AND plan_until>=?) paid`).bind(ctx.today).first();
  const queue = await all(db.prepare("SELECT * FROM companies WHERE status='pending' ORDER BY id LIMIT 100"));
  const reqs = await all(db.prepare('SELECT * FROM companies WHERE plan_request IS NOT NULL ORDER BY id LIMIT 100'));
  return view(ctx, html`
    <div class="stats">${[['companies', n.companies], ['queue', n.pending], ['a_paid', n.paid], ['a_users', n.users]]
      .map(([k, v]) => html`<div class="panel"><p class="price">${v}</p><p class="muted">${t(k)}</p></div>`)}</div>
    <h2>${t('queue')} (${n.pending})</h2>
    ${queue.length ? '' : html`<p class="muted">${t('empty')}</p>`}
    ${queue.map(c => html`<div class="panel co"><div class="co-top">${logoImg(c)}<div class="co-info"><h3><a href="/company?id=${c.id}">${c.name_ka}</a></h3>${check(ctx, c)}</div><div class="co-actions">${badge(ctx, c)}${btn(ctx, { id: c.id }, 'approve', 'approve')}${btn(ctx, { id: c.id }, 'reject', 'reject')}</div></div></div>`)}
    <h2>${t('requests')} (${reqs.length})</h2>
    ${reqs.length ? '' : html`<p class="muted">${t('empty')}</p>`}
    ${reqs.map(c => html`<div class="panel row"><span>${c.name_ka} — ${t(`plan_${c.plan_request}`)}</span><div>${btn(ctx, { id: c.id }, 'activate', 'activate')}${btn(ctx, { id: c.id }, 'dismiss', 'reject', true)}</div></div>`)}`);
}

async function companies(ctx) {
  const { db, t, form, url } = ctx;
  if (form) {
    const id = Number(form.get('id')) || 0, action = form.get('action');
    await setStatus(db, id, action);
    if (action === 'delete') { await removeLogo(db, id); await db.prepare('DELETE FROM photos WHERE company_id=?').bind(id).run(); await db.prepare('DELETE FROM companies WHERE id=?').bind(id).run(); }
    if (action === 'plan') {
      const plan = form.get('plan'), until = form.get('until') ?? '';
      if (plan === 'free') await db.prepare("UPDATE companies SET plan='free', plan_until=NULL WHERE id=?").bind(id).run();
      else if (PLANS.includes(plan) && /^\d{4}-\d{2}-\d{2}$/.test(until))
        await db.prepare('UPDATE companies SET plan=?, plan_until=?, plan_request=NULL WHERE id=?').bind(plan, until, id).run();
    }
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
  const cats = new Map((await all(db.prepare('SELECT id, name_ka, name_en FROM categories'))).map(x => [x.id, x]));
  const row = c => {
    const plan = activePlan(c), cat = cats.get(c.category_id);
    return html`<div class="panel adm-co">
      <div class="adm-top"><span class="pill ${c.status}">${t(`status_${c.status}`)}</span>${plan !== 'free' ? html`<span class="pill plan">${t(`plan_${plan}`)}</span>` : ''}</div>
      ${logoImg(c)}
      <div class="adm-body">
        <h3><a href="/company?id=${c.id}">${c.name_ka}</a></h3>
        <p class="muted">${[cat && loc(ctx, cat, 'name'), c.city].filter(Boolean).join(' · ')}</p>
        ${c.owner ? html`<p class="muted">${c.owner}</p>` : ''}
        ${check(ctx, c)}
      </div>
      <div class="adm-act">${badge(ctx, c)}${c.status !== 'approved' ? btn(ctx, { id: c.id }, 'approve', 'approve') : ''}${c.status !== 'rejected' ? btn(ctx, { id: c.id }, 'reject', 'reject') : ''}</div>
      <details class="adm-more"><summary>${t('a_manage')}</summary>
        <div class="adm-pop"><form method="post" class="adm-plan"><input type="hidden" name="id" value="${c.id}">
          <select name="plan">${PLANS.map(x => html`<option value="${x}" ${c.plan === x ? 'selected' : ''}>${t(`plan_${x}`)}</option>`)}</select>
          <input type="date" name="until" value="${c.plan_until}" aria-label="${t('valid_until')}">
          <button class="btn small" name="action" value="plan">${t('a_set_plan')}</button></form>
        <div class="adm-links"><a class="btn small ghost" href="/edit?id=${c.id}">${t('edit')}</a><a class="btn small ghost" href="/photos?id=${c.id}">${t('photos')}</a>${btn(ctx, { id: c.id }, 'delete', 'delete', true)}</div></div>
      </details>
    </div>`;
  };
  return view(ctx, html`
    <div class="adm-head"><div class="chips">${tab('', t('a_all'), total)}${STATUSES.map(x => tab(x, t(`status_${x}`), counts[x] ?? 0))}</div>
      <a class="btn split" href="/edit"><span class="ico">${icon('plus')}</span><span>${t('add_company')}</span></a></div>
    <form class="adm-search" method="get">${STATUSES.includes(status) ? html`<input type="hidden" name="status" value="${status}">` : ''}
      <input type="search" name="q" value="${url.searchParams.get('q')}" placeholder="${t('search_ph')}"><button class="btn">${t('search')}</button></form>
    ${s ? html`<p class="muted">${t('found')}: ${n}</p>` : ''}
    ${rows.length ? html`<div class="adm-grid">${rows.map(row)}</div>` : html`<p class="muted">${t('empty')}</p>`}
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
    return redirect(ctx, '/admin/pages?saved=1');
  }
  const field = k => html`<label>${t(`s_${k}`)}${LONG.includes(k)
    ? html`<textarea name="${k}" rows="6" maxlength="5000">${ctx.settings[k]}</textarea>`
    : html`<input name="${k}" value="${ctx.settings[k]}" maxlength="200">`}</label>`;
  return view(ctx, html`${ctx.url.searchParams.get('saved') ? html`<p class="notice">${t('a_saved')}</p>` : ''}
    ${PAGES.map(([id, keys]) => html`<form method="post" class="panel"><h2>${t(id)}</h2><input type="hidden" name="page" value="${id}">
      ${keys.map(field)}<button class="btn">${t('save')}</button></form>`)}`);
}

async function settings(ctx) {
  const { db, t, form } = ctx;
  if (form?.has('nia_icon')) {
    const icon = String(form.get('nia_icon'));
    if (form.get('action') === 'remove') await db.prepare("DELETE FROM settings WHERE k='nia_icon'").run();
    else if (icon.length <= 150000 && ICON_RE.test(icon))
      await db.prepare("INSERT INTO settings (k, v) VALUES ('nia_icon', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(icon).run();
    return redirect(ctx, '/admin/settings?saved=1');
  }
  if (form) {
    await db.batch(SETTING_KEYS.map(k => {
      let v = (form.get(k) ?? '').trim().slice(0, 500);
      if (k.startsWith('price_') && !/^\d{1,6}$/.test(v)) v = '';
      return db.prepare('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(k, v);
    }));
    return redirect(ctx, '/admin/settings?saved=1');
  }
  return view(ctx, html`<form method="post" class="panel">
    ${ctx.url.searchParams.get('saved') ? html`<p class="notice">${t('a_saved')}</p>` : ''}
    <p class="muted">${t('a_blank')}</p>
    ${SETTING_KEYS.map(k => html`<label>${t(`s_${k}`)}<input name="${k}" value="${ctx.settings[k]}" maxlength="500" ${k.startsWith('price_') ? html`inputmode="numeric"` : ''}></label>`)}
    <button class="btn">${t('save')}</button></form>
    <form method="post" class="panel">
    <div class="row"><span class="nia">${ctx.settings.nia_icon ? html`<img src="${ctx.settings.nia_icon}" alt="" width="64" height="64">` : ''}ნია</span></div>
    <label>${t('a_nia_icon')}<input type="file" id="nia-file" accept="image/png,image/jpeg,image/webp" data-bad="${t('logo_bad')}"></label>
    <input type="hidden" name="nia_icon">
    <button class="btn" disabled>${t('save')}</button></form>
    ${ctx.settings.nia_icon ? html`<form method="post" class="panel"><input type="hidden" name="nia_icon" value="">
      <button class="link danger" name="action" value="remove">${t('delete')}</button></form>` : ''}
    ${iconScript}`);
}

const guard = fn => ctx => ctx.user?.is_admin ? fn(ctx) : notFound(ctx);
export default {
  '/admin': guard(overview), '/admin/companies': guard(companies), '/admin/categories': guard(categories),
  '/admin/users': guard(ctx => adminUsers(ctx, view)), '/admin/users/edit': guard(ctx => adminUserEdit(ctx, view)), '/admin/pages': guard(pages), '/admin/settings': guard(settings),
  '/admin/banners': guard(ctx => adminPromos(ctx, view)), '/admin/banners/edit': guard(ctx => adminPromoEdit(ctx, view)),
  '/admin/news': guard(ctx => adminNews(ctx, view)), '/admin/news/edit': guard(ctx => adminNewsEdit(ctx, view)),
};
