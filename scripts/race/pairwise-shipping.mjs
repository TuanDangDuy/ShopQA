#!/usr/bin/env node
// Luyện test tổ hợp (pairwise) và làm tròn tiền cho phí ship, VAT, giảm giá (SPEC mục 23).
// Không cần cài thêm gói nào (Node 18+). Dùng:
//   node scripts/race/pairwise-shipping.mjs [--all] [--only combos|rounding] [--base http://localhost:4000] [--key qa-secret-key]
// Phần 1 (combos): sinh bộ tổ hợp vùng × cách giao × thanh toán × mã giảm giá × cỡ giỏ (mặc định rút gọn pairwise, --all chạy đủ),
//   tự tính kết quả mong đợi bằng công thức độc lập rồi so với xem trước và đơn thật.
// Phần 2 (rounding): chia một khoản giảm giá cho 2..5 đơn và kiểm tra tổng các phần luôn đúng bằng khoản gốc, VAT làm tròn nửa lên.
// Mỗi dòng in "ĐÚNG" hoặc "LỆCH" kèm chi tiết. Script reset dữ liệu mẫu ở đầu (POST /test/reset).
const arg = (n, d) => {
  const i = process.argv.indexOf('--' + n);
  return i > -1 ? process.argv[i + 1] : d;
};
const BASE = `${arg('base', 'http://localhost:4000')}/api/v1`;
const KEY = arg('key', 'qa-secret-key');
const ONLY = arg('only', null);
const ALL = process.argv.includes('--all');

const call = async (method, path, body, token) => {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Test-Key': KEY, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json().catch(() => null) };
};

// ---- Công thức mong đợi (viết độc lập với backend, theo SPEC mục 23) ----
const FEE = { INNER: 30000, PROVINCE: 40000, REMOTE: 60000 };
const EXPRESS = 25000;
const vatIncl = (gross, rate) => Math.floor((2 * gross * rate + (100 + rate)) / (2 * (100 + rate))); // làm tròn nửa lên
const PRODUCTS = { 'AC-003': { id: 14, price: 99000, rate: 10 }, 'BK-001': { id: 42, price: 129000, rate: 5 }, 'FM-004': { id: 25, price: 890000, rate: 10 }, 'BK-105': { id: 49, price: 450000, rate: 5 }, 'BK-003': { id: 44, price: 89000, rate: 5 } };

function allocate(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  const raw = weights.map((w) => (total * w) / sum);
  const parts = raw.map(Math.floor);
  let rest = total - parts.reduce((a, b) => a + b, 0);
  raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, rest).forEach(([, i]) => parts[i]++);
  return parts;
}

function expected(lines, zone, method, coupon) {
  const sub = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const discount = coupon === 'WELCOME10' && sub >= 200000 ? Math.min(Math.floor(sub / 10), 50000) : 0;
  const base = coupon === 'FREESHIP' || sub - discount >= 500000 ? 0 : FEE[zone];
  const express = method === 'EXPRESS' ? EXPRESS : 0;
  const shares = discount ? allocate(discount, lines.map((l) => l.price * l.qty)) : lines.map(() => 0);
  const lineVat = lines.map((l, i) => vatIncl(l.price * l.qty - shares[i], l.rate));
  const shippingFee = base + express;
  return { subtotal: sub, discount, baseShippingFee: base, expressFee: express, shippingFee, total: sub - discount + shippingFee, vatAmount: lineVat.reduce((a, b) => a + b, 0) + vatIncl(shippingFee, 10) };
}

// ---- Sinh bộ pairwise tham lam, có ràng buộc (vùng xa không có giao nhanh) ----
const FACTORS = { zone: ['INNER', 'PROVINCE', 'REMOTE'], method: ['STANDARD', 'EXPRESS'], pay: ['COD', 'CARD'], coupon: [null, 'FREESHIP', 'WELCOME10'], size: ['S', 'L'] };
const names = Object.keys(FACTORS);
const product = (arr) => arr.reduce((acc, xs) => acc.flatMap((a) => xs.map((x) => [...a, x])), [[]]);
const valid = (r) => !(r.zone === 'REMOTE' && r.method === 'EXPRESS');
const everyRow = product(Object.values(FACTORS)).map((v) => Object.fromEntries(names.map((n, i) => [n, v[i]]))).filter(valid);

function pairwise(rows) {
  let need = [];
  for (let i = 0; i < names.length; i++)
    for (let j = i + 1; j < names.length; j++)
      for (const a of FACTORS[names[i]]) for (const b of FACTORS[names[j]]) if (rows.some((r) => r[names[i]] === a && r[names[j]] === b)) need.push([names[i], a, names[j], b]);
  const chosen = [];
  while (need.length) {
    let best = rows[0], bestN = -1;
    for (const r of rows) {
      const k = need.filter(([x, a, y, b]) => r[x] === a && r[y] === b).length;
      if (k > bestN) [best, bestN] = [r, k];
    }
    chosen.push(best);
    need = need.filter(([x, a, y, b]) => !(best[x] === a && best[y] === b));
  }
  return chosen;
}

// ---- Dữ liệu ----
let fails = 0;
const report = (ok, name, detail) => {
  if (!ok) fails++;
  console.log(`${ok ? '🟢 ĐÚNG' : '🔴 LỆCH'} ${name}${ok ? '' : `\n     ${detail}`}`);
};
const diff = (exp, got, keys) => keys.filter((k) => exp[k] !== got[k]).map((k) => `${k}: mong đợi ${exp[k]}, nhận ${got[k]}`).join('; ');

await call('POST', '/test/reset');
let seq = 0;
// Mỗi tổ hợp dùng một khách mới vì WELCOME10 chỉ dùng được 1 lần cho mỗi khách
const session = async () => {
  const tok = (await call('POST', '/test/users', { email: `pw.${Date.now()}.${++seq}@shopqa.test`, fullName: 'Khach Pairwise' })).data.accessToken;
  const mk = async (city) => (await call('POST', '/addresses', { receiverName: 'Nguoi Nhan', phone: '0912345678', street: '12 Le Loi', ward: 'Phuong 1', district: 'Quan 1', city }, tok)).data.id;
  return { tok, ADDR: { INNER: await mk('TP. Hồ Chí Minh'), PROVINCE: await mk('Bình Dương'), REMOTE: await mk('Cà Mau') }, HN: await mk('Hà Nội') };
};
const SIZES = { S: [{ sku: 'AC-003', qty: 3 }], L: [{ sku: 'FM-004', qty: 1 }] };
const fill = async (tok, lines, coupon) => {
  await call('DELETE', '/cart', null, tok);
  for (const l of lines) await call('POST', '/cart/items', { productId: PRODUCTS[l.sku].id, quantity: l.qty }, tok);
  if (coupon) await call('POST', '/cart/coupon', { code: coupon }, tok);
};

if (ONLY !== 'rounding') {
  const rows = ALL ? everyRow : pairwise(everyRow);
  console.log(`\n== Phần 1: ${rows.length} tổ hợp (${ALL ? 'toàn bộ' : 'pairwise'} trên ${everyRow.length} tổ hợp hợp lệ) ==`);
  for (const r of rows) {
    const lines = SIZES[r.size].map((l) => ({ ...PRODUCTS[l.sku], qty: l.qty }));
    const exp = expected(lines, r.zone, r.method, r.coupon);
    const label = `${r.zone} / ${r.method} / ${r.pay} / ${r.coupon ?? 'không mã'} / giỏ ${r.size}`;
    const { tok, ADDR } = await session();
    await fill(tok, SIZES[r.size], r.coupon);
    const pv = await call('POST', '/checkout/preview', { addressId: ADDR[r.zone], deliveryMethod: r.method }, tok);
    if (pv.status !== 200) {
      report(false, label, `xem trước trả ${pv.status} ${JSON.stringify(pv.data?.error)}`);
      continue;
    }
    const o = pv.data.orders[0];
    const lineSum = o.items.reduce((s, i) => s + i.vatAmount, 0) + o.shippingVat;
    let problems = diff(exp, o, ['subtotal', 'discount', 'baseShippingFee', 'expressFee', 'shippingFee', 'total', 'vatAmount']);
    if (lineSum !== o.vatAmount) problems += `; Σ VAT dòng + VAT ship = ${lineSum} khác vatAmount ${o.vatAmount}`;
    const placed = await call('POST', '/orders', { addressId: ADDR[r.zone], paymentMethod: r.pay, deliveryMethod: r.method }, tok);
    if (placed.status !== 201) problems += `; đặt hàng trả ${placed.status}`;
    else {
      const p = placed.data;
      problems += diff(o, p, ['subtotal', 'discount', 'shippingFee', 'total', 'vatAmount']) && `; đơn thật lệch xem trước (${diff(o, p, ['subtotal', 'discount', 'shippingFee', 'total', 'vatAmount'])})`;
      const wantStatus = r.pay === 'COD' ? 'CONFIRMED' : 'PENDING_PAYMENT';
      if (p.status !== wantStatus) problems += `; trạng thái ${p.status} thay vì ${wantStatus}`;
    }
    report(!problems.replace(/^; /, ''), label, problems.replace(/^; /, ''));
  }
}

if (ONLY !== 'combos') {
  console.log('\n== Phần 2: làm tròn và phân bổ tiền khi tách đơn ==');
  // 2a. Một khoản giảm giá chia cho 2..5 đơn giao: tổng phải đúng bằng khoản gốc
  for (const parts of [2, 3, 4, 5]) {
    const { tok, ADDR, HN } = await session();
    await fill(tok, [{ sku: 'BK-001', qty: parts }], 'GIAM50K');
    const shipments = Array.from({ length: parts }, (_, i) => ({ addressId: i % 2 ? HN : ADDR.INNER, items: [{ productId: PRODUCTS['BK-001'].id, quantity: 1 }] }));
    const r = await call('POST', '/checkout/split/preview', { shipments }, tok);
    if (r.status !== 200) {
      report(false, `chia giảm giá cho ${parts} đơn`, `trả ${r.status} ${JSON.stringify(r.data?.error)}`);
      continue;
    }
    const want = parts * 129000 >= 300000 ? 50000 : 0; // GIAM50K cần giỏ từ 300.000 ₫
    const got = r.data.orders.map((o) => o.discount);
    const exp = want ? allocate(want, new Array(parts).fill(129000)) : got;
    report(got.reduce((a, b) => a + b, 0) === want && JSON.stringify(got) === JSON.stringify(exp), `chia giảm giá ${want} ₫ cho ${parts} đơn`, `các phần ${JSON.stringify(got)} (tổng ${got.reduce((a, b) => a + b, 0)}), mong đợi ${JSON.stringify(exp)}`);
    const vatOk = r.data.orders.every((o) => o.items.every((it) => it.vatAmount === vatIncl(129000 - it.discountShare, 5)) && o.discount === o.items.reduce((s, it) => s + it.discountShare, 0));
    report(vatOk, `VAT sách 5% và Σ discountShare = discount của từng đơn (${parts} đơn)`, 'VAT dòng hoặc tổng phần giảm của dòng không khớp công thức');
  }
  // 2b. VAT làm tròn nửa lên tại các số lẻ .5 và .857
  for (const [gross, rate, want] of [[129000, 5, 6143], [89000, 5, 4238], [99000, 10, 9000], [30000, 10, 2727], [55000, 10, 5000], [65000, 10, 5909]]) {
    report(vatIncl(gross, rate) === want, `công thức VAT ${gross} ở ${rate}% = ${want} (kiểm công thức tham chiếu)`, `tính ra ${vatIncl(gross, rate)}`);
  }
  {
    const { tok, ADDR } = await session();
    await fill(tok, [{ sku: 'BK-001', qty: 1 }], null);
    const pv = await call('POST', '/checkout/preview', { addressId: ADDR.INNER }, tok);
    report(pv.status === 200 && pv.data.orders[0].items[0].vatAmount === 6143, 'VAT sách 129.000 ₫ làm tròn nửa lên = 6.143', `nhận ${pv.data?.orders?.[0]?.items?.[0]?.vatAmount}`);
  }
  // 2c. Tách đơn: tổng các đơn phải khớp totals, giảm giá tính một lần trên cả giỏ
  {
    const { tok, ADDR, HN } = await session();
    await fill(tok, [{ sku: 'BK-001', qty: 3 }, { sku: 'AC-003', qty: 2 }], 'WELCOME10');
    const sp = await call('POST', '/checkout/split/preview', { shipments: [{ addressId: ADDR.INNER, items: [{ productId: 42, quantity: 2 }, { productId: 14, quantity: 1 }] }, { addressId: HN, items: [{ productId: 42, quantity: 1 }, { productId: 14, quantity: 1 }] }] }, tok);
    const t = sp.data?.totals;
    const sumOf = (k) => sp.data.orders.reduce((s, o) => s + o[k], 0);
    const sumOk = sp.status === 200 && ['subtotal', 'discount', 'shippingFee', 'vatAmount', 'total'].every((k) => sumOf(k) === t[k]);
    const wantDiscount = Math.min(Math.floor(585000 / 10), 50000);
    report(sumOk && t.discount === wantDiscount, `tổng các đơn tách khớp totals, giảm giá ${wantDiscount} ₫ tính một lần trên cả giỏ`, JSON.stringify(t));
  }
  // 2d. Ngưỡng miễn phí tính theo từng đơn, không theo cả giỏ (717.000 ₫ tách 450.000 ₫ + 267.000 ₫)
  {
    const { tok, ADDR, HN } = await session();
    await fill(tok, [{ sku: 'BK-105', qty: 1 }, { sku: 'BK-003', qty: 3 }], null);
    const body = { shipments: [{ addressId: HN, items: [{ productId: 49, quantity: 1 }] }, { addressId: ADDR.PROVINCE, items: [{ productId: 44, quantity: 3 }] }] };
    const r = await call('POST', '/checkout/split/preview', body, tok);
    const fees = r.data?.orders?.map((o) => o.baseShippingFee);
    report(r.status === 200 && fees[0] === 30000 && fees[1] === 40000, 'ngưỡng miễn phí ship xét riêng từng đơn tách (không xét cả giỏ)', `phí cơ bản các đơn: ${JSON.stringify(fees)}, mong đợi [30000,40000]`);
  }
  // 2e. Phân bổ thiếu số lượng phải bị từ chối và không được làm mất hàng trong giỏ
  {
    const { tok, ADDR, HN } = await session();
    await fill(tok, [{ sku: 'AC-003', qty: 2 }, { sku: 'BK-003', qty: 1 }], null);
    // AC-003 có 2 trong giỏ nhưng chỉ chia 1; BK-003 chia đủ 1
    const body = { paymentMethod: 'COD', shipments: [{ addressId: ADDR.INNER, items: [{ productId: 44, quantity: 1 }] }, { addressId: HN, items: [{ productId: 14, quantity: 1 }] }] };
    const r = await call('POST', '/checkout/split', body, tok);
    const cart = (await call('GET', '/cart', null, tok)).data;
    report(r.status === 422 && cart.items.length === 2, 'đặt tách đơn thiếu số lượng bị từ chối và giỏ giữ nguyên', `HTTP ${r.status}, giỏ còn ${cart.items.length} dòng (mong đợi 422 và 2 dòng)`);
  }
  // 2f. Hủy một đơn trong nhóm không được trả lại lượt dùng mã khi còn đơn khác hoạt động
  {
    const admin = (await call('POST', '/auth/login', { email: 'admin@shopqa.test', password: 'Admin@123' })).data?.accessToken;
    const used = async () => (await call('GET', '/admin/coupons?q=WELCOME10', null, admin)).data?.items?.find((c) => c.code === 'WELCOME10')?.usedCount;
    const { tok, ADDR, HN } = await session();
    await fill(tok, [{ sku: 'BK-105', qty: 1 }, { sku: 'BK-003', qty: 3 }], 'WELCOME10');
    const body = { paymentMethod: 'COD', shipments: [{ addressId: HN, items: [{ productId: 49, quantity: 1 }] }, { addressId: ADDR.PROVINCE, items: [{ productId: 44, quantity: 3 }] }] };
    const placed = await call('POST', '/checkout/split', body, tok);
    const u1 = await used();
    await call('POST', `/orders/${placed.data.orders[1].code}/cancel`, { reason: 'Hủy một đơn thử nghiệm' }, tok);
    const u2 = await used();
    report(placed.status === 201 && u2 === u1, 'hủy một đơn trong nhóm vẫn giữ lượt dùng mã giảm giá', `used_count trước hủy ${u1}, sau hủy ${u2} (mong đợi giữ nguyên)`);
  }
}

console.log(fails ? `\n${fails} kết quả LỆCH: hãy xác định lệch ở đâu (công thức, làm tròn, phân bổ) và viết bug report.` : '\nTất cả ĐÚNG.');
process.exit(fails ? 1 : 0);
