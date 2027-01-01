// ადმინი → მომხმარებლები: სია, ყველა მონაცემი და რედაქტირება
import { html } from './html.js';
import { recount } from './rating.js';
import { hashPassword, tokenHash, USERNAME_RE } from './auth.js';
import { page, redirect, notFound, all, loc } from './views.js';
import { logoImg } from './logo.js';
import { icon } from './icons.js';

// თბილისის დრო (UTC+4), ფორმატი: დღე.თვე.წელი საათი:წუთი
const when = ms => ms ? new Date(ms + 4 * 3600e3).toISOString().replace(/^(\d+)-(\d+)-(\d+)T(\d\d:\d\d).*/, '$3.$2.$1 $4') : '—';

const initial = title => [...title.replace(/^@/, '')][0].toUpperCase();

// კომპანიები, ლოგოები, ფოტოები და სესიები მომხმარებელთან ერთად იშლება; ადმინის ანგარიში არ იშლება
export async function deleteUserData(db, id) {
  if (!await db.prepare('SELECT id FROM users WHERE id=? AND is_admin=0').bind(id).first()) return;
  const rated = await all(db.prepare('SELECT company_id FROM ratings WHERE user_id=?').bind(id));
  await db.batch(['DELETE FROM sessions WHERE user_id=?', 'DELETE FROM ratings WHERE user_id=?', 'DELETE FROM rating_log WHERE user_id=?', 'DELETE FROM rating_log WHERE company_id IN (SELECT id FROM companies WHERE user_id=?)', 'DELETE FROM ratings WHERE company_id IN (SELECT id FROM companies WHERE user_id=?)', 'DELETE FROM photos WHERE company_id IN (SELECT id FROM companies WHERE user_id=?)',
    'DELETE FROM logos WHERE company_id IN (SELECT id FROM companies WHERE user_id=?)', 'DELETE FROM companies WHERE user_id=?', 'DELETE FROM users WHERE id=?']
    .map(q => db.prepare(q).bind(id)));
  if (rated.length) await db.batch(rated.map(r => recount(db, 'id=?', r.company_id)));
}

const removeUser = (ctx, id) => id === ctx.user.id ? null : deleteUserData(ctx.db, id);

export async function adminUsers(ctx, view) {
  const { db, t, form, url } = ctx;
  if (form) {
    if (form.get('action') === 'delete') await removeUser(ctx, Number(form.get('id')) || 0);
    return redirect(ctx, '/admin/users');
  }
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
  const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
  const rows = await all(db.prepare(`SELECT u.id, u.email, u.username, u.name, u.phone, u.address, u.is_admin, (SELECT COUNT(*) FROM companies c WHERE c.user_id=u.id) n FROM users u
    ${q ? `WHERE u.email LIKE ?1 ESCAPE '\\' OR u.username LIKE ?1 ESCAPE '\\' OR u.name LIKE ?1 ESCAPE '\\' OR u.phone LIKE ?1 ESCAPE '\\' OR u.address LIKE ?1 ESCAPE '\\'` : ''} ORDER BY u.id DESC LIMIT 200`).bind(...(q ? [like] : [])));
  const card = u => {
    const title = u.name || (u.username ? `@${u.username}` : u.email.split('@')[0]);
    const href = `/admin/users/edit?id=${u.id}`;
    return html`<div class="panel adm-co">
      <div class="adm-top"><span class="pill ${u.is_admin ? 'approved' : ''}">${t(u.is_admin ? 'u_admin' : 'u_member')}</span></div>
      <span class="usr-ava" aria-hidden="true">${initial(title)}</span>
      <div class="adm-body">
        <h3><a href="${href}">${title}</a></h3>
        <p class="muted">${u.email}</p>
        ${u.name && u.username ? html`<p class="muted">@${u.username}</p>` : ''}
        ${u.phone ? html`<p class="muted">${u.phone}</p>` : ''}
        ${u.address ? html`<p class="muted">${u.address}</p>` : ''}
      </div>
      <p class="usr-count"><b>${u.n}</b> ${t('companies')}</p>
      <a class="btn small ghost usr-open" href="${href}">${t('edit')}</a>
    </div>`;
  };
  return view(ctx, html`<form class="adm-search" method="get"><input type="search" name="q" value="${q}" placeholder="${t('u_search')}"><button class="btn">${t('u_find')}</button></form>
    ${rows.length ? html`<div class="adm-grid">${rows.map(card)}</div>` : html`<p class="muted">${t('empty')}</p>`}`);
}

export async function adminUserEdit(ctx, view) {
  const { db, t, form, url, user } = ctx, id = Number(url.searchParams.get('id')) || 0;
  const u = await db.prepare('SELECT id, email, username, name, phone, address, is_admin, created_at, last_login FROM users WHERE id=?').bind(id).first();
  if (!u) return notFound(ctx);
  let err = '', v = u;
  if (form) {
    if (form.get('action') === 'delete') {
      await removeUser(ctx, id);
      return redirect(ctx, '/admin/users');
    }
    const s = (k, max) => (form.get(k) ?? '').trim().slice(0, max);
    v = { ...u, email: s('email', 190).toLowerCase(), username: s('username', 30).toLowerCase(), name: s('name', 100), phone: s('phone', 40), address: s('address', 255) };
    const pass = form.get('new_password') ?? '';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) err = t('u_bad_email');
    else if (v.username && !USERNAME_RE.test(v.username)) err = t('bad_username');
    else if (v.username && await db.prepare('SELECT 1 FROM users WHERE username=? AND id<>?').bind(v.username, id).first()) err = t('username_taken');
    else if (pass && (pass.length < 8 || pass.length > 200)) err = t('u_bad_pass');
    else if (await db.prepare('SELECT 1 FROM users WHERE email=? AND id<>?').bind(v.email, id).first()) err = t('email_taken');
    else {
      await db.prepare('UPDATE users SET email=?, username=?, name=?, phone=?, address=? WHERE id=?').bind(v.email, v.username || null, v.name, v.phone, v.address, id).run();
      if (pass) {
        // ახალი პაროლის შემდეგ ძველი შესვლები უქმდება (ადმინის მიმდინარე სესია რჩება)
        const keep = id === user.id ? await tokenHash(ctx.token) : '';
        await db.batch([
          db.prepare('UPDATE users SET password=? WHERE id=?').bind(await hashPassword(pass), id),
          db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').bind(id, keep)]);
      }
      return redirect(ctx, `/admin/users/edit?id=${id}&saved=1`);
    }
  }
  const companies = await all(db.prepare('SELECT * FROM companies WHERE user_id=? ORDER BY id DESC').bind(id));
  const title = u.name || (u.username ? `@${u.username}` : u.email);
  const fact = (label, value) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`;
  const field = (label, control, cls = '') => html`<label class="${cls}">${label}${control}</label>`;
  return view(ctx, html`<div class="usr">
    <p><a href="/admin/users">← ${t('a_users')}</a></p>
    ${url.searchParams.get('saved') ? html`<p class="notice">${t('a_saved')}</p>` : ''}${err ? html`<p class="notice">${err}</p>` : ''}
    <div class="panel usr-head">
      <div class="usr-id">
        <span class="usr-ava" aria-hidden="true">${initial(title)}</span>
        <div><h2>${title}</h2>${title === u.email ? '' : html`<p class="muted">${u.email}</p>`}</div>
        <span class="pill ${u.is_admin ? 'approved' : ''} usr-role">${t(u.is_admin ? 'u_admin' : 'u_member')}</span>
      </div>
      <dl class="usr-facts">${fact('ID', u.id)}${fact(t('u_created'), when(u.created_at))}${fact(t('u_last'), when(u.last_login))}${fact(t('companies'), companies.length)}</dl>
    </div>
    <form method="post" class="co-form">
      <div class="panel co-sec"><h2>${t('u_sec_person')}</h2><div class="co-grid">
        ${field(t('u_name'), html`<input name="name" value="${v.name ?? ''}" maxlength="100">`)}
        ${field(t('u_phone'), html`<input type="tel" name="phone" value="${v.phone ?? ''}" maxlength="40">`)}
        ${field(t('reg_address'), html`<input name="address" value="${v.address ?? ''}" maxlength="255">`, 'wide')}
      </div></div>
      <div class="panel co-sec"><h2>${t('u_sec_account')}</h2><div class="co-grid">
        ${field(t('email'), html`<input type="email" name="email" value="${v.email}" maxlength="190" required>`)}
        ${field(t('username'), html`<input name="username" value="${v.username ?? ''}" maxlength="30" autocapitalize="none" spellcheck="false">`)}
        ${field(t('u_new_pass'), html`<input type="password" name="new_password" autocomplete="new-password" minlength="8" maxlength="200">`, 'wide')}
      </div><p class="muted usr-note">${t('u_pass_note')}</p></div>
      <div class="usr-save"><button class="btn">${t('save')}</button></div>
    </form>
    <div class="panel co-sec"><h2>${t('companies')} <span class="muted">(${companies.length})</span></h2>
      ${companies.length ? html`<ul class="usr-list">${companies.map(c => html`<li>${logoImg(c)}
        <div><a href="/company?id=${c.id}">${loc(ctx, c, 'name')}</a>${c.city ? html`<small class="muted">${c.city}</small>` : ''}</div>
        <span class="pill ${c.status}">${t(`status_${c.status}`)}</span>
        <a class="btn small ghost" href="/edit?id=${c.id}">${t('edit')}</a></li>`)}</ul>` : html`<p class="muted">${t('empty')}</p>`}
    </div>
    ${u.is_admin ? '' : html`<form method="post" class="usr-del"><button class="btn small ghost danger" name="action" value="delete" onclick="return confirm('${t('u_delete_confirm')}')">${t('u_delete')}</button></form>`}
  </div>`);
}
