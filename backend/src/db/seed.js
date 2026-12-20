import bcrypt from 'bcryptjs';
import { summarize } from '../services/pricing.js';
import { vnDateCode, slugify, STATUS_LABELS } from '../utils/helpers.js';

// RNG cố định để dữ liệu mẫu giống nhau mỗi lần reset
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAY = 86400000;
const HOUR = 3600000;

const CATEGORIES = [
  // [id, name, slug, parentId]
  [1, 'Điện tử', 'dien-tu', null],
  [2, 'Điện thoại', 'dien-thoai', 1],
  [3, 'Laptop', 'laptop', 1],
  [4, 'Phụ kiện', 'phu-kien', 1],
  [5, 'Thời trang', 'thoi-trang', null],
  [6, 'Thời trang nam', 'thoi-trang-nam', 5],
  [7, 'Thời trang nữ', 'thoi-trang-nu', 5],
  [8, 'Nhà cửa', 'nha-cua', null],
  [9, 'Nhà bếp', 'nha-bep', 8],
  [10, 'Trang trí', 'trang-tri', 8],
  [11, 'Sách', 'sach', null],
  [12, 'Sách kỹ năng', 'sach-ky-nang', 11],
  [13, 'Sách công nghệ', 'sach-cong-nghe', 11],
];

const LONG_NAME =
  'Sách Hướng dẫn toàn tập kiểm thử phần mềm cho người mới bắt đầu: từ phân tích yêu cầu, thiết kế test case, kiểm thử API, cơ sở dữ liệu đến tự động hóa giao diện và tích hợp liên tục trong dự án thực tế';

// [sku, name, categoryId, price, salePrice, stock, status, flags]
// flags: special = không dùng trong đơn lịch sử; deleted = xóa mềm
const PRODUCTS = [
  ['PH-001', 'Điện thoại Nova A5 128GB', 2, 6990000, 6490000, 50, 'active'],
  ['PH-002', 'Điện thoại Nova A7 256GB', 2, 9990000, null, 35, 'active'],
  ['PH-003', 'Điện thoại Lumi X1 Pro 512GB', 2, 24990000, 22990000, 12, 'active'],
  ['PH-004', 'Điện thoại Lumi S 64GB', 2, 3490000, null, 80, 'active'],
  ['PH-005', 'Điện thoại Orion Mini', 2, 2190000, null, 0, 'active', 'special'],
  ['PH-006', 'Điện thoại Zeta Fold Phiên bản giới hạn', 2, 19990000, null, 1, 'active', 'special'],
  ['LT-001', 'Laptop Orion Book 14 i5 16GB', 3, 17490000, null, 20, 'active'],
  ['LT-002', 'Laptop Orion Book 16 i7 32GB', 3, 28990000, 26990000, 8, 'active'],
  ['LT-003', 'Laptop Zeta Air 13', 3, 20000000, null, 15, 'active'],
  ['LT-004', 'Laptop Lumi Student 11', 3, 8990000, null, 30, 'active'],
  ['LT-005', 'Laptop Gaming Nova Strike 15', 3, 35990000, null, 5, 'active'],
  ['AC-001', 'Tai nghe Bluetooth Sóng Âm X5', 4, 500000, null, 100, 'active'],
  ['AC-002', 'Sạc nhanh 33W USB-C', 4, 499000, null, 120, 'active'],
  ['AC-003', 'Cáp USB-C bện dù 1m', 4, 99000, null, 300, 'active'],
  ['AC-004', 'Chuột không dây Orion M1', 4, 250000, 199000, 150, 'active'],
  ['AC-005', 'Bàn phím cơ Zeta K87', 4, 1290000, null, 40, 'active'],
  ['AC-006', 'Ốp lưng silicon Nova A5', 4, 79000, null, 3, 'active', 'special'],
  ['AC-007', 'Pin dự phòng 10.000mAh', 4, 450000, null, 60, 'active'],
  ['AC-008', 'Loa Bluetooth mini Lumi Boom', 4, 690000, null, 25, 'inactive', 'special'],
  ['AC-009', 'Thẻ nhớ microSD 128GB', 4, 259000, 245995, 70, 'active', 'special'],
  ['AC-010', 'Giá đỡ điện thoại <Inox> & "Cao cấp"', 4, 129000, null, 90, 'active'],
  ['FM-001', 'Áo thun nam cotton basic', 6, 199000, null, 200, 'active'],
  ['FM-002', 'Áo sơ mi nam dài tay', 6, 399000, 349000, 120, 'active'],
  ['FM-003', 'Quần jean nam slim fit', 6, 549000, null, 90, 'active'],
  ['FM-004', 'Giày sneaker nam trắng', 6, 890000, null, 60, 'active'],
  ['FM-005', 'Thắt lưng da nam', 6, 299000, null, 0, 'active', 'special'],
  ['FW-001', 'Váy liền nữ hoa nhí', 7, 459000, null, 70, 'active'],
  ['FW-002', 'Áo khoác nữ dáng dài', 7, 790000, 590000, 40, 'active'],
  ['FW-003', 'Túi xách nữ da PU', 7, 650000, null, 55, 'active'],
  ['FW-004', 'Chân váy xếp ly', 7, 320000, null, 80, 'active'],
  ['FW-005', 'Khăn lụa tơ tằm cao cấp 😍', 7, 250000, null, 30, 'active'],
  ['KB-001', 'Nồi chiên không dầu 5L', 9, 1990000, 1590000, 45, 'active'],
  ['KB-002', 'Bộ nồi inox 5 món', 9, 1250000, null, 25, 'active'],
  ['KB-003', 'Bình giữ nhiệt 500ml', 9, 189000, null, 150, 'active'],
  ['KB-004', 'Máy xay sinh tố mini', 9, 590000, null, 35, 'active'],
  ['KB-005', 'Dao bếp thép Nhật', 9, 350000, null, 40, 'active'],
  ['DC-001', 'Đèn ngủ gỗ để bàn', 10, 280000, null, 60, 'active'],
  ['DC-002', 'Tranh canvas phong cảnh 60x90', 10, 750000, null, 20, 'active'],
  ['DC-003', 'Cây xanh để bàn mini', 10, 150000, null, 100, 'active'],
  ['DC-004', 'Nến thơm tinh dầu', 10, 120000, null, 0, 'active', 'special'],
  ['DC-005', 'Đồng hồ treo tường vintage', 10, 420000, null, 10, 'active', 'special,deleted'],
  ['BK-001', 'Sách Tư duy phản biện cho người mới', 12, 129000, null, 200, 'active'],
  ['BK-002', 'Sách Kỹ năng giao tiếp nơi công sở', 12, 99000, null, 150, 'active'],
  ['BK-003', 'Sách Quản lý thời gian hiệu quả', 12, 115000, 89000, 100, 'active'],
  ['BK-101', 'Sách Kiểm thử phần mềm từ A đến Z', 13, 250000, null, 80, 'active'],
  ['BK-102', 'Sách Tự động hóa kiểm thử với Playwright', 13, 320000, null, 60, 'active'],
  ['BK-103', 'Sách SQL cho Tester', 13, 180000, null, 90, 'active'],
  ['BK-104', 'Sách Thiết kế API RESTful', 13, 275000, null, 50, 'active'],
  ['BK-105', LONG_NAME.slice(0, 200), 13, 450000, null, 40, 'active', 'special'],
  ['LG-001', 'Ốp lưng cũ (dữ liệu cũ)', 4, 59000, null, 5, 'inactive', 'special,legacy'],
];

const FIRST = ['An', 'Bình', 'Chi', 'Dũng', 'Giang', 'Hà', 'Hải', 'Hạnh', 'Hiếu', 'Hoa', 'Huy', 'Khánh', 'Lan', 'Linh', 'Long', 'Mai', 'Minh', 'Nam', 'Ngọc', 'Phúc', 'Quân', 'Quỳnh', 'Sơn', 'Tâm', 'Thảo', 'Trang', 'Trung', 'Tuấn', 'Vy', 'Yến'];
const LAST = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ'];
const MIDDLE = ['Văn', 'Thị', 'Minh', 'Ngọc', 'Hoàng', 'Thanh', 'Đức', 'Gia'];
const CITIES = [
  ['Phường Bến Nghé', 'Quận 1', 'TP. Hồ Chí Minh'],
  ['Phường Tràng Tiền', 'Quận Hoàn Kiếm', 'Hà Nội'],
  ['Phường Hải Châu 1', 'Quận Hải Châu', 'Đà Nẵng'],
  ['Phường An Hòa', 'Quận Ninh Kiều', 'Cần Thơ'],
  ['Phường Máy Tơ', 'Quận Ngô Quyền', 'Hải Phòng'],
];
const STREETS = ['Nguyễn Huệ', 'Lê Lợi', 'Trần Hưng Đạo', 'Hai Bà Trưng', 'Lý Thường Kiệt', 'Pasteur', 'Điện Biên Phủ'];
const REVIEW_TEXTS = [
  'Sản phẩm đúng mô tả, giao hàng nhanh.',
  'Chất lượng tốt so với giá tiền, sẽ ủng hộ tiếp.',
  'Đóng gói cẩn thận, dùng ổn định sau một tuần.',
  'Tạm ổn, màu hơi khác ảnh một chút.',
  'Giao hàng hơi chậm nhưng sản phẩm tốt.',
  'Rất hài lòng, đáng mua!',
  'Không như kỳ vọng, chất liệu bình thường.',
];

export async function seed(client) {
  const rand = mulberry32(20261219);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const randInt = (a, b) => a + Math.floor(rand() * (b - a + 1));
  const now = Date.now();

  // ---------- Users ----------
  const [hCustomer, hAdmin, hStaff] = await Promise.all([
    bcrypt.hash('Customer@123', 10),
    bcrypt.hash('Admin@123', 10),
    bcrypt.hash('Staff@123', 10),
  ]);
  const users = {};
  async function addUser(email, fullName, role, hash, opts = {}) {
    const created = new Date(opts.createdAt ?? now - 200 * DAY);
    const r = await client.query(
      `INSERT INTO users(email,password_hash,full_name,phone,role,status,email_verified_at,created_at,updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8) RETURNING id`,
      [email, hash, fullName, opts.phone ?? null, role, opts.status ?? 'active', opts.unverified ? null : created, created]
    );
    users[email] = { id: r.rows[0].id, email, fullName, createdAt: created };
    return r.rows[0].id;
  }
  await addUser('admin@shopqa.test', 'Quản Trị Viên', 'admin', hAdmin, { phone: '0901000001', createdAt: now - 400 * DAY });
  await addUser('staff@shopqa.test', 'Nhân Viên Kho', 'staff', hStaff, { phone: '0901000002', createdAt: now - 380 * DAY });
  await addUser('customer01@shopqa.test', 'Nguyễn Văn An', 'customer', hCustomer, { phone: '0912345601', createdAt: now - 90 * DAY });
  await addUser('customer02@shopqa.test', 'Trần Thị Bình', 'customer', hCustomer, { phone: '0912345602', createdAt: now - 60 * DAY });
  await addUser('customer03@shopqa.test', 'Lê Minh Châu', 'customer', hCustomer, { phone: '0912345603', createdAt: now - 30 * DAY });
  await addUser('customer04@shopqa.test', 'Phạm Quốc Dũng', 'customer', hCustomer, { phone: '0912345604', createdAt: now - 20 * DAY });
  await addUser('customer05@shopqa.test', 'Hoàng Thu Hà', 'customer', hCustomer, { phone: '0912345605', createdAt: now - 10 * DAY });
  await addUser('unverified@shopqa.test', 'Vũ Chưa Xác Thực', 'customer', hCustomer, { unverified: true, createdAt: now - 2 * DAY });
  await addUser('blocked@shopqa.test', 'Đỗ Bị Khóa', 'customer', hCustomer, { status: 'blocked', createdAt: now - 50 * DAY });
  await addUser('legacy@shopqa.test', 'Bùi Dữ Liệu Cũ', 'customer', hCustomer, { phone: '0912345699', createdAt: now - 500 * DAY });
  const bulk = [];
  for (let i = 1; i <= 30; i++) {
    const name = `${pick(LAST)} ${pick(MIDDLE)} ${pick(FIRST)}`;
    const email = `user${String(i).padStart(2, '0')}@shopqa.test`;
    // khách mới rải đều trong 200 ngày
    await addUser(email, name, 'customer', hCustomer, { phone: `09${randInt(10000000, 99999999)}`, createdAt: now - randInt(10, 400) * DAY - randInt(0, 23) * HOUR });
    bulk.push(users[email]);
  }

  // ---------- Addresses ----------
  async function addAddress(userEmail, receiver, phone, street, cityIdx, isDefault, ageDays = 30) {
    const [ward, district, city] = CITIES[cityIdx];
    const created = new Date(now - ageDays * DAY);
    const r = await client.query(
      `INSERT INTO addresses(user_id,receiver_name,phone,street,ward,district,city,is_default,created_at,updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9) RETURNING *`,
      [users[userEmail].id, receiver, phone, street, ward, district, city, isDefault, created]
    );
    return r.rows[0];
  }
  const addrOf = {};
  addrOf['customer01@shopqa.test'] = await addAddress('customer01@shopqa.test', 'Nguyễn Văn An', '0912345601', '12 Nguyễn Huệ', 0, true, 80);
  await addAddress('customer01@shopqa.test', 'Nguyễn Văn An (công ty)', '0912345601', '25 Tràng Tiền', 1, false, 40);
  addrOf['customer02@shopqa.test'] = await addAddress('customer02@shopqa.test', 'Trần Thị Bình', '0912345602', '88 Lê Lợi', 0, true, 50);
  addrOf['customer04@shopqa.test'] = await addAddress('customer04@shopqa.test', 'Phạm Quốc Dũng', '0912345604', '5 Trần Phú', 2, true, 15);
  addrOf['customer05@shopqa.test'] = await addAddress('customer05@shopqa.test', 'Hoàng Thu Hà', '0912345605', '101 Hòa Bình', 3, true, 8);
  addrOf['unverified@shopqa.test'] = await addAddress('unverified@shopqa.test', 'Vũ Chưa Xác Thực', '0912345607', '9 Lạch Tray', 4, true, 1);
  addrOf['legacy@shopqa.test'] = await addAddress('legacy@shopqa.test', 'Bùi Dữ Liệu Cũ', '0912345699', '1 Đinh Tiên Hoàng', 1, true, 400);
  for (const u of bulk) {
    addrOf[u.email] = await addAddress(u.email, u.fullName, `09${randInt(10000000, 99999999)}`, `${randInt(1, 300)} ${pick(STREETS)}`, randInt(0, 4), true, 100);
  }

  // ---------- Categories & products ----------
  for (const [id, name, slug, parent] of CATEGORIES) {
    await client.query('INSERT INTO categories(id,name,slug,parent_id,sort_order) VALUES ($1,$2,$3,$4,$1)', [id, name, slug, parent]);
  }
  await client.query(`SELECT setval('categories_id_seq', (SELECT max(id) FROM categories))`);

  const products = [];
  for (let i = 0; i < PRODUCTS.length; i++) {
    const [sku, name, cat, price, sale, stock, status, flags = ''] = PRODUCTS[i];
    const created = new Date(now - 600 * DAY + i * 5 * DAY);
    const desc = `${name} chính hãng, bảo hành 12 tháng. Mã sản phẩm ${sku}. Sản phẩm phù hợp sử dụng hằng ngày, đóng gói cẩn thận, giao hàng toàn quốc.`;
    const r = await client.query(
      `INSERT INTO products(sku,name,slug,description,category_id,price,sale_price,stock,status,created_at,updated_at,deleted_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8,$9,$9,$10) RETURNING id`,
      [sku, name, `${slugify(name)}-${sku.toLowerCase()}`, desc, cat, price, sale, status, created, flags.includes('deleted') ? new Date(now - 5 * DAY) : null]
    );
    products.push({ id: r.rows[0].id, sku, name, price, sale_price: sale, targetStock: stock, special: flags.includes('special'), legacy: flags.includes('legacy'), created, sold: 0, movements: [] });
  }
  const bySku = Object.fromEntries(products.map((p) => [p.sku, p]));
  const normalProducts = products.filter((p) => !p.special);

  // ---------- Coupons ----------
  const coupons = {};
  async function addCoupon(code, description, type, value, o = {}) {
    const r = await client.query(
      `INSERT INTO coupons(code,description,type,value,max_discount,min_order_value,starts_at,ends_at,usage_limit,used_count,per_user_limit,active,created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$7) RETURNING *`,
      [code, description, type, value, o.max ?? null, o.min ?? 0, new Date(o.starts ?? now - 200 * DAY), new Date(o.ends ?? now + 365 * DAY), o.limit ?? null, o.used ?? 0, o.perUser ?? null, o.active ?? true]
    );
    coupons[code] = r.rows[0];
  }
  await addCoupon('WELCOME10', 'Giảm 10% tối đa 50.000 ₫ cho đơn từ 200.000 ₫', 'PERCENT', 10, { max: 50000, min: 200000, perUser: 1 });
  await addCoupon('GIAM50K', 'Giảm 50.000 ₫ cho đơn từ 300.000 ₫', 'FIXED', 50000, { min: 300000 });
  await addCoupon('FREESHIP', 'Miễn phí vận chuyển cho đơn từ 150.000 ₫', 'FREESHIP', 0, { min: 150000 });
  await addCoupon('SALE50', 'Giảm 50% tối đa 200.000 ₫ cho đơn từ 500.000 ₫', 'PERCENT', 50, { max: 200000, min: 500000 });
  await addCoupon('VIP100K', 'Giảm 100.000 ₫ cho đơn từ 1.000.000 ₫ (5 lượt)', 'FIXED', 100000, { min: 1000000, limit: 5 });
  await addCoupon('HETHAN', 'Mã đã hết hạn', 'PERCENT', 20, { starts: now - 60 * DAY, ends: now - DAY });
  await addCoupon('SAPTOI', 'Mã chưa đến ngày áp dụng', 'PERCENT', 15, { starts: now + 30 * DAY, ends: now + 60 * DAY });
  await addCoupon('HETLUOT', 'Mã đã hết lượt (2/2)', 'FIXED', 30000, { limit: 2 });
  await addCoupon('NGUNG', 'Mã đã ngừng áp dụng', 'FIXED', 20000, { active: false });
  await addCoupon('MOTLAN', 'Giảm 25.000 ₫, mỗi khách 1 lần', 'FIXED', 25000, { perUser: 1 });
  const couponUsed = {}; // code -> số lượt phát sinh từ đơn seed

  // ---------- Orders ----------
  let seq = 0;
  const orderCode = (d) => `SQ${vnDateCode(d)}${String(++seq).padStart(5, '0')}`;
  const adminId = users['admin@shopqa.test'].id;
  const staffId = users['staff@shopqa.test'].id;
  const delivered = []; // {userId, productId, at}

  async function createOrder({ user, lines, couponCode, method, path, createdAt, cancelReason, refunded, codeOverride }) {
    const coupon = couponCode ? coupons[couponCode] : null;
    const pl = lines.map(({ p, qty }) => ({ p, unitPrice: p.sale_price ?? p.price, quantity: qty }));
    const sum = summarize(pl, coupon);
    const addr = addrOf[user.email];
    const snapshot = { receiverName: addr.receiver_name, phone: addr.phone, street: addr.street, ward: addr.ward, district: addr.district, city: addr.city };
    const final = path[path.length - 1];
    // mốc thời gian tăng dần, không vượt quá hiện tại
    const times = [createdAt];
    const room = now - 10 * 60000 - createdAt.getTime();
    for (let i = 1; i < path.length; i++) {
      let step;
      if (path[i] === 'CANCELLED' && cancelReason === 'Quá hạn thanh toán') step = 15 * 60000 + randInt(0, 30) * 1000;
      else if (path[i - 1] === 'PENDING_PAYMENT' && path[i] === 'CONFIRMED') step = randInt(1, 10) * 60000;
      else step = randInt(6, 30) * HOUR;
      step = Math.min(step, Math.max(60000, Math.floor(room / path.length)));
      times.push(new Date(times[i - 1].getTime() + step));
    }
    const paid = method === 'CARD' && path.includes('CONFIRMED');
    const r = await client.query(
      `INSERT INTO orders(code,user_id,status,payment_method,subtotal,discount,shipping_fee,total,coupon_code,shipping_address,note,cancel_reason,paid_at,delivered_at,cancelled_at,created_at,updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING id`,
      [
        codeOverride ?? orderCode(createdAt), user.id, final, method, sum.subtotal, sum.discount, sum.shippingFee, sum.total, couponCode ?? null,
        JSON.stringify(snapshot), rand() < 0.2 ? 'Giao giờ hành chính' : null, final === 'CANCELLED' ? cancelReason : null,
        paid ? times[path.indexOf('CONFIRMED')] : null,
        final === 'DELIVERED' ? times[times.length - 1] : null,
        final === 'CANCELLED' ? times[times.length - 1] : null,
        createdAt, times[times.length - 1],
      ]
    );
    const orderId = r.rows[0].id;
    for (const l of pl) {
      await client.query(
        'INSERT INTO order_items(order_id,product_id,product_name,sku,unit_price,quantity,line_total) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [orderId, l.p.id, l.p.name, l.p.sku, l.unitPrice, l.quantity, l.unitPrice * l.quantity]
      );
      l.p.movements.push({ change: -l.quantity, reason: 'ORDER', orderId, at: createdAt });
      if (final === 'CANCELLED') l.p.movements.push({ change: l.quantity, reason: 'CANCEL', orderId, at: times[times.length - 1] });
      if (final === 'DELIVERED') delivered.push({ userId: user.id, productId: l.p.id, at: times[times.length - 1] });
    }
    // lịch sử trạng thái
    for (let i = 0; i < path.length; i++) {
      const to = path[i];
      let by;
      if (i === 0) by = user.id; // khách đặt đơn
      else if (to === 'CONFIRMED') by = null; // webhook thanh toán (hệ thống)
      else if (to === 'CANCELLED') by = cancelReason === 'Quá hạn thanh toán' ? null : cancelReason?.startsWith('Khách') ? user.id : adminId;
      else by = rand() < 0.5 ? staffId : adminId;
      await client.query('INSERT INTO order_status_history(order_id,from_status,to_status,changed_by,note,created_at) VALUES ($1,$2,$3,$4,$5,$6)', [
        orderId, i === 0 ? null : path[i - 1], to, by, to === 'CANCELLED' ? cancelReason : null, times[i],
      ]);
    }
    // thanh toán thẻ
    if (method === 'CARD') {
      let status = 'PENDING';
      if (paid) status = refunded ? 'REFUNDED' : 'SUCCEEDED';
      else if (final === 'CANCELLED') status = 'FAILED';
      await client.query(
        'INSERT INTO payments(order_id,amount,status,failure_reason,card_last4,provider_ref,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
        [orderId, sum.total, status, status === 'FAILED' ? 'CARD_DECLINED' : null, status === 'PENDING' ? null : '1111', status === 'PENDING' ? null : `mp_${seq}_${randInt(1000, 9999)}`, createdAt, times[times.length - 1]]
      );
    }
    // lượt dùng mã: đơn đã hủy được trả lại lượt
    if (coupon && final !== 'CANCELLED') {
      await client.query('INSERT INTO coupon_usages(coupon_id,user_id,order_id,used_at) VALUES ($1,$2,$3,$4)', [coupon.id, user.id, orderId, createdAt]);
      couponUsed[couponCode] = (couponUsed[couponCode] ?? 0) + 1;
    }
    return { orderId, ...sum };
  }

  // Đơn lịch sử của 30 khách hàng: rải trong 180 ngày
  const welcomeUsed = new Set();
  const historical = [];
  for (let i = 0; i < 240; i++) {
    historical.push(new Date(now - randInt(1, 180) * DAY - randInt(0, 23) * HOUR - randInt(0, 59) * 60000));
  }
  historical.sort((a, b) => a - b);
  for (const createdAt of historical) {
    const eligibleUsers = bulk.filter((u) => u.createdAt < createdAt);
    const user = eligibleUsers.length ? pick(eligibleUsers) : bulk[0];
    const eligible = normalProducts.filter((p) => p.created < createdAt);
    const n = Math.min(randInt(1, 3), eligible.length);
    const chosen = new Map();
    while (chosen.size < n) {
      const p = pick(eligible);
      chosen.set(p.sku, { p, qty: randInt(1, 3) });
    }
    const lines = [...chosen.values()];
    const subtotal = lines.reduce((s, l) => s + (l.p.sale_price ?? l.p.price) * l.qty, 0);
    let couponCode = null;
    const roll = rand();
    if (roll < 0.1 && subtotal >= 200000 && !welcomeUsed.has(user.id)) { couponCode = 'WELCOME10'; welcomeUsed.add(user.id); }
    else if (roll < 0.2 && subtotal >= 300000) couponCode = 'GIAM50K';
    else if (roll < 0.27 && subtotal >= 150000) couponCode = 'FREESHIP';
    else if (roll < 0.3 && subtotal >= 500000) couponCode = 'SALE50';
    const total = summarize(lines.map((l) => ({ unitPrice: l.p.sale_price ?? l.p.price, quantity: l.qty })), couponCode ? coupons[couponCode] : null).total;
    const method = total > 20000000 || rand() < 0.45 ? 'CARD' : 'COD';
    const ageDays = (now - createdAt) / DAY;
    const s = rand();
    let path;
    let cancelReason;
    let refunded = false;
    if (s < 0.14) {
      if (method === 'CARD' && rand() < 0.5) { path = ['PENDING_PAYMENT', 'CANCELLED']; cancelReason = 'Quá hạn thanh toán'; }
      else {
        path = method === 'CARD' ? ['PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED'] : ['CONFIRMED', 'CANCELLED'];
        cancelReason = pick(['Khách đổi ý không mua nữa', 'Khách đặt nhầm sản phẩm', 'Hết hàng tại kho, shop hủy đơn']);
        refunded = method === 'CARD';
      }
    } else if (ageDays > 7) {
      path = method === 'CARD' ? ['PENDING_PAYMENT', 'CONFIRMED', 'SHIPPING', 'DELIVERED'] : ['CONFIRMED', 'SHIPPING', 'DELIVERED'];
    } else {
      const tail = pick([['CONFIRMED'], ['CONFIRMED', 'SHIPPING'], ['CONFIRMED', 'SHIPPING', 'DELIVERED']]);
      path = method === 'CARD' ? ['PENDING_PAYMENT', ...tail] : tail;
    }
    await createOrder({ user, lines, couponCode, method, path, createdAt, cancelReason, refunded });
  }

  // Đơn dùng VIP100K (3/5 lượt) và HETLUOT (2/2 lượt)
  const del = ['CONFIRMED', 'SHIPPING', 'DELIVERED'];
  const olderThan = (days, k) => bulk.filter((u) => u.createdAt < now - days * DAY)[k] ?? bulk[k];
  await createOrder({ user: olderThan(120, 0), lines: [{ p: bySku['AC-005'], qty: 1 }], couponCode: 'VIP100K', method: 'COD', path: del, createdAt: new Date(now - 120 * DAY) });
  await createOrder({ user: olderThan(95, 1), lines: [{ p: bySku['KB-001'], qty: 1 }], couponCode: 'VIP100K', method: 'COD', path: del, createdAt: new Date(now - 95 * DAY) });
  await createOrder({ user: olderThan(70, 2), lines: [{ p: bySku['LT-004'], qty: 1 }], couponCode: 'VIP100K', method: 'CARD', path: ['PENDING_PAYMENT', ...del], createdAt: new Date(now - 70 * DAY) });
  await createOrder({ user: olderThan(100, 3), lines: [{ p: bySku['FM-001'], qty: 1 }], couponCode: 'HETLUOT', method: 'COD', path: del, createdAt: new Date(now - 100 * DAY) });
  await createOrder({ user: olderThan(90, 4), lines: [{ p: bySku['BK-103'], qty: 2 }], couponCode: 'HETLUOT', method: 'COD', path: del, createdAt: new Date(now - 90 * DAY) });

  // Đơn mẫu của customer01: đủ mọi trạng thái
  const c1 = users['customer01@shopqa.test'];
  await createOrder({ user: c1, lines: [{ p: bySku['AC-001'], qty: 1 }, { p: bySku['BK-101'], qty: 1 }], couponCode: 'MOTLAN', method: 'COD', path: ['CONFIRMED', 'SHIPPING', 'DELIVERED'], createdAt: new Date(now - 20 * DAY) });
  await createOrder({ user: c1, lines: [{ p: bySku['FM-003'], qty: 1 }], method: 'CARD', path: ['PENDING_PAYMENT', 'CONFIRMED', 'SHIPPING'], createdAt: new Date(now - 3 * DAY) });
  await createOrder({ user: c1, lines: [{ p: bySku['KB-003'], qty: 2 }, { p: bySku['AC-003'], qty: 1 }], method: 'COD', path: ['CONFIRMED'], createdAt: new Date(now - DAY) });
  await createOrder({ user: c1, lines: [{ p: bySku['BK-102'], qty: 1 }], method: 'COD', path: ['CONFIRMED', 'CANCELLED'], createdAt: new Date(now - 10 * DAY), cancelReason: 'Khách đặt nhầm sản phẩm' });
  await createOrder({ user: c1, lines: [{ p: bySku['FW-003'], qty: 1 }], method: 'CARD', path: ['PENDING_PAYMENT'], createdAt: new Date(now - 60000) });

  // ---------- Dữ liệu cũ bị lỗi (REQ-DATA-07) ----------
  const legacy = users['legacy@shopqa.test'];
  const lg = bySku['LG-001'];
  const legacyAt = new Date(now - 300 * DAY);
  const o1 = await createOrder({ user: legacy, lines: [{ p: bySku['AC-003'], qty: 2 }], method: 'COD', path: ['CONFIRMED', 'SHIPPING', 'DELIVERED'], createdAt: legacyAt, codeOverride: 'LEG0001' });
  await client.query('UPDATE orders SET total = total + 10000 WHERE id=$1', [o1.orderId]); // tổng sai
  const o2 = await createOrder({ user: legacy, lines: [{ p: lg, qty: 1 }], method: 'CARD', path: ['PENDING_PAYMENT', 'CONFIRMED'], createdAt: new Date(legacyAt.getTime() + DAY), codeOverride: 'LEG0002' });
  await client.query('DELETE FROM order_items WHERE order_id=$1', [o2.orderId]); // đơn không có sản phẩm
  await client.query('UPDATE payments SET amount = amount - 5000 WHERE order_id=$1', [o2.orderId]); // tiền giao dịch lệch
  const o3 = await createOrder({ user: legacy, lines: [{ p: bySku['BK-001'], qty: 3 }], method: 'COD', path: ['CONFIRMED', 'SHIPPING', 'DELIVERED'], createdAt: new Date(legacyAt.getTime() + 2 * DAY), codeOverride: 'LEG0003' });
  await client.query('UPDATE order_items SET line_total = line_total - 1000 WHERE order_id=$1', [o3.orderId]); // dòng sai
  const o4 = await createOrder({ user: legacy, lines: [{ p: bySku['DC-003'], qty: 2 }], couponCode: 'FREESHIP', method: 'COD', path: ['CONFIRMED', 'CANCELLED'], createdAt: new Date(legacyAt.getTime() + 3 * DAY), cancelReason: 'Khách đổi ý không mua nữa', codeOverride: 'LEG0004' });
  await client.query('INSERT INTO coupon_usages(coupon_id,user_id,order_id,used_at) VALUES ($1,$2,$3,$4)', [coupons.FREESHIP.id, legacy.id, o4.orderId, legacyAt]); // đơn hủy nhưng chưa trả lượt
  couponUsed.FREESHIP = (couponUsed.FREESHIP ?? 0) + 1;

  // ---------- Kho: INITIAL = tồn hiện tại - tổng biến động ----------
  for (const p of products) {
    const net = p.movements.reduce((s, m) => s + m.change, 0);
    const initial = p.targetStock - net + (p.legacy ? 3 : 0); // LG-001 cố ý lệch 3
    await client.query('INSERT INTO inventory_movements(product_id,change,reason,note,created_by,created_at) VALUES ($1,$2,$3,$4,$5,$6)', [p.id, initial, 'INITIAL', 'Nhập kho ban đầu', adminId, p.created]);
    for (const m of p.movements) {
      await client.query('INSERT INTO inventory_movements(product_id,change,reason,ref_order_id,created_at) VALUES ($1,$2,$3,$4,$5)', [p.id, m.change, m.reason, m.orderId, m.at]);
    }
    await client.query('UPDATE products SET stock=$2 WHERE id=$1', [p.id, p.targetStock]);
  }
  await client.query('DELETE FROM product_price_history'); // bỏ dòng sinh ra do cập nhật tồn kho ban đầu (không có)

  for (const [code, n] of Object.entries(couponUsed)) {
    await client.query('UPDATE coupons SET used_count = used_count + $2 WHERE code=$1', [code, n]);
  }
  // ---------- Reviews ----------
  const reviewed = new Set();
  for (const d of delivered) {
    const key = `${d.userId}-${d.productId}`;
    if (reviewed.has(key)) continue;
    const isC1Book = d.userId === c1.id && d.productId === bySku['BK-101'].id; // để customer01 tự luyện viết đánh giá
    const isC1Headphone = d.userId === c1.id && d.productId === bySku['AC-001'].id;
    if (isC1Book) continue;
    if (!isC1Headphone && rand() > 0.4) continue;
    reviewed.add(key);
    const rating = isC1Headphone ? 5 : pick([5, 5, 4, 4, 4, 3, 2]);
    await client.query('INSERT INTO reviews(product_id,user_id,rating,comment,created_at) VALUES ($1,$2,$3,$4,$5)', [
      d.productId, d.userId, rating, isC1Headphone ? 'Tai nghe nghe rất hay, pin trâu, đáng tiền.' : pick(REVIEW_TEXTS), new Date(d.at.getTime() + randInt(1, 72) * HOUR),
    ]);
  }
  await client.query(`
    UPDATE products p SET rating_avg = s.avg, rating_count = s.cnt
    FROM (SELECT product_id, round(avg(rating)::numeric, 1) AS avg, count(*) AS cnt FROM reviews GROUP BY product_id) s
    WHERE s.product_id = p.id`);
  await client.query('DELETE FROM product_price_history');

  // ---------- Notifications ----------
  const c1Orders = (await client.query('SELECT code, status FROM orders WHERE user_id=$1 ORDER BY created_at', [c1.id])).rows;
  let k = 0;
  for (const o of c1Orders) {
    await client.query('INSERT INTO notifications(user_id,type,title,body,data,read_at,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)', [
      c1.id, 'ORDER_STATUS', `Đơn hàng ${o.code}: ${STATUS_LABELS[o.status]}`, `Đơn hàng ${o.code} hiện ở trạng thái "${STATUS_LABELS[o.status]}".`,
      JSON.stringify({ orderCode: o.code, status: o.status }), k < 2 ? new Date(now - DAY) : null, new Date(now - (5 - k) * HOUR),
    ]);
    k++;
  }

  // ---------- Giỏ hàng có sẵn cho customer01 ----------
  const cart = await client.query('INSERT INTO carts(user_id) VALUES ($1) RETURNING id', [c1.id]);
  await client.query('INSERT INTO cart_items(cart_id,product_id,quantity) VALUES ($1,$2,2),($1,$3,1)', [cart.rows[0].id, bySku['FM-001'].id, bySku['AC-004'].id]);

  // ---------- Sequence ----------
  await client.query(`SELECT setval('order_code_seq', $1)`, [seq]);
  return { users: Object.keys(users).length, products: products.length, orders: seq + 4, coupons: Object.keys(coupons).length };
}
