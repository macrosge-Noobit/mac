// ჩემი კაბინეტი: მომხმარებელი თვითონ ცვლის საკუთარ მონაცემებს, პაროლს, ან შლის ანგარიშს
import { html } from './html.js';
import { navIcon, icon } from './icons.js';
import { pwField, pwScript } from './pwfield.js';
import { hashPassword, verifyPassword, tokenHash, USERNAME_RE } from './auth.js';
import { page, redirect, all } from './views.js';
import { deleteUserData } from './users.js';

const emailScript = html`<script>
(() => {
  const box = document.getElementById('email-pass'), email = document.querySelector('#profile [name="email"]');
  const sync = () => {
    const changed = email.value.trim().toLowerCase() !== box.dataset.email;
    if (changed && !box.firstElementChild) box.append(document.getElementById('email-pass-field').content.cloneNode(true));
    if (!changed) box.replaceChildren();
    box.hidden = !changed;
  };
  email.addEventListener('input', sync);
  sync();
})();
</script>`;

/** კაბინეტის მენიუ (/account და /my გვერდებზე) */
export const accountMenu = ctx => html`<nav class="tabs acc-tabs">${[['/account', 'users', 'acc_data'], ['/my', 'grid', 'my_companies'], ['/edit', 'file', 'add_company']]
  .map(([href, ic, key]) => html`<a href="${href}" class="${ctx.url.pathname === href ? 'on' : ''}">${navIcon(ic)}<span>${ctx.t(key)}</span></a>`)}</nav>`;

export async function account(ctx, throttled) {
  const { db, t, form, url, user } = ctx;
  if (!user) return redirect(ctx, '/login');
  const u = await db.prepare('SELECT * FROM users WHERE id=?').bind(user.id).first();
  let err = '', v = u;
  const sent = form?.get('action') ?? url.searchParams.get('saved');

  if (form) {
    const action = form.get('action');
    // პაროლის შემოწმება (ცდების ლიმიტით): საჭიროა ელფოსტის, პაროლის შეცვლისა და წაშლისთვის
    const confirmPass = async () => {
      if (await throttled(ctx, 'account')) return t('too_many');
      return await verifyPassword((form.get('current_password') ?? '').slice(0, 200), u.password) ? '' : t('acc_wrong_pass');
    };

    if (action === 'profile') {
      const s = (k, max) => (form.get(k) ?? '').trim().slice(0, max);
      v = { ...u, name: s('name', 100), username: s('nick', 30).toLowerCase(), phone: s('phone', 20), address: s('address', 255).replace(/\s+/g, ' '), email: s('email', 190).toLowerCase() };
      // ძველ ანგარიშს მეტსახელი შეიძლება არ ჰქონდეს: მაშინ ცარიელი დასაშვებია
      if ((v.username || u.username) && !USERNAME_RE.test(v.username)) err = t('bad_username');
      else if (v.username && await db.prepare('SELECT 1 FROM users WHERE username=? AND id<>?').bind(v.username, u.id).first()) err = t('username_taken');
      else if (!/^\+?[\d\s()-]{9,20}$/.test(v.phone) || v.phone.replace(/\D/g, '').length < 9) err = t('bad_phone');
      else if (v.address.length < 5) err = t('bad_address');
      else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) err = t('u_bad_email');
      else if (v.email !== u.email) err = await confirmPass() || (await db.prepare('SELECT 1 FROM users WHERE email=? AND id<>?').bind(v.email, u.id).first() ? t('email_taken') : '');
      if (!err) {
        await db.prepare('UPDATE users SET name=?, username=?, phone=?, address=?, email=? WHERE id=?').bind(v.name, v.username || null, v.phone, v.address, v.email, u.id).run();
        return redirect(ctx, '/account?saved=profile#profile');
      }
    }

    if (action === 'password') {
      const pass = form.get('password') ?? '';
      if (pass.length < 8 || pass.length > 200) err = t('u_bad_pass');
      else if (form.get('password2') !== pass) err = t('pw_mismatch');
      else err = await confirmPass();
      if (!err) {
        // სხვა მოწყობილობებზე შესვლები უქმდება, მიმდინარე რჩება
        await db.batch([
          db.prepare('UPDATE users SET password=? WHERE id=?').bind(await hashPassword(pass), u.id),
          db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').bind(u.id, await tokenHash(ctx.token))]);
        return redirect(ctx, '/account?saved=password#password');
      }
    }

    if (action === 'delete' && !u.is_admin) {
      err = await confirmPass();
      if (!err) {
        await deleteUserData(db, u.id);
        ctx.headers.append('set-cookie', 'sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
        return redirect(ctx, '/');
      }
    }
  }

  const title = u.name || (u.username ? `@${u.username}` : u.email.split('@')[0]);
  const { n } = await db.prepare('SELECT COUNT(*) n FROM companies WHERE user_id=?').bind(u.id).first();
  const field = (label, control, cls = '') => html`<label class="${cls}">${label}${control}</label>`;
  const msg = key => sent !== key ? '' : err ? html`<p class="notice acc-err" role="alert">${err}</p>` : url.searchParams.get('saved') ? html`<p class="notice acc-ok" role="status">${t('a_saved')}</p>` : '';
  // პაროლის მენეჯერისთვის: რომელ ანგარიშს ეკუთვნის პაროლის ველები
  const who = html`<input type="text" autocomplete="username" value="${u.email}" readonly hidden>`;
  const section = (ic, label, body) => html`<section class="panel co-sec"><h2>${navIcon(ic)}<span>${label}</span></h2>${body}</section>`;
  return page(ctx, t('my_cabinet'), html`<div class="usr">
    <h1>${t('my_cabinet')}</h1>${accountMenu(ctx)}
    <div class="panel usr-head"><div class="usr-id">
      <span class="usr-ava" aria-hidden="true">${[...title.replace(/^@/, '')][0].toUpperCase()}</span>
      <div><h2>${title}</h2><p class="muted">${u.email}</p></div>
      <a class="usr-role acc-count" href="/my"><b>${n}</b> ${t('companies')}</a>
    </div></div>
    <form method="post" class="co-form" id="profile" action="/account#profile">${section('users', t('u_sec_person'), html`<div class="co-grid">
        ${field(t('u_name'), html`<input name="name" value="${v.name}" maxlength="100" autocomplete="name">`)}
        ${field(t('username'), html`<input name="nick" value="${v.username}" minlength="3" maxlength="30" autocomplete="nickname" autocapitalize="none" spellcheck="false" ${u.username ? 'required' : ''}>`)}
        ${field(t('reg_phone'), html`<input type="tel" name="phone" value="${v.phone}" maxlength="20" autocomplete="tel" required>`)}
        ${field(t('email'), html`<input type="email" name="email" value="${v.email}" maxlength="190" autocomplete="email" required>`)}
        ${field(t('reg_address'), html`<input name="address" value="${v.address}" minlength="5" maxlength="255" autocomplete="street-address" required>`, 'wide')}
        <div class="wide acc-pass" id="email-pass" data-email="${u.email}"></div>
        <template id="email-pass-field">${field(t('acc_cur_pass'), html`<input type="password" name="current_password" maxlength="200" autocomplete="current-password" required>`)}
          <p class="muted usr-note">${t('acc_email_hint')}</p></template>
      </div><p class="muted usr-note">${t('reg_private')}</p>
      ${msg('profile')}<div class="usr-save"><button class="btn" name="action" value="profile">${t('save')}</button></div>`)}</form>
    <form method="post" class="co-form" id="password" action="/account#password">${section('sliders', t('acc_pass_title'), html`${who}<div class="co-grid">
        <div class="wide acc-pass">${pwField(ctx, 'current_password', t('acc_cur_pass'), 'autocomplete="current-password" maxlength="200"')}</div>
        ${pwField(ctx, 'password', t('acc_new_pass'), 'autocomplete="new-password" minlength="8" maxlength="200"')}
        ${pwField(ctx, 'password2', t('password_repeat'), `autocomplete="new-password" minlength="8" maxlength="200" data-mismatch="${t('pw_mismatch')}"`)}
      </div>${msg('password')}<div class="usr-save"><button class="btn" name="action" value="password">${t('acc_pass_btn')}</button></div>`)}</form>
    ${u.is_admin ? '' : html`<details class="panel acc-danger" id="delete" ${sent === 'delete' ? 'open' : ''}><summary>${t('acc_delete')}</summary>
      <form method="post" class="co-form" action="/account#delete">${who}${msg('delete')}<p>${t('acc_delete_warn')}</p>
        ${pwField(ctx, 'current_password', t('acc_cur_pass'), 'autocomplete="current-password" maxlength="200"')}
        <button class="btn small ghost danger" name="action" value="delete" onclick="return confirm('${t('acc_delete_confirm')}')">${t('acc_delete')}</button></form></details>`}
  </div>${pwScript(ctx)}${emailScript}`);
}
