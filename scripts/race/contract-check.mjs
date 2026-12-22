#!/usr/bin/env node
// Luyện contract test, tương thích ngược và phân trang cursor cho API v1/v2 (SPEC mục 24).
// Không cần cài thêm gói nào (Node 18+). Dùng:
//   node scripts/race/contract-check.mjs [--only contract|compat|cursor|errors] [--base http://localhost:4000] [--key qa-secret-key]
// contract: so phản hồi v2 với schema trong /api-docs-v2.json (thiếu trường, thừa trường, sai kiểu, sai enum).
// compat:   so phản hồi v1 với docs/contracts/v1-baseline.json, header báo ngừng, và số liệu v1 = v2.
// cursor:   đi hết các trang, so với danh sách v1; thêm sản phẩm giữa chừng; cursor sai và cursor dùng nhầm bộ lọc.
// errors:   mọi lỗi v2 theo RFC 9457, lỗi v1 giữ định dạng cũ.
// Mỗi dòng in "ĐÚNG" hoặc "LỆCH" kèm chi tiết. Script reset dữ liệu mẫu ở đầu (POST /test/reset).
import fs from 'node:fs';

const arg = (n, d) => {
  const i = process.argv.indexOf('--' + n);
  return i > -1 ? process.argv[i + 1] : d;
};
const BASE = arg('base', 'http://localhost:4000');
const KEY = arg('key', 'qa-secret-key');
const ONLY = arg('only', null);

const call = async (method, path, { body, token, raw, headers } = {}) => {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Test-Key': KEY, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  return { status: r.status, headers: r.headers, data: await r.json().catch(() => null) };
};
const get = (path, token) => call('GET', path, { token });

let bad = 0;
const check = (name, problems) => {
  const list = [problems].flat().filter(Boolean);
  if (list.length) bad++;
  console.log(`${list.length ? '🔴 LỆCH' : '🟢 ĐÚNG'} ${name}${list.length ? `\n     ${list.slice(0, 5).join('\n     ')}${list.length > 5 ? `\n     … và ${list.length - 5} chỗ khác` : ''}` : ''}`);
};
const same = (label, actual, expected) => (JSON.stringify(actual) === JSON.stringify(expected) ? null : `${label}: nhận ${JSON.stringify(actual)}, mong đợi ${JSON.stringify(expected)}`);

// ---- Bộ kiểm tra JSON Schema rút gọn: chỉ các từ khóa mà hai file hợp đồng dùng ----
const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
function validate(schema, v, root, path = '$') {
  if (schema.$ref) return validate(schema.$ref.slice(2).split('/').reduce((o, k) => o[k], root), v, root, path);
  if (v === null && schema.nullable) return [];
  const types = [schema.type].flat().filter(Boolean);
  const t = typeOf(v);
  if (types.length && !types.includes(t) && !(t === 'integer' && types.includes('number'))) return [`${path}: kiểu ${t}, hợp đồng là ${types.join(' hoặc ')}`];
  const out = [];
  if (schema.enum && !schema.enum.includes(v)) out.push(`${path}: "${v}" không thuộc ${schema.enum.join(', ')}`);
  if (schema.minimum !== undefined && v < schema.minimum) out.push(`${path}: ${v} nhỏ hơn ${schema.minimum}`);
  if (schema.maximum !== undefined && v > schema.maximum) out.push(`${path}: ${v} lớn hơn ${schema.maximum}`);
  if (t === 'object') {
    for (const k of schema.required ?? []) if (!(k in v)) out.push(`${path}.${k}: thiếu trường bắt buộc`);
    for (const [k, x] of Object.entries(v)) {
      if (schema.properties?.[k]) out.push(...validate(schema.properties[k], x, root, `${path}.${k}`));
      else if (schema.additionalProperties === false) out.push(`${path}.${k}: trường không có trong hợp đồng`);
    }
  }
  if (t === 'array' && schema.items) v.forEach((x, i) => out.push(...validate(schema.items, x, root, `${path}[${i}]`)));
  return out;
}

const must = async (promise, status) => {
  const r = await promise;
  if (r.status !== status) throw new Error(`Chuẩn bị dữ liệu lỗi: HTTP ${r.status} ${JSON.stringify(r.data)}`);
  return r.data;
};
await must(call('POST', '/api/v1/test/reset'), 200);
const login = async (email, password) => (await must(call('POST', '/api/v1/auth/login', { body: { email, password } }), 200)).accessToken;
const c1 = await login('customer01@shopqa.test', 'Customer@123');
const c2 = await login('customer02@shopqa.test', 'Customer@123');
const admin = await login('admin@shopqa.test', 'Admin@123');
const spec = await must(get('/api-docs-v2.json'), 200);
const baseline = JSON.parse(fs.readFileSync(new URL('../../docs/contracts/v1-baseline.json', import.meta.url), 'utf8'));
const v2Schema = (name, v) => validate({ $ref: `#/components/schemas/${name}` }, v, spec);
const v1Schema = (name, v) => validate({ $ref: `#/definitions/${name}` }, v, baseline);
const orders1 = (await must(get('/api/v1/orders?limit=50', c1), 200)).items;

/** Đi hết các trang; trả các bản ghi và số trang */
async function walk(path, token, onPage) {
  const items = [];
  let cursor = null;
  for (let page = 1; page <= 100; page++) {
    const sep = path.includes('?') ? '&' : '?';
    const r = await must(get(`${path}${cursor ? `${sep}cursor=${encodeURIComponent(cursor)}` : ''}`, token), 200);
    items.push(...r.data);
    await onPage?.(page);
    if (!r.pagination.hasMore) return { items, pages: page, last: r };
    cursor = r.pagination.nextCursor;
  }
  throw new Error('Quá 100 trang: cursor không tiến lên');
}

const parts = {
  async contract() {
    console.log('\n== Hợp đồng v2 (OpenAPI v2) ==');
    const products = await get('/api/v2/products?limit=50');
    check('GET /api/v2/products', [same('HTTP', products.status, 200), ...v2Schema('ProductList', products.data)]);
    check('GET /api/v2/products/1', v2Schema('ProductResponse', (await get('/api/v2/products/1')).data));
    check('GET /api/v2/orders', v2Schema('OrderList', (await get('/api/v2/orders', c1)).data));
    const details = [];
    for (const o of orders1) details.push(...v2Schema('OrderResponse', (await get(`/api/v2/orders/${o.code}`, c1)).data).map((p) => `${o.code} (${o.status}) ${p}`));
    check(`GET /api/v2/orders/{code}: ${orders1.length} đơn ở mọi trạng thái`, details);
    const levels = products.data.data.filter((p) => p.inventory.status !== (p.inventory.quantity === 0 ? 'OUT_OF_STOCK' : p.inventory.quantity <= 5 ? 'LOW_STOCK' : 'IN_STOCK'));
    check('inventory.status khớp quantity (biên 0, 5, 6)', levels.map((p) => `${p.sku}: ${p.inventory.quantity} → ${p.inventory.status}`));
  },

  async compat() {
    console.log('\n== Tương thích ngược của v1 ==');
    check('GET /api/v1/products theo bản chụp v1', v1Schema('ProductList', (await get('/api/v1/products?limit=100')).data));
    check('GET /api/v1/products/1 theo bản chụp v1', v1Schema('Product', (await get('/api/v1/products/1')).data));
    check('GET /api/v1/orders theo bản chụp v1', v1Schema('OrderList', (await get('/api/v1/orders', c1)).data));
    check('GET /api/v1/orders/{code} theo bản chụp v1', v1Schema('OrderDetail', (await get(`/api/v1/orders/${orders1[0].code}`, c1)).data));
    check('v1 vẫn bỏ qua tham số lạ', same('HTTP', (await get('/api/v1/products?abc=1')).status, 200));
    const old = (await get('/api/v1/products/1')).headers;
    check('Header báo ngừng ở v1', [
      same('API-Version', old.get('api-version'), '1'),
      same('Deprecation', old.get('deprecation'), '@1798761600'),
      same('Sunset', old.get('sunset'), 'Wed, 30 Jun 2027 23:59:59 GMT'),
      same('Link', old.get('link'), '</api/v2/products/1>; rel="successor-version"'),
    ]);
    const noV2 = [];
    for (const p of ['/api/v1/categories', '/api/v1/products/1/reviews', '/api/v2/products']) noV2.push(same(`${p} Deprecation`, (await get(p)).headers.get('deprecation'), null));
    check('API không có bản v2 và API v2 không mang header báo ngừng', noV2);
    const diff = [];
    for (const o of orders1) {
      const n = (await get(`/api/v2/orders/${o.code}`, c1)).data.data;
      diff.push(same(`${o.code} trạng thái`, n.status, o.status));
      for (const k of ['subtotal', 'discount', 'shippingFee', 'total']) diff.push(same(`${o.code} ${k}`, n.amounts[k].amount, o[k]));
    }
    check('Trạng thái và số tiền của đơn giống nhau ở v1 và v2', diff);

    const address = (await must(get('/api/v1/addresses', c2), 200)).items[0];
    const fill = () => must(call('POST', '/api/v1/cart/items', { token: c2, body: { productId: 14, quantity: 1 } }), 200);
    await fill();
    const headers = { 'Idempotency-Key': `contract-${Date.now()}` };
    const body = { addressId: address.id, payment: { method: 'COD' } };
    const first = await call('POST', '/api/v2/orders', { token: c2, body, headers });
    const code = first.data?.data?.code;
    check('POST /api/v2/orders: 201, Location, đúng hợp đồng', [same('HTTP', first.status, 201), same('Location', first.headers.get('location'), `/api/v2/orders/${code}`), ...v2Schema('OrderResponse', first.data)]);
    const replay = await call('POST', '/api/v2/orders', { token: c2, body, headers });
    check('Gửi lại cùng Idempotency-Key trả đơn cũ', [same('mã đơn', replay.data?.data?.code, code), same('Idempotent-Replayed', replay.headers.get('idempotent-replayed'), 'true')]);
    const cross = await call('POST', '/api/v1/orders', { token: c2, body: { addressId: address.id, paymentMethod: 'COD' }, headers });
    check('Dùng lại khóa đó ở v1 bị từ chối', [same('HTTP', cross.status, 422), same('mã lỗi', cross.data?.error?.code, 'IDEMPOTENCY_KEY_REUSED')]);
    await call('POST', `/api/v1/orders/${code}/cancel`, { token: c2, body: { reason: 'Kiểm tra tương thích' } });
    check('Đơn tạo ở v2, hủy ở v1: v2 thấy CANCELLED', same('status', (await get(`/api/v2/orders/${code}`, c2)).data.data.status, 'CANCELLED'));
  },

  async cursor() {
    console.log('\n== Phân trang bằng cursor ==');
    const SORTS = { '-createdAt': 'newest', price: 'price_asc', '-price': 'price_desc', name: 'name_asc', '-rating': 'rating_desc' };
    for (const [s2, s1] of Object.entries(SORTS)) {
      const expected = (await get(`/api/v1/products?limit=100&sort=${s1}`)).data.items.map((p) => p.id);
      for (const limit of [1, 7]) {
        const { items } = await walk(`/api/v2/products?sort=${s2}&limit=${limit}`);
        const ids = items.map((p) => p.id);
        const missing = expected.filter((i) => !ids.includes(i));
        check(`sort=${s2}, limit=${limit}: đủ ${expected.length} sản phẩm, không trùng, cùng thứ tự v1`, [
          missing.length && `sót id ${missing.join(', ')}`,
          ids.length !== new Set(ids).size && 'có id bị trùng',
          !missing.length && ids.join() !== expected.join() && 'sai thứ tự',
        ]);
      }
    }
    const total = (await get('/api/v1/products?limit=1')).data.meta.total;
    const limit = [50, 40, 30, 25, 20, 15, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].find((l) => total % l === 0);
    const full = await walk(`/api/v2/products?limit=${limit}`);
    check(`Trang cuối đầy đúng limit (${total} sản phẩm, limit ${limit})`, [same('số trang', full.pages, total / limit), same('nextCursor', full.last.pagination.nextCursor, null)]);
    check('Đơn hàng của customer01, limit=1', same('mã đơn', (await walk('/api/v2/orders?limit=1', c1)).items.map((o) => o.code), orders1.map((o) => o.code)));

    const before = (await get('/api/v1/products?limit=100')).data.items.map((p) => p.id);
    const categoryId = (await get('/api/v1/products/1')).data.category.id;
    const moving = await walk('/api/v2/products?limit=10', null, async (page) => {
      if (page === 1) await must(call('POST', '/api/v1/admin/products', { token: admin, body: { sku: `CUR-${Date.now() % 1e6}`, name: 'Sản phẩm thêm giữa chừng', categoryId, price: 10000, stock: 5, status: 'active' } }), 201);
    });
    check('Thêm sản phẩm mới sau khi đọc trang 1: không trùng, không sót', same('id', moving.items.map((p) => p.id), before));

    const { nextCursor } = (await get('/api/v2/products?limit=2&sort=price')).data.pagination;
    const enc = encodeURIComponent(nextCursor);
    const expectCode = async (name, path, code, token) => {
      const r = await get(path, token);
      check(name, [same('HTTP', r.status, 400), same('code', r.data?.code, code)]);
    };
    await expectCode('Cursor bị sửa', `/api/v2/products?limit=2&sort=price&cursor=x${enc}`, 'INVALID_CURSOR');
    await expectCode('Cursor dùng với bộ lọc khác', `/api/v2/products?limit=2&sort=price&inStock=true&cursor=${enc}`, 'CURSOR_MISMATCH');
    await expectCode('Cursor dùng với sort khác', `/api/v2/products?limit=2&sort=-price&cursor=${enc}`, 'CURSOR_MISMATCH');
    const own = (await get('/api/v2/orders?limit=1', c1)).data.pagination.nextCursor;
    await expectCode('Cursor đơn hàng của người khác', `/api/v2/orders?limit=1&cursor=${encodeURIComponent(own)}`, 'CURSOR_MISMATCH', c2);
  },

  async errors() {
    console.log('\n== Định dạng lỗi ==');
    const cases = [
      ['400 tham số lạ', 'GET', '/api/v2/products?page=2', {}, 400, 'VALIDATION_ERROR'],
      ['400 tên sort của v1', 'GET', '/api/v2/products?sort=price_asc', {}, 400, 'VALIDATION_ERROR'],
      ['400 JSON sai cú pháp', 'POST', '/api/v2/orders', { raw: '{"a":', token: c2 }, 400, 'INVALID_JSON'],
      ['400 body kiểu v1', 'POST', '/api/v2/orders', { body: { addressId: 1, paymentMethod: 'COD' }, token: c2 }, 400, 'VALIDATION_ERROR'],
      ['401 thiếu token', 'GET', '/api/v2/orders', {}, 401, 'UNAUTHORIZED'],
      ['404 sản phẩm', 'GET', '/api/v2/products/999999', {}, 404, 'NOT_FOUND'],
      ['404 đơn của người khác', 'GET', `/api/v2/orders/${orders1[0].code}`, { token: c2 }, 404, 'NOT_FOUND'],
      ['404 đường dẫn lạ', 'GET', '/api/v2/cart', {}, 404, 'NOT_FOUND'],
      ['422 giỏ trống', 'POST', '/api/v2/orders', { body: { addressId: 3, payment: { method: 'COD' } }, token: c2 }, 422, 'CART_EMPTY'],
    ];
    for (const [name, method, path, opts, status, code] of cases) {
      const r = await call(method, path, opts);
      check(`v2 ${name}`, [
        same('HTTP', r.status, status),
        same('Content-Type', r.headers.get('content-type')?.split(';')[0], 'application/problem+json'),
        same('API-Version', r.headers.get('api-version'), '2'),
        same('code', r.data?.code, code),
        same('status trong thân', r.data?.status, status),
        same('requestId', r.data?.requestId, r.headers.get('x-request-id')),
        ...v2Schema('Problem', r.data),
      ]);
    }
    const v1 = await get('/api/v1/products/999999');
    check('v1 giữ định dạng lỗi cũ', [same('HTTP', v1.status, 404), same('Content-Type', v1.headers.get('content-type')?.split(';')[0], 'application/json'), ...v1Schema('Error', v1.data)]);
  },
};

if (ONLY && !parts[ONLY]) throw new Error(`--only chỉ nhận: ${Object.keys(parts).join(', ')}`);
for (const [name, run] of Object.entries(parts)) if (!ONLY || ONLY === name) await run();
console.log(bad ? `\n${bad} mục LỆCH.` : '\nTất cả ĐÚNG.');
process.exitCode = bad ? 1 : 0;
