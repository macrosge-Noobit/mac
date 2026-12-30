// პაროლის ველი გამოჩენა/დამალვის ღილაკით
import { html, raw } from './html.js';

const svg = (cls, d) => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
// იკონები: Lucide (eye, eye-off), ISC ლიცენზია
const EYE = raw(svg('eye', '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>')
  + svg('eye-off', '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><path d="M2 2l20 20"/>'));

export const pwField = (ctx, name, label, attrs = '') => html`<label>${label}<span class="pw"><input type="password" name="${name}" ${raw(attrs)} required>
  <button type="button" class="pw-eye" aria-label="${ctx.t('pw_toggle')}" title="${ctx.t('pw_toggle')}" aria-pressed="false">${EYE}</button></span></label>`;

// თვალის ღილაკი და (რეგისტრაციაზე) პაროლების დამთხვევის შემოწმება
export const pwScript = ctx => html`<script>
(() => {
  for (const b of document.querySelectorAll('.pw-eye')) b.addEventListener('click', e => {
    e.preventDefault();
    const i = b.parentElement.querySelector('input'), show = i.type === 'password';
    i.type = show ? 'text' : 'password';
    b.setAttribute('aria-pressed', String(show));
  });
  const a = document.querySelector('input[name="password"]'), c = document.querySelector('input[name="password2"]');
  if (!c) return;
  const check = () => c.setCustomValidity(c.value && c.value !== a.value ? c.dataset.mismatch : '');
  a.addEventListener('input', check); c.addEventListener('input', check);
})();
</script>`;
