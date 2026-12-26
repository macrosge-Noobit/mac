const text = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const url = v => /^https?:\/\/[^\s"'<>]+$/i.test(text(v, 300)) ? text(v, 300) : '';

const host = u => new URL(u).hostname.replace(/^www\./, '');
/** ლოგოს ბმული მიიღება მხოლოდ კომპანიის საკუთარი დომენიდან */
function logoUrl(v, website) {
  const u = url(v);
  if (!u.startsWith('https://') || !website) return '';
  try { const a = host(u), b = host(website); return a === b || a.endsWith('.' + b) ? u : ''; } catch { return ''; }
}

/** ჩანაწერის შემოწმება: აბრუნებს გასუფთავებულ ობიექტს ან null-ს */
export function clean(e) {
  const d = {
    name_ka: text(e?.name_ka, 150), name_en: text(e?.name_en, 150), tax_id: text(e?.tax_id, 11),
    city: text(e?.city, 80), address: text(e?.address, 200), phone: text(e?.phone, 60), email: text(e?.email, 120),
    website: url(e?.website), about_ka: text(e?.about_ka, 2000), about_en: text(e?.about_en, 2000), source: url(e?.source),
  };
  if (d.tax_id && !/^\d{9}$/.test(d.tax_id)) d.tax_id = ''; // მხოლოდ იურიდიული პირის კოდი
  return d.name_ka && d.website && d.source && text(e.category, 100) ? { d, category: text(e.category, 100), logo: logoUrl(e.logo, d.website) } : null;
}

/** ახალი ჩანაწერები ემატება "მოლოდინში" სტატუსით; თითოეული მხოლოდ ერთხელ */
export async function importDrafts(db, list) {
  if (!list.length) return;
  const admin = await db.prepare('SELECT id FROM users WHERE is_admin=1 ORDER BY id LIMIT 1').first();
  if (!admin) return;
  const done = new Set((await db.prepare('SELECT k FROM imports').all()).results.map(r => r.k));
  for (const entry of list) {
    const ok = clean(entry);
    if (!ok) continue;
    const { d, category } = ok;
    const key = d.website.toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '');
    if (done.has(key)) { await queueLogo(db, done, d.website, ok.logo); continue; }
    const cat = await db.prepare('SELECT id FROM categories WHERE name_ka=? LIMIT 1').bind(category).first();
    if (!cat) continue;
    const row = { ...d, category_id: cat.id, user_id: admin.id, status: 'pending',
      search_text: [d.name_ka, d.name_en, d.tax_id, d.about_ka, d.about_en].join(' ').toLowerCase() };
    const cols = Object.keys(row);
    // batch ტრანზაქციაა: პარალელური გაშვებისას კომპანია არ გაორმაგდება
    await db.batch([
      db.prepare(`INSERT INTO companies (${cols}) SELECT ${cols.map(() => '?')}
        WHERE NOT EXISTS (SELECT 1 FROM imports WHERE k=?)
        AND NOT EXISTS (SELECT 1 FROM companies WHERE name_ka=? OR (tax_id<>'' AND tax_id=?) OR (website<>'' AND website=?))`)
        .bind(...Object.values(row), key, d.name_ka, d.tax_id, d.website),
      db.prepare('INSERT OR IGNORE INTO imports (k) VALUES (?)').bind(key),
    ]);
    await queueLogo(db, done, d.website, ok.logo);
  }
}

/** ლოგოს ბმული იწერება ერთხელ; თუ კომპანიას ლოგო უკვე აქვს, არ იცვლება */
async function queueLogo(db, done, website, logo) {
  if (!logo || done.has('logo:' + logo)) return;
  done.add('logo:' + logo);
  await db.batch([
    db.prepare('UPDATE companies SET logo_url=? WHERE website=? AND logo_v IS NULL').bind(logo, website),
    db.prepare('INSERT OR IGNORE INTO imports (k) VALUES (?)').bind('logo:' + logo),
  ]);
}
