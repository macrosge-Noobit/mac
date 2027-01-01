import { html } from './html.js';

// Google-ის ჩაშენებული რუკა მისამართის მიხედვით (გასაღები არ სჭირდება)
export const mapFrame = (ctx, query) => html`<iframe class="map" loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="${ctx.t('address')}"
  src="https://www.google.com/maps?q=${encodeURIComponent(query)}&hl=${ctx.lang}&z=16&output=embed"></iframe>`;

// ზუსტი ადგილი: "41.7151, 44.7871" ან Google Maps-ის სრული ბმული. აბრუნებს "lat,lng"-ს, ცარიელს ან null-ს (გაუგებარია)
export function parseGeo(input) {
  let s = (input ?? '').trim();
  if (!s) return '';
  try { s = decodeURIComponent(s); } catch {}
  const n = '(-?\\d{1,3}\\.\\d+)';
  const patterns = /^https?:\/\//i.test(s)
    ? [`!3d${n}!4d${n}`, `[?&](?:q|query|ll|destination)=(?:loc:)?${n},\\s*\\+?${n}`, `/(?:place|search)/${n},\\s*\\+?${n}`, `@${n},${n}`]
    : [`^\\(?${n}\\s*[,;\\s]\\s*${n}\\)?$`];
  for (const p of patterns) {
    const m = s.match(new RegExp(p));
    if (!m) continue;
    const lat = Number(m[1]), lng = Number(m[2]);
    return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? `${lat},${lng}` : null;
  }
  return null;
}
