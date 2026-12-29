// ბანერები: საიტზე ჩვენება, დაკლიკებების დათვლა და ადმინში მართვა.
// მისამართებსა და CSS კლასებში "promo" წერია, რომ რეკლამის ბლოკერებმა გვერდი არ დაამახინჯონ.
import { html } from './html.js';
import { page, redirect, notFound, all } from './views.js';
import { sniff } from './logo.js';

const MAX_BYTES = 450 * 1024;
export const SLOTS = { top: [1140, 120], home: [1140, 250], news: [1140, 150], box: [300, 250], bottom: [1140, 120] };
const PUBLIC = ['/', '/search', '/company', '/news', '/news/post', '/packages', '/about', '/contact'];
const id_ = v => Number(v) || 0;
const isGif = b => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38;
const imageType = b => isGif(b) ? 'image/gif' : sniff(b);
const state = (b, today) => !b.active ? 'off' : b.starts > today ? 'wait' : b.ends && b.ends < today ? 'ended' : 'on';
const src = b => `/promo/img?id=${b.id}&v=${b.img_v}`;

/** საჯარო გვერდზე თითო ადგილისთვის ირჩევა ერთი აქტიური ბანერი (რამდენიმეს შემთხვევაში შემთხვევით) */
export async function loadPromos(ctx) {
  if (ctx.req.method !== 'GET' || !PUBLIC.includes(ctx.url.pathname)) return {};
  const rows = await all(ctx.db.prepare(`SELECT id, slot, title, link, img_v FROM banners
    WHERE active=1 AND starts<=? AND (ends='' OR ends>=?)`).bind(ctx.today, ctx.today));
  const pick = {};
  for (const slot of Object.keys(SLOTS)) {
    const list = rows.filter(r => r.slot === slot);
    if (list.length) pick[slot] = list[Math.floor(Math.random() * list.length)];
  }
  return pick;
}

export function promo(ctx, slot) {
  const b = ctx.promos?.[slot];
  if (!b) return '';
  const [w, h] = SLOTS[slot];
  const img = html`<img src="${src(b)}" alt="${b.title}" width="${w}" height="${h}">`;
  return html`<div class="promo promo-${slot}">${b.link ? html`<a href="/promo/go?id=${b.id}" target="_blank" rel="noopener sponsored">${img}</a>` : img}</div>`;
}

export async function promoImage(ctx) {
  const b = await ctx.db.prepare('SELECT type, data, active, starts, ends FROM banners WHERE id=?').bind(id_(ctx.url.searchParams.get('id'))).first();
  const live = b && state(b, ctx.today) === 'on';
  if (!b || (!live && !ctx.user?.is_admin)) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(b.data), { headers: {
    'content-type': b.type, 'x-content-type-options': 'nosniff', 'cache-control': live ? 'public, max-age=86400' : 'private, no-store',
  } });
}

export async function promoGo(ctx) {
  const b = await ctx.db.prepare('SELECT id, link, active, starts, ends FROM banners WHERE id=?').bind(id_(ctx.url.searchParams.get('id'))).first();
  if (!b || !b.link || state(b, ctx.today) !== 'on') return notFound(ctx);
  await ctx.db.prepare('UPDATE banners SET clicks=clicks+1 WHERE id=?').bind(b.id).run();
  return new Response(null, { status: 302, headers: { location: b.link, 'cache-control': 'no-store' } });
}

/* ---------- ადმინი ---------- */
export async function adminPromos(ctx, view) {
  const { db, t, form } = ctx;
  if (form) {
    const id = id_(form.get('id')), action = form.get('action');
    if (action === 'toggle') await db.prepare('UPDATE banners SET active=1-active WHERE id=?').bind(id).run();
    if (action === 'delete') await db.prepare('DELETE FROM banners WHERE id=?').bind(id).run();
    return redirect(ctx, '/admin/banners');
  }
  const rows = await all(db.prepare('SELECT id, slot, title, link, img_v, active, starts, ends, clicks FROM banners ORDER BY id DESC'));
  const day = d => d.split('-').reverse().join('.');
  const row = b => html`<div class="panel co"><div class="co-top">
    <img class="promo-mini" src="${src(b)}" alt="">
    <div class="co-info"><h3>${b.title}</h3>
      <p class="muted">${[t(`pr_${state(b, ctx.today)}`), `${day(b.starts)}${b.ends ? ` – ${day(b.ends)}` : ''}`, `${t('pr_clicks')}: ${b.clicks}`].join(' · ')}</p></div>
    <div class="co-actions">
      <form method="post" class="inline"><input type="hidden" name="id" value="${b.id}"><button class="btn small" name="action" value="toggle">${t(b.active ? 'pr_stop' : 'pr_start')}</button></form>
      <a class="btn small ghost" href="/admin/banners/edit?id=${b.id}">${t('edit')}</a>
      <form method="post" class="inline"><input type="hidden" name="id" value="${b.id}"><button class="link danger" name="action" value="delete" onclick="return confirm('${t('a_confirm')}')">${t('delete')}</button></form>
    </div></div></div>`;
  return view(ctx, html`${Object.entries(SLOTS).map(([slot, [w, h]]) => html`
    <h2>${t(`pr_slot_${slot}`)} <span class="muted promo-size">${w}×${h}</span></h2>
    <p class="muted">${t(`pr_where_${slot}`)}</p>
    ${rows.filter(b => b.slot === slot).map(row)}
    <p><a class="btn small ghost" href="/admin/banners/edit?slot=${slot}">+ ${t('pr_add')}</a></p>`)}`);
}

export async function adminPromoEdit(ctx, view) {
  const { db, t, form, url } = ctx, id = id_(url.searchParams.get('id'));
  let b = id ? await db.prepare('SELECT id, slot, title, link, img_v, active, starts, ends FROM banners WHERE id=?').bind(id).first() : null;
  if (id && !b) return notFound(ctx);
  let err = '';
  if (form) {
    const s = (k, max) => (form.get(k) ?? '').trim().slice(0, max);
    const date = k => /^\d{4}-\d{2}-\d{2}$/.test(s(k, 10)) ? s(k, 10) : '';
    const v = {
      slot: Object.hasOwn(SLOTS, s('slot', 10)) ? s('slot', 10) : 'top', title: s('title', 150), link: s('link', 500),
      starts: date('starts') || ctx.today, ends: date('ends'), active: form.get('active') ? 1 : 0,
    };
    const file = form.get('image');
    if (file && typeof file !== 'string' && file.size) {
      const data = file.size <= MAX_BYTES ? await file.arrayBuffer() : null;
      const type = data && imageType(new Uint8Array(data));
      if (type) Object.assign(v, { type, data, img_v: Date.now() }); else err = t('pr_bad_image');
    } else if (!id) err = t('pr_bad_image');
    if (v.link && !/^https?:\/\/[^\s"'<>]+$/i.test(v.link)) err = t('pr_bad_link');
    if (v.ends && v.ends < v.starts) err = t('pr_bad_dates');
    if (!v.title) err = t('pr_bad_title');
    if (!err) {
      const keys = Object.keys(v), vals = keys.map(k => v[k]);
      if (id) await db.prepare(`UPDATE banners SET ${keys.map(k => `${k}=?`).join(', ')} WHERE id=?`).bind(...vals, id).run();
      else await db.prepare(`INSERT INTO banners (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).bind(...vals).run();
      return redirect(ctx, '/admin/banners');
    }
    b = { ...b, ...v, img_v: b?.img_v };
  }
  b ??= { slot: url.searchParams.get('slot') || 'top', active: 1, starts: ctx.today, ends: '' };
  return view(ctx, html`<form method="post" enctype="multipart/form-data" class="panel">
    <h2>${t(id ? 'edit' : 'pr_add')}</h2>${err ? html`<p class="notice">${err}</p>` : ''}
    <label>${t('pr_title')}<input name="title" value="${b.title ?? ''}" maxlength="150" required></label>
    <label>${t('pr_place')}<select name="slot">${Object.entries(SLOTS).map(([k, [w, h]]) => html`<option value="${k}" ${b.slot === k ? 'selected' : ''}>${t(`pr_slot_${k}`)} — ${w}×${h}</option>`)}</select></label>
    ${b.img_v ? html`<img class="promo-preview" src="${src(b)}" alt="">` : ''}
    <label>${t('pr_image')}<input type="file" name="image" accept="image/png,image/jpeg,image/webp,image/gif" ${id ? '' : 'required'}></label>
    <p class="muted">${t('pr_image_hint')}</p>
    <label>${t('pr_link')}<input type="url" name="link" value="${b.link ?? ''}" maxlength="500" placeholder="https://"></label>
    <label>${t('pr_from')}<input type="date" name="starts" value="${b.starts}"></label>
    <label>${t('pr_to')}<input type="date" name="ends" value="${b.ends}"></label>
    <label class="check"><input type="checkbox" name="active" value="1" ${b.active ? 'checked' : ''}> ${t('pr_active')}</label>
    <button class="btn">${t('save')}</button></form>${shrinkScript}`);
}

// დიდი სურათი ბრაუზერში პატარავდება ადგილის ორმაგ სიგანემდე; GIF (ანიმაცია) უცვლელად იტვირთება
const shrinkScript = html`<script>
(() => {
  const input = document.querySelector('input[name="image"]'), save = input.form.querySelector('button.btn');
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file || file.type === 'image/gif') return;
    save.disabled = true;
    try {
      const img = await createImageBitmap(file);
      let width = Math.min(img.width, input.form.elements.slot.value === 'box' ? 600 : 1600), quality = 0.9, blob;
      for (let i = 0; i < 6; i++) {
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(width)); c.height = Math.max(1, Math.round(img.height * width / img.width));
        const x = c.getContext('2d');
        x.imageSmoothingQuality = 'high';
        x.drawImage(img, 0, 0, c.width, c.height);
        const encode = type => new Promise(r => c.toBlob(r, type, quality));
        blob = await encode('image/webp');
        if (blob.type !== 'image/webp') blob = await encode('image/png');
        if (blob.size <= 300 * 1024) break;
        width *= 0.85; quality -= 0.06;
      }
      if (blob.size < file.size || file.size > 300 * 1024) {
        const dt = new DataTransfer();
        dt.items.add(new File([blob], 'image', { type: blob.type }));
        input.files = dt.files;
      }
    } catch { /* ვერ დამუშავდა: სერვერი შეამოწმებს ორიგინალს */ }
    save.disabled = false;
  });
})();
</script>`;
