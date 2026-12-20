import { z } from 'zod';
import { pool, query } from '../../db/pool.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { E, asyncRouter } from '../../utils/errors.js';
import { rules, validate } from '../../utils/validate.js';
import { escapeLike } from '../../utils/helpers.js';
import { changeOrderStatus, loadOrderDetail, toOrderSummaryDto } from '../../services/orders.js';
import { audit } from './audit.js';

const r = asyncRouter();
const STATUSES = ['PENDING_PAYMENT', 'CONFIRMED', 'SHIPPING', 'DELIVERED', 'CANCELLED'];
const staffOrAdmin = [requireAuth, requireRole('staff', 'admin')];

const listSchema = z
  .object({
    status: z.enum(STATUSES).optional(),
    q: z.string().trim().max(100).optional(),
    from: rules.date.optional(),
    to: rules.date.optional(),
    page: rules.page,
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { message: 'Ngày bắt đầu không được sau ngày kết thúc', path: ['from'] });

function buildFilter({ status, q, from, to }) {
  const params = [];
  const where = ['true'];
  if (status) where.push(`o.status=$${params.push(status)}`);
  if (q) {
    const i = params.push(`%${escapeLike(q.toLowerCase())}%`);
    where.push(`(lower(o.code) LIKE $${i} ESCAPE '\\' OR lower(u.email) LIKE $${i} ESCAPE '\\')`);
  }
  if (from) where.push(`o.created_at >= ($${params.push(from)}::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`);
  if (to) where.push(`o.created_at < (($${params.push(to)}::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`);
  return { params, where };
}

r.get('/admin/orders', staffOrAdmin, validate(listSchema, 'query'), async (req, res) => {
  const { page, limit } = req.query;
  const { params, where } = buildFilter(req.query);
  const { rows } = await query(
    `SELECT o.*, u.email AS customer_email, u.full_name AS customer_name, count(*) OVER() AS total_count,
       (SELECT count(*) FROM order_items i WHERE i.order_id=o.id) AS item_count,
       (SELECT product_name FROM order_items i WHERE i.order_id=o.id ORDER BY id LIMIT 1) AS first_item_name
     FROM orders o JOIN users u ON u.id=o.user_id WHERE ${where.join(' AND ')}
     ORDER BY o.created_at DESC, o.id DESC LIMIT $${params.push(limit)} OFFSET $${params.push((page - 1) * limit)}`,
    params
  );
  const total = rows[0]?.total_count ?? 0;
  res.json({ items: rows.map(toOrderSummaryDto), meta: { page, limit, total, totalPages: Math.ceil(total / limit) } });
});

// ---------------- Xuất CSV (REQ-ADM-07) ----------------
const exportSchema = z
  .object({ from: rules.date, to: rules.date, status: z.enum(STATUSES).optional() })
  .refine((v) => v.from <= v.to, { message: 'Ngày bắt đầu không được sau ngày kết thúc', path: ['from'] })
  .refine((v) => (new Date(v.to) - new Date(v.from)) / 86400000 <= 91, { message: 'Khoảng thời gian tối đa 92 ngày', path: ['to'] });

const csvCell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

r.get('/admin/orders/export', requireAuth, requireRole('admin'), validate(exportSchema, 'query'), async (req, res) => {
  const { params, where } = buildFilter(req.query);
  const { rows } = await query(
    `SELECT o.code, to_char(o.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS') AS created_vn, u.email, o.status, o.payment_method,
            o.subtotal, o.discount, o.shipping_fee, o.total
     FROM orders o JOIN users u ON u.id=o.user_id WHERE ${where.join(' AND ')} ORDER BY o.created_at`,
    params
  );
  const header = 'order_code,created_at,customer_email,status,payment_method,subtotal,discount,shipping_fee,total';
  const lines = rows.map((o) => [o.code, o.created_vn, o.email, o.status, o.payment_method, o.subtotal, o.discount, o.shipping_fee, o.total].map(csvCell).join(','));
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="orders_${req.query.from}_${req.query.to}.csv"`);
  res.send(`﻿${[header, ...lines].join('\n')}\n`);
});

r.get('/admin/orders/:code', staffOrAdmin, async (req, res) => {
  const o = await loadOrderDetail(pool, req.params.code);
  if (!o) throw E.notFound('Không tìm thấy đơn hàng');
  res.json(o);
});

const statusSchema = z.object({
  status: z.enum(STATUSES, { required_error: 'Trạng thái là bắt buộc' }),
  note: z.string().trim().max(200, 'Ghi chú tối đa 200 ký tự').optional(),
});

r.patch('/admin/orders/:code/status', staffOrAdmin, validate(statusSchema), async (req, res) => {
  const before = (await query('SELECT status FROM orders WHERE code=$1', [req.params.code])).rows[0];
  const order = await changeOrderStatus(req.params.code, req.body.status, req.user, req.body.note);
  await audit({ query }, req.user.id, 'ORDER_STATUS', 'order', req.params.code, before, { status: order.status, note: req.body.note ?? null });
  res.json(order);
});

export default r;
