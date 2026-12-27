const text = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';

export const CATEGORIES = { 'ეკონომიკა': 'Economy', 'ბიზნესი': 'Business', 'ტექნოლოგიები': 'Technology', 'კანონმდებლობა': 'Regulation', 'სპორტი': 'Sport' };

/** ჩანაწერის შემოწმება: აბრუნებს გასუფთავებულ ობიექტს ან null-ს */
export function cleanNews(e) {
  const d = {
    title_ka: text(e?.title_ka, 200), title_en: text(e?.title_en, 200), body_ka: text(e?.body_ka, 4000), body_en: text(e?.body_en, 4000),
    source: text(e?.source, 300), published: text(e?.date, 10),
  };
  const category = text(e?.category, 100);
  const ok = d.title_ka && d.body_ka && /^https:\/\/[^\s"'<>]+$/i.test(d.source)
    && /^\d{4}-\d{2}-\d{2}$/.test(d.published) && Object.hasOwn(CATEGORIES, category);
  return ok ? { d, category } : null;
}

/** სიახლე ემატება "დრაფტად" და მხოლოდ ერთხელ; წაშლილი თავიდან აღარ ჩნდება */
export async function importNews(db, list) {
  if (!list.length) return;
  const done = new Set((await db.prepare('SELECT k FROM imports').all()).results.map(r => r.k));
  for (const entry of list) {
    const ok = cleanNews(entry);
    if (!ok) continue;
    const { d, category } = ok, key = 'news:' + d.source.toLowerCase().replace(/\/+$/, '');
    if (done.has(key)) continue;
    done.add(key);
    await db.prepare('INSERT INTO news_categories (name_ka, name_en) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM news_categories WHERE name_ka=?)')
      .bind(category, CATEGORIES[category], category).run();
    const cat = await db.prepare('SELECT id FROM news_categories WHERE name_ka=? LIMIT 1').bind(category).first();
    const row = { ...d, category_id: cat.id, status: 'draft' }, cols = Object.keys(row);
    // batch ტრანზაქციაა: პარალელური გაშვებისას სიახლე არ გაორმაგდება
    await db.batch([
      db.prepare(`INSERT INTO news (${cols}) SELECT ${cols.map(() => '?')} WHERE NOT EXISTS (SELECT 1 FROM imports WHERE k=?)`)
        .bind(...Object.values(row), key),
      db.prepare('INSERT OR IGNORE INTO imports (k) VALUES (?)').bind(key),
    ]);
  }
}
