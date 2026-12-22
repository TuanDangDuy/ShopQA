#!/usr/bin/env node
// Luyện test song song: nhiều khách cùng mua một flash sale, kiểm tra có bán vượt số suất không.
// Không cần cài thêm gói nào (Node 18+). Dùng:
//   node scripts/race/flash-sale-race.mjs [--users 12] [--quota 5] [--product 14] [--perUser 1]
//        [--base http://localhost:4000] [--key qa-secret-key] [--no-reset]
// Kết quả mong đợi khi chạy đúng: đúng <quota> đơn 201, phần còn lại 409 FLASH_QUOTA_EXCEEDED, sold = quota.
// Bật B39 (PUT /test/bugs {"enable":["B39"]}) thì thấy bán vượt suất.
const arg = (n, d) => {
  const i = process.argv.indexOf('--' + n);
  return i > -1 ? process.argv[i + 1] : d;
};
const BASE = `${arg('base', 'http://localhost:4000')}/api/v1`;
const KEY = arg('key', 'qa-secret-key');
const USERS = Number(arg('users', 12));
const QUOTA = Number(arg('quota', 5));
const PRODUCT = Number(arg('product', 14)); // AC-003, tồn 300. PH-006 (id 6) chỉ còn 1 sản phẩm: thử luôn với --product 6 --quota 1
const PER_USER = Number(arg('perUser', 1));
const RESET = !process.argv.includes('--no-reset');

const call = async (method, path, body, token) => {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Test-Key': KEY, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json().catch(() => null) };
};
const iso = (sec) => new Date(Date.now() + sec * 1000).toISOString();
const need = (r, what) => {
  if (r.status >= 300) {
    console.error(`Lỗi khi ${what}: HTTP ${r.status}`, JSON.stringify(r.data));
    process.exit(1);
  }
  return r.data;
};

if (RESET) need(await call('POST', '/test/reset'), 'reset dữ liệu');
const admin = need(await call('POST', '/auth/login', { email: 'admin@shopqa.test', password: 'Admin@123' }), 'đăng nhập admin').accessToken;
const product = need(await call('GET', `/products/${PRODUCT}`), 'đọc sản phẩm');
const flashPrice = Math.max(1000, Math.floor(product.effectivePrice * 0.6));
const sale = need(
  await call('POST', '/admin/flash-sales', { productId: PRODUCT, name: 'Race test', flashPrice, quota: QUOTA, perUserLimit: PER_USER, startsAt: iso(-5), endsAt: iso(3600) }, admin),
  'tạo flash sale',
);
console.log(`Flash sale #${sale.id}: ${product.name}, giá flash ${flashPrice}, ${QUOTA} suất, tối đa ${PER_USER}/khách. Tồn kho trước: ${product.stock}`);

// Chuẩn bị người mua: mỗi người một giỏ hàng riêng, đã có sản phẩm trong giỏ.
const buyers = [];
const stamp = Date.now();
for (let i = 0; i < USERS; i++) {
  const u = need(await call('POST', '/test/users', { email: `race.${stamp}.${i}@shopqa.test`, fullName: `Người mua ${i + 1}` }), 'tạo user');
  const token = u.accessToken;
  need(await call('POST', '/addresses', { receiverName: 'Người Mua', phone: '0912345678', street: '12 Lê Lợi', ward: 'Phường Bến Nghé', district: 'Quận 1', city: 'TP. Hồ Chí Minh' }, token), 'tạo địa chỉ');
  const addr = need(await call('GET', '/addresses', null, token), 'đọc địa chỉ').items[0].id;
  need(await call('POST', '/cart/items', { productId: PRODUCT, quantity: PER_USER }, token), 'thêm vào giỏ');
  buyers.push({ token, addr });
}
console.log(`Đã chuẩn bị ${USERS} người mua. Bắn ${USERS} đơn hàng cùng lúc...`);

const t0 = Date.now();
const results = await Promise.all(buyers.map((b) => call('POST', '/orders', { addressId: b.addr, paymentMethod: 'COD' }, b.token)));
const ms = Date.now() - t0;

const created = results.filter((r) => r.status === 201).length;
const byCode = {};
for (const r of results.filter((x) => x.status !== 201)) {
  const k = `${r.status} ${r.data?.error?.code ?? '?'}`;
  byCode[k] = (byCode[k] ?? 0) + 1;
}
const after = need(await call('GET', `/admin/flash-sales/${sale.id}`, null, admin), 'đọc flash sale sau khi bán');
const stockAfter = need(await call('GET', `/products/${PRODUCT}`), 'đọc tồn kho').stock;
const sold = after.sold;
const maxOrders = Math.floor(QUOTA / PER_USER);

console.log(`\nXong sau ${ms} ms`);
console.log(`  Đơn tạo được (201): ${created}   (tối đa đúng: ${Math.min(USERS, maxOrders)})`);
console.log(`  Đơn bị từ chối:      ${JSON.stringify(byCode)}`);
console.log(`  flash_sales.sold:    ${sold} / ${QUOTA}   trạng thái ${after.state}`);
console.log(`  Tồn kho:             ${product.stock} → ${stockAfter}   (giảm ${product.stock - stockAfter}, mong đợi ${created * PER_USER})`);

const problems = [];
if (sold > QUOTA) problems.push(`BÁN VƯỢT SUẤT: sold ${sold} > quota ${QUOTA}`);
if (created * PER_USER > QUOTA) problems.push(`Số lượng đã bán ${created * PER_USER} lớn hơn quota ${QUOTA}`);
if (sold !== created * PER_USER) problems.push(`sold (${sold}) lệch với tổng số lượng các đơn tạo được (${created * PER_USER})`);
if (product.stock - stockAfter !== created * PER_USER) problems.push('Tồn kho trừ không khớp với số đơn');
if (problems.length) {
  console.log('\nPHÁT HIỆN LỖI:');
  problems.forEach((p) => console.log('  - ' + p));
  process.exit(2);
}
console.log('\nOK: không bán vượt, các con số khớp nhau.');
