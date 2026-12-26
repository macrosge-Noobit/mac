// კომპანიის ლოგო: შემოწმება, შენახვა და გაცემა
import { html } from './html.js';

export const MAX_BYTES = 500 * 1024;

/** ტიპი დგინდება ფაილის შიგთავსით და არა სახელით. SVG არ მიიღება (შეიძლება კოდს შეიცავდეს) */
function sniff(b) {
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

/** ბრაუზერში სურათი წინასწარ პატარავდება (მაქს. 400px), რომ დიდი ფაილიც აიტვირთოს */
export const resizeScript = html`<script>
document.querySelector('input[name=logo]').addEventListener('change', async e => {
  const input = e.target, file = input.files[0];
  if (!file) return;
  try {
    const img = await createImageBitmap(file), k = Math.min(1, 400 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/webp', 0.9));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'logo', { type: blob.type }));
    input.files = dt.files;
  } catch {}
});
</script>`;
