import { bug } from '../bugs.js';
import { E } from '../utils/errors.js';
import { sleep } from '../utils/helpers.js';

// Trạng thái flash sale tính trực tiếp trong SQL theo giờ DB (REQ-FLS-03): bắt đầu tính cả startsAt, kết thúc không tính endsAt
export const STATE_SQL = `(CASE WHEN f.status = 'cancelled' THEN 'CANCELLED'
  WHEN now() < f.starts_at THEN 'UPCOMING'
  WHEN now() >= f.ends_at THEN 'ENDED'
  WHEN f.sold >= f.quota THEN 'SOLD_OUT' ELSE 'LIVE' END)`;

export const STATE_LABELS = { UPCOMING: 'Sắp diễn ra', LIVE: 'Đang diễn ra', SOLD_OUT: 'Hết suất', ENDED: 'Đã kết thúc', CANCELLED: 'Đã hủy' };

export const FLASH_SELECT = `SELECT f.*, ${STATE_SQL} AS state, now() AS server_now,
  p.sku, p.name AS product_name, p.slug AS product_slug, p.image_url, p.price AS product_price, p.sale_price AS product_sale_price
  FROM flash_sales f JOIN products p ON p.id = f.product_id`;

const normalPrice = (f) => f.product_sale_price ?? f.product_price;

export const toFlashDto = (f) => {
  const normal = normalPrice(f);
  return {
    id: f.id,
    name: f.name,
    state: f.state,
    stateLabel: STATE_LABELS[f.state],
    product: { id: f.product_id, sku: f.sku, name: f.product_name, slug: f.product_slug, imageUrl: f.image_url, price: f.product_price, effectivePrice: normal },
    flashPrice: f.flash_price,
    discountPercent: Math.max(0, Math.round(((normal - f.flash_price) / normal) * 100)),
    quota: f.quota,
    sold: f.sold,
    remaining: Math.max(0, f.quota - f.sold),
    perUserLimit: f.per_user_limit,
    startsAt: f.starts_at,
    endsAt: f.ends_at,
  };
};

/** Phiên bản rút gọn gắn vào sản phẩm (REQ-FLS-09) */
export const toFlashBrief = (f) => ({
  id: f.id,
  name: f.name,
  state: f.state,
  flashPrice: f.flash_price,
  discountPercent: Math.max(0, Math.round(((normalPrice(f) - f.flash_price) / normalPrice(f)) * 100)),
  quota: f.quota,
  sold: f.sold,
  remaining: Math.max(0, f.quota - f.sold),
  perUserLimit: f.per_user_limit,
  startsAt: f.starts_at,
  endsAt: f.ends_at,
});

/**
 * Chương trình đang trong khung giờ (LIVE hoặc SOLD_OUT) theo sản phẩm: Map(productId → dòng flash_sales) (REQ-FLS-04).
 * Trong khung giờ sản phẩm chỉ bán theo giá flash và theo số suất còn lại.
 */
export async function windowFlashByProduct(db, productIds) {
  if (!productIds.length) return new Map();
  const { rows } = await db.query(`${FLASH_SELECT} WHERE f.product_id = ANY($1::int[]) AND ${STATE_SQL} IN ('LIVE','SOLD_OUT')`, [productIds]);
  return new Map(rows.map((f) => [f.product_id, f]));
}

/** Gắn `flash` (LIVE/SOLD_OUT, hoặc UPCOMING trong 24 giờ tới) vào danh sách dòng sản phẩm (REQ-FLS-09) */
export async function attachFlash(db, products) {
  const ids = [...new Set(products.map((p) => p.id))];
  if (!ids.length) return products;
  const { rows } = await db.query(
    `${FLASH_SELECT} WHERE f.product_id = ANY($1::int[]) AND f.status = 'active' AND f.ends_at > now() AND f.starts_at <= now() + interval '24 hours'
     ORDER BY f.starts_at`,
    [ids]
  );
  const by = new Map();
  for (const f of rows) {
    const cur = by.get(f.product_id);
    if (!cur || (cur.state === 'UPCOMING' && f.state !== 'UPCOMING')) by.set(f.product_id, f);
  }
  for (const p of products) p.flash = by.get(p.id) ?? null;
  return products;
}

/** Tổng số lượng khách đã mua trong chương trình ở các đơn chưa hủy (REQ-FLS-05) */
export async function userFlashQty(db, userId, flashId) {
  const { rows } = await db.query(
    `SELECT coalesce(sum(oi.quantity), 0)::int AS q FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE oi.flash_sale_id = $1 AND o.user_id = $2 AND o.status <> 'CANCELLED'`,
    [flashId, userId]
  );
  return rows[0].q;
}

/** Kiểm tra hạn mức mỗi khách: đã mua + số lượng muốn mua ≤ perUserLimit (REQ-FLS-05) */
export async function assertFlashAllowance(db, userId, flash, wantQty, { ignoreHistory = false } = {}) {
  const bought = ignoreHistory ? 0 : await userFlashQty(db, userId, flash.id);
  if (bought + wantQty > flash.per_user_limit) {
    throw E.rule('FLASH_LIMIT_EXCEEDED', `Bạn chỉ được mua tối đa ${flash.per_user_limit} sản phẩm trong flash sale "${flash.name}" (đã mua ${bought})`);
  }
}

/** Giữ suất khi đặt hàng (REQ-FLS-06). Cập nhật có điều kiện nên không bao giờ bán quá suất, kể cả khi đặt song song */
export async function reserveFlash(db, flash, qty) {
  if (bug('B39')) {
    // đọc rồi ghi: hai đơn đồng thời cùng thấy còn suất
    const cur = (await db.query('SELECT sold, quota FROM flash_sales WHERE id=$1', [flash.id])).rows[0];
    if (cur.sold + qty > cur.quota) throw E.conflict('FLASH_QUOTA_EXCEEDED', `Flash sale chỉ còn ${Math.max(0, cur.quota - cur.sold)} suất`);
    await sleep(400);
    await db.query('UPDATE flash_sales SET sold=$2, updated_at=now() WHERE id=$1', [flash.id, cur.sold + qty]);
    return;
  }
  const upd = await db.query('UPDATE flash_sales SET sold = sold + $2, updated_at = now() WHERE id = $1 AND sold + $2 <= quota', [flash.id, qty]);
  if (!upd.rowCount) {
    const cur = (await db.query('SELECT sold, quota FROM flash_sales WHERE id=$1', [flash.id])).rows[0];
    throw E.conflict('FLASH_QUOTA_EXCEEDED', `Flash sale chỉ còn ${Math.max(0, cur.quota - cur.sold)} suất`);
  }
}

/** Trả suất khi đơn bị hủy (REQ-FLS-07) */
export async function releaseFlashForOrder(db, orderId) {
  if (bug('B41')) return; // lỗi cố ý: hủy đơn không trả suất
  const { rows } = await db.query('SELECT flash_sale_id, sum(quantity)::int AS q FROM order_items WHERE order_id=$1 AND flash_sale_id IS NOT NULL GROUP BY flash_sale_id', [orderId]);
  for (const r of rows) await db.query('UPDATE flash_sales SET sold = GREATEST(sold - $2, 0), updated_at = now() WHERE id = $1', [r.flash_sale_id, r.q]);
}
