import T from './lang.js';
import css from './css.js';
import { html } from './html.js';
import { mapFrame, parseGeo } from './map.js';
import { phoneFields, phoneScript, joinPhones } from './phones.js';
import { migrate } from './db.js';
import { icon, navIcon, catIcon } from './icons.js';
import { registerArt } from './art.js';
import { pwField, pwScript } from './pwfield.js';
import brandLogo from './brandlogo.js';
import { companyView } from './companyview.js';
import { rate, rateBadge } from './rating.js';
import { hashPassword, verifyPassword, safeEqual, randomHex, tokenHash, USERNAME_RE } from './auth.js';
import { page, redirect, notFound, all, searchForm, card, loc, today, tree, catOptions, star } from './views.js';
import adminRoutes from './admin.js';
import { account, accountMenu } from './account.js';
import { loadPromos, promo, promoImage, promoGo } from './promo.js';
import { newsList, newsPost, newsImage, newsCard, latestNews } from './news.js';
import { readLogo, saveLogo, removeLogo, logoImg, serveLogo, resizeScript } from './logo.js';
import { listPhotos, gallery, servePhoto, photosPage } from './photos.js';

const cookies = req => Object.fromEntries((req.headers.get('cookie') ?? '').split(/;\s*/).filter(Boolean).map(p => p.split('=')));
const cookie = (ctx, name, value, age) =>
  `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${ctx.url.protocol === 'https:' ? '; Secure' : ''}`;

const notice = msg => msg ? html`<p class="notice">${msg}</p>` : '';

const allCats = db => all(db.prepare('SELECT * FROM categories ORDER BY id'));
const allCities = async db =>
  (await all(db.prepare("SELECT DISTINCT city FROM companies WHERE status='approved' AND city<>'' ORDER BY city"))).map(r => r.city);

async function startSession(ctx, userId) {
  const token = randomHex(32), age = 60 * 60 * 24 * 14;
  await ctx.db.batch([
    ctx.db.prepare('DELETE FROM sessions WHERE expires < ?').bind(Date.now()),
    ctx.db.prepare('UPDATE users SET last_login=? WHERE id=?').bind(Date.now(), userId),
    ctx.db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').bind(await tokenHash(token), userId, Date.now() + age * 1000),
  ]);
  ctx.headers.append('set-cookie', cookie(ctx, 'sid', token, age));
}

/** 15 წუთში IP-დან მაქს. 10 ცდა */
async function throttled(ctx, kind) {
  const k = `${kind}:${ctx.req.headers.get('cf-connecting-ip') ?? 'local'}`, since = Date.now() - 900e3;
  const { n } = await ctx.db.prepare('SELECT COUNT(*) n FROM attempts WHERE k=? AND ts>?').bind(k, since).first();
  if (n >= 10) return true;
  await ctx.db.batch([
    ctx.db.prepare('DELETE FROM attempts WHERE ts<?').bind(since),
    ctx.db.prepare('INSERT INTO attempts VALUES (?, ?)').bind(k, Date.now()),
  ]);
  return false;
}

/* ---------- გვერდები ---------- */
async function home(ctx) {
  const { db, t } = ctx;
  const cats = await all(db.prepare(`SELECT c.*, COUNT(co.id) n FROM categories c
    LEFT JOIN companies co ON co.category_id=c.id AND co.status='approved' GROUP BY c.id ORDER BY c.id`));
  const latest = await all(db.prepare("SELECT * FROM companies WHERE status='approved' ORDER BY id DESC LIMIT 6"));
  const news = await latestNews(db);
  return page(ctx, '', html`
    <section class="hero"><h1>${t('tagline')}</h1>${searchForm(ctx, cats, await allCities(db))}</section>
    <section class="free-note">
      <div class="free-head"><div><span class="free-tag">${t('free_tag')}</span><h2>${t('free_title')}</h2><p>${t('free_text')}</p></div>
        <div class="free-btns"><a class="free-btn" href="${ctx.user ? '/edit' : '/register'}">${icon('plus')}<span>${t('add_company')}</span></a>
          <a class="free-btn ghost" href="/search">${t('free_browse')}</a></div></div>
      <ol class="free-steps">${[['users', 'free_s1'], ['building', 'free_s2'], ['star', 'free_s3']].map(([ic, k]) => html`<li>
        <span class="free-ico">${ic === 'star' ? star : navIcon(ic)}</span><div><b>${t(k)}</b><small>${t(`${k}_d`)}</small></div></li>`)}</ol>
    </section>
    <h2>${t('categories')}</h2>
    <div class="cats">${tree(cats).map((c, i) => html`<div class="cat k${i % 3}">
      <span class="ico">${icon(catIcon(c))}</span>
      <div class="body"><a class="top" href="/search?cat=${c.id}"><span>${loc(ctx, c, 'name')}</span><b>${c.subs.reduce((n, s) => n + s.n, c.n)}</b></a>
      ${c.subs.length ? html`<div class="subs">${c.subs.map(s => html`<a href="/search?cat=${s.id}">${loc(ctx, s, 'name')} <b>${s.n}</b></a>`)}</div>` : ''}</div>
    </div>`)}</div>
    ${promo(ctx, 'home')}
    ${latest.length ? html`<h2>${t('latest')}</h2><div class="grid">${latest.map(c => card(ctx, c))}</div>` : ''}
    ${news.length ? html`${promo(ctx, 'news')}<h2><a href="/news">${t('news')}</a></h2><div class="posts">${news.map(n => newsCard(ctx, n))}</div>` : ''}`);
}

async function search(ctx) {
  const { db, t, url } = ctx, q = url.searchParams;
  const where = ["status='approved'"], p = [];
  // instr: D1-ში LIKE-ის შაბლონს სიგრძის მკაცრი ზღვარი აქვს
  const s = (q.get('q') ?? '').trim().toLowerCase().slice(0, 100);
  if (s) { where.push('instr(search_text, ?) > 0'); p.push(s); }
  if (/^\d+$/.test(q.get('cat') ?? '')) {
    // მთავარი კატეგორია მოიცავს თავის ქვეკატეგორიებსაც
    where.push('category_id IN (SELECT id FROM categories WHERE id=? OR parent_id=?)');
    p.push(Number(q.get('cat')), Number(q.get('cat')));
  }
  if (q.get('city')) { where.push('city=?'); p.push(q.get('city')); }
  const w = where.join(' AND '), per = 20;
  const { n } = await db.prepare(`SELECT COUNT(*) n FROM companies WHERE ${w}`).bind(...p).first();
  const pages = Math.max(1, Math.ceil(n / per));
  const cur = Math.min(pages, Math.max(1, parseInt(q.get('page'), 10) || 1));
  const rows = await all(db.prepare(`SELECT * FROM companies WHERE ${w} ORDER BY name_ka
    LIMIT ${per} OFFSET ${(cur - 1) * per}`).bind(...p));
  const link = n => { const u = new URL(url); u.searchParams.set('page', n); return u.pathname + u.search; };
  return page(ctx, t('companies'), html`
    ${searchForm(ctx, await allCats(db), await allCities(db))}
    ${rows.length ? html`<p class="muted">${t('found')}: ${n}</p>` : html`<div class="no-result">
      <span class="no-ico">${icon('search')}</span><h2>${t('nothing')}</h2><p>${t('nothing_hint')}</p>
      <a class="btn" href="/search">${t('nothing_all')}</a></div>`}
    <div class="list">${rows.map(c => card(ctx, c))}</div>
    ${pages > 1 ? html`<p class="pager">
      ${cur > 1 ? html`<a href="${link(cur - 1)}">← ${t('prev')}</a>` : ''}<span>${cur} / ${pages}</span>
      ${cur < pages ? html`<a href="${link(cur + 1)}">${t('next')} →</a>` : ''}</p>` : ''}`);
}

async function company(ctx) {
  const { db, t, user } = ctx;
  const c = await db.prepare(`SELECT co.*, c.icon cat_icon, c.name_ka cat_ka, c.name_en cat_en, p.id top_id, p.name_ka top_ka, p.name_en top_en FROM companies co
    JOIN categories c ON c.id=co.category_id LEFT JOIN categories p ON p.id=c.parent_id WHERE co.id=?`).bind(Number(ctx.url.searchParams.get('id')) || 0).first();
  const own = c && user && (user.is_admin || user.id === c.user_id);
  if (!c || (c.status !== 'approved' && !own)) return notFound(ctx);
  if (ctx.form) return rate(ctx, c);
  return page(ctx, loc(ctx, c, 'name'), await companyView(ctx, c, await listPhotos(db, c.id), own));
}

async function register(ctx) {
  const { db, t, form } = ctx;
  let err = '';
  const email = (form?.get('email') ?? '').trim().toLowerCase();
  const username = (form?.get('username') ?? '').trim().toLowerCase();
  const phone = (form?.get('phone') ?? '').trim(), address = (form?.get('address') ?? '').trim().replace(/\s+/g, ' ');
  if (form) {
    const pass = form.get('password') ?? '';
    if (await throttled(ctx, 'register')) err = t('too_many');
    else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 190 || pass.length < 8 || pass.length > 200) err = t('bad_register');
    else if (form.get('password2') !== pass) err = t('pw_mismatch');
    else if (!USERNAME_RE.test(username)) err = t('bad_username');
    else if (await db.prepare('SELECT 1 FROM users WHERE username=?').bind(username).first()) err = t('username_taken');
    // ტელეფონი: ციფრები, +, ფრჩხილები და ტირე; მინიმუმ 9 ციფრი
    else if (!/^\+?[\d\s()-]{9,20}$/.test(phone) || phone.replace(/\D/g, '').length < 9) err = t('bad_phone');
    else if (address.length < 5 || address.length > 255) err = t('bad_address');
    else {
      const row = await db.prepare('INSERT OR IGNORE INTO users (email, username, password, phone, address, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id')
        .bind(email, username, await hashPassword(pass), phone, address, Date.now()).first();
      if (!row) err = t('email_taken');
      else { await startSession(ctx, row.id); return redirect(ctx, '/edit'); }
    }
  }
  return page(ctx, t('register'), html`<div class="auth">
    <div class="auth-side">${registerArt}<div class="auth-hello"><p class="big">${t('reg_hello')}</p><p>${t('reg_sub')}</p></div></div>
    <form method="post" class="auth-form"><h1>${t('register')}</h1>
      <p class="muted">${t('have_account')} <a href="/login">${t('login')}</a></p>${notice(err)}
      <label>${t('email')}<input type="email" name="email" autocomplete="email" required value="${email}"></label>
      <label>${t('username')}<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" minlength="3" maxlength="30" pattern="[A-Za-z0-9][A-Za-z0-9._\\-]{2,29}" title="${t('username_hint')}" placeholder="${t('username_hint')}" required value="${username}"></label>
      ${pwField(ctx, 'password', t('password'), 'autocomplete="new-password" minlength="8" maxlength="200"')}
      ${pwField(ctx, 'password2', t('password_repeat'), `autocomplete="new-password" minlength="8" maxlength="200" data-mismatch="${t('pw_mismatch')}"`)}
      <label>${t('reg_phone')}<input type="tel" name="phone" autocomplete="tel" placeholder="5XX XX XX XX" maxlength="20" required value="${phone}"></label>
      <label>${t('reg_address')}<input name="address" autocomplete="street-address" placeholder="${t('reg_address_hint')}" minlength="5" maxlength="255" required value="${address}"></label>
      <p class="muted small">${t('reg_private')}</p>
      <button class="btn pill">${t('create_account')}</button></form></div>${pwScript(ctx)}`);
}

async function login(ctx) {
  const { db, t, form } = ctx;
  let err = '';
  if (form) {
    if (await throttled(ctx, 'login')) err = t('too_many');
    else {
      const u = await db.prepare('SELECT * FROM users WHERE email=?1 OR username=?1').bind((form.get('login') ?? '').trim().toLowerCase()).first();
      if (u && await verifyPassword((form.get('password') ?? '').slice(0, 200), u.password)) {
        await startSession(ctx, u.id);
        return redirect(ctx, '/my');
      }
      err = t('bad_login');
    }
  }
  return page(ctx, t('login'), html`<form method="post" class="panel narrow"><h1>${t('login')}</h1>${notice(err)}
    <label>${t('login_id')}<input name="login" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="190" required></label>
    ${pwField(ctx, 'password', t('login_password'), 'autocomplete="current-password" maxlength="200"')}
    <button class="btn">${t('login')}</button></form>${pwScript(ctx)}`);
}

async function logout(ctx) {
  if (ctx.form && ctx.token) await ctx.db.prepare('DELETE FROM sessions WHERE token=?').bind(await tokenHash(ctx.token)).run();
  if (ctx.form) ctx.headers.append('set-cookie', cookie(ctx, 'sid', '', 0));
  return redirect(ctx, '/');
}

const FIELDS = { name_ka: 190, name_en: 190, tax_id: 20, city: 100, address: 255, phone: 60, email: 190, website: 255, about_ka: 5000, about_en: 5000 };

async function edit(ctx) {
  const { db, t, user, form } = ctx;
  if (!user) return redirect(ctx, '/login');
  const id = Number(ctx.url.searchParams.get('id')) || 0;
  let c = {}, err = '';
  if (id) {
    c = await db.prepare('SELECT * FROM companies WHERE id=?').bind(id).first();
    if (!c || (!user.is_admin && c.user_id !== user.id)) return notFound(ctx);
  }
  if (form) {
    if (id && form.get('action') === 'delete') {
      await removeLogo(db, id);
      await db.prepare('DELETE FROM photos WHERE company_id=?').bind(id).run();
      await db.prepare('DELETE FROM ratings WHERE company_id=?').bind(id).run(); await db.prepare('DELETE FROM rating_log WHERE company_id=?').bind(id).run();
      await db.prepare('DELETE FROM companies WHERE id=?').bind(id).run();
      return redirect(ctx, '/my');
    }
    const d = {};
    for (const [f, max] of Object.entries(FIELDS)) d[f] = (form.get(f) ?? '').trim().slice(0, max);
    if (d.website && !/^https?:\/\//i.test(d.website)) d.website = `https://${d.website}`;
    d.category_id = Number(form.get('category_id')) || 0;
    d.phone = joinPhones(form.getAll('phone'));
    const logo = await readLogo(form.get('logo'));
    const geoRaw = (form.get('geo') ?? '').trim().slice(0, 1000), geo = parseGeo(geoRaw);
    d.geo = geo ?? '';
    const valid = d.name_ka && d.city && await db.prepare('SELECT id FROM categories WHERE id=?').bind(d.category_id).first();
    if (!valid || logo === false || geo === null) {
      err = t(!valid ? 'required' : geo === null ? 'geo_bad' : 'logo_bad');
      c = { ...c, ...d, geo: geoRaw };
    } else {
      d.search_text = [d.name_ka, d.name_en, d.tax_id, d.about_ka, d.about_en].join(' ').toLowerCase();
      d.status = user.is_admin ? 'approved' : 'pending';
      if (!id) d.user_id = user.id;
      const cols = Object.keys(d), vals = Object.values(d);
      let companyId = id;
      if (id) await db.prepare(`UPDATE companies SET ${cols.map(k => `${k}=?`)} WHERE id=?`).bind(...vals, id).run();
      else companyId = (await db.prepare(`INSERT INTO companies (${cols}) VALUES (${cols.map(() => '?')}) RETURNING id`).bind(...vals).first()).id;
      if (logo) await saveLogo(db, companyId, logo);
      else if (form.get('remove_logo')) await removeLogo(db, companyId);
      // ახალი კომპანიის შემდეგ იხსნება ფოტოების გვერდი
      return redirect(ctx, id ? '/my' : `/photos?id=${companyId}`);
    }
  }
  const title = id ? t('edit') : t('add_company');
  const cats = await allCats(db);
  const field = (f, wide) => {
    const req = f === 'name_ka' || f === 'city' ? 'required' : '';
    return html`<label class="${wide ? 'wide' : ''}">${t(f)}${req ? ' *' : ''}${f.startsWith('about')
      ? html`<textarea name="${f}" rows="6" maxlength="${FIELDS[f]}">${c[f]}</textarea>`
      : html`<input name="${f}" type="${f === 'email' ? 'email' : 'text'}" maxlength="${FIELDS[f]}" value="${c[f]}" ${req}>`}</label>`;
  };
  const section = (ic, label, body) => html`<section class="panel co-sec"><h2>${navIcon(ic)}<span>${label}</span></h2><div class="co-grid">${body}</div></section>`;
  return page(ctx, title, html`<form method="post" class="co-form" enctype="multipart/form-data"><h1>${title}</h1>${notice(err)}
    <p class="muted">${t('review_note')}</p>
    ${section('building', t('sec_main'), html`<label>${t('category')} *<select name="category_id" required><option value=""></option>
      ${catOptions(ctx, cats, c.category_id)}</select></label>${field('tax_id')}${field('name_ka')}${field('name_en')}`)}
    ${section('pin', t('co_contacts'), [field('city'), field('address'), phoneFields(ctx, c.phone), field('email'), field('website', true), html`<div class="co-geo"><label>${t('geo')}<input name="geo" value="${c.geo}" maxlength="1000" placeholder="41.7151, 44.7871"></label>
      <p class="hint">${t('geo_hint')} <a href="https://www.google.com/maps" target="_blank" rel="noopener noreferrer">Google Maps ↗</a></p>
      ${parseGeo(c.geo) ? mapFrame(ctx, parseGeo(c.geo)) : ''}</div>`])}
    ${section('file', t('sec_about'), [field('about_ka'), field('about_en')])}
    ${section('image', t('sec_logo'), html`<div class="logo-field wide">${logoImg(c)}<label>${t('logo')}<input type="file" name="logo" accept="image/png,image/jpeg,image/webp"></label></div>
      ${c.logo_v ? html`<label class="check wide"><input type="checkbox" name="remove_logo" value="1"> ${t('logo_remove')}</label>` : ''}
      <p class="wide">${id ? html`<a href="/photos?id=${id}">${t('photos')} →</a>` : html`<span class="muted">${t('photos_after')}</span>`}</p>`)}
    <div class="co-save"><button class="btn">${t('save')}</button>
    ${id ? html`<button class="link danger" name="action" value="delete" formnovalidate onclick="return confirm(this.textContent+'?')">${t('delete')}</button>` : ''}</div>
  </form>${resizeScript}${phoneScript}`);
}

async function my(ctx) {
  const { db, t, user } = ctx;
  if (!user) return redirect(ctx, '/login');
  const rows = await all(db.prepare('SELECT * FROM companies WHERE user_id=? ORDER BY id DESC').bind(user.id));
  const cats = new Map((await all(db.prepare('SELECT * FROM categories'))).map(c => [c.id, c]));
  return page(ctx, t('my_companies'), html`<div class="usr"><h1>${t('my_cabinet')}</h1>${accountMenu(ctx)}
    <p><a class="btn split" href="/edit"><span class="ico">${icon('plus')}</span><span>${t('add_company')}</span></a></p>
    ${rows.length ? '' : html`<p>${t('empty')}</p>`}
    ${rows.length ? html`<div class="adm-grid">${rows.map(c => { const cat = cats.get(c.category_id); return html`<div class="panel adm-co">
      <div class="adm-top"><span class="pill ${c.status}">${t(`status_${c.status}`)}</span></div>
      ${logoImg(c)}
      <div class="adm-body"><h3><a href="/company?id=${c.id}">${loc(ctx, c, 'name')}</a></h3>
        <p class="muted">${[cat && loc(ctx, cat, 'name'), c.city].filter(Boolean).join(' · ')}</p>${rateBadge(ctx, c, 'card-rate')}</div>
      <div class="my-actions"><a class="btn small" href="/edit?id=${c.id}">${navIcon('edit')}<span>${t('edit')}</span></a><a class="btn small ghost" href="/photos?id=${c.id}">${navIcon('image')}<span>${t('photos')}</span></a>
        <form method="post" action="/edit?id=${c.id}" class="my-del"><button class="link danger" name="action" value="delete" onclick="return confirm('${t('acc_co_confirm')}')">${t('delete')}</button></form></div></div>`; })}</div>` : ''}</div>`);
}

/** პირველი ადმინი: მუშაობს მხოლოდ SETUP_KEY ცვლადით და სანამ ადმინი არ არსებობს */
async function setup(ctx) {
  const { db, t, form, env } = ctx;
  if (!env.SETUP_KEY || env.SETUP_KEY.length < 12 || await db.prepare('SELECT id FROM users WHERE is_admin=1').first()) return notFound(ctx);
  let err = '';
  if (form) {
    const email = (form.get('email') ?? '').trim().toLowerCase(), pass = form.get('password') ?? '';
    if (await throttled(ctx, 'setup')) err = t('too_many');
    else if (!await safeEqual(env.SETUP_KEY, form.get('key') ?? '') || !email.includes('@') || pass.length < 8) err = 'შეამოწმეთ ველები';
    else {
      const row = await db.prepare('INSERT OR IGNORE INTO users (email, password, is_admin) VALUES (?, ?, 1) RETURNING id')
        .bind(email, await hashPassword(pass.slice(0, 200))).first();
      if (!row) err = t('email_taken');
      else { await startSession(ctx, row.id); return redirect(ctx, '/admin'); }
    }
  }
  return page(ctx, 'Setup', html`<form method="post" class="panel narrow"><h1>ადმინის შექმნა</h1>${notice(err)}
    <label>Setup key<input type="password" name="key" required></label>
    <label>${t('email')}<input type="email" name="email" required></label>
    <label>${t('password')}<input type="password" name="password" minlength="8" required></label>
    <button class="btn">OK</button></form>`);
}

// „ჩვენ შესახებ“ და „კონტაქტი“: ტექსტს ადმინი წერს (ადმინი → გვერდები)
function about(ctx) {
  const { t, lang, settings } = ctx, text = settings[`about_${lang}`] || settings.about_ka;
  return page(ctx, t('about'), html`<h1>${t('about')}</h1><div class="panel text">${text || t('page_empty')}</div>`);
}
function contact(ctx) {
  const { t, lang, settings: s } = ctx, pick = k => s[`${k}_${lang}`] || s[`${k}_ka`];
  const text = pick('contact'), address = pick('address'), phone = s.contact_phone, email = s.contact_email;
  return page(ctx, t('contact'), html`<h1>${t('contact')}</h1>${text || !(phone || email || address) ? html`<div class="panel text">${text || t('page_empty')}</div>` : ''}
    ${phone || email || address ? html`<div class="panel">
      ${phone ? html`<p><b>${t('phone')}:</b> <a href="tel:${phone.replace(/[^+\d]/g, '')}">${phone}</a></p>` : ''}
      ${email ? html`<p><b>${t('email')}:</b> <a href="mailto:${email}">${email}</a></p>` : ''}
      ${address ? html`<p><b>${t('address')}:</b> ${address}</p>${mapFrame(ctx, address)}` : ''}</div>` : ''}`);
}

const ROUTES = { '/about': about, '/contact': contact, '/': home, '/search': search, '/company': company, '/register': register, '/login': login, '/logout': logout, '/edit': edit, '/my': my, '/account': ctx => account(ctx, throttled), '/packages': ctx => redirect(ctx, '/'), '/setup': setup, '/logo': serveLogo, '/photo': servePhoto, '/photos': photosPage, '/news': newsList, '/news/post': newsPost, '/news/image': newsImage, '/promo/img': promoImage, '/promo/go': promoGo, ...adminRoutes };

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const headers = new Headers({
      'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
      'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'same-origin',
    });
    if (url.pathname === '/assets/logo.svg')
      return new Response(brandLogo, { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' } });
    if (url.pathname === '/assets/style.css')
      return new Response(css, { headers: { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
    try {
      await migrate(env.DB);
      const jar = cookies(req);
      const asked = url.searchParams.get('lang');
      const lang = ['ka', 'en'].includes(asked) ? asked : (jar.lang === 'en' ? 'en' : 'ka');
      const ctx = { req, env, url, headers, lang, db: env.DB, token: jar.sid, form: null, t: k => T[lang][k] ?? k, today: today() };
      ctx.settings = Object.fromEntries((await all(env.DB.prepare('SELECT k, v FROM settings'))).map(r => [r.k, r.v]));
      if (ctx.settings[`tagline_${lang}`]) ctx.t = k => k === 'tagline' ? ctx.settings[`tagline_${lang}`] : T[lang][k] ?? k;
      if (asked === lang) headers.append('set-cookie', cookie(ctx, 'lang', lang, 31536000));
      ctx.user = jar.sid ? await env.DB.prepare('SELECT u.id, u.is_admin FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?')
        .bind(await tokenHash(jar.sid), Date.now()).first() : null;
      if (req.method === 'POST') {
        if (Number(req.headers.get('content-length')) > 1024 * 1024) return new Response(ctx.t('logo_bad'), { status: 413, headers: { 'content-type': 'text/plain; charset=utf-8' } });
        // CSRF: ფორმა მხოლოდ ჩვენი საიტიდან მიიღება
        if (req.headers.get('origin') !== url.origin) return new Response('Bad request', { status: 400 });
        ctx.form = await req.formData();
      }
      ctx.promos = await loadPromos(ctx);
      const route = ROUTES[url.pathname];
      return route ? await route(ctx) : notFound(ctx);
    } catch (e) {
      console.error(e);
      // დროებითი დიაგნოსტიკა: შეცდომის მიზეზი გვერდზე ჩანს, პრობლემის პოვნის შემდეგ წაიშლება
      const why = String(e?.message ?? e).slice(0, 200);
      return new Response(`შეცდომა. სცადეთ მოგვიანებით.\n\n[${req.cf?.colo ?? '-'} ${new Date().toISOString()}] ${e?.name ?? 'Error'}: ${why}`, { status: 500, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
  },
};
