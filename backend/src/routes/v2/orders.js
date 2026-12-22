import { z } from 'zod';
import { pool, query } from '../../db/pool.js';
import { requireAuth } from '../../middleware/auth.js';
import { cancelOrder, loadOrderDetail, placeOrder, toOrderSummaryDto } from '../../services/orders.js';
import { toOrderDetailV2, toOrderV2 } from '../../services/v2-dto.js';
import { decodeCursor, fingerprint, keySelect, keysetWhere, orderBySql, toPage } from '../../utils/cursor.js';
import { E, asyncRouter } from '../../utils/errors.js';
import { rules, validate } from '../../utils/validate.js';
import { STATUSES, cancelSchema, idempotency } from '../orders.js';

const r = asyncRouter();
r.use('/orders', requireAuth);

const KEYS = [{ sql: 'o.created_at', cast: 'timestamptz', desc: true }, { sql: 'o.id', cast: 'int', desc: true }];

const listSchema = z
  .object({ status: z.enum(STATUSES).optional(), from: rules.date.optional(), to: rules.date.optional(), limit: rules.cursorLimit, cursor: rules.cursor })
  .strict()
  .refine((v) => !v.from || !v.to || v.from <= v.to, { message: 'Ngày bắt đầu không được sau ngày kết thúc', path: ['from'] });

r.get('/orders', validate(listSchema, 'query'), async (req, res) => {
  const { status, from, to, limit, cursor } = req.query;
  const print = fingerprint(['orders', req.user.id, status ?? null, from ?? null, to ?? null]);
  const params = [req.user.id];
  const where = ['o.user_id=$1'];
  if (status) where.push(`o.status=$${params.push(status)}`);
  if (from) where.push(`o.created_at >= ($${params.push(from)}::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`);
  if (to) where.push(`o.created_at < (($${params.push(to)}::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`);
  if (cursor !== undefined) where.push(keysetWhere(KEYS, decodeCursor(cursor, print, KEYS), params));
  const { rows } = await query(
    `SELECT o.*, (SELECT count(*) FROM order_items i WHERE i.order_id=o.id) AS item_count, ${keySelect(KEYS)}
     FROM orders o WHERE ${where.join(' AND ')} ORDER BY ${orderBySql(KEYS)} LIMIT $${params.push(limit + 1)}`,
    params
  );
  const { page, pagination } = toPage(rows, limit, print);
  res.json({ data: page.map((o) => toOrderV2(toOrderSummaryDto(o))), pagination });
});

async function ownOrder(req) {
  const order = await loadOrderDetail(pool, req.params.code);
  if (!order || order.userId !== req.user.id) throw E.notFound('Không tìm thấy đơn hàng');
  return order;
}

r.get('/orders/:code', async (req, res) => res.json({ data: toOrderDetailV2(await ownOrder(req)) }));

const placeSchema = z
  .object({
    addressId: rules.id,
    payment: z.object({ method: z.enum(['COD', 'CARD']) }).strict(),
    delivery: z.object({ method: z.enum(['STANDARD', 'EXPRESS']) }).strict().optional(),
    note: z.string().max(500, 'Ghi chú tối đa 500 ký tự').optional().nullable(),
  })
  .strict();

r.post('/orders', validate(placeSchema), idempotency('v2:'), async (req, res) => {
  const { addressId, payment, delivery, note } = req.body;
  const order = await placeOrder(req.user, { addressId, paymentMethod: payment.method, deliveryMethod: delivery?.method, note });
  res.status(201).location(`/api/v2/orders/${order.code}`).json({ data: toOrderDetailV2(order) });
});

r.post('/orders/:code/cancel', validate(cancelSchema.strict()), async (req, res) => {
  const order = await ownOrder(req);
  res.json({ data: toOrderDetailV2(await cancelOrder(order.code, req.user, req.body.reason)) });
});

export default r;
