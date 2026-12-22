import { z } from 'zod';
import { bug } from '../bugs.js';
import { config } from '../config.js';
import { pool, withTx } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError, E, asyncRouter } from '../utils/errors.js';
import { rules, validate } from '../utils/validate.js';
import { summarize } from '../services/pricing.js';
import { toCouponDto, validateCoupon } from '../services/coupons.js';
import { assertFlashAllowance, userFlashQty, windowFlashByProduct } from '../services/flash.js';

const r = asyncRouter();
r.use('/cart', requireAuth);
const MAX = config.business.maxQtyPerItem;

export async function getOrCreateCart(db, userId) {
  await db.query('INSERT INTO carts(user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING', [userId]);
  return (await db.query('SELECT * FROM carts WHERE user_id=$1', [userId])).rows[0];
}

/** Dữ liệu giỏ hàng tính theo giá hiện tại (REQ-CART-07, REQ-CPN-04, REQ-PRC) */
export async function buildCartView(db, userId) {
  const cart = await getOrCreateCart(db, userId);
  const { rows } = await db.query(
    `SELECT ci.quantity, ci.added_at, p.* FROM cart_items ci JOIN products p ON p.id=ci.product_id
     WHERE ci.cart_id=$1 ORDER BY ci.added_at, p.id`,
    [cart.id]
  );
  const flashMap = await windowFlashByProduct(db, rows.map((p) => p.id)); // REQ-FLS-04
  const items = [];
  for (const p of rows) {
    const fl = flashMap.get(p.id) ?? null;
    const unitPrice = fl ? fl.flash_price : p.sale_price ?? p.price;
    let issue = null;
    if (p.status !== 'active' || p.deleted_at) issue = { code: 'PRODUCT_UNAVAILABLE', message: 'Ngừng kinh doanh' };
    else if (p.stock < p.quantity) issue = { code: 'INSUFFICIENT_STOCK', message: 'Không đủ hàng' };
    else if (fl && fl.quota - fl.sold < p.quantity) issue = { code: 'FLASH_QUOTA_EXCEEDED', message: `Flash sale chỉ còn ${Math.max(0, fl.quota - fl.sold)} suất` }; // REQ-FLS-06
    else if (fl && (bug('B40') ? 0 : await userFlashQty(db, userId, fl.id)) + p.quantity > fl.per_user_limit) {
      issue = { code: 'FLASH_LIMIT_EXCEEDED', message: `Flash sale giới hạn ${fl.per_user_limit} sản phẩm mỗi khách` }; // REQ-FLS-05
    }
    items.push({
      productId: p.id,
      sku: p.sku,
      name: p.name,
      slug: p.slug,
      imageUrl: p.image_url,
      price: p.price,
      salePrice: p.sale_price,
      unitPrice,
      quantity: p.quantity,
      lineTotal: unitPrice * p.quantity,
      stock: p.stock,
      available: !issue,
      issue,
      flash: fl ? { id: fl.id, name: fl.name, flashPrice: fl.flash_price, remaining: Math.max(0, fl.quota - fl.sold), perUserLimit: fl.per_user_limit, endsAt: fl.ends_at } : null,
    });
  }
  const subtotal = items.reduce((s, i) => s + i.lineTotal, 0);
  let coupon = null;
  let couponRow = null;
  if (cart.coupon_code) {
    try {
      couponRow = await validateCoupon(db, cart.coupon_code, userId, subtotal);
      coupon = { ...toCouponDto(couponRow), valid: true, message: null };
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      coupon = { code: cart.coupon_code, valid: false, errorCode: err.code, message: err.message };
    }
  }
  const summary = summarize(
    items.map((i) => ({ unitPrice: i.unitPrice, quantity: i.quantity })),
    couponRow,
    { noCap: bug('B09'), beforeDiscount: bug('B10') }
  );
  const allAvailable = items.every((i) => i.available);
  return {
    id: cart.id,
    items,
    coupon,
    summary,
    totalQuantity: items.reduce((s, i) => s + i.quantity, 0),
    lineCount: items.length,
    canCheckout: items.length > 0 && allAvailable,
    checkoutBlockedReason: items.length > 0 && !allAvailable ? 'Một số sản phẩm trong giỏ không còn đủ hàng. Vui lòng cập nhật giỏ hàng' : null,
  };
}

const qty = (max) =>
  z.coerce
    .number({ invalid_type_error: 'Số lượng phải là số' })
    .int('Số lượng phải là số nguyên')
    .min(1, `Số lượng phải từ 1 đến ${MAX}`)
    .max(max, `Số lượng phải từ 1 đến ${MAX}`);

async function loadProductForCart(db, productId) {
  const p = (await db.query('SELECT * FROM products WHERE id=$1', [productId])).rows[0];
  if (!p) throw E.notFound('Không tìm thấy sản phẩm');
  if (p.status !== 'active' || p.deleted_at) throw E.rule('PRODUCT_UNAVAILABLE', 'Sản phẩm không còn kinh doanh');
  return p;
}

/** REQ-FLS-05, 06: sản phẩm đang flash sale - hết suất thì không thêm được, vượt hạn mức mỗi khách thì từ chối */
async function checkFlashForCart(db, userId, productId, qtyWanted) {
  const fl = (await windowFlashByProduct(db, [productId])).get(productId);
  if (!fl) return;
  if (fl.sold >= fl.quota) throw E.conflict('FLASH_QUOTA_EXCEEDED', 'Flash sale đã hết suất');
  await assertFlashAllowance(db, userId, fl, qtyWanted, { ignoreHistory: bug('B40') });
}

r.get('/cart', async (req, res) => res.json(await buildCartView(pool, req.user.id)));

r.post('/cart/items', validate(z.object({ productId: rules.id, quantity: qty(MAX).default(1) })), async (req, res) => {
  const { productId, quantity } = req.body;
  await withTx(async (db) => {
    const cart = await getOrCreateCart(db, req.user.id);
    await db.query('SELECT id FROM carts WHERE id=$1 FOR UPDATE', [cart.id]);
    const p = await loadProductForCart(db, productId);
    if (p.stock <= 0) throw E.rule('OUT_OF_STOCK', 'Sản phẩm đã hết hàng');
    const existing = (await db.query('SELECT quantity FROM cart_items WHERE cart_id=$1 AND product_id=$2', [cart.id, productId])).rows[0];
    const newQty = (existing?.quantity ?? 0) + quantity;
    if (newQty > MAX) throw E.rule('MAX_QTY_PER_ITEM', `Mỗi sản phẩm chỉ được mua tối đa ${MAX}`);
    if (newQty > p.stock) throw E.rule('INSUFFICIENT_STOCK', `Số lượng vượt quá tồn kho (còn ${p.stock})`);
    await checkFlashForCart(db, req.user.id, productId, newQty);
    if (!existing) {
      const { rows } = await db.query('SELECT count(*) AS n FROM cart_items WHERE cart_id=$1', [cart.id]);
      if (rows[0].n >= config.business.maxCartLines) throw E.rule('CART_LIMIT', 'Giỏ hàng tối đa 20 sản phẩm khác nhau');
      await db.query('INSERT INTO cart_items(cart_id,product_id,quantity) VALUES ($1,$2,$3)', [cart.id, productId, newQty]);
    } else {
      await db.query('UPDATE cart_items SET quantity=$3 WHERE cart_id=$1 AND product_id=$2', [cart.id, productId, newQty]);
    }
    await db.query('UPDATE carts SET updated_at=now() WHERE id=$1', [cart.id]);
  });
  res.json(await buildCartView(pool, req.user.id));
});

r.patch('/cart/items/:productId', validate(z.object({ productId: rules.id }), 'params'), async (req, res) => {
  const parsed = z.object({ quantity: qty(bug('B08') ? 9999 : MAX) }).safeParse(req.body ?? {});
  if (!parsed.success) throw E.badRequest('Dữ liệu không hợp lệ', parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
  const { quantity } = parsed.data;
  await withTx(async (db) => {
    const cart = await getOrCreateCart(db, req.user.id);
    const item = (await db.query('SELECT * FROM cart_items WHERE cart_id=$1 AND product_id=$2 FOR UPDATE', [cart.id, req.params.productId])).rows[0];
    if (!item) throw E.notFound('Sản phẩm không có trong giỏ hàng');
    const p = await loadProductForCart(db, req.params.productId);
    if (p.stock <= 0) throw E.rule('OUT_OF_STOCK', 'Sản phẩm đã hết hàng');
    if (quantity > p.stock) throw E.rule('INSUFFICIENT_STOCK', `Số lượng vượt quá tồn kho (còn ${p.stock})`);
    await checkFlashForCart(db, req.user.id, p.id, quantity);
    await db.query('UPDATE cart_items SET quantity=$3 WHERE cart_id=$1 AND product_id=$2', [cart.id, req.params.productId, quantity]);
  });
  res.json(await buildCartView(pool, req.user.id));
});

r.delete('/cart/items/:productId', validate(z.object({ productId: rules.id }), 'params'), async (req, res) => {
  const cart = await getOrCreateCart(pool, req.user.id);
  const del = await pool.query('DELETE FROM cart_items WHERE cart_id=$1 AND product_id=$2', [cart.id, req.params.productId]);
  if (!del.rowCount) throw E.notFound('Sản phẩm không có trong giỏ hàng');
  res.json(await buildCartView(pool, req.user.id));
});

r.delete('/cart', async (req, res) => {
  const cart = await getOrCreateCart(pool, req.user.id);
  await pool.query('DELETE FROM cart_items WHERE cart_id=$1', [cart.id]);
  await pool.query('UPDATE carts SET coupon_code=NULL, updated_at=now() WHERE id=$1', [cart.id]);
  res.json(await buildCartView(pool, req.user.id));
});

r.post('/cart/coupon', validate(z.object({ code: z.string({ required_error: 'Mã giảm giá là bắt buộc' }).trim().min(1, 'Mã giảm giá là bắt buộc').max(20, 'Mã giảm giá tối đa 20 ký tự') })), async (req, res) => {
  const view = await buildCartView(pool, req.user.id);
  if (!view.items.length) throw E.rule('CART_EMPTY', 'Giỏ hàng đang trống');
  const c = await validateCoupon(pool, req.body.code, req.user.id, view.summary.subtotal);
  await pool.query('UPDATE carts SET coupon_code=$2, updated_at=now() WHERE id=$1', [view.id, c.code]);
  res.json(await buildCartView(pool, req.user.id));
});

r.delete('/cart/coupon', async (req, res) => {
  const cart = await getOrCreateCart(pool, req.user.id);
  await pool.query('UPDATE carts SET coupon_code=NULL, updated_at=now() WHERE id=$1', [cart.id]);
  res.json(await buildCartView(pool, req.user.id));
});

export default r;
