const CATS = [
  ['მშენებლობა','Construction'], ['კვების პროდუქტები','Food products'], ['ვაჭრობა','Trade'],
  ['სასტუმროები და რესტორნები','Hotels & restaurants'], ['ტრანსპორტი და ლოჯისტიკა','Transport & logistics'],
  ['ჯანდაცვა','Healthcare'], ['განათლება','Education'], ['საინფორმაციო ტექნოლოგიები','IT'],
  ['ფინანსები და დაზღვევა','Finance & insurance'], ['სოფლის მეურნეობა','Agriculture'],
  ['ავტომობილები','Automotive'], ['მომსახურება','Services'],
];

import drafts from './agent/companies.js';
import { importDrafts } from './agent/import.js';
import newsDrafts from './agent/news.js';
import { importNews } from './agent/news-import.js';

// ინახება მხოლოდ "დასრულდა": ერთი მოთხოვნის promise სხვა მოთხოვნას ვერ გადაეცემა (Workers),
// თორემ შეწყვეტილი მოთხოვნის შემდეგ ყველა დანარჩენი 500 შეცდომას იღებს
let done = false;
/** ცხრილები პირველივე მოთხოვნისას თავად იქმნება (პარალელური გაშვება უსაფრთხოა) */
export async function migrate(db) {
  if (done) return;
  await db.batch([
    `CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL, is_admin INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS attempts (k TEXT NOT NULL, ts INTEGER NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY, name_ka TEXT NOT NULL, name_en TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS companies (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, category_id INTEGER NOT NULL,
      name_ka TEXT NOT NULL, name_en TEXT, tax_id TEXT, city TEXT, address TEXT, phone TEXT, email TEXT, website TEXT,
      about_ka TEXT, about_en TEXT, search_text TEXT, status TEXT NOT NULL DEFAULT 'pending',
      plan TEXT NOT NULL DEFAULT 'free', plan_until TEXT, plan_request TEXT)`,
    `CREATE TABLE IF NOT EXISTS news_categories (id INTEGER PRIMARY KEY, name_ka TEXT NOT NULL, name_en TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS news (id INTEGER PRIMARY KEY, category_id INTEGER, title_ka TEXT NOT NULL, title_en TEXT,
      body_ka TEXT NOT NULL, body_en TEXT, status TEXT NOT NULL DEFAULT 'draft', published TEXT NOT NULL, cover_v INTEGER)`,
    `CREATE TABLE IF NOT EXISTS news_images (news_id INTEGER PRIMARY KEY, type TEXT NOT NULL, data BLOB NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS idx_news ON news (status, published)`,
    `CREATE TABLE IF NOT EXISTS banners (id INTEGER PRIMARY KEY, slot TEXT NOT NULL, title TEXT NOT NULL, link TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL, data BLOB NOT NULL, img_v INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1, starts TEXT NOT NULL,
      ends TEXT NOT NULL DEFAULT '', clicks INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS imports (k TEXT PRIMARY KEY)`,
    `CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS logos (company_id INTEGER PRIMARY KEY, type TEXT NOT NULL, data BLOB NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS photos (id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL, type TEXT NOT NULL, data BLOB NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS idx_photos ON photos (company_id)`,
    `CREATE TABLE IF NOT EXISTS ratings (company_id INTEGER NOT NULL, user_id INTEGER NOT NULL, score INTEGER NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (company_id, user_id))`,
    `CREATE TABLE IF NOT EXISTS rating_log (id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL, user_id INTEGER NOT NULL, score INTEGER NOT NULL, prev INTEGER, ts INTEGER NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS idx_c_list ON companies (status, category_id)`,
  ].map(s => db.prepare(s)));
  // ფიქსირებული id: პარალელური გაშვებისას კატეგორიები არ გაორმაგდება
  // არსებულ ბაზას ემატება ახალი სვეტები
  for (const [table, col, type] of [['companies', 'logo_v', 'INTEGER'], ['companies', 'rate_n', 'INTEGER'], ['companies', 'rate_avg', 'REAL'], ['categories', 'parent_id', 'INTEGER'], ['companies', 'source', 'TEXT'], ['companies', 'logo_url', 'TEXT'], ['categories', 'icon', 'TEXT'], ['news', 'source', 'TEXT'], ['users', 'name', 'TEXT'], ['users', 'phone', 'TEXT'], ['users', 'address', 'TEXT'], ['users', 'username', 'TEXT'], ['users', 'created_at', 'INTEGER'], ['users', 'last_login', 'INTEGER'], ['companies', 'geo', 'TEXT']]) {
    const cols = (await db.prepare(`PRAGMA table_info(${table})`).all()).results;
    if (!cols.some(c => c.name === col))
      await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`).run().catch(e => { if (!/duplicate column/i.test(e.message)) throw e; });
  }
  // მეტსახელი არ მეორდება (ინახება პატარა ასოებით; ძველ ანგარიშებს შეიძლება არ ჰქონდეს)
  await db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_u_username ON users (username)').run();
  // მხოლოდ ცარიელ ბაზაში: ადმინის მიერ წაშლილი კატეგორია აღარ დაბრუნდეს
  if (!await db.prepare('SELECT 1 FROM categories LIMIT 1').first()) await db.batch(CATS.map((c, i) =>
    db.prepare('INSERT OR IGNORE INTO categories (id, name_ka, name_en) VALUES (?, ?, ?)').bind(i + 1, ...c)));
  // ჟურნალამდე დაწერილი ქულებიც ჩანს
  await db.prepare('INSERT INTO rating_log (company_id, user_id, score, ts) SELECT company_id, user_id, score, ts FROM ratings WHERE NOT EXISTS (SELECT 1 FROM rating_log)').run();
  await importDrafts(db, drafts);
  await importNews(db, newsDrafts);
  done = true;
}
