import crypto from 'node:crypto';
import { config } from '../config.js';
import { bug } from '../bugs.js';
import { E } from './errors.js';
import { sha256 } from './helpers.js';

// Cursor = base64url(JSON) + "." + chữ ký, để client không tự tạo hay sửa được (REQ-APV-13)
const sign = (payload) => crypto.createHmac('sha256', config.jwtSecret).update(`cursor:${payload}`).digest('base64url').slice(0, 22);
const invalid = () => E.badRequest('Cursor không hợp lệ', undefined, 'INVALID_CURSOR');

/** Dấu vân tay của truy vấn (tài nguyên, bộ lọc, sort, user): cursor chỉ dùng được với đúng truy vấn đó */
export const fingerprint = (parts) => sha256(JSON.stringify(parts)).slice(0, 16);

export function encodeCursor(print, values) {
  const payload = Buffer.from(JSON.stringify({ f: print, k: values })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function decodeCursor(cursor, print, keys) {
  const [payload, mac, ...rest] = cursor.split('.');
  const expected = Buffer.from(sign(payload));
  const actual = Buffer.from(mac ?? '');
  if (rest.length || expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) throw invalid();
  const { f, k } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  // Số khóa khác nhau thì không so sánh được, kể cả khi B58 bỏ qua kiểm tra bộ lọc
  if ((f !== print && !bug('B58')) || k.length !== keys.length) throw E.badRequest('Cursor không khớp với bộ lọc hoặc cách sắp xếp hiện tại', undefined, 'CURSOR_MISMATCH');
  return k;
}

/**
 * Điều kiện "đứng sau bản ghi cuối trang trước" cho ORDER BY nhiều khóa, mỗi khóa có thể khác chiều.
 * keys: [{ sql, desc, cast }]; khóa cuối phải là id để thứ tự luôn xác định (REQ-APV-12).
 */
export function keysetWhere(keys, values, params) {
  const used = bug('B57') ? keys.slice(0, -1) : keys;
  const ph = used.map((k, i) => `$${params.push(String(values[i]))}::${k.cast}`);
  return `(${used.map((k, i) => `(${[...used.slice(0, i).map((p, j) => `${p.sql} = ${ph[j]}`), `${k.sql} ${k.desc ? '<' : '>'} ${ph[i]}`].join(' AND ')})`).join(' OR ')})`;
}

export const orderBySql = (keys) => keys.map((k) => `${k.sql} ${k.desc ? 'DESC' : 'ASC'}`).join(', ');

// Giá trị khóa lấy dạng text từ DB: timestamptz có micro giây, đọc qua Date của JS sẽ bị cắt còn mili giây
export const keySelect = (keys) => `ARRAY[${keys.map((k) => `(${k.sql})::text`).join(', ')}] AS cursor_key`;

/** rows đã lấy dư 1 dòng (limit + 1) để biết còn trang sau hay không (REQ-APV-11) */
export function toPage(rows, limit, print) {
  const page = rows.slice(0, limit);
  const hasMore = bug('B61') ? page.length === limit : rows.length > limit;
  return { page, pagination: { limit, nextCursor: hasMore ? encodeCursor(print, page.at(-1).cursor_key) : null, hasMore } };
}
