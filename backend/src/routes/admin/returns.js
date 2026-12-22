import { z } from 'zod';
import { pool, query } from '../../db/pool.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { E, asyncRouter } from '../../utils/errors.js';
import { rules, validate } from '../../utils/validate.js';
import { escapeLike } from '../../utils/helpers.js';
import { approveReturn, loadReturn, receiveReturn, rejectReturn, retryRefund, toReturnSummaryDto } from '../../services/returns.js';
import { audit } from './audit.js';

const r = asyncRouter();
const STATUSES = ['REQUESTED', 'APPROVED', 'REJECTED', 'CANCELLED', 'REFUNDING', 'REFUNDED', 'REFUND_FAILED'];
const staffOrAdmin = [requireAuth, requireRole('staff', 'admin')];

const listSchema = z.object({
  status: z.enum(STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
  page: rules.page,
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

r.get('/admin/returns', staffOrAdmin, validate(listSchema, 'query'), async (req, res) => {
  const { status, q, page, limit } = req.query;
  const params = [];
  const where = ['true'];
  if (status) where.push(`r.status=$${params.push(status)}`);
  if (q) {
    const i = params.push(`%${escapeLike(q.toLowerCase())}%`);
    where.push(`(lower(r.code) LIKE $${i} ESCAPE '\\' OR lower(o.code) LIKE $${i} ESCAPE '\\' OR lower(u.email) LIKE $${i} ESCAPE '\\')`);
  }
  const { rows } = await query(
    `SELECT r.*, o.code AS order_code, u.email AS customer_email, u.full_name AS customer_name, count(*) OVER() AS total_count,
       (SELECT count(*) FROM return_items i WHERE i.return_id=r.id) AS item_count
     FROM returns r JOIN orders o ON o.id=r.order_id JOIN users u ON u.id=r.user_id WHERE ${where.join(' AND ')}
     ORDER BY r.created_at DESC, r.id DESC LIMIT $${params.push(limit)} OFFSET $${params.push((page - 1) * limit)}`,
    params
  );
  const total = rows[0]?.total_count ?? 0;
  res.json({ items: rows.map(toReturnSummaryDto), meta: { page, limit, total, totalPages: Math.ceil(total / limit) } });
});

r.get('/admin/returns/:code', staffOrAdmin, async (req, res) => {
  const ret = await loadReturn(pool, req.params.code);
  if (!ret) throw E.notFound('Không tìm thấy yêu cầu trả hàng');
  res.json(ret);
});

const act = (action, fn) => async (req, res) => {
  const before = await loadReturn(pool, req.params.code);
  if (!before) throw E.notFound('Không tìm thấy yêu cầu trả hàng');
  const after = await fn(req);
  await audit({ query }, req.user.id, action, 'return', req.params.code, { status: before.status }, { status: after.status, refundAmount: after.refundAmount });
  res.json(after);
};

r.post('/admin/returns/:code/approve', staffOrAdmin, act('RETURN_APPROVE', (req) => approveReturn(req.params.code, req.user)));

const rejectSchema = z.object({
  reason: z.string({ required_error: 'Lý do từ chối là bắt buộc' }).trim().min(5, 'Lý do từ chối từ 5–200 ký tự').max(200, 'Lý do từ chối từ 5–200 ký tự'),
});
r.post('/admin/returns/:code/reject', staffOrAdmin, validate(rejectSchema), act('RETURN_REJECT', (req) => rejectReturn(req.params.code, req.user, req.body.reason)));

const receiveSchema = z.object({
  items: z
    .array(z.object({ id: rules.id, restock: z.boolean({ required_error: 'restock là bắt buộc', invalid_type_error: 'restock phải là true/false' }) }))
    .max(20)
    .optional(),
});
r.post('/admin/returns/:code/receive', staffOrAdmin, validate(receiveSchema), act('RETURN_RECEIVE', (req) => receiveReturn(req.params.code, req.user, req.body.items ?? [])));

// Thử lại hoàn tiền liên quan tới tiền thật nên chỉ admin
r.post('/admin/returns/:code/retry-refund', requireAuth, requireRole('admin'), act('RETURN_RETRY_REFUND', (req) => retryRefund(req.params.code, req.user)));

export default r;
