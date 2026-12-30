const enc = new TextEncoder();
// უფასო ტარიფს მოთხოვნაზე 10ms CPU აქვს; ფასიანზე გაზარდეთ 100000-მდე (Workers-ის ზღვარი)
const ITERATIONS = 50000;

const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const unhex = s => new Uint8Array(s.match(/../g).map(h => parseInt(h, 16)));
export const randomHex = n => hex(crypto.getRandomValues(new Uint8Array(n)));

async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}
export async function hashPassword(password) {
  const salt = randomHex(16);
  return `${ITERATIONS}$${salt}$${await derive(password, unhex(salt), ITERATIONS)}`;
}
export async function safeEqual(a, b) {
  const [x, y] = await Promise.all([a, b].map(s => crypto.subtle.digest('SHA-256', enc.encode(s))));
  return crypto.subtle.timingSafeEqual(x, y);
}
export async function verifyPassword(password, stored) {
  const [it, salt, h] = stored.split('$');
  return safeEqual(await derive(password, unhex(salt), Number(it)), h);
}
/** ბაზაში ინახება სესიის ტოკენის ჰეში და არა თავად ტოკენი */
export const tokenHash = async t => hex(await crypto.subtle.digest('SHA-256', enc.encode(t)));

// მეტსახელი: ლათინური ასოები, ციფრები, წერტილი, ტირე, ქვედა ტირე. '@' აკრძალულია, რომ ელფოსტაში არ აირიოს
export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,29}$/;
