// კომპანიის ლოგო: შემოწმება, შენახვა და გაცემა
import { html } from './html.js';

export const MAX_BYTES = 500 * 1024;

/** ტიპი დგინდება ფაილის შიგთავსით და არა სახელით. SVG არ მიიღება (შეიძლება კოდს შეიცავდეს) */
export function sniff(b) {
  const at = (i, ...v) => v.every((x, k) => b[i + k] === x);
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  return null;
}

/** აბრუნებს null-ს თუ ფაილი არ აურჩევიათ, false-ს თუ ფაილი არ ვარგა */
export async function readLogo(file) {
  if (!file || typeof file === 'string' || !file.size) return null;
  if (file.size > MAX_BYTES) return false;
  const data = await file.arrayBuffer();
  const type = sniff(new Uint8Array(data));
  return type ? { type, data } : false;
}

export async function saveLogo(db, id, logo) {
  await db.batch([
    db.prepare('INSERT OR REPLACE INTO logos (company_id, type, data) VALUES (?, ?, ?)').bind(id, logo.type, logo.data),
    db.prepare('UPDATE companies SET logo_v=? WHERE id=?').bind(Date.now(), id),
  ]);
}

/** ნიას ნაპოვნი ლოგოების ჩამოტვირთვა (თითო ბმული ერთხელ იცდება) */
export async function fetchLogos(db) {
  const rows = (await db.prepare('SELECT id, logo_url FROM companies WHERE logo_url IS NOT NULL AND logo_v IS NULL LIMIT 5').all()).results;
  await Promise.all(rows.map(async c => {
    try {
      const res = await fetch(c.logo_url, { signal: AbortSignal.timeout(5000) });
      if (res.ok && Number(res.headers.get('content-length') ?? 0) <= MAX_BYTES) {
        const data = await res.arrayBuffer(), type = sniff(new Uint8Array(data));
        if (type && data.byteLength <= MAX_BYTES) await saveLogo(db, c.id, { type, data });
      }
    } catch { /* საიტი არ პასუხობს: კომპანია ლოგოს გარეშე რჩება */ }
    await db.prepare('UPDATE companies SET logo_url=NULL WHERE id=?').bind(c.id).run();
  }));
}

export async function removeLogo(db, id) {
  await db.batch([
    db.prepare('DELETE FROM logos WHERE company_id=?').bind(id),
    db.prepare('UPDATE companies SET logo_v=NULL WHERE id=?').bind(id),
  ]);
}

export const logoImg = c => c.logo_v
  ? html`<img class="logo-box" src="/logo?id=${c.id}&v=${c.logo_v}" alt="" loading="lazy">`
  : html`<span class="logo-box">NO LOGO</span>`;

export async function serveLogo(ctx) {
  const { db, user } = ctx;
  const r = await db.prepare('SELECT l.type, l.data, c.status, c.user_id FROM logos l JOIN companies c ON c.id=l.company_id WHERE c.id=?')
    .bind(Number(ctx.url.searchParams.get('id')) || 0).first();
  // დაუდასტურებელი კომპანიის ლოგო ჩანს მხოლოდ მფლობელისთვის და ადმინისთვის
  if (!r || (r.status !== 'approved' && !(user && (user.is_admin || user.id === r.user_id)))) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(r.data), { headers: {
    'content-type': r.type, 'x-content-type-options': 'nosniff',
    'cache-control': r.status === 'approved' ? 'public, max-age=86400' : 'private, no-store',
  } });
}

/**
 * ბრაუზერში ყოველი სურათი ოპტიმიზდება: 400x400 კვადრატი, ერთფეროვანი (ან გამჭვირვალე) ცარიელი კიდეები იჭრება,
 * ლოგო მთელ სივრცეს იკავებს. ფოტო (ერთფეროვანი ფონის გარეშე) ცენტრიდან იჭრება კვადრატად.
 */
export const resizeScript = html`<script>
(() => {
  const input = document.querySelector('input[name=logo]');
  const save = input.form.querySelector('button.btn');
  const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

  async function optimize(file) {
    const img = await createImageBitmap(file), k = Math.min(1, 1200 / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
    const src = canvas(w, h), sx = src.getContext('2d', { willReadFrequently: true });
    sx.drawImage(img, 0, 0, w, h);
    const px = sx.getImageData(0, 0, w, h).data;
    const at = (x, y) => px.subarray((y * w + x) * 4, (y * w + x) * 4 + 4);
    const bg = at(0, 0);
    const same = p => (bg[3] < 16 ? p[3] < 16 : [0, 1, 2, 3].every(i => Math.abs(p[i] - bg[i]) <= 24));
    const flat = [at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)].every(same);

    const out = canvas(400, 400), o = out.getContext('2d');
    o.imageSmoothingQuality = 'high';
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    if (flat) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!same(at(x, y))) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (x1 >= 0) {
      const cw = x1 - x0 + 1, ch = y1 - y0 + 1, s = 392 / Math.max(cw, ch);
      if (bg[3] >= 16) { o.fillStyle = 'rgb(' + bg[0] + ',' + bg[1] + ',' + bg[2] + ')'; o.fillRect(0, 0, 400, 400); }
      o.drawImage(src, x0, y0, cw, ch, (400 - cw * s) / 2, (400 - ch * s) / 2, cw * s, ch * s);
    } else {
      const side = Math.min(w, h);
      o.drawImage(src, (w - side) / 2, (h - side) / 2, side, side, 0, 0, 400, 400);
    }
    const encode = type => new Promise(r => out.toBlob(r, type, 0.88));
    let blob = await encode('image/webp');
    // ზოგი ბრაუზერი WebP-ს ვერ ქმნის: გაუმჭვირვალე სურათი JPEG-ად ინახება
    if (blob.type !== 'image/webp' && !(flat && bg[3] < 255)) blob = await encode('image/jpeg');
    return new File([blob], 'logo', { type: blob.type });
  }

  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    save.disabled = true; // დამუშავების დასრულებამდე შენახვა შეჩერებულია
    try {
      const dt = new DataTransfer();
      dt.items.add(await optimize(file));
      input.files = dt.files;
    } catch {}
    save.disabled = false;
  });
})();
</script>`;
