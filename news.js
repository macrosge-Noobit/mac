// სიახლეები (ბლოგი): საჯარო გვერდები და ადმინში მართვა
import { html } from './html.js';
import { page, redirect, notFound, all, loc } from './views.js';
import { sniff } from './logo.js';
import { promo } from './promo.js';

const MAX_BYTES = 450 * 1024;
const LIST = 'id, category_id, title_ka, title_en, substr(body_ka, 1, 220) body_ka, substr(body_en, 1, 220) body_en, status, published, cover_v, source';
const id_ = v => Number(v) || 0;
const date = d => d.split('-').reverse().join('.');
const cats = db => all(db.prepare('SELECT c.*, (SELECT COUNT(*) FROM news n WHERE n.category_id=c.id) n FROM news_categories c ORDER BY c.id'));
const cover = (n, cls) => n.cover_v ? html`<img class="${cls}" src="/news/image?id=${n.id}&v=${n.cover_v}" alt="" loading="lazy">` : '';

export const newsCard = (ctx, n, cat) => {
  const text = loc(ctx, n, 'body');
  return html`<a class="post-card" href="/news/post?id=${n.id}">${cover(n, 'post-thumb') || html`<span class="post-thumb"></span>`}
    <div><p class="post-meta">${date(n.published)}${cat ? ` · ${loc(ctx, cat, 'name')}` : ''}</p>
    <h3>${loc(ctx, n, 'title')}</h3><p>${text.length >= 220 ? `${text.slice(0, 200).trimEnd()}…` : text}</p></div></a>`;
};

export const latestNews = db => all(db.prepare(`SELECT ${LIST} FROM news WHERE status='published' ORDER BY published DESC, id DESC LIMIT 3`));

export async function newsList(ctx) {
  const { db, t, url } = ctx;
  const list = await cats(db), cat = id_(url.searchParams.get('cat'));
  const w = `status='published'${cat ? ' AND category_id=?' : ''}`, p = cat ? [cat] : [], per = 12;
  const { n } = await db.prepare(`SELECT COUNT(*) n FROM news WHERE ${w}`).bind(...p).first();
  const pages = Math.max(1, Math.ceil(n / per)), cur = Math.min(pages, Math.max(1, id_(url.searchParams.get('page'))));
  const rows = await all(db.prepare(`SELECT ${LIST} FROM news WHERE ${w} ORDER BY published DESC, id DESC LIMIT ${per} OFFSET ${(cur - 1) * per}`).bind(...p));
  const link = k => `/news?${cat ? `cat=${cat}&` : ''}page=${k}`;
  return page(ctx, t('news'), html`<h1>${t('news')}</h1>
    ${list.length ? html`<nav class="chips"><a href="/news" class="${cat ? '' : 'on'}">${t('news_all')}</a>${list.map(c => html`<a href="/news?cat=${c.id}" class="${cat === c.id ? 'on' : ''}">${loc(ctx, c, 'name')}</a>`)}</nav>` : ''}
    ${rows.length ? html`<div class="posts">${rows.map(r => newsCard(ctx, r, list.find(c => c.id === r.category_id)))}</div>` : html`<p class="muted">${t('news_none')}</p>`}
    ${pages > 1 ? html`<p class="pager">${cur > 1 ? html`<a href="${link(cur - 1)}">← ${t('prev')}</a>` : ''}<span>${cur} / ${pages}</span>${cur < pages ? html`<a href="${link(cur + 1)}">${t('next')} →</a>` : ''}</p>` : ''}${promo(ctx, 'box')}`);
}

export async function newsPost(ctx) {
  const { db, t, url, user } = ctx;
  const n = await db.prepare('SELECT * FROM news WHERE id=?').bind(id_(url.searchParams.get('id'))).first();
  if (!n || (n.status !== 'published' && !user?.is_admin)) return notFound(ctx);
  const cat = (await cats(db)).find(c => c.id === n.category_id);
  return page(ctx, loc(ctx, n, 'title'), html`<article class="panel post">
    <p class="post-meta">${date(n.published)}${cat ? html` · <a href="/news?cat=${cat.id}">${loc(ctx, cat, 'name')}</a>` : ''}${n.status !== 'published' ? ` · ${t('news_draft')}` : ''}</p>
    <h1>${loc(ctx, n, 'title')}</h1>${cover(n, 'post-cover')}
    <div class="post-body">${loc(ctx, n, 'body')}</div>
    ${n.source ? html`<p class="post-meta">${t('news_source')}: <a href="${n.source}" target="_blank" rel="noopener nofollow">${new URL(n.source).hostname.replace(/^www\./, '')}</a></p>` : ''}</article>
    <p><a href="/news">← ${t('news_back')}</a></p>${promo(ctx, 'box')}`);
}

export async function newsImage(ctx) {
  const r = await ctx.db.prepare('SELECT i.type, i.data, n.status FROM news_images i JOIN news n ON n.id=i.news_id WHERE n.id=?')
    .bind(id_(ctx.url.searchParams.get('id'))).first();
  if (!r || (r.status !== 'published' && !ctx.user?.is_admin)) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(r.data), { headers: {
    'content-type': r.type, 'x-content-type-options': 'nosniff',
    'cache-control': r.status === 'published' ? 'public, max-age=86400' : 'private, no-store',
  } });
}

/* ---------- ადმინი ---------- */
export async function adminNews(ctx, view) {
  const { db, t, form } = ctx;
  if (form) {
    const id = id_(form.get('id')), action = form.get('action');
    const ka = (form.get('name_ka') ?? '').trim().slice(0, 100), en = (form.get('name_en') ?? '').trim().slice(0, 100);
    if (action === 'add' && ka) await db.prepare('INSERT INTO news_categories (name_ka, name_en) VALUES (?, ?)').bind(ka, en || ka).run();
    if (action === 'save' && ka) await db.prepare('UPDATE news_categories SET name_ka=?, name_en=? WHERE id=?').bind(ka, en || ka, id).run();
    // კატეგორიის წაშლისას სიახლეები რჩება, უბრალოდ კატეგორიის გარეშე
    if (action === 'delete_cat') await db.batch([
      db.prepare('UPDATE news SET category_id=NULL WHERE category_id=?').bind(id),
      db.prepare('DELETE FROM news_categories WHERE id=?').bind(id)]);
    if (action === 'publish') await db.prepare("UPDATE news SET status='published' WHERE id=?").bind(id).run();
    if (action === 'delete') await db.batch([
      db.prepare('DELETE FROM news_images WHERE news_id=?').bind(id),
      db.prepare('DELETE FROM news WHERE id=?').bind(id)]);
    return redirect(ctx, '/admin/news');
  }
  const list = await cats(db);
  const rows = await all(db.prepare(`SELECT ${LIST} FROM news ORDER BY published DESC, id DESC LIMIT 200`));
  const inputs = c => html`<input name="name_ka" value="${c.name_ka}" placeholder="${t('name_ka')}" maxlength="100" required>
    <input name="name_en" value="${c.name_en}" placeholder="${t('name_en')}" maxlength="100">`;
  const confirm = html`onclick="return confirm('${t('a_confirm')}')"`;
  return view(ctx, html`
    <p><a class="btn" href="/admin/news/edit">${t('news_add')}</a></p>
    ${rows.length ? '' : html`<p class="muted">${t('news_none')}</p>`}
    ${rows.map(n => { const c = list.find(x => x.id === n.category_id); return html`<div class="panel co"><div class="co-top">
      ${cover(n, 'logo-box') || html`<span class="logo-box"></span>`}
      <div class="co-info"><h3><a href="/news/post?id=${n.id}">${n.title_ka}</a></h3>
        <p class="muted">${[t(n.status === 'published' ? 'news_published' : 'news_draft'), date(n.published), c?.name_ka].filter(Boolean).join(' · ')}</p></div>
      <div class="co-actions">${n.source ? html`<span class="btn small nia-tag taia-tag">თაია</span>` : ''}
        ${n.status === 'draft' ? html`<form method="post" class="inline"><input type="hidden" name="id" value="${n.id}"><button class="btn small" name="action" value="publish">${t('news_publish')}</button></form>` : ''}
        <a class="btn small ghost" href="/admin/news/edit?id=${n.id}">${t('edit')}</a>
        <form method="post" class="inline"><input type="hidden" name="id" value="${n.id}"><button class="link danger" name="action" value="delete" ${confirm}>${t('delete')}</button></form></div></div></div>`; })}
    <h2>${t('news_cats')}</h2>
    <div class="panel">
      <form method="post" class="inline">${inputs({})}<button class="btn small" name="action" value="add">${t('a_add')}</button></form>
      ${list.map(c => html`<div class="row"><form method="post" class="inline"><input type="hidden" name="id" value="${c.id}">${inputs(c)}<button class="btn small" name="action" value="save">${t('save')}</button></form>
        <div><span class="muted">${c.n}</span> <form method="post" class="inline"><input type="hidden" name="id" value="${c.id}"><button class="link danger" name="action" value="delete_cat" ${confirm}>${t('delete')}</button></form></div></div>`)}
    </div>`);
}

export async function adminNewsEdit(ctx, view) {
  const { db, t, form, url } = ctx, id = id_(url.searchParams.get('id'));
  let n = id ? await db.prepare('SELECT * FROM news WHERE id=?').bind(id).first() : null;
  if (id && !n) return notFound(ctx);
  const list = await cats(db);
  let err = '';
  if (form) {
    const s = (k, max) => (form.get(k) ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
    const day = s('published', 10);
    const v = {
      category_id: list.some(c => c.id === id_(form.get('category_id'))) ? id_(form.get('category_id')) : null,
      title_ka: s('title_ka', 200), title_en: s('title_en', 200), body_ka: s('body_ka', 20000), body_en: s('body_en', 20000),
      status: form.get('status') === 'published' ? 'published' : 'draft',
      published: /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : ctx.today,
    };
    let image = null;
    const file = form.get('cover');
    if (file && typeof file !== 'string' && file.size) {
      const data = file.size <= MAX_BYTES ? await file.arrayBuffer() : null;
      const type = data && sniff(new Uint8Array(data));
      if (type) image = { type, data }; else err = t('photos_bad');
    }
    if (!v.title_ka || !v.body_ka) err = t('news_bad');
    if (!err) {
      const keys = Object.keys(v), vals = keys.map(k => v[k]);
      let nid = id;
      if (id) await db.prepare(`UPDATE news SET ${keys.map(k => `${k}=?`).join(', ')} WHERE id=?`).bind(...vals, id).run();
      else nid = (await db.prepare(`INSERT INTO news (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')}) RETURNING id`).bind(...vals).first()).id;
      if (image) await db.batch([
        db.prepare('INSERT OR REPLACE INTO news_images (news_id, type, data) VALUES (?, ?, ?)').bind(nid, image.type, image.data),
        db.prepare('UPDATE news SET cover_v=? WHERE id=?').bind(Date.now(), nid)]);
      else if (form.get('no_cover')) await db.batch([
        db.prepare('DELETE FROM news_images WHERE news_id=?').bind(nid),
        db.prepare('UPDATE news SET cover_v=NULL WHERE id=?').bind(nid)]);
      return redirect(ctx, '/admin/news');
    }
    n = { ...n, ...v };
  }
  n ??= { status: 'published', published: ctx.today };
  const text = (k, max) => html`<label>${t(`news_${k}`)}<input name="${k}" value="${n[k] ?? ''}" maxlength="${max}"></label>`;
  const area = k => html`<label>${t(`news_${k}`)}<textarea name="${k}" rows="12" maxlength="20000">${n[k] ?? ''}</textarea></label>`;
  return view(ctx, html`<form method="post" enctype="multipart/form-data" class="panel post-form">
    <h2>${t(id ? 'edit' : 'news_add')}</h2>${err ? html`<p class="notice">${err}</p>` : ''}
    ${text('title_ka', 200)}${area('body_ka')}${text('title_en', 200)}${area('body_en')}
    <label>${t('category')}<select name="category_id"><option value="">${t('news_no_cat')}</option>${list.map(c => html`<option value="${c.id}" ${n.category_id === c.id ? 'selected' : ''}>${c.name_ka}</option>`)}</select></label>
    <label>${t('news_date')}<input type="date" name="published" value="${n.published}"></label>
    <label>${t('news_status')}<select name="status">${['published', 'draft'].map(x => html`<option value="${x}" ${n.status === x ? 'selected' : ''}>${t(`news_${x}`)}</option>`)}</select></label>
    ${cover(n, 'post-thumb')}
    <label>${t('news_cover')}<input type="file" name="cover" accept="image/png,image/jpeg,image/webp"></label>
    ${n.cover_v ? html`<label class="check"><input type="checkbox" name="no_cover" value="1"> ${t('news_cover_remove')}</label>` : ''}
    <button class="btn">${t('save')}</button></form>${shrinkScript}`);
}

// ატვირთვამდე ყდის სურათი ბრაუზერში პატარავდება (მაქს. 1600px)
const shrinkScript = html`<script>
(() => {
  const input = document.querySelector('input[name="cover"]'), save = input.form.querySelector('button.btn');
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    save.disabled = true;
    try {
      const img = await createImageBitmap(file);
      let side = 1600, quality = 0.82, blob;
      for (let i = 0; i < 6; i++) {
        const k = Math.min(1, side / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        const x = c.getContext('2d');
        x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
        x.imageSmoothingQuality = 'high';
        x.drawImage(img, 0, 0, c.width, c.height);
        const encode = type => new Promise(r => c.toBlob(r, type, quality));
        blob = await encode('image/webp');
        if (blob.type !== 'image/webp') blob = await encode('image/jpeg');
        if (blob.size <= 300 * 1024) break;
        side = Math.round(side * 0.85); quality -= 0.05;
      }
      const dt = new DataTransfer();
      dt.items.add(new File([blob], 'cover', { type: blob.type }));
      input.files = dt.files;
    } catch { /* ვერ დამუშავდა: სერვერი შეამოწმებს ორიგინალს */ }
    save.disabled = false;
  });
})();
</script>`;
