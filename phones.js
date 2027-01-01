import { html, raw } from './html.js';

export const MAX_PHONES = 4;

// ბაზაში ნომრები ერთ ველშია, მძიმით გამოყოფილი
export const phoneList = s => (s ?? '').split(/\s*[,;]\s*|\s+\/\s+/).filter(Boolean);
export const joinPhones = values => values.map(v => v.trim().slice(0, 60)).filter(Boolean).slice(0, MAX_PHONES).join(', ');

export function phoneFields(ctx, value) {
  const { t } = ctx, list = phoneList(value);
  const extra = v => html`<div class="phone-row"><input name="phone" type="tel" value="${v}" maxlength="60" aria-label="${t('phone_extra')}" placeholder="${t('phone_extra')}">
    <button type="button" class="phone-del" aria-label="${t('delete')}" title="${t('delete')}">×</button></div>`;
  return html`<div class="phones" data-max="${MAX_PHONES}"><label>${t('phone')}<input name="phone" type="tel" value="${list[0] ?? ''}" maxlength="60"></label>
    ${list.slice(1, MAX_PHONES).map(extra)}
    <button type="button" class="phone-add">+ ${t('phone_add')}</button><template>${extra('')}</template></div>`;
}

export const phoneScript = raw(`<script>
(() => {
  const box = document.querySelector('.phones'), add = box.querySelector('.phone-add'), max = Number(box.dataset.max);
  const sync = () => { add.hidden = box.querySelectorAll(':scope input').length >= max; };
  add.addEventListener('click', () => {
    add.before(box.querySelector('template').content.cloneNode(true));
    const inputs = box.querySelectorAll(':scope input'); inputs[inputs.length - 1].focus(); sync();
  });
  box.addEventListener('click', e => { const b = e.target.closest('.phone-del'); if (b) { b.parentElement.remove(); sync(); } });
  sync();
})();
</script>`);
