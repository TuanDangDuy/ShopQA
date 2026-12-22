import multer from 'multer';
import { z } from 'zod';
import { config } from '../config.js';
import { bugState, setBugs, uiBugsEnabled } from '../bugs.js';
import { query, pool } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { resetRateLimits } from '../middleware/common.js';
import { AppError, E, asyncRouter } from '../utils/errors.js';
import { rules, validate } from '../utils/validate.js';
import { sleep } from '../utils/helpers.js';
import { toNotificationDto } from '../services/notify.js';
import { issueTokenPair, toUserDto } from '../services/tokens.js';
import { expirePendingOrders, loadOrderDetail, placeOrder } from '../services/orders.js';
import { getOrCreateCart } from './cart.js';
import { buildEvent, sendWebhook } from '../mockpay/sender.js';
import { resetDatabase } from '../db/reset.js';
import bcrypt from 'bcryptjs';
import { PERIOD, generateSecret, otpauthUrl, stepAt, totpAtStep } from '../utils/totp.js';
import { newRecoveryCodes, storeRecoveryCodes } from '../services/mfa.js';

const r = asyncRouter();
const started = new Date();

// ---------------- Health & config ----------------
r.get('/health', async (req, res) => {
  let db = 'up';
  try {
    await query('SELECT 1');
  } catch {
    db = 'down';
  }
  res.status(db === 'up' ? 200 : 503).json({ status: db === 'up' ? 'ok' : 'degraded', db, version: config.version, uptimeSeconds: Math.round((Date.now() - started) / 1000), time: new Date().toISOString() });
});

r.get('/config', (req, res) => {
  const b = config.business;
  res.json({
    shippingFee: b.shippingFee,
    freeShippingThreshold: b.freeShippingThreshold,
    codLimit: b.codLimit,
    maxQtyPerItem: b.maxQtyPerItem,
    maxCartLines: b.maxCartLines,
    paymentTimeoutMinutes: config.paymentTimeoutMinutes,
    bugMode: bugState().bugMode,
    uiFlags: uiBugsEnabled(),
  });
});

// ---------------- Thông báo (REQ-NTF-02) ----------------
r.get('/notifications', requireAuth, validate(z.object({ unreadOnly: z.enum(['true', 'false']).optional(), limit: z.coerce.number().int().min(1).max(50).default(20) }), 'query'), async (req, res) => {
  const { rows } = await query(
    `SELECT * FROM notifications WHERE user_id=$1 ${req.query.unreadOnly === 'true' ? 'AND read_at IS NULL' : ''} ORDER BY created_at DESC, id DESC LIMIT $2`,
    [req.user.id, req.query.limit]
  );
  const unread = (await query('SELECT count(*) AS n FROM notifications WHERE user_id=$1 AND read_at IS NULL', [req.user.id])).rows[0].n;
  res.json({ items: rows.map(toNotificationDto), unreadCount: unread });
});

r.post('/notifications/read-all', requireAuth, async (req, res) => {
  const { rowCount } = await query('UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL', [req.user.id]);
  res.json({ updated: rowCount, unreadCount: 0 });
});

r.post('/notifications/:id/read', requireAuth, validate(z.object({ id: rules.id }), 'params'), async (req, res) => {
  const { rows } = await query('UPDATE notifications SET read_at=COALESCE(read_at, now()) WHERE id=$1 AND user_id=$2 RETURNING *', [req.params.id, req.user.id]);
  if (!rows[0]) throw E.notFound('Không tìm thấy thông báo');
  res.json(toNotificationDto(rows[0]));
});

// ---------------- Playground API (luyện Postman & UI automation) ----------------
const EMPLOYEES = Array.from({ length: 95 }, (_, i) => {
  const depts = ['QA', 'Dev', 'BA', 'PM', 'DevOps', 'Design'];
  const names = ['An', 'Bình', 'Chi', 'Dũng', 'Giang', 'Hà', 'Hải', 'Hoa', 'Huy', 'Khánh', 'Lan', 'Linh', 'Minh', 'Nam', 'Ngọc', 'Phúc', 'Quân', 'Sơn', 'Tâm', 'Vy'];
  return {
    id: i + 1,
    name: `${['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng'][i % 5]} ${names[(i * 7) % names.length]}`,
    department: depts[(i * 5) % depts.length],
    salary: 8000000 + ((i * 7919) % 40) * 500000,
    joinedAt: new Date(Date.UTC(2018 + (i % 8), (i * 3) % 12, 1 + (i % 27))).toISOString().slice(0, 10),
    active: i % 9 !== 0,
  };
});

r.get(
  '/playground/table',
  validate(
    z.object({
      q: z.string().trim().optional(),
      department: z.string().optional(),
      sort: z.enum(['id', 'name', 'department', 'salary', 'joinedAt']).default('id'),
      order: z.enum(['asc', 'desc']).default('asc'),
      page: rules.page,
      limit: z.coerce.number().int().min(1).max(50).default(10),
    }),
    'query'
  ),
  async (req, res) => {
    const { q, department, sort, order, page, limit } = req.query;
    let rows = EMPLOYEES.filter((e) => (!q || e.name.toLowerCase().includes(q.toLowerCase())) && (!department || e.department === department));
    rows = [...rows].sort((a, b) => {
      const x = a[sort];
      const y = b[sort];
      const c = typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'vi');
      return order === 'asc' ? c || a.id - b.id : -c || a.id - b.id;
    });
    await sleep(300 + Math.floor(Math.random() * 500));
    res.json({ items: rows.slice((page - 1) * limit, page * limit), meta: { page, limit, total: rows.length, totalPages: Math.ceil(rows.length / limit) } });
  }
);

r.get('/playground/items', validate(z.object({ cursor: z.coerce.number().int().min(0).default(0), limit: z.coerce.number().int().min(1).max(50).default(20) }), 'query'), async (req, res) => {
  const { cursor, limit } = req.query;
  const TOTAL = 200;
  const items = Array.from({ length: Math.max(0, Math.min(limit, TOTAL - cursor)) }, (_, i) => ({ id: cursor + i + 1, title: `Mục số ${cursor + i + 1}` }));
  await sleep(400);
  const next = cursor + items.length;
  res.json({ items, nextCursor: next < TOTAL ? next : null, total: TOTAL });
});

r.get('/playground/slow', validate(z.object({ ms: z.coerce.number().int().min(0).max(15000).default(3000) }), 'query'), async (req, res) => {
  await sleep(req.query.ms);
  res.json({ message: `Phản hồi sau ${req.query.ms} ms`, time: new Date().toISOString() });
});

r.get('/playground/flaky', (req, res) => {
  if (Math.random() < 0.3) return res.status(503).json({ error: { code: 'TEMPORARY_UNAVAILABLE', message: 'Dịch vụ tạm thời không khả dụng, hãy thử lại' }, requestId: req.id });
  res.json({ message: 'OK', luckyNumber: Math.floor(Math.random() * 100) });
});

r.get('/playground/status/:code', (req, res) => {
  const code = Number(req.params.code);
  if (!Number.isInteger(code) || code < 200 || code > 599) throw E.badRequest('Mã HTTP phải từ 200 đến 599');
  if (code === 204) return res.status(204).end();
  res.status(code).json({ status: code, message: `Bạn đã yêu cầu HTTP ${code}` });
});

r.all('/playground/echo', (req, res) => {
  res.json({ method: req.method, path: req.path, query: req.query, headers: req.headers, body: req.body ?? null, time: new Date().toISOString() });
});

r.get('/playground/xml', (req, res) => {
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>
<order code="SQ-DEMO-001" status="CONFIRMED">
  <customer email="demo@shopqa.test">Khách Demo</customer>
  <items>
    <item sku="BK-101" qty="1" price="250000">Sách Kiểm thử phần mềm từ A đến Z</item>
    <item sku="AC-003" qty="2" price="99000">Cáp USB-C bện dù 1m</item>
  </items>
  <total currency="VND">448000</total>
</order>`);
});

r.get('/playground/basic-auth', (req, res) => {
  const h = req.get('Authorization') || '';
  const [user, pass] = Buffer.from(h.replace(/^Basic /, ''), 'base64').toString().split(':');
  if (!h.startsWith('Basic ') || user !== 'qa' || pass !== 'qa@123') {
    res.set('WWW-Authenticate', 'Basic realm="ShopQA Playground"');
    return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Sai Basic Auth (gợi ý: qa / qa@123)' }, requestId: req.id });
  }
  res.json({ message: 'Đăng nhập Basic Auth thành công', user });
});

r.get('/playground/api-key', (req, res) => {
  if (req.get('X-API-Key') !== 'pg-key-123') return res.status(401).json({ error: { code: 'INVALID_API_KEY', message: 'Thiếu hoặc sai header X-API-Key (gợi ý: pg-key-123)' }, requestId: req.id });
  res.json({ message: 'API key hợp lệ' });
});

r.get('/playground/download', (req, res) => {
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="nhan-vien.csv"');
  res.send(`﻿id,name,department,salary\n${EMPLOYEES.slice(0, 10).map((e) => `${e.id},${e.name},${e.department},${e.salary}`).join('\n')}\n`);
});

const pgUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
r.post('/playground/upload', pgUpload.array('files', 5), (req, res) => {
  if (!req.files?.length) throw E.badRequest('Chưa chọn file (field "files")', undefined, 'INVALID_FILE');
  res.json({ files: req.files.map((f) => ({ name: f.originalname, size: f.size, mimeType: f.mimetype })), fields: req.body });
});

// ---------------- Test support API (TST) ----------------
const testOnly = (req, res, next) => {
  if (!config.testApi.enabled) return next(E.notFound('Test API đang tắt (ENABLE_TEST_API=false)'));
  if (req.get('X-Test-Key') !== config.testApi.key) return next(new AppError(401, 'INVALID_TEST_KEY', 'Thiếu hoặc sai header X-Test-Key'));
  next();
};
r.use('/test', testOnly);

r.post('/test/reset', async (req, res) => {
  const t = Date.now();
  const stats = await resetDatabase();
  resetRateLimits();
  res.json({ message: 'Đã reset dữ liệu về trạng thái ban đầu', durationMs: Date.now() - t, ...stats });
});

r.get('/test/bugs', (req, res) => res.json(bugState()));

// Cố ý gây lỗi máy chủ để kiểm tra định dạng response 500 (REQ-SEC-01)
r.get('/test/error', async () => {
  const sql = 'SELECT * FROM bang_khong_ton_tai WHERE id = $1';
  try {
    await query(sql, [1]);
  } catch (err) {
    err.sql = sql;
    throw err;
  }
});
r.put(
  '/test/bugs',
  validate(z.object({ mode: z.enum(['on', 'off', 'env']).optional(), enable: z.array(z.string()).optional(), disable: z.array(z.string()).optional() })),
  (req, res) => res.json(setBugs(req.body))
);

r.post(
  '/test/users',
  validate(
    z.object({
      email: z.string().trim().email().max(100).optional(),
      password: z.string().min(1).default('Customer@123'),
      fullName: z.string().trim().min(2).max(50).default('Người Dùng Test'),
      role: z.enum(['customer', 'staff', 'admin']).default('customer'),
      verified: z.boolean().default(true),
      twoFactor: z.boolean().default(false),
    })
  ),
  async (req, res) => {
    const b = req.body;
    const email = (b.email ?? `auto_${Date.now()}_${Math.floor(Math.random() * 1e4)}@shopqa.test`).toLowerCase();
    const hash = await bcrypt.hash(b.password, 10);
    const user = (
      await query(
        `INSERT INTO users(email,password_hash,full_name,role,email_verified_at) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
        [email, hash, b.fullName, b.role, b.verified ? new Date() : null]
      ).catch((err) => {
        if (err.code === '23505') throw E.conflict('EMAIL_EXISTS', 'Email đã được sử dụng');
        throw err;
      })
    ).rows[0];
    let twoFactor;
    if (b.twoFactor) {
      // Tạo sẵn user đã bật 2FA: trả secret và mã khôi phục để test luồng đăng nhập hai bước
      const secret = generateSecret();
      const codes = newRecoveryCodes();
      await query('INSERT INTO user_two_factor(user_id, secret, confirmed_at) VALUES ($1,$2, now())', [user.id, secret]);
      await query('UPDATE users SET two_factor_enabled=true WHERE id=$1', [user.id]);
      await storeRecoveryCodes(pool, user.id, codes);
      user.two_factor_enabled = true;
      twoFactor = { secret, otpauthUrl: otpauthUrl(user.email, secret), recoveryCodes: codes };
    }
    const tokens = await issueTokenPair(pool, user, { userAgent: 'test-api' });
    res.status(201).json({ user: toUserDto(user), password: b.password, ...(twoFactor ? { twoFactor } : {}), ...tokens });
  }
);

// REQ-MFA-16: lấy mã TOTP hiện tại (hoặc lệch offset bước 30 giây) của user đã bật 2FA, thay cho app Authenticator
r.get('/test/users/:email/totp', async (req, res) => {
  const offset = Number.parseInt(String(req.query.offset ?? '0'), 10);
  if (!Number.isInteger(offset) || Math.abs(offset) > 100) throw E.badRequest('offset phải là số nguyên từ -100 đến 100', [{ field: 'offset', message: 'offset phải là số nguyên từ -100 đến 100' }]);
  const tf = (
    await query('SELECT t.secret FROM user_two_factor t JOIN users u ON u.id=t.user_id WHERE lower(u.email)=lower($1)', [req.params.email])
  ).rows[0];
  if (!tf) throw E.notFound('Người dùng chưa thiết lập 2FA');
  const step = stepAt() + offset;
  const msIntoStep = Date.now() % (PERIOD * 1000);
  res.json({ code: totpAtStep(tf.secret, step), step, offset, expiresInSeconds: offset === 0 ? Math.ceil((PERIOD * 1000 - msIntoStep) / 1000) : null });
});

r.post('/test/users/:email/unlock', async (req, res) => {
  const { rowCount } = await query('UPDATE users SET failed_login_count=0, locked_until=NULL WHERE lower(email)=lower($1)', [req.params.email]);
  if (!rowCount) throw E.notFound('Không tìm thấy người dùng');
  res.json({ message: 'Đã mở khóa đăng nhập' });
});

r.post(
  '/test/payments/:paymentId/simulate',
  validate(
    z.object({
      result: z.enum(['success', 'failed']).default('success'),
      failureReason: z.string().default('CARD_DECLINED'),
      delaySeconds: z.number().int().min(0).max(60).default(0),
      duplicate: z.boolean().default(false),
      amount: z.number().int().optional(),
      cardLast4: z.string().regex(/^\d{4}$/, '4 chữ số').default('1111'),
    })
  ),
  async (req, res) => {
    const p = (await query('SELECT p.*, o.code FROM payments p JOIN orders o ON o.id=p.order_id WHERE p.id::text=$1', [req.params.paymentId])).rows[0];
    if (!p) throw E.notFound('Không tìm thấy giao dịch');
    const b = req.body;
    const event = buildEvent(b.result === 'success' ? 'payment.succeeded' : 'payment.failed', {
      paymentId: p.id,
      orderCode: p.code,
      amount: b.amount ?? p.amount,
      cardLast4: b.cardLast4,
      ...(b.result === 'failed' ? { failureReason: b.failureReason } : {}),
    });
    sendWebhook(event, { delayMs: b.delaySeconds * 1000, duplicate: b.duplicate });
    res.status(202).json({ message: 'Đã lên lịch gửi webhook', eventId: event.id, event });
  }
);

// Tạo nhanh một đơn ĐÃ GIAO cho user (đi qua placeOrder thật nên kho, mã giảm giá, tính tiền đúng như đặt hàng bình thường)
// để luyện trả hàng / hoàn tiền mà không phải đi lại cả luồng đặt hàng, thanh toán, giao hàng.
r.post(
  '/test/orders/delivered',
  validate(
    z.object({
      email: z.string().trim().email(),
      paymentMethod: z.enum(['COD', 'CARD']).default('CARD'),
      couponCode: z.string().trim().max(20).optional(),
      items: z.array(z.object({ sku: z.string().trim().min(1), quantity: z.number().int().min(1).max(10) })).min(1).max(20),
      deliveredDaysAgo: z.number().min(0).max(365).default(1),
      cardLast4: z.string().regex(/^\d{4}$/, '4 chữ số').default('1111'),
    })
  ),
  async (req, res) => {
    const b = req.body;
    const user = (await query('SELECT * FROM users WHERE lower(email)=lower($1)', [b.email])).rows[0];
    if (!user) throw E.notFound('Không tìm thấy người dùng');
    const addr = (await query('SELECT id FROM addresses WHERE user_id=$1 ORDER BY is_default DESC, id LIMIT 1', [user.id])).rows[0];
    if (!addr) throw E.rule('NO_ADDRESS', 'Người dùng chưa có địa chỉ giao hàng');
    const cart = await getOrCreateCart(pool, user.id);
    await query('DELETE FROM cart_items WHERE cart_id=$1', [cart.id]);
    for (const it of b.items) {
      const p = (await query('SELECT id FROM products WHERE sku=$1 AND deleted_at IS NULL', [it.sku])).rows[0];
      if (!p) throw E.notFound(`Không tìm thấy sản phẩm ${it.sku}`);
      await query('INSERT INTO cart_items(cart_id,product_id,quantity) VALUES ($1,$2,$3)', [cart.id, p.id, it.quantity]);
    }
    await query('UPDATE carts SET coupon_code=$2 WHERE id=$1', [cart.id, b.couponCode ?? null]);
    const placed = await placeOrder(user, { addressId: addr.id, paymentMethod: b.paymentMethod });

    const deliveredAt = new Date(Date.now() - b.deliveredDaysAgo * 86400000);
    const o = (await query('SELECT * FROM orders WHERE code=$1', [placed.code])).rows[0];
    const steps = b.paymentMethod === 'CARD' ? ['CONFIRMED', 'SHIPPING', 'DELIVERED'] : ['SHIPPING', 'DELIVERED'];
    let from = o.status;
    for (const to of steps) {
      await query("INSERT INTO order_status_history(order_id,from_status,to_status,changed_by,note) VALUES ($1,$2,$3,NULL,'Tạo bởi API test')", [o.id, from, to]);
      from = to;
    }
    if (b.paymentMethod === 'CARD') {
      await query("INSERT INTO payments(order_id,amount,status,card_last4,provider_ref) VALUES ($1,$2,'SUCCEEDED',$3,$4)", [o.id, o.total, b.cardLast4, `mp_test_${o.id}`]);
    }
    await query("UPDATE orders SET status='DELIVERED', paid_at=CASE WHEN payment_method='CARD' THEN $2 ELSE paid_at END, delivered_at=$2, updated_at=now() WHERE id=$1", [o.id, deliveredAt]);
    res.status(201).json(await loadOrderDetail(pool, placed.code));
  }
);

// Lùi ngày giao hàng để test biên "cửa sổ trả hàng 7 ngày" (REQ-RET-03)
r.post(
  '/test/orders/:code/age',
  validate(z.object({ deliveredDaysAgo: z.number().min(0).max(365), hoursOffset: z.number().int().min(-48).max(48).default(0) })),
  async (req, res) => {
    const { deliveredDaysAgo, hoursOffset } = req.body;
    const { rows } = await query(
      `UPDATE orders SET delivered_at = now() - ($2 * interval '1 day') + ($3 * interval '1 hour'), updated_at=now()
       WHERE code=$1 AND status='DELIVERED' RETURNING code, delivered_at`,
      [req.params.code, deliveredDaysAgo, hoursOffset]
    );
    if (!rows.length) throw E.notFound('Không tìm thấy đơn đã giao với mã này');
    res.json({ orderCode: rows[0].code, deliveredAt: rows[0].delivered_at });
  }
);

// Dời mốc bắt đầu/kết thúc của flash sale để test biên mà không phải chờ (REQ-FLS-13)
r.post(
  '/test/flash-sales/:id/shift',
  validate(z.object({ startsInSeconds: z.number().int().min(-864000).max(864000).optional(), endsInSeconds: z.number().int().min(-864000).max(864000).optional() })),
  async (req, res) => {
    const { startsInSeconds, endsInSeconds } = req.body;
    const cur = (await query('SELECT * FROM flash_sales WHERE id=$1', [req.params.id])).rows[0];
    if (!cur) throw E.notFound('Không tìm thấy flash sale');
    const upd = await query(
      `UPDATE flash_sales SET starts_at = CASE WHEN $2::int IS NULL THEN starts_at ELSE now() + ($2 * interval '1 second') END,
                              ends_at   = CASE WHEN $3::int IS NULL THEN ends_at   ELSE now() + ($3 * interval '1 second') END, updated_at = now()
       WHERE id=$1 AND (CASE WHEN $3::int IS NULL THEN ends_at ELSE now() + ($3 * interval '1 second') END) > (CASE WHEN $2::int IS NULL THEN starts_at ELSE now() + ($2 * interval '1 second') END)
       RETURNING id, starts_at, ends_at`,
      [req.params.id, startsInSeconds ?? null, endsInSeconds ?? null]
    );
    if (!upd.rowCount) throw E.badRequest('Dữ liệu không hợp lệ', [{ field: 'endsInSeconds', message: 'endsAt phải sau startsAt' }]);
    res.json({ id: upd.rows[0].id, startsAt: upd.rows[0].starts_at, endsAt: upd.rows[0].ends_at });
  }
);

// Giả lập webhook hoàn tiền: trễ, trùng, sai số tiền, thất bại
r.post(
  '/test/refunds/:refundId/simulate',
  validate(
    z.object({
      result: z.enum(['success', 'failed']).default('success'),
      failureReason: z.string().default('REFUND_REJECTED'),
      delaySeconds: z.number().int().min(0).max(60).default(0),
      duplicate: z.boolean().default(false),
      amount: z.number().int().optional(),
    })
  ),
  async (req, res) => {
    const f = (
      await query(
        `SELECT f.*, o.code AS order_code, r.code AS return_code FROM refunds f JOIN returns r ON r.id=f.return_id JOIN orders o ON o.id=r.order_id WHERE f.id::text=$1`,
        [req.params.refundId]
      )
    ).rows[0];
    if (!f) throw E.notFound('Không tìm thấy giao dịch hoàn tiền');
    if (!f.payment_id) throw E.rule('REFUND_NOT_CARD', 'Giao dịch hoàn tiền thủ công không có webhook');
    const b = req.body;
    const event = buildEvent(b.result === 'success' ? 'refund.succeeded' : 'refund.failed', {
      refundId: f.id,
      paymentId: f.payment_id,
      orderCode: f.order_code,
      returnCode: f.return_code,
      amount: b.amount ?? f.amount,
      ...(b.result === 'failed' ? { failureReason: b.failureReason } : {}),
    });
    sendWebhook(event, { delayMs: b.delaySeconds * 1000, duplicate: b.duplicate });
    res.status(202).json({ message: 'Đã lên lịch gửi webhook', eventId: event.id, event });
  }
);

r.post('/test/jobs/expire-orders', validate(z.object({ olderThanMinutes: z.number().int().min(0).optional() })), async (req, res) => {
  const cancelled = await expirePendingOrders(req.body.olderThanMinutes);
  res.json({ cancelled });
});

export default r;
