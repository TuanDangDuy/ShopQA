import { z } from 'zod';
import { query, withTx } from '../../db/pool.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { E, asyncRouter } from '../../utils/errors.js';
import { rules, validate } from '../../utils/validate.js';
import { toCouponDto } from '../../services/coupons.js';
import { audit } from './audit.js';

const r = asyncRouter();
r.use('/admin/coupons', requireAuth, requireRole('admin'));

const optPositive = (label) => z.number({ invalid_type_error: `${label} phải là số` }).int(`${label} phải là số nguyên`).min(1, `${label} phải ≥ 1`).nullable().optional();

const couponSchema = z
  .object({
    code: z.string({ required_error: 'Mã là bắt buộc' }).trim().toUpperCase().pipe(z.string().regex(/^[A-Z0-9]{4,20}$/, 'Mã 4–20 ký tự, chỉ gồm chữ in hoa và số')),
    description: z.string().trim().max(200, 'Mô tả tối đa 200 ký tự').optional().nullable(),
    type: z.enum(['PERCENT', 'FIXED', 'FREESHIP'], { required_error: 'Loại mã là bắt buộc' }),
    value: z.number({ invalid_type_error: 'Giá trị phải là số' }).int('Giá trị phải là số nguyên').min(0).default(0),
    maxDiscount: optPositive('Giảm tối đa'),
    minOrderValue: z.number({ invalid_type_error: 'Đơn tối thiểu phải là số' }).int().min(0, 'Đơn tối thiểu phải ≥ 0').default(0),
    startsAt: z.string({ required_error: 'Ngày bắt đầu là bắt buộc' }).datetime({ offset: true, message: 'startsAt phải là ISO 8601, ví dụ 2026-12-01T00:00:00+07:00' }),
    endsAt: z.string({ required_error: 'Ngày kết thúc là bắt buộc' }).datetime({ offset: true, message: 'endsAt phải là ISO 8601, ví dụ 2026-12-31T23:59:59+07:00' }),
    usageLimit: optPositive('Tổng lượt dùng'),
    perUserLimit: optPositive('Lượt dùng mỗi khách'),
    active: z.boolean().default(true),
  })
  .superRefine((v, ctx) => {
    if (v.type === 'PERCENT' && (v.value < 1 || v.value > 100)) ctx.addIssue({ code: 'custom', path: ['value'], message: 'Mã PERCENT có giá trị từ 1 đến 100' });
    if (v.type === 'FIXED' && v.value < 1000) ctx.addIssue({ code: 'custom', path: ['value'], message: 'Mã FIXED có giá trị từ 1.000' });
    if (new Date(v.endsAt) <= new Date(v.startsAt)) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'Ngày kết thúc phải sau ngày bắt đầu' });
  });

r.get('/admin/coupons', async (req, res) => {
  const { rows } = await query('SELECT * FROM coupons ORDER BY id');
  res.json({ items: rows.map(toCouponDto) });
});

const save = (db, b, id) => {
  const vals = [b.code, b.description ?? null, b.type, b.type === 'FREESHIP' ? 0 : b.value, b.type === 'PERCENT' ? b.maxDiscount ?? null : null, b.minOrderValue, b.startsAt, b.endsAt, b.usageLimit ?? null, b.perUserLimit ?? null, b.active];
  const sql = id
    ? `UPDATE coupons SET code=$1, description=$2, type=$3, value=$4, max_discount=$5, min_order_value=$6, starts_at=$7, ends_at=$8, usage_limit=$9, per_user_limit=$10, active=$11, updated_at=now() WHERE id=$12 RETURNING *`
    : `INSERT INTO coupons(code,description,type,value,max_discount,min_order_value,starts_at,ends_at,usage_limit,per_user_limit,active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`;
  return db.query(sql, id ? [...vals, id] : vals).catch((err) => {
    if (err.code === '23505') throw E.conflict('COUPON_EXISTS', 'Mã giảm giá đã tồn tại');
    throw err;
  });
};

r.post('/admin/coupons', validate(couponSchema), async (req, res) => {
  const c = await withTx(async (db) => {
    const row = (await save(db, req.body)).rows[0];
    await audit(db, req.user.id, 'COUPON_CREATE', 'coupon', row.id, null, row);
    return row;
  });
  res.status(201).json(toCouponDto(c));
});

r.put('/admin/coupons/:id', validate(z.object({ id: rules.id }), 'params'), validate(couponSchema), async (req, res) => {
  const c = await withTx(async (db) => {
    const before = (await db.query('SELECT * FROM coupons WHERE id=$1 FOR UPDATE', [req.params.id])).rows[0];
    if (!before) throw E.notFound('Không tìm thấy mã giảm giá');
    const row = (await save(db, req.body, before.id)).rows[0];
    await audit(db, req.user.id, 'COUPON_UPDATE', 'coupon', row.id, before, row);
    return row;
  });
  res.json(toCouponDto(c));
});

r.delete('/admin/coupons/:id', validate(z.object({ id: rules.id }), 'params'), async (req, res) => {
  const c = await withTx(async (db) => {
    const row = (await db.query('UPDATE coupons SET active=false, updated_at=now() WHERE id=$1 RETURNING *', [req.params.id])).rows[0];
    if (!row) throw E.notFound('Không tìm thấy mã giảm giá');
    await audit(db, req.user.id, 'COUPON_DEACTIVATE', 'coupon', row.id, { active: true }, { active: false });
    return row;
  });
  res.json(toCouponDto(c));
});

export default r;
