import { bug } from '../bugs.js';
import { AppError } from '../utils/errors.js';
import { formatVnd } from '../utils/helpers.js';

const err = (code, message) => new AppError(422, code, message);

/** REQ-CPN-03: kiểm tra mã theo đúng thứ tự trong SPEC. Trả coupon hoặc ném lỗi 422 */
export async function validateCoupon(db, rawCode, userId, subtotal, { lock = false } = {}) {
  const code = String(rawCode ?? '').trim().toUpperCase();
  const c = (await db.query(`SELECT * FROM coupons WHERE code=$1 ${lock ? 'FOR UPDATE' : ''}`, [code])).rows[0];
  if (!c) throw err('COUPON_NOT_FOUND', 'Mã giảm giá không tồn tại');
  if (!c.active) throw err('COUPON_INACTIVE', 'Mã giảm giá đã ngừng áp dụng');
  const now = new Date();
  if (now < new Date(c.starts_at)) throw err('COUPON_NOT_STARTED', 'Mã giảm giá chưa đến thời gian áp dụng');
  if (now > new Date(c.ends_at)) throw err('COUPON_EXPIRED', 'Mã giảm giá đã hết hạn');
  if (c.usage_limit != null && c.used_count >= c.usage_limit) throw err('COUPON_USAGE_LIMIT', 'Mã giảm giá đã hết lượt sử dụng');
  if (c.per_user_limit != null && !bug('B28')) {
    const { rows } = await db.query('SELECT count(*) AS n FROM coupon_usages WHERE coupon_id=$1 AND user_id=$2', [c.id, userId]);
    if (rows[0].n >= c.per_user_limit) throw err('COUPON_USER_LIMIT', 'Bạn đã dùng hết lượt cho mã giảm giá này');
  }
  const enough = bug('B07') ? subtotal > c.min_order_value : subtotal >= c.min_order_value;
  if (!enough) throw err('COUPON_MIN_ORDER', `Đơn hàng chưa đạt giá trị tối thiểu ${formatVnd(c.min_order_value)} để dùng mã này`);
  return c;
}

export const toCouponDto = (c) => ({
  id: c.id,
  code: c.code,
  description: c.description,
  type: c.type,
  value: c.value,
  maxDiscount: c.max_discount,
  minOrderValue: c.min_order_value,
  startsAt: c.starts_at,
  endsAt: c.ends_at,
  usageLimit: c.usage_limit,
  usedCount: c.used_count,
  perUserLimit: c.per_user_limit,
  active: c.active,
  createdAt: c.created_at,
});
