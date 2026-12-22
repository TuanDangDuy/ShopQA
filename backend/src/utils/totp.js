import crypto from 'node:crypto';

// TOTP theo RFC 6238 (HMAC-SHA1, 6 chữ số, bước 30 giây). Không dùng thư viện ngoài.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const PERIOD = 30;
export const DIGITS = 6;

export function base32Encode(buf) {
  let bits = '';
  for (const b of buf) bits += b.toString(2).padStart(8, '0');
  let out = '';
  for (let i = 0; i < bits.length; i += 5) out += ALPHABET[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
  return out;
}

export function base32Decode(str) {
  let bits = '';
  for (const c of str.replace(/=+$/, '').toUpperCase()) {
    const v = ALPHABET.indexOf(c);
    if (v < 0) throw new Error('base32 không hợp lệ');
    bits += v.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

export const generateSecret = () => base32Encode(crypto.randomBytes(20));
export const stepAt = (ms = Date.now()) => Math.floor(ms / 1000 / PERIOD);

export function totpAtStep(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const o = h[h.length - 1] & 0x0f;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** DIGITS).padStart(DIGITS, '0');
}

/** Trả về bước (step) khớp với mã trong khoảng ±window bước, hoặc null. Chỉ nhận bước lớn hơn lastUsedStep. */
export function matchTotp(secret, code, { window = 1, lastUsedStep = null, ms = Date.now() } = {}) {
  const now = stepAt(ms);
  for (let s = now - window; s <= now + window; s++) {
    if (lastUsedStep !== null && lastUsedStep !== undefined && s <= Number(lastUsedStep)) continue;
    const expected = Buffer.from(totpAtStep(secret, s));
    const given = Buffer.from(String(code));
    if (expected.length === given.length && crypto.timingSafeEqual(expected, given)) return s;
  }
  return null;
}

export const otpauthUrl = (email, secret) =>
  `otpauth://totp/ShopQA:${encodeURIComponent(email)}?secret=${secret}&issuer=ShopQA&algorithm=SHA1&digits=${DIGITS}&period=${PERIOD}`;
