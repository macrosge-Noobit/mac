// html`` ყველა ჩასმულ მნიშვნელობას ავტომატურად ასუფთავებს (XSS-ისგან დაცვა)
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const out = v => v instanceof Safe ? v.s : Array.isArray(v) ? v.map(out).join('') : v === false || v == null ? '' : esc(v);
export const html = (s, ...v) => new Safe(s.reduce((a, part, i) => a + out(v[i - 1]) + part));
/** მხოლოდ კოდში ჩაწერილი სანდო მარკაპისთვის (იკონები) */
export const raw = s => new Safe(s);
