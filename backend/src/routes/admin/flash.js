import { z } from 'zod';
import { bug } from '../../bugs.js';
import { query, withTx } from '../../db/pool.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { E, asyncRouter } from '../../utils/errors.js';
import { MAX_INT, rules, validate } from '../../utils/validate.js';
import { formatVnd } from '../../utils/helpers.js';
import { FLASH_SELECT, STATE_SQL, toFlashDto } from '../../services/flash.js';
import { audit } from './audit.js';

const r = asyncRouter();
const MAX_DAYS = 7;
const DAY = 86400000;

// REQ-FLS-01: staff xem, admin thay đổi
r.use('/admin/flash-sales', requireAuth, (req, res, next) => (req.method === 'GET' ? requireRole('admin', 'staff')(req, res, next) : requireRole('admin')(req, res, next)));

const iso = (field) => z.string({ required_error: `${field} là bắt buộc` }).datetime({ offset: true, message: `${field} phải là ISO 8601, ví dụ 2026-12-01T00:00:00+07:00` });
const intIn = (label, min, max) =>
  z.number({ required_error: `${label} là bắt buộc`, invalid_type_error: `${label} phải là số` }).int(`${label} phải là số nguyên`).min(min, `${label} từ ${min} đến ${max}`).max(max, `${label} từ ${min} đến ${max}`);

const createSchema = z.object({
  productId: rules.id,
  name: z.string({ required_error: 'Tên chương trình là bắt buộc' }).trim().min(3, 'Tên chương trình từ 3 đến 100 ký tự').max(100, 'Tên chương trình từ 3 đến 100 ký tự'),
  flashPrice: z.number({ required_error: 'Giá flash sale là bắt buộc', invalid_type_error: 'Giá flash sale phải là số' }).int('Giá flash sale phải là số nguyên').min(1000, 'Giá flash sale từ 1.000'),
  quota: intIn('Số suất', 1, 10000),
  perUserLimit: intIn('Giới hạn mỗi khách', 1, 10).default(1),
  startsAt: iso('startsAt'),
  endsAt: iso('endsAt'),
});

const patchSchema = createSchema.partial().strict();

const periodIssue = (startsAt, endsAt) => {
  const s = new Date(startsAt).getTime();
  const e = new Date(endsAt).getTime();
  if (e <= s) return 'Ngày kết thúc phải sau ngày bắt đầu';
  if (e - s > MAX_DAYS * DAY) return `Thời lượng flash sale tối đa ${MAX_DAYS} ngày`;
  return null;
};

async function loadProductForFlash(db, productId) {
  const p = (await db.query('SELECT * FROM products WHERE id=$1', [productId])).rows[0];
  if (!p) throw E.notFound('Không tìm thấy sản phẩm');
  if (p.status !== 'active' || p.deleted_at) throw E.rule('PRODUCT_UNAVAILABLE', 'Sản phẩm không còn kinh doanh');
  return p;
}

const priceIssue = (p, flashPrice) => {
  const current = p.sale_price ?? p.price;
  return flashPrice >= current ? `Giá flash sale phải nhỏ hơn giá hiện hành ${formatVnd(current)}` : null;
};

async function assertNoOverlap(db, productId, startsAt, endsAt, exceptId = null) {
  await db.query('SELECT pg_advisory_xact_lock($1)', [910000 + productId]);
  const { rows } = await db.query(
    `SELECT id FROM flash_sales WHERE product_id=$1 AND status='active' AND id <> $4 AND tstzrange(starts_at, ends_at) && tstzrange($2::timestamptz, $3::timestamptz)`,
    [productId, startsAt, endsAt, exceptId ?? 0]
  );
  if (rows.length) throw E.conflict('FLASH_SALE_OVERLAP', 'Sản phẩm đã có flash sale trùng khung giờ');
}

const fieldErr = (field, message) => E.badRequest('Dữ liệu không hợp lệ', [{ field, message }]);
const reload = async (db, id) => toFlashDto((await db.query(`${FLASH_SELECT} WHERE f.id=$1`, [id])).rows[0]);

// REQ-FLS-10 (admin): danh sách
const listSchema = z.object({
  state: z.enum(['UPCOMING', 'LIVE', 'SOLD_OUT', 'ENDED', 'CANCELLED']).optional(),
  productId: z.coerce.number().int().min(1).max(MAX_INT).optional(),
  page: rules.page,
  limit: z.coerce.number().int().min(1, 'limit từ 1 đến 100').max(100, 'limit từ 1 đến 100').default(20),
});

r.get('/admin/flash-sales', validate(listSchema, 'query'), async (req, res) => {
  const { state, productId, page, limit } = req.query;
  const params = [];
  const where = ['true'];
  if (state) where.push(`${STATE_SQL} = $${params.push(state)}`);
  if (productId) where.push(`f.product_id = $${params.push(productId)}`);
  const { rows } = await query(
    `${FLASH_SELECT} WHERE ${where.join(' AND ')}
     ORDER BY f.starts_at DESC, f.id DESC LIMIT $${params.push(limit)} OFFSET $${params.push((page - 1) * limit)}`,
    params
  );
  const cnt = await query(`SELECT count(*)::int AS n FROM flash_sales f WHERE ${where.join(' AND ')}`, params.slice(0, params.length - 2));
  const total = cnt.rows[0].n;
  res.json({
    items: rows.map((f) => ({ ...toFlashDto(f), createdAt: f.created_at, soldValue: f.sold * f.flash_price })),
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
});

r.get('/admin/flash-sales/:id', validate(z.object({ id: z.coerce.number().int().min(1).max(MAX_INT) }), 'params'), async (req, res) => {
  const f = (await query(`${FLASH_SELECT} WHERE f.id=$1`, [req.params.id])).rows[0];
  if (!f) throw E.notFound('Không tìm thấy flash sale');
  res.json({ ...toFlashDto(f), createdAt: f.created_at, soldValue: f.sold * f.flash_price });
});

// REQ-FLS-02: tạo
r.post('/admin/flash-sales', validate(createSchema), async (req, res) => {
  const b = req.body;
  const out = await withTx(async (db) => {
    const issue = periodIssue(b.startsAt, b.endsAt);
    if (issue) throw fieldErr('endsAt', issue);
    const p = await loadProductForFlash(db, b.productId);
    const pi = priceIssue(p, b.flashPrice);
    if (pi) throw fieldErr('flashPrice', pi);
    if (b.quota > p.stock) throw E.rule('FLASH_QUOTA_EXCEEDS_STOCK', `Số suất (${b.quota}) vượt quá tồn kho hiện tại (${p.stock})`);
    await assertNoOverlap(db, p.id, b.startsAt, b.endsAt);
    const row = (
      await db.query(
        `INSERT INTO flash_sales(product_id,name,flash_price,quota,per_user_limit,starts_at,ends_at,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [p.id, b.name, b.flashPrice, b.quota, b.perUserLimit, b.startsAt, b.endsAt, req.user.id]
      )
    ).rows[0];
    await audit(db, req.user.id, 'FLASH_CREATE', 'flash_sale', row.id, null, row);
    return row.id;
  });
  res.status(201).json(await reload({ query }, out));
});

// REQ-FLS-08: sửa
r.patch('/admin/flash-sales/:id', validate(z.object({ id: z.coerce.number().int().min(1).max(MAX_INT) }), 'params'), validate(patchSchema), async (req, res) => {
  const b = req.body;
  const out = await withTx(async (db) => {
    const cur = (await db.query(`${FLASH_SELECT} WHERE f.id=$1 FOR UPDATE OF f`, [req.params.id])).rows[0];
    if (!cur) throw E.notFound('Không tìm thấy flash sale');
    if (cur.state === 'ENDED' || cur.state === 'CANCELLED') throw E.conflict('INVALID_FLASH_STATE', `Không thể sửa flash sale đang ở trạng thái "${toFlashDto(cur).stateLabel}"`);
    const locked = ['flashPrice', 'startsAt', 'productId'].filter((k) => b[k] !== undefined);
    if (locked.length && cur.state !== 'UPCOMING' && !(bug('B42') && locked.every((k) => k === 'flashPrice'))) {
      throw E.conflict('FLASH_SALE_STARTED', 'Flash sale đã bắt đầu, không thể đổi giá hoặc thời điểm bắt đầu');
    }
    const next = {
      productId: b.productId ?? cur.product_id,
      name: b.name ?? cur.name,
      flashPrice: b.flashPrice ?? cur.flash_price,
      quota: b.quota ?? cur.quota,
      perUserLimit: b.perUserLimit ?? cur.per_user_limit,
      startsAt: b.startsAt ?? cur.starts_at.toISOString(),
      endsAt: b.endsAt ?? cur.ends_at.toISOString(),
    };
    const issue = periodIssue(next.startsAt, next.endsAt);
    if (issue) throw fieldErr('endsAt', issue);
    if (b.endsAt !== undefined && new Date(b.endsAt) <= new Date()) throw fieldErr('endsAt', 'Thời điểm kết thúc phải ở tương lai');
    const p = await loadProductForFlash(db, next.productId);
    const pi = (b.flashPrice !== undefined || b.productId !== undefined) && priceIssue(p, next.flashPrice);
    if (pi) throw fieldErr('flashPrice', pi);
    if (b.quota !== undefined) {
      if (next.quota < cur.sold) throw E.rule('FLASH_QUOTA_BELOW_SOLD', `Số suất (${next.quota}) không được nhỏ hơn số đã bán (${cur.sold})`);
      if (next.quota > cur.sold + (next.productId === cur.product_id ? p.stock : p.stock)) throw E.rule('FLASH_QUOTA_EXCEEDS_STOCK', `Số suất (${next.quota}) vượt quá tồn kho hiện tại (${p.stock})`);
    }
    if (b.productId !== undefined || b.startsAt !== undefined || b.endsAt !== undefined) await assertNoOverlap(db, next.productId, next.startsAt, next.endsAt, cur.id);
    await db.query(
      `UPDATE flash_sales SET product_id=$2, name=$3, flash_price=$4, quota=$5, per_user_limit=$6, starts_at=$7, ends_at=$8, updated_at=now() WHERE id=$1`,
      [cur.id, next.productId, next.name, next.flashPrice, next.quota, next.perUserLimit, next.startsAt, next.endsAt]
    );
    const after = (await db.query('SELECT * FROM flash_sales WHERE id=$1', [cur.id])).rows[0];
    await audit(db, req.user.id, 'FLASH_UPDATE', 'flash_sale', cur.id, cur, after);
    return cur.id;
  });
  res.json({ ...(await reload({ query }, out)) });
});

// REQ-FLS-08: hủy
r.post('/admin/flash-sales/:id/cancel', validate(z.object({ id: z.coerce.number().int().min(1).max(MAX_INT) }), 'params'), async (req, res) => {
  const id = await withTx(async (db) => {
    const cur = (await db.query(`${FLASH_SELECT} WHERE f.id=$1 FOR UPDATE OF f`, [req.params.id])).rows[0];
    if (!cur) throw E.notFound('Không tìm thấy flash sale');
    if (cur.state === 'ENDED' || cur.state === 'CANCELLED') throw E.conflict('INVALID_FLASH_STATE', `Không thể hủy flash sale đang ở trạng thái "${toFlashDto(cur).stateLabel}"`);
    await db.query("UPDATE flash_sales SET status='cancelled', updated_at=now() WHERE id=$1", [cur.id]);
    await audit(db, req.user.id, 'FLASH_CANCEL', 'flash_sale', cur.id, { status: 'active', state: cur.state }, { status: 'cancelled' });
    return cur.id;
  });
  res.json(await reload({ query }, id));
});

export default r;
