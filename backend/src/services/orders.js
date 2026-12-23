import { bug } from '../bugs.js';
import { config } from '../config.js';
import { pool, query, withTx } from '../db/pool.js';
import { AppError, E } from '../utils/errors.js';
import { STATUS_LABELS, formatVnd, sleep, vnDateCode } from '../utils/helpers.js';
import { summarize } from './pricing.js';
import { computeVat, shippingFor, validateDeliveryMethod, zoneOf, ZONE_LABELS, METHOD_LABELS, vatRateForSlugs } from './shipping.js';
import { validateCoupon } from './coupons.js';
import { getOrCreateCart } from '../routes/cart.js';
import { mails } from './mailer.js';
import { notifyOrderPlaced, notifyOrderStatus, notifyRefund } from './notify.js';
import { sendToStaff, sendToUser } from './ws.js';
import { returnInfoForOrder } from './returns.js';
import { assertFlashAllowance, windowFlashByProduct, releaseFlashForOrder, reserveFlash } from './flash.js';

/** Map categoryId -> slug của danh mục gốc (để chọn thuế suất, REQ-SHP-04). */
export async function rootSlugs(db, categoryIds) {
  const { rows } = await db.query(
    'SELECT c.id, COALESCE(p.slug, c.slug) AS root_slug FROM categories c LEFT JOIN categories p ON p.id=c.parent_id WHERE c.id = ANY($1::int[])',
    [[...new Set(categoryIds)]]
  );
  return new Map(rows.map((r) => [r.id, r.root_slug]));
}

// REQ-ORD-10
export const TRANSITIONS = {
  PENDING_PAYMENT: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['SHIPPING', 'CANCELLED'],
  SHIPPING: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

const transitionError = (from, to) =>
  E.conflict('INVALID_STATUS_TRANSITION', `Không thể chuyển đơn từ "${STATUS_LABELS[from]}" sang "${STATUS_LABELS[to] ?? to}"`);

export const toOrderSummaryDto = (o) => ({
  code: o.code,
  status: o.status,
  statusLabel: STATUS_LABELS[o.status],
  paymentMethod: o.payment_method,
  subtotal: o.subtotal,
  discount: o.discount,
  shippingFee: o.shipping_fee,
  total: o.total,
  vatAmount: o.vat_amount ?? null,
  deliveryMethod: o.delivery_method,
  groupCode: o.group_code ?? null,
  couponCode: o.coupon_code,
  itemCount: o.item_count,
  firstItemName: o.first_item_name,
  customer: o.customer_email ? { id: o.user_id, email: o.customer_email, fullName: o.customer_name } : undefined,
  createdAt: o.created_at,
  updatedAt: o.updated_at,
});

export async function loadOrderDetail(db, code) {
  const o = (
    await db.query('SELECT o.*, u.email AS customer_email, u.full_name AS customer_name FROM orders o JOIN users u ON u.id=o.user_id WHERE o.code=$1', [code])
  ).rows[0];
  if (!o) return null;
  const [items, history, payments] = await Promise.all([
    db.query('SELECT * FROM order_items WHERE order_id=$1 ORDER BY id', [o.id]),
    db.query(
      `SELECT h.*, u.full_name AS actor_name, u.role AS actor_role FROM order_status_history h LEFT JOIN users u ON u.id=h.changed_by
       WHERE h.order_id=$1 ORDER BY h.created_at, h.id`,
      [o.id]
    ),
    db.query('SELECT * FROM payments WHERE order_id=$1 ORDER BY created_at', [o.id]),
  ]);
  const ret = await returnInfoForOrder(db, o, items.rows);
  const groupCodes = o.group_code ? (await db.query('SELECT code FROM orders WHERE group_code=$1 ORDER BY group_index', [o.group_code])).rows.map((r) => r.code) : [];
  return {
    ...toOrderSummaryDto({ ...o, item_count: items.rows.length, first_item_name: items.rows[0]?.product_name }),
    userId: o.user_id,
    note: o.note,
    cancelReason: o.cancel_reason,
    shippingAddress: o.shipping_address,
    shipment: {
      zone: o.shipping_zone,
      zoneLabel: ZONE_LABELS[o.shipping_zone],
      deliveryMethod: o.delivery_method,
      deliveryMethodLabel: METHOD_LABELS[o.delivery_method],
      baseFee: o.base_shipping_fee ?? o.shipping_fee,
      expressFee: o.express_fee,
    },
    group: o.group_code ? { code: o.group_code, index: o.group_index, orderCodes: groupCodes } : null,
    paidAt: o.paid_at,
    deliveredAt: o.delivered_at,
    cancelledAt: o.cancelled_at,
    refundedAmount: o.refunded_amount,
    canReturn: ret.canReturn,
    returnDeadline: ret.returnDeadline,
    returns: ret.returns,
    canCancel: ['PENDING_PAYMENT', 'CONFIRMED'].includes(o.status),
    canPay: o.status === 'PENDING_PAYMENT',
    paymentDeadline: o.status === 'PENDING_PAYMENT' ? new Date(new Date(o.created_at).getTime() + config.paymentTimeoutMinutes * 60000) : null,
    items: items.rows.map((i) => ({ id: i.id, returnableQty: ret.returnable.get(i.id) ?? 0, productId: i.product_id, sku: i.sku, name: i.product_name, unitPrice: i.unit_price, quantity: i.quantity, lineTotal: i.line_total, vatRate: i.vat_rate ?? null, vatAmount: i.vat_amount ?? null, discountShare: i.discount_share ?? null })),
    history: history.rows.map((h) => ({
      fromStatus: h.from_status,
      toStatus: h.to_status,
      toStatusLabel: STATUS_LABELS[h.to_status],
      changedBy: h.changed_by ? { id: h.changed_by, name: h.actor_name, role: h.actor_role } : { id: null, name: 'Hệ thống', role: 'system' },
      note: h.note,
      createdAt: h.created_at,
    })),
    payments: payments.rows.map((p) => ({ id: p.id, amount: p.amount, status: p.status, failureReason: p.failure_reason, cardLast4: p.card_last4, refundedAmount: p.refunded_amount, createdAt: p.created_at, updatedAt: p.updated_at })),
  };
}

// ------------------------------------------------------------------
// Đặt hàng (REQ-ORD-01..07)
// ------------------------------------------------------------------
export async function placeOrder(user, { addressId, paymentMethod, note, deliveryMethod = 'STANDARD' }) {
  if (!user.email_verified_at) throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Vui lòng xác thực email trước khi đặt hàng');

  const result = await withTx(async (db) => {
    const cart = await getOrCreateCart(db, user.id);
    await db.query('SELECT id FROM carts WHERE id=$1 FOR UPDATE', [cart.id]);
    const cartItems = (await db.query('SELECT product_id, quantity FROM cart_items WHERE cart_id=$1 ORDER BY product_id', [cart.id])).rows;
    if (!cartItems.length) throw E.rule('CART_EMPTY', 'Giỏ hàng đang trống');

    const address = (await db.query('SELECT * FROM addresses WHERE id=$1 AND user_id=$2', [addressId, user.id])).rows[0];
    if (!address) throw E.notFound('Không tìm thấy địa chỉ');

    // Khóa các dòng sản phẩm theo thứ tự id để tránh deadlock (REQ-ORD-03)
    // B39: đơn có sản phẩm flash sale không khóa dòng sản phẩm
    const preFlash = bug('B39') ? await windowFlashByProduct(db, cartItems.map((c) => c.product_id)) : new Map();
    const lock = bug('B12') || preFlash.size ? '' : 'FOR UPDATE';
    const prows = (await db.query(`SELECT * FROM products WHERE id = ANY($1::int[]) ORDER BY id ${lock}`, [cartItems.map((c) => c.product_id)])).rows;
    const byId = new Map(prows.map((p) => [p.id, p]));
    const flashMap = await windowFlashByProduct(db, cartItems.map((c) => c.product_id)); // REQ-FLS-04
    const lines = [];
    for (const ci of cartItems) {
      const p = byId.get(ci.product_id);
      if (p.status !== 'active' || p.deleted_at) throw E.rule('PRODUCT_UNAVAILABLE', `Sản phẩm "${p.name}" không còn kinh doanh`);
      if (!bug('B11') && ci.quantity > p.stock) throw E.rule('INSUFFICIENT_STOCK', `Sản phẩm "${p.name}" chỉ còn ${p.stock} sản phẩm`);
      const flash = flashMap.get(p.id) ?? null;
      if (flash) await assertFlashAllowance(db, user.id, flash, ci.quantity, { ignoreHistory: bug('B40') }); // REQ-FLS-05
      lines.push({ p, flash, quantity: ci.quantity, unitPrice: flash ? flash.flash_price : p.sale_price ?? p.price });
    }

    const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
    let coupon = null;
    if (cart.coupon_code) coupon = await validateCoupon(db, cart.coupon_code, user.id, subtotal, { lock: true });
    const zone = zoneOf(address.city);
    if (!validateDeliveryMethod(zone, deliveryMethod)) throw E.rule('EXPRESS_NOT_AVAILABLE', 'Giao nhanh không hỗ trợ khu vực vùng xa');
    const sum = summarize(lines, coupon, { noCap: bug('B09'), beforeDiscount: bug('B10'), round: bug('B25') });
    const ship = shippingFor({ zone, deliveryMethod, subtotal: sum.subtotal, discount: sum.discount, coupon, beforeDiscount: bug('B10') });
    sum.shippingFee = ship.shippingFee;
    sum.total = sum.subtotal - sum.discount + ship.shippingFee;
    const roots = await rootSlugs(db, lines.map((l) => l.p.category_id));
    const vat = computeVat(lines.map((l) => ({ lineTotal: l.unitPrice * l.quantity, rate: vatRateForSlugs(roots.get(l.p.category_id)) })), sum.discount, sum.shippingFee);

    if (paymentMethod === 'COD' && sum.total > config.business.codLimit) {
      throw E.rule('COD_LIMIT', `Đơn hàng trên ${formatVnd(config.business.codLimit)} không hỗ trợ thanh toán khi nhận hàng`);
    }

    const seq = (await db.query("SELECT nextval('order_code_seq') AS n")).rows[0].n;
    const code = `SQ${vnDateCode()}${String(seq).padStart(5, '0')}`;
    const status = paymentMethod === 'COD' ? 'CONFIRMED' : 'PENDING_PAYMENT';
    const snapshot = {
      receiverName: address.receiver_name,
      phone: address.phone,
      street: address.street,
      ward: address.ward,
      district: address.district,
      city: address.city,
    };
    const order = (
      await db.query(
        `INSERT INTO orders(code,user_id,status,payment_method,subtotal,discount,shipping_fee,total,coupon_code,shipping_address,note,
                            delivery_method,shipping_zone,base_shipping_fee,express_fee,vat_amount)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *`,
        [code, user.id, status, paymentMethod, sum.subtotal, sum.discount, sum.shippingFee, sum.total, coupon?.code ?? null, JSON.stringify(snapshot), note || null,
         deliveryMethod, zone, ship.baseFee, ship.expressFee, vat.vatAmount]
      )
    ).rows[0];

    const items = [];
    for (const [idx, l] of lines.entries()) {
      const it = (
        await db.query(
          `INSERT INTO order_items(order_id,product_id,product_name,sku,unit_price,quantity,line_total,flash_sale_id,vat_rate,vat_amount,discount_share)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
          [order.id, l.p.id, l.p.name, l.p.sku, l.unitPrice, l.quantity, l.unitPrice * l.quantity, l.flash?.id ?? null, vat.lines[idx].vatRate, vat.lines[idx].vatAmount, vat.lines[idx].discountShare]
        )
      ).rows[0];
      items.push(it);
      if (l.flash) await reserveFlash(db, l.flash, l.quantity); // REQ-FLS-06: giữ suất cùng giao dịch với tồn kho
      if (bug('B12')) {
        await sleep(400); // "xử lý" chậm làm lộ race condition
        await db.query('UPDATE products SET stock=$2 WHERE id=$1', [l.p.id, l.p.stock - l.quantity]);
      } else {
        await db.query('UPDATE products SET stock = stock - $2 WHERE id=$1', [l.p.id, l.quantity]);
      }
      await db.query("INSERT INTO inventory_movements(product_id,change,reason,ref_order_id,created_by) VALUES ($1,$2,'ORDER',$3,$4)", [l.p.id, -l.quantity, order.id, user.id]);
    }

    if (coupon) {
      const upd = await db.query('UPDATE coupons SET used_count = used_count + 1 WHERE id=$1 AND (usage_limit IS NULL OR used_count < usage_limit)', [coupon.id]);
      if (!upd.rowCount) throw E.rule('COUPON_USAGE_LIMIT', 'Mã giảm giá đã hết lượt sử dụng');
      await db.query('INSERT INTO coupon_usages(coupon_id,user_id,order_id) VALUES ($1,$2,$3)', [coupon.id, user.id, order.id]);
    }
    await db.query('INSERT INTO order_status_history(order_id,from_status,to_status,changed_by) VALUES ($1,NULL,$2,$3)', [order.id, status, user.id]);
    await db.query('DELETE FROM cart_items WHERE cart_id=$1', [cart.id]);
    await db.query('UPDATE carts SET coupon_code=NULL, updated_at=now() WHERE id=$1', [cart.id]);
    return { order, items };
  });

  mails.orderConfirmation(user, result.order, result.items);
  notifyOrderPlaced(result.order).catch(() => {});
  sendToStaff({ type: 'admin.order.created', data: { orderCode: result.order.code, total: result.order.total, status: result.order.status } });
  return loadOrderDetail(pool, result.order.code);
}

// ------------------------------------------------------------------
// Hủy đơn (REQ-ORD-11, 12) – dùng chung cho khách, admin và job
// actor: { id, role } | null (hệ thống)
// ------------------------------------------------------------------
export async function cancelOrder(code, actor, reason) {
  const out = await withTx(async (db) => {
    const o = (await db.query('SELECT * FROM orders WHERE code=$1 FOR UPDATE', [code])).rows[0];
    if (!o) throw E.notFound('Không tìm thấy đơn hàng');
    if (!TRANSITIONS[o.status].includes('CANCELLED')) throw transitionError(o.status, 'CANCELLED');

    await db.query("UPDATE orders SET status='CANCELLED', cancel_reason=$2, cancelled_at=now(), updated_at=now() WHERE id=$1", [o.id, reason]);
    // Theo thứ tự id sản phẩm, giống lúc đặt hàng, để không khóa chéo với giao dịch khác (deadlock)
    const items = (await db.query('SELECT * FROM order_items WHERE order_id=$1 ORDER BY product_id, id', [o.id])).rows;
    const skipRestock = bug('B13') && actor?.role === 'customer';
    if (!skipRestock) {
      for (const it of items) {
        await db.query('UPDATE products SET stock = stock + $2 WHERE id=$1', [it.product_id, it.quantity]);
        await db.query("INSERT INTO inventory_movements(product_id,change,reason,ref_order_id,created_by) VALUES ($1,$2,'CANCEL',$3,$4)", [it.product_id, it.quantity, o.id, actor?.id ?? null]);
      }
    }
    await releaseFlashForOrder(db, o.id); // REQ-FLS-07
    // trả lượt dùng mã
    // Đơn tách (REQ-SHP-12): lượt dùng mã gắn với cả nhóm, chỉ trả khi mọi đơn trong nhóm đã hủy (B55: trả ngay khi hủy một đơn)
    let giveBack = true;
    if (o.group_code && !bug('B55')) {
      const active = (await db.query("SELECT count(*) AS n FROM orders WHERE group_code=$1 AND id<>$2 AND status<>'CANCELLED'", [o.group_code, o.id])).rows[0].n;
      giveBack = Number(active) === 0;
    }
    const usages = !giveBack
      ? []
      : o.group_code
        ? (await db.query('DELETE FROM coupon_usages WHERE order_id IN (SELECT id FROM orders WHERE group_code=$1) RETURNING coupon_id', [o.group_code])).rows
        : (await db.query('DELETE FROM coupon_usages WHERE order_id=$1 RETURNING coupon_id', [o.id])).rows;
    for (const u of usages) await db.query('UPDATE coupons SET used_count = GREATEST(used_count - 1, 0) WHERE id=$1', [u.coupon_id]);
    // hoàn tiền nếu đã thanh toán thẻ
    const refunded = (await db.query("UPDATE payments SET status='REFUNDED', updated_at=now() WHERE order_id=$1 AND status='SUCCEEDED' RETURNING amount", [o.id])).rows;
    await db.query('INSERT INTO order_status_history(order_id,from_status,to_status,changed_by,note) VALUES ($1,$2,$3,$4,$5)', [o.id, o.status, 'CANCELLED', actor?.id ?? null, reason]);
    return { order: { ...o, status: 'CANCELLED' }, refundAmount: refunded.reduce((s, p) => s + p.amount, 0) };
  });

  await notifyOrderStatus(out.order, 'CANCELLED').catch(() => {});
  if (out.refundAmount > 0) {
    const user = (await query('SELECT * FROM users WHERE id=$1', [out.order.user_id])).rows[0];
    mails.refund(user, out.order, out.refundAmount);
    notifyRefund(out.order, out.refundAmount).catch(() => {});
  }
  return loadOrderDetail(pool, code);
}

// ------------------------------------------------------------------
// staff/admin đổi trạng thái (REQ-ADM-06)
// ------------------------------------------------------------------
export async function changeOrderStatus(code, to, actor, note) {
  if (to === 'CANCELLED') return cancelOrder(code, actor, note || 'Shop hủy đơn');
  const o = await withTx(async (db) => {
    const order = (await db.query('SELECT * FROM orders WHERE code=$1 FOR UPDATE', [code])).rows[0];
    if (!order) throw E.notFound('Không tìm thấy đơn hàng');
    // PENDING_PAYMENT -> CONFIRMED chỉ do webhook thanh toán
    const allowed = TRANSITIONS[order.status].filter((s) => !(order.status === 'PENDING_PAYMENT' && s === 'CONFIRMED'));
    if (!allowed.includes(to)) throw transitionError(order.status, to);
    await db.query(`UPDATE orders SET status=$2, updated_at=now() ${to === 'DELIVERED' ? ', delivered_at=now()' : ''} WHERE id=$1`, [order.id, to]);
    await db.query('INSERT INTO order_status_history(order_id,from_status,to_status,changed_by,note) VALUES ($1,$2,$3,$4,$5)', [order.id, order.status, to, actor.id, note || null]);
    return { ...order, status: to };
  });
  await notifyOrderStatus(o, to).catch(() => {});
  return loadOrderDetail(pool, code);
}

// ------------------------------------------------------------------
// Job hủy đơn quá hạn thanh toán (REQ-ORD-12)
// ------------------------------------------------------------------
export async function expirePendingOrders(olderThanMinutes = config.paymentTimeoutMinutes) {
  const { rows } = await query(
    `SELECT code FROM orders WHERE status='PENDING_PAYMENT' AND created_at < now() - ($1 || ' minutes')::interval ORDER BY created_at`,
    [String(olderThanMinutes)]
  );
  const cancelled = [];
  for (const r of rows) {
    try {
      await cancelOrder(r.code, null, 'Quá hạn thanh toán');
      cancelled.push(r.code);
    } catch (err) {
      if (!(err instanceof AppError)) console.error('[job] hủy đơn quá hạn lỗi:', err.message);
    }
  }
  return cancelled;
}

export function startJobs() {
  const timer = setInterval(() => {
    expirePendingOrders().then((c) => c.length && console.log('[job] đã hủy đơn quá hạn:', c.join(', '))).catch((e) => console.error('[job]', e.message));
    // dọn idempotency key quá 24 giờ
    query("DELETE FROM idempotency_keys WHERE created_at < now() - interval '24 hours'").catch(() => {});
  }, 30000);
  timer.unref();
}

export { sendToUser };
