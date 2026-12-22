import { z } from 'zod';
import { bug } from '../bugs.js';
import { config } from '../config.js';
import { pool, query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { E, asyncRouter } from '../utils/errors.js';
import { rules, validate } from '../utils/validate.js';
import { sha256 } from '../utils/helpers.js';
import { cancelOrder, loadOrderDetail, placeOrder, toOrderSummaryDto } from '../services/orders.js';

const r = asyncRouter();
r.use('/orders', requireAuth);

export const STATUSES = ['PENDING_PAYMENT', 'CONFIRMED', 'SHIPPING', 'DELIVERED', 'CANCELLED'];

// ---------------- Idempotency-Key (REQ-ORD-08) ----------------
/** scope: tách nội dung yêu cầu theo phiên bản API (REQ-APV-17); v1 để trống để giữ nguyên hash cũ */
export const idempotency = (scope = '') => async (req, res, next) => {
  const key = req.get('Idempotency-Key');
  if (!key || bug('B14')) return next();
  if (key.length > 100) return next(E.badRequest('Idempotency-Key tối đa 100 ký tự'));
  const hash = sha256(scope + JSON.stringify(req.body ?? {}));
  const userId = req.user.id;
  const ins = await query(
    `INSERT INTO idempotency_keys(user_id,key,request_hash,status) VALUES ($1,$2,$3,'PROCESSING')
     ON CONFLICT (user_id,key) DO NOTHING RETURNING key`,
    [userId, key, hash]
  );
  if (!ins.rowCount) {
    const row = (await query('SELECT * FROM idempotency_keys WHERE user_id=$1 AND key=$2', [userId, key])).rows[0];
    if (!row) return next(E.conflict('REQUEST_IN_PROGRESS', 'Yêu cầu đang được xử lý'));
    if (row.request_hash !== hash) return next(E.rule('IDEMPOTENCY_KEY_REUSED', 'Idempotency-Key đã được dùng cho một yêu cầu khác'));
    if (row.status === 'PROCESSING') return next(E.conflict('REQUEST_IN_PROGRESS', 'Yêu cầu đang được xử lý'));
    res.set('Idempotent-Replayed', 'true');
    if (scope) res.location(`/api/v2/orders/${row.response_body.data.code}`);
    return res.status(row.response_status).json(row.response_body);
  }
  // Chỉ lưu kết quả thành công; lỗi thì xóa key để client thử lại
  const origJson = res.json.bind(res);
  res.json = (body) => {
    const status = res.statusCode;
    const save =
      status >= 200 && status < 300
        ? query("UPDATE idempotency_keys SET status='COMPLETED', response_status=$3, response_body=$4 WHERE user_id=$1 AND key=$2", [userId, key, status, JSON.stringify(body)])
        : query('DELETE FROM idempotency_keys WHERE user_id=$1 AND key=$2', [userId, key]);
    save.catch(() => {}).finally(() => origJson(body));
    return res;
  };
  next();
};

const placeSchema = z.object({
  addressId: rules.id,
  paymentMethod: z.enum(['COD', 'CARD'], { required_error: 'Phương thức thanh toán là bắt buộc' }),
  note: z.string().max(500, 'Ghi chú tối đa 500 ký tự').optional().nullable(),
  deliveryMethod: z.enum(['STANDARD', 'EXPRESS'], { errorMap: () => ({ message: 'Phương thức giao hàng chỉ nhận STANDARD hoặc EXPRESS' }) }).optional(),
});

r.post('/orders', validate(placeSchema), idempotency(), async (req, res) => {
  const order = await placeOrder(req.user, req.body);
  res.status(201).json(order);
});

const listSchema = z
  .object({
    status: z.enum(STATUSES).optional(),
    from: rules.date.optional(),
    to: rules.date.optional(),
    page: rules.page,
    limit: z.coerce.number().int().min(1, 'limit từ 1 đến 50').max(50, 'limit từ 1 đến 50').default(10),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { message: 'Ngày bắt đầu không được sau ngày kết thúc', path: ['from'] });

r.get('/orders', validate(listSchema, 'query'), async (req, res) => {
  const { status, from, to, page, limit } = req.query;
  const params = [req.user.id];
  const where = ['o.user_id=$1'];
  if (status) where.push(`o.status=$${params.push(status)}`);
  if (from) where.push(`o.created_at >= ($${params.push(from)}::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`);
  if (to) where.push(`o.created_at < (($${params.push(to)}::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`);
  const { rows } = await query(
    `SELECT o.*, count(*) OVER() AS total_count,
       (SELECT count(*) FROM order_items i WHERE i.order_id=o.id) AS item_count,
       (SELECT product_name FROM order_items i WHERE i.order_id=o.id ORDER BY id LIMIT 1) AS first_item_name
     FROM orders o WHERE ${where.join(' AND ')} ORDER BY o.created_at DESC, o.id DESC
     LIMIT $${params.push(limit)} OFFSET $${params.push((page - 1) * limit)}`,
    params
  );
  const total = rows[0]?.total_count ?? 0;
  res.json({ items: rows.map(toOrderSummaryDto), meta: { page, limit, total, totalPages: Math.ceil(total / limit) } });
});

async function ownOrder(req) {
  const order = await loadOrderDetail(pool, req.params.code);
  const isOwner = order && order.userId === req.user.id;
  if (!order || (!isOwner && !bug('B17'))) throw E.notFound('Không tìm thấy đơn hàng');
  return order;
}

r.get('/orders/:code', async (req, res) => res.json(await ownOrder(req)));

export const cancelSchema = z.object({
  reason: z.string({ required_error: 'Lý do hủy là bắt buộc' }).trim().min(5, 'Lý do hủy từ 5–200 ký tự').max(200, 'Lý do hủy từ 5–200 ký tự'),
});

r.post('/orders/:code/cancel', validate(cancelSchema), async (req, res) => {
  const order = await ownOrder(req);
  res.json(await cancelOrder(order.code, req.user, req.body.reason));
});

// ---------------- Thanh toán (REQ-PAY-01) ----------------
r.post('/orders/:code/pay', async (req, res) => {
  const order = await ownOrder(req);
  if (order.status !== 'PENDING_PAYMENT') throw E.conflict('ORDER_NOT_PAYABLE', 'Đơn hàng không ở trạng thái chờ thanh toán');
  const o = (await query('SELECT id, total FROM orders WHERE code=$1', [order.code])).rows[0];
  let payment = (await query("SELECT * FROM payments WHERE order_id=$1 AND status='PENDING' ORDER BY created_at DESC LIMIT 1", [o.id])).rows[0];
  if (!payment) {
    payment = (await query("INSERT INTO payments(order_id,amount,status) VALUES ($1,$2,'PENDING') RETURNING *", [o.id, o.total])).rows[0];
  }
  res.status(201).json({
    paymentId: payment.id,
    orderCode: order.code,
    amount: payment.amount,
    status: payment.status,
    checkoutUrl: `${config.apiPublicUrl}/mockpay/checkout/${payment.id}`,
  });
});

export default r;
