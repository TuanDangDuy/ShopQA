import { z } from 'zod';
import { bug } from '../bugs.js';
import { pool, query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { E, asyncRouter } from '../utils/errors.js';
import { rules, validate } from '../utils/validate.js';
import { RETURN_REASON_LABELS } from '../utils/helpers.js';
import { PRIVATE_DIR, imageUpload } from '../utils/images.js';
import { addReturnPhoto, cancelReturn, createReturn, findReturnPhoto, loadReturn, toReturnSummaryDto } from '../services/returns.js';

const r = asyncRouter();
const STATUSES = ['REQUESTED', 'APPROVED', 'REJECTED', 'CANCELLED', 'REFUNDING', 'REFUNDED', 'REFUND_FAILED'];
const REASONS = Object.keys(RETURN_REASON_LABELS);

const itemSchema = z.object({
  orderItemId: rules.id,
  quantity: z
    .number({ required_error: 'Số lượng là bắt buộc', invalid_type_error: 'Số lượng phải là số' })
    .int('Số lượng phải là số nguyên')
    .min(1, 'Số lượng tối thiểu là 1')
    .max(10, 'Số lượng tối đa là 10'),
});

const itemsSchema = z.array(itemSchema, { required_error: 'Chọn ít nhất một sản phẩm để trả' }).min(1, 'Chọn ít nhất một sản phẩm để trả').max(20, 'Tối đa 20 dòng');

const createSchema = z.object({
  reason: z.enum(REASONS, { required_error: 'Lý do trả hàng là bắt buộc' }),
  note: z.string().trim().max(500, 'Ghi chú tối đa 500 ký tự').optional().nullable(),
  items: itemsSchema,
});

// REQ-RET-02, 03, 04: khách yêu cầu trả hàng
r.post('/orders/:code/returns', requireAuth, validate(createSchema), async (req, res) => {
  res.status(201).json(await createReturn(req.user, req.params.code, req.body));
});

// REQ-RET-05: xem trước số tiền hoàn, không tạo yêu cầu
r.post('/orders/:code/returns/preview', requireAuth, validate(z.object({ items: itemsSchema, reason: z.enum(REASONS).optional() })), async (req, res) => {
  res.json(await createReturn(req.user, req.params.code, { reason: req.body.reason ?? 'CHANGED_MIND', items: req.body.items }, { preview: true }));
});

const listSchema = z.object({
  status: z.enum(STATUSES).optional(),
  page: rules.page,
  limit: z.coerce.number().int().min(1, 'limit từ 1 đến 50').max(50, 'limit từ 1 đến 50').default(10),
});

r.get('/returns', requireAuth, validate(listSchema, 'query'), async (req, res) => {
  const { status, page, limit } = req.query;
  const params = [req.user.id];
  const where = ['r.user_id=$1'];
  if (status) where.push(`r.status=$${params.push(status)}`);
  const { rows } = await query(
    `SELECT r.*, o.code AS order_code, count(*) OVER() AS total_count, (SELECT count(*) FROM return_items i WHERE i.return_id=r.id) AS item_count
     FROM returns r JOIN orders o ON o.id=r.order_id WHERE ${where.join(' AND ')}
     ORDER BY r.created_at DESC, r.id DESC LIMIT $${params.push(limit)} OFFSET $${params.push((page - 1) * limit)}`,
    params
  );
  const total = rows[0]?.total_count ?? 0;
  res.json({ items: rows.map(toReturnSummaryDto), meta: { page, limit, total, totalPages: Math.ceil(total / limit) } });
});

r.get('/returns/:code', requireAuth, async (req, res) => {
  const ret = await loadReturn(pool, req.params.code);
  if (!ret || (ret.customer.id !== req.user.id && !bug('B36'))) throw E.notFound('Không tìm thấy yêu cầu trả hàng');
  res.json(ret);
});

r.post('/returns/:code/cancel', requireAuth, async (req, res) => {
  res.json(await cancelReturn(req.user, req.params.code));
});

// REQ-RET-16: ảnh kèm yêu cầu, mỗi lần gửi một ảnh
r.post('/returns/:code/photos', requireAuth, imageUpload('photo'), async (req, res) => {
  res.status(201).json(await addReturnPhoto(req.user, req.params.code, req.file));
});

r.get('/returns/:code/photos/:id', requireAuth, validate(z.object({ code: z.string(), id: rules.id }), 'params'), async (req, res) => {
  const filename = await findReturnPhoto(req.user, req.params.code, req.params.id);
  res.set('Cache-Control', 'private, no-store').sendFile(filename, { root: PRIVATE_DIR });
});

export default r;
