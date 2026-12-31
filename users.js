// ადმინი → მომხმარებლები: სია, ყველა მონაცემი და რედაქტირება
import { html } from './html.js';
import { recount } from './rating.js';
import { hashPassword, tokenHash, USERNAME_RE } from './auth.js';
import { page, redirect, notFound, all, loc } from './views.js';

// თბილისის დრო (UTC+4), ფორმატი: დღე.თვე.წელი საათი:წუთი
const when = ms => ms ? new Date(ms + 4 * 3600e3).toISOString().replace(/^(\d+)-(\d+)-(\d+)T(\d\d:\d\d).*/, '$3.$2.$1 $4') : '—';

// კომპანიები, ლოგოები, ფოტოები და სესიები მომხმარებელთან ერთად იშლება; ადმინის ანგარიში არ იშლება
async function removeUser(ctx, id) {
  const { db, user } = ctx;
  if (id === user.id || !await db.prepare('SELECT id FROM users WHERE id=? AND is_admin=0').bind(id).first()) return;
  const rated = await all(db.prepare('SELECT company_id FROM ratings WHERE user_id=?').bind(id));
  await db.batch(['DELETE FROM sessions WHERE user_id=?', 'DELETE FROM ratings WHERE user_id=?', 'DELETE FROM rating_log WHERE user_id=?', 'DELETE FROM rating_log WHERE company_id IN (SELECT id FROM companies WHERE user_id=?)', 'DELETE FROM ratings WHERE company_id IN (SELECT id FROM companies WHERE user_id=?)', 'DELETE FROM photos WHERE company_id IN (SELECT id FROM companies WHERE user_id=?)',
    'DELETE FROM logos WHERE company_id IN (SELECT id FROM companies WHERE user_id=?)', 'DELETE FROM companies WHERE user_id=?', 'DELETE FROM users WHERE id=?']
    .map(q => db.prepare(q).bind(id)));
  if (rated.length) await db.batch(rated.map(r => recount(db, 'id=?', r.company_id)));
}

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
  return view(ctx, html`<form class="row"><input type="search" name="q" value="${q}" placeholder="${t('u_search')}" class="grow"><button class="btn">${t('u_find')}</button></form>
    ${rows.map(u => html`<div class="panel row"><span><a href="/admin/users/edit?id=${u.id}">${u.email}</a>${u.is_admin ? ' (admin)' : ''}
      <span class="muted">${[u.username && `@${u.username}`, u.name, u.phone, u.address].filter(Boolean).join(' · ')}</span></span>
      <div><span class="muted">${t('companies')}: ${u.n}</span> <a class="btn small ghost" href="/admin/users/edit?id=${u.id}">${t('edit')}</a></div></div>`)}`);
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
  return view(ctx, html`<p><a href="/admin/users">← ${t('a_users')}</a></p>
    ${url.searchParams.get('saved') ? html`<p class="notice">${t('a_saved')}</p>` : ''}${err ? html`<p class="notice">${err}</p>` : ''}
    <form method="post" class="panel post-form">
      <h2>${u.email}</h2>
      <p class="muted">ID: ${u.id} · ${t(u.is_admin ? 'u_admin' : 'u_member')} · ${t('u_created')}: ${when(u.created_at)} · ${t('u_last')}: ${when(u.last_login)}</p>
      <label>${t('email')}<input type="email" name="email" value="${v.email}" maxlength="190" required></label>
      <label>${t('username')}<input name="username" value="${v.username ?? ''}" maxlength="30" autocapitalize="none" spellcheck="false"></label>
      <label>${t('u_name')}<input name="name" value="${v.name ?? ''}" maxlength="100"></label>
      <label>${t('u_phone')}<input name="phone" value="${v.phone ?? ''}" maxlength="40"></label>
      <label>${t('reg_address')}<input name="address" value="${v.address ?? ''}" maxlength="255"></label>
      <label>${t('u_new_pass')}<input type="password" name="new_password" autocomplete="new-password" minlength="8" maxlength="200"></label>
      <p class="muted">${t('u_pass_note')}</p>
      <button class="btn">${t('save')}</button>
    </form>
    <h2>${t('companies')} (${companies.length})</h2>
    ${companies.map(c => html`<div class="panel row"><span><a href="/company?id=${c.id}">${loc(ctx, c, 'name')}</a>
      <span class="muted">${[t(`status_${c.status}`), c.city].filter(Boolean).join(' · ')}</span></span>
      <a class="btn small ghost" href="/edit?id=${c.id}">${t('edit')}</a></div>`)}
    ${u.is_admin ? '' : html`<form method="post" class="inline"><button class="link danger" name="action" value="delete" onclick="return confirm('${t('u_delete_confirm')}')">${t('u_delete')}</button></form>`}`);
}
