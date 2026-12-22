import { bug } from '../bugs.js';
import { config } from '../config.js';
import { pool, withTx } from '../db/pool.js';
import { AppError, E } from '../utils/errors.js';
import { formatVnd, vnDateCode } from '../utils/helpers.js';
import { calcDiscount } from './pricing.js';
import { validateCoupon } from './coupons.js';
import { getOrCreateCart } from '../routes/cart.js';
import { mails } from './mailer.js';
import { notifyOrderPlaced } from './notify.js';
import { sendToStaff } from './ws.js';
import { assertFlashAllowance, reserveFlash, windowFlashByProduct } from './flash.js';
import { allocate, computeVat, shippingFor, validateDeliveryMethod, vatRateForSlugs, zoneOf, ZONE_LABELS } from './shipping.js';
import { loadOrderDetail, rootSlugs } from './orders.js';

/**
 * Dựng kế hoạch giao hàng từ giỏ: mỗi "shipment" (một địa chỉ + cách giao + danh sách sản phẩm) thành một đơn.
 * REQ-SHP-07..11. opts.lock: khóa dòng giỏ, sản phẩm, mã giảm giá (khi đặt thật); opts.checkAllowance: kiểm tra hạn mức flash sale.
 */
export async function buildPlan(db, user, shipments, { lock = false, checkAllowance = false, single = false } = {}) {
  const cart = await getOrCreateCart(db, user.id);
  if (lock) await db.query('SELECT id FROM carts WHERE id=$1 FOR UPDATE', [cart.id]);
  const cartItems = (await db.query('SELECT product_id, quantity FROM cart_items WHERE cart_id=$1 ORDER BY product_id', [cart.id])).rows;
  if (!cartItems.length) throw E.rule('CART_EMPTY', 'Giỏ hàng đang trống');

  const ids = cartItems.map((c) => c.product_id);
  const prows = (await db.query(`SELECT * FROM products WHERE id = ANY($1::int[]) ORDER BY id ${lock ? 'FOR UPDATE' : ''}`, [ids])).rows;
  const byId = new Map(prows.map((p) => [p.id, p]));
  const flashMap = await windowFlashByProduct(db, ids);
  const cartLine = new Map();
  for (const ci of cartItems) {
    const p = byId.get(ci.product_id);
    if (p.status !== 'active' || p.deleted_at) throw E.rule('PRODUCT_UNAVAILABLE', `Sản phẩm "${p.name}" không còn kinh doanh`);
    if (ci.quantity > p.stock) throw E.rule('INSUFFICIENT_STOCK', `Sản phẩm "${p.name}" chỉ còn ${p.stock} sản phẩm`);
    const flash = flashMap.get(p.id) ?? null;
    if (checkAllowance && flash) await assertFlashAllowance(db, user.id, flash, ci.quantity, { ignoreHistory: false });
    cartLine.set(p.id, { p, flash, cartQty: ci.quantity, unitPrice: flash ? flash.flash_price : p.sale_price ?? p.price });
  }

  // --- đối chiếu số lượng phân bổ với giỏ (REQ-SHP-08) ---
  const allocated = new Map();
  for (const sh of shipments) {
    const seen = new Set();
    for (const it of sh.items) {
      if (!cartLine.has(it.productId)) throw E.rule('SPLIT_QUANTITY_MISMATCH', `Sản phẩm ${it.productId} không có trong giỏ hàng`);
      if (seen.has(it.productId)) throw E.badRequest('Một sản phẩm chỉ xuất hiện một lần trong mỗi đơn giao', [{ field: 'shipments', message: 'Sản phẩm bị lặp trong cùng một đơn giao' }]);
      seen.add(it.productId);
      allocated.set(it.productId, (allocated.get(it.productId) ?? 0) + it.quantity);
    }
  }
  for (const [pid, l] of cartLine) {
    const got = allocated.get(pid) ?? 0;
    const bad = bug('B56') ? got > l.cartQty : got !== l.cartQty; // B56: chấp nhận phân bổ thiếu, phần thiếu bị mất khi dọn giỏ
    if (bad) throw E.rule('SPLIT_QUANTITY_MISMATCH', `Số lượng phân bổ của "${l.p.name}" (${got}) không khớp giỏ hàng (${l.cartQty})`);
  }

  // --- địa chỉ, vùng, cách giao (REQ-SHP-01, 03) ---
  const addrCache = new Map();
  const plans = [];
  for (const sh of shipments) {
    if (!addrCache.has(sh.addressId)) {
      const a = (await db.query('SELECT * FROM addresses WHERE id=$1 AND user_id=$2', [sh.addressId, user.id])).rows[0];
      if (!a) throw E.notFound('Không tìm thấy địa chỉ');
      addrCache.set(sh.addressId, a);
    }
    const address = addrCache.get(sh.addressId);
    const zone = zoneOf(address.city);
    const deliveryMethod = sh.deliveryMethod ?? 'STANDARD';
    if (!validateDeliveryMethod(zone, deliveryMethod)) throw E.rule('EXPRESS_NOT_AVAILABLE', 'Giao nhanh không hỗ trợ khu vực vùng xa');
    const lines = sh.items.map((it) => ({ ...cartLine.get(it.productId), quantity: it.quantity }));
    plans.push({ address, zone, deliveryMethod, lines, subtotal: lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0) });
  }

  // --- mã giảm giá tính trên cả lần thanh toán, chia theo tỷ lệ thành tiền từng đơn (REQ-SHP-09) ---
  const subtotal = plans.reduce((s, p) => s + p.subtotal, 0);
  let coupon = null;
  if (cart.coupon_code) coupon = await validateCoupon(db, cart.coupon_code, user.id, subtotal, { lock });
  const discount = calcDiscount(coupon, subtotal);
  const shares = allocate(discount, plans.map((p) => p.subtotal));

  const roots = await rootSlugs(db, [...cartLine.values()].map((l) => l.p.category_id));
  plans.forEach((pl, i) => {
    pl.discount = shares[i];
    // REQ-SHP-10: ngưỡng miễn phí tính riêng cho từng đơn (B51: tính theo cả lần thanh toán)
    const ship = single || !bug('B51')
      ? shippingFor({ zone: pl.zone, deliveryMethod: pl.deliveryMethod, subtotal: pl.subtotal, discount: pl.discount, coupon })
      : shippingFor({ zone: pl.zone, deliveryMethod: pl.deliveryMethod, subtotal, discount, coupon });
    pl.ship = ship;
    pl.vat = computeVat(pl.lines.map((l) => ({ lineTotal: l.unitPrice * l.quantity, rate: vatRateForSlugs(roots.get(l.p.category_id)) })), pl.discount, ship.shippingFee);
    pl.total = pl.subtotal - pl.discount + ship.shippingFee;
  });
  return { cart, coupon, subtotal, discount, plans };
}

const planDto = (pl) => ({
  address: { id: pl.address.id, receiverName: pl.address.receiver_name, city: pl.address.city, fullAddress: `${pl.address.street}, ${pl.address.ward}, ${pl.address.district}, ${pl.address.city}` },
  zone: pl.zone,
  zoneLabel: ZONE_LABELS[pl.zone],
  deliveryMethod: pl.deliveryMethod,
  items: pl.lines.map((l, i) => ({
    productId: l.p.id, sku: l.p.sku, name: l.p.name, unitPrice: l.unitPrice, quantity: l.quantity, lineTotal: l.unitPrice * l.quantity,
    discountShare: pl.vat.lines[i].discountShare, vatRate: pl.vat.lines[i].vatRate, vatAmount: pl.vat.lines[i].vatAmount,
  })),
  subtotal: pl.subtotal,
  discount: pl.discount,
  baseShippingFee: pl.ship.baseFee,
  expressFee: pl.ship.expressFee,
  shippingFee: pl.ship.shippingFee,
  shippingVat: pl.vat.shippingVat,
  vatAmount: pl.vat.vatAmount,
  total: pl.total,
});

const totalsOf = (plan) => ({
  subtotal: plan.subtotal,
  discount: plan.plans.reduce((s, p) => s + p.discount, 0),
  shippingFee: plan.plans.reduce((s, p) => s + p.ship.shippingFee, 0),
  vatAmount: plan.plans.reduce((s, p) => s + p.vat.vatAmount, 0),
  total: plan.plans.reduce((s, p) => s + p.total, 0),
  couponCode: plan.coupon?.code ?? null,
});

/** Xem trước, không ghi gì (REQ-SHP-07). shipments có 1 phần tử = đơn thường. */
export async function previewCheckout(user, shipments, single) {
  const plan = await buildPlan(pool, user, shipments, { single });
  return { orders: plan.plans.map(planDto), totals: totalsOf(plan) };
}

/** Đặt hàng giao nhiều địa chỉ: tách thành nhiều đơn (REQ-SHP-08..12). */
export async function placeSplit(user, { shipments, paymentMethod, note }) {
  if (!user.email_verified_at) throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Vui lòng xác thực email trước khi đặt hàng');
  const out = await withTx(async (db) => {
    const plan = await buildPlan(db, user, shipments, { lock: true, checkAllowance: true });
    for (const pl of plan.plans) {
      if (paymentMethod === 'COD' && pl.total > config.business.codLimit) {
        throw E.rule('COD_LIMIT', `Đơn hàng trên ${formatVnd(config.business.codLimit)} không hỗ trợ thanh toán khi nhận hàng`);
      }
    }
    const groupSeq = (await db.query("SELECT nextval('order_code_seq') AS n")).rows[0].n;
    const groupCode = `GR${vnDateCode()}${String(groupSeq).padStart(5, '0')}`;
    const status = paymentMethod === 'COD' ? 'CONFIRMED' : 'PENDING_PAYMENT';
    const created = [];
    for (const [idx, pl] of plan.plans.entries()) {
      const seq = (await db.query("SELECT nextval('order_code_seq') AS n")).rows[0].n;
      const code = `SQ${vnDateCode()}${String(seq).padStart(5, '0')}`;
      const a = pl.address;
      const snapshot = { receiverName: a.receiver_name, phone: a.phone, street: a.street, ward: a.ward, district: a.district, city: a.city };
      const order = (
        await db.query(
          `INSERT INTO orders(code,user_id,status,payment_method,subtotal,discount,shipping_fee,total,coupon_code,shipping_address,note,
                              delivery_method,shipping_zone,base_shipping_fee,express_fee,vat_amount,group_code,group_index)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *`,
          [code, user.id, status, paymentMethod, pl.subtotal, pl.discount, pl.ship.shippingFee, pl.total, plan.coupon?.code ?? null, JSON.stringify(snapshot), note || null,
           pl.deliveryMethod, pl.zone, pl.ship.baseFee, pl.ship.expressFee, pl.vat.vatAmount, groupCode, idx]
        )
      ).rows[0];
      const items = [];
      for (const [i, l] of pl.lines.entries()) {
        items.push(
          (
            await db.query(
              `INSERT INTO order_items(order_id,product_id,product_name,sku,unit_price,quantity,line_total,flash_sale_id,vat_rate,vat_amount,discount_share)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
              [order.id, l.p.id, l.p.name, l.p.sku, l.unitPrice, l.quantity, l.unitPrice * l.quantity, l.flash?.id ?? null, pl.vat.lines[i].vatRate, pl.vat.lines[i].vatAmount, pl.vat.lines[i].discountShare]
            )
          ).rows[0]
        );
        if (l.flash) await reserveFlash(db, l.flash, l.quantity);
        await db.query('UPDATE products SET stock = stock - $2 WHERE id=$1', [l.p.id, l.quantity]);
        await db.query("INSERT INTO inventory_movements(product_id,change,reason,ref_order_id,created_by) VALUES ($1,$2,'ORDER',$3,$4)", [l.p.id, -l.quantity, order.id, user.id]);
      }
      await db.query('INSERT INTO order_status_history(order_id,from_status,to_status,changed_by) VALUES ($1,NULL,$2,$3)', [order.id, status, user.id]);
      created.push({ order, items });
      // lượt dùng mã tính một lần cho cả nhóm, gắn với đơn đầu tiên
      if (idx === 0 && plan.coupon) {
        const upd = await db.query('UPDATE coupons SET used_count = used_count + 1 WHERE id=$1 AND (usage_limit IS NULL OR used_count < usage_limit)', [plan.coupon.id]);
        if (!upd.rowCount) throw E.rule('COUPON_USAGE_LIMIT', 'Mã giảm giá đã hết lượt sử dụng');
        await db.query('INSERT INTO coupon_usages(coupon_id,user_id,order_id) VALUES ($1,$2,$3)', [plan.coupon.id, user.id, order.id]);
      }
    }
    await db.query('DELETE FROM cart_items WHERE cart_id=$1', [plan.cart.id]);
    await db.query('UPDATE carts SET coupon_code=NULL, updated_at=now() WHERE id=$1', [plan.cart.id]);
    return { groupCode, created, totals: totalsOf(plan) };
  });

  for (const c of out.created) {
    mails.orderConfirmation(user, c.order, c.items);
    notifyOrderPlaced(c.order).catch(() => {});
    sendToStaff({ type: 'admin.order.created', data: { orderCode: c.order.code, total: c.order.total, status: c.order.status } });
  }
  const orders = [];
  for (const c of out.created) orders.push(await loadOrderDetail(pool, c.order.code));
  return { groupCode: out.groupCode, orders, totals: out.totals };
}

export async function loadGroup(userId, groupCode) {
  const { rows } = await pool.query('SELECT code, user_id FROM orders WHERE group_code=$1 ORDER BY group_index', [groupCode]);
  if (!rows.length || rows[0].user_id !== userId) throw E.notFound('Không tìm thấy nhóm đơn hàng');
  const orders = [];
  for (const r of rows) orders.push(await loadOrderDetail(pool, r.code));
  const active = orders.filter((o) => o.status !== 'CANCELLED');
  return {
    groupCode,
    orders,
    totals: {
      subtotal: orders.reduce((s, o) => s + o.subtotal, 0),
      discount: orders.reduce((s, o) => s + o.discount, 0),
      shippingFee: orders.reduce((s, o) => s + o.shippingFee, 0),
      vatAmount: orders.reduce((s, o) => s + (o.vatAmount ?? 0), 0),
      total: orders.reduce((s, o) => s + o.total, 0),
      activeTotal: active.reduce((s, o) => s + o.total, 0),
    },
  };
}
