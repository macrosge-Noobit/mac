// კომპანიის ფოტოგალერეა (მაქს. 5 ფოტო)
import { html } from './html.js';
import { page, redirect, notFound, all, loc } from './views.js';
import { sniff } from './logo.js';

export const MAX_PHOTOS = 5;
const MAX_BYTES = 450 * 1024;

export const listPhotos = (db, companyId) => all(db.prepare('SELECT id FROM photos WHERE company_id=? ORDER BY id').bind(companyId));

/** კომპანიის გვერდზე: გალერეა, დაჭერისას ფოტო დიდდება */
export const gallery = (ctx, photos) => !photos.length ? '' : html`<h2>${ctx.t('photos')}</h2>
  <div class="gallery">${photos.map(p => html`<a href="/photo?id=${p.id}" target="_blank"><img src="/photo?id=${p.id}" alt="" loading="lazy"></a>`)}</div>
  <dialog class="viewer"><img alt=""><button class="btn small">✕</button></dialog>
  <script>
  (() => {
    const d = document.querySelector('.viewer');
    if (!d.showModal) return;
    document.querySelectorAll('.gallery a').forEach(a => a.addEventListener('click', e => {
      e.preventDefault(); d.querySelector('img').src = a.href; d.showModal();
    }));
    d.addEventListener('click', () => d.close());
  })();
  </script>`;

export async function servePhoto(ctx) {
  const { db, user } = ctx;
  const r = await db.prepare('SELECT p.type, p.data, c.status, c.user_id FROM photos p JOIN companies c ON c.id=p.company_id WHERE p.id=?')
    .bind(Number(ctx.url.searchParams.get('id')) || 0).first();
  if (!r || (r.status !== 'approved' && !(user && (user.is_admin || user.id === r.user_id)))) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(r.data), { headers: {
    'content-type': r.type, 'x-content-type-options': 'nosniff',
    'cache-control': r.status === 'approved' ? 'public, max-age=86400' : 'private, no-store',
  } });
}

export async function photosPage(ctx) {
  const { db, t, user, form } = ctx;
  if (!user) return redirect(ctx, '/login');
  const id = Number(ctx.url.searchParams.get('id')) || 0;
  const c = await db.prepare('SELECT * FROM companies WHERE id=?').bind(id).first();
  if (!c || (!user.is_admin && c.user_id !== user.id)) return notFound(ctx);
  let err = '';
  if (form) {
    if (form.get('delete')) {
      await db.prepare('DELETE FROM photos WHERE id=? AND company_id=?').bind(Number(form.get('delete')) || 0, id).run();
      return redirect(ctx, `/photos?id=${id}`);
    }
    let added = 0;
    for (const file of form.getAll('photo').slice(0, MAX_PHOTOS)) {
      if (typeof file === 'string' || !file.size) continue;
      const data = file.size <= MAX_BYTES ? await file.arrayBuffer() : null;
      const type = data && sniff(new Uint8Array(data));
      if (!type) { err = t('photos_bad'); continue; }
      // ლიმიტი მოწმდება თავად ჩაწერისას, რომ პარალელურმა ატვირთვამ არ გადააჭარბოს
      const res = await db.prepare(`INSERT INTO photos (company_id, type, data) SELECT ?1, ?2, ?3
        WHERE (SELECT COUNT(*) FROM photos WHERE company_id=?1) < ${MAX_PHOTOS}`).bind(id, type, data).run();
      if (res.meta.changes) added++; else err = t('photos_full');
    }
    // ჩვეულებრივი მომხმარებლის ახალი ფოტო, სხვა ცვლილებების მსგავსად, ადმინის შემოწმებას ელოდება
    if (added && !user.is_admin) await db.prepare("UPDATE companies SET status='pending' WHERE id=?").bind(id).run();
    if (!err) return redirect(ctx, `/photos?id=${id}`);
  }
  const photos = await listPhotos(db, id);
  const res = page(ctx, t('photos'), html`<div class="panel">
    <h1>${t('photos')}: ${loc(ctx, c, 'name')} (${photos.length}/${MAX_PHOTOS})</h1>
    ${err ? html`<p class="notice">${err}</p>` : ''}
    <p class="muted">${t('photos_hint')} ${user.is_admin ? '' : t('review_note')}</p>
    <div class="gallery">${photos.map(p => html`<figure><img src="/photo?id=${p.id}" alt="">
      <form method="post"><button class="link danger" name="delete" value="${p.id}">${t('delete')}</button></form></figure>`)}</div>
    ${photos.length < MAX_PHOTOS ? html`<form method="post" enctype="multipart/form-data" class="upload" data-free="${MAX_PHOTOS - photos.length}" data-wait="${t('uploading')}">
      <label>${t('photos_add')}<input type="file" name="photo" accept="image/png,image/jpeg,image/webp" multiple required></label>
      <button class="btn">${t('upload')}</button></form>` : ''}
    <p><a href="/company?id=${id}">${t('view_company')}</a> · <a href="/my">${t('my_companies')}</a></p>
  </div>${uploadScript}`, err ? 400 : 200);
  return res;
}

/** ბრაუზერში ფოტო პატარავდება (მაქს. 1280px) და თითო ცალკე იგზავნება */
const uploadScript = html`<script>
(() => {
  const form = document.querySelector('form.upload');
  if (!form) return;
  async function shrink(file) {
    const img = await createImageBitmap(file);
    let side = 1280, quality = 0.82, blob;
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
    return blob;
  }
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const button = form.querySelector('button'), files = [...form.photo.files].slice(0, Number(form.dataset.free));
    button.disabled = true;
    let failed = null;
    for (let i = 0; i < files.length; i++) {
      button.textContent = form.dataset.wait + ' ' + (i + 1) + '/' + files.length;
      const body = new FormData();
      try { body.append('photo', await shrink(files[i]), 'photo'); } catch { body.append('photo', files[i]); }
      const res = await fetch(location.href, { method: 'POST', body }).catch(() => null);
      if (!res || !res.ok) failed = res;
    }
    if (failed) document.open(), document.write(await failed.text()), document.close();
    else location.reload();
  });
})();
</script>`;
