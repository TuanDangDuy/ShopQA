import crypto from 'node:crypto';
import { bug } from '../bugs.js';
import { config } from '../config.js';
import { pool, query, withTx } from '../db/pool.js';
import { AppError, E } from '../utils/errors.js';
import { RETURN_REASON_LABELS, RETURN_STATUS_LABELS, formatVnd, sleep, vnDateCode } from '../utils/helpers.js';
import { PRIVATE_DIR, checkImage, saveImage } from '../utils/images.js';
import { buildEvent, sendWebhook } from '../mockpay/sender.js';
import { mails } from './mailer.js';
import { notify } from './notify.js';
import { sendToStaff, sendToUser } from './ws.js';

// REQ-RET-01..: yêu cầu trả hàng và hoàn tiền (một phần hoặc toàn bộ)
// REQUESTED -> APPROVED | REJECTED | CANCELLED ; APPROVED -> REFUNDING | REFUNDED (khi nhận hàng)
// REFUNDING -> REFUNDED | REFUND_FAILED (webhook) ; REFUND_FAILED -> REFUNDING (thử lại)
const ACTIVE = ['REQUESTED', 'APPROVED', 'REFUNDING', 'REFUNDED', 'REFUND_FAILED'];
const DAY = 86400000;

const invalidTransition = (from, action) =>
  E.conflict('INVALID_RETURN_TRANSITION', `Không thể ${action} yêu cầu đang ở trạng thái "${RETURN_STATUS_LABELS[from]}"`);

// Lý do do phía shop (hàng lỗi, giao nhầm, sai mô tả): trả nốt cả đơn thì được hoàn cả phí vận chuyển (REQ-RET-05)
const SHOP_FAULT = new Set(['DEFECTIVE', 'WRONG_ITEM', 'NOT_AS_DESCRIBED']);

const history = (db, returnId, from, to, by, note) =>
  db.query('INSERT INTO return_status_history(return_id,from_status,to_status,changed_by,note) VALUES ($1,$2,$3,$4,$5)', [returnId, from, to, by ?? null, note ?? null]);

export const returnDeadline = (order) => {
  const base = bug('B32') ? order.created_at : order.delivered_at;
  return base ? new Date(new Date(base).getTime() + config.business.returnWindowDays * DAY) : null;
};

/** Số lượng đã nằm trong các yêu cầu trả còn hiệu lực, theo order_item_id */
export async function returnedQtyMap(db, orderId) {
  const { rows } = await db.query(
    `SELECT ri.order_item_id, sum(ri.quantity)::int AS qty FROM return_items ri JOIN returns r ON r.id=ri.return_id
     WHERE r.order_id=$1 AND r.status = ANY($2) GROUP BY ri.order_item_id`,
    [orderId, ACTIVE]
  );
  return new Map(rows.map((r) => [r.order_item_id, r.qty]));
}

/**
 * Tính tiền hoàn cho một yêu cầu (REQ-RET-05).
 * - Tiền hàng = đơn giá × số lượng trả.
 * - Giảm giá của đơn được phân bổ theo tỷ lệ tiền hàng (làm tròn xuống); yêu cầu trả nốt phần còn lại của đơn
 *   nhận phần giảm giá còn dư để tổng các lần hoàn không lệch 1 ₫.
 * - Phí vận chuyển chỉ hoàn khi trả nốt cả đơn và lý do do phía shop (hàng lỗi, giao nhầm, sai mô tả).
 */
export async function computeRefund(db, order, orderItems, requested, reason = null) {
  const returned = await returnedQtyMap(db, order.id);
  const prior = (await db.query('SELECT coalesce(sum(discount_share),0)::int AS s FROM returns WHERE order_id=$1 AND status = ANY($2)', [order.id, ACTIVE])).rows[0].s;
  const byId = new Map(orderItems.map((i) => [i.id, i]));
  const seen = new Set();
  const lines = [];
  let itemsValue = 0;
  let qtyThis = 0;
  for (const { orderItemId, quantity } of requested) {
    const it = byId.get(orderItemId);
    if (!it) throw E.rule('RETURN_ITEM_NOT_IN_ORDER', `Sản phẩm (orderItemId ${orderItemId}) không thuộc đơn hàng này`);
    if (seen.has(orderItemId)) throw E.badRequest('Mỗi sản phẩm chỉ xuất hiện một lần trong yêu cầu');
    seen.add(orderItemId);
    const remaining = it.quantity - (returned.get(orderItemId) ?? 0);
    if (quantity > remaining) throw E.rule('RETURN_QTY_EXCEEDED', `Sản phẩm "${it.product_name}" chỉ còn ${remaining} có thể trả`);
    lines.push({ item: it, quantity });
    itemsValue += it.unit_price * quantity;
    qtyThis += quantity;
  }
  const totalQty = orderItems.reduce((s, i) => s + i.quantity, 0);
  const returnedQty = [...returned.values()].reduce((s, n) => s + n, 0);
  let discountShare;
  if (bug('B31')) discountShare = 0;
  else if (returnedQty + qtyThis === totalQty) discountShare = order.discount - prior;
  else discountShare = Math.floor((order.discount * itemsValue) / order.subtotal);
  discountShare = Math.max(0, Math.min(discountShare, itemsValue));
  const completesOrder = returnedQty + qtyThis === totalQty;
  const shippingRefund = completesOrder && reason && SHOP_FAULT.has(reason) ? order.shipping_fee : 0;
  return { lines, itemsValue, discountShare, shippingRefund, refundAmount: itemsValue - discountShare + shippingRefund };
}

// ------------------------------------------------------------------
// DTO
// ------------------------------------------------------------------
export async function loadReturn(db, code) {
  const r = (
    await db.query(
      `SELECT r.*, o.code AS order_code, o.payment_method, u.email AS customer_email, u.full_name AS customer_name
       FROM returns r JOIN orders o ON o.id=r.order_id JOIN users u ON u.id=r.user_id WHERE r.code=$1`,
      [code]
    )
  ).rows[0];
  if (!r) return null;
  const [items, refunds, hist, photos] = await Promise.all([
    db.query(
      `SELECT ri.*, oi.product_id, oi.product_name, oi.sku, oi.unit_price FROM return_items ri JOIN order_items oi ON oi.id=ri.order_item_id
       WHERE ri.return_id=$1 ORDER BY ri.id`,
      [r.id]
    ),
    db.query('SELECT * FROM refunds WHERE return_id=$1 ORDER BY created_at, id', [r.id]),
    db.query(
      `SELECT h.*, u.full_name AS actor_name, u.role AS actor_role FROM return_status_history h LEFT JOIN users u ON u.id=h.changed_by
       WHERE h.return_id=$1 ORDER BY h.created_at, h.id`,
      [r.id]
    ),
    db.query('SELECT id, created_at FROM return_photos WHERE return_id=$1 ORDER BY id', [r.id]),
  ]);
  const refundDto = (f) => ({ id: f.id, amount: f.amount, method: f.method, status: f.status, failureReason: f.failure_reason, createdAt: f.created_at, updatedAt: f.updated_at });
  return {
    code: r.code,
    orderCode: r.order_code,
    status: r.status,
    statusLabel: RETURN_STATUS_LABELS[r.status],
    reason: r.reason,
    reasonLabel: RETURN_REASON_LABELS[r.reason],
    note: r.note,
    rejectReason: r.reject_reason,
    itemsValue: r.items_value,
    discountShare: r.discount_share,
    shippingRefund: r.shipping_refund,
    refundAmount: r.refund_amount,
    paymentMethod: r.payment_method,
    customer: { id: r.user_id, email: r.customer_email, fullName: r.customer_name },
    items: items.rows.map((i) => ({ id: i.id, orderItemId: i.order_item_id, productId: i.product_id, sku: i.sku, name: i.product_name, unitPrice: i.unit_price, quantity: i.quantity, restock: i.restock })),
    photos: photos.rows.map((p) => ({ id: p.id, url: `/api/v1/returns/${r.code}/photos/${p.id}`, createdAt: p.created_at })),
    refunds: refunds.rows.map(refundDto),
    refund: refunds.rows.length ? refundDto(refunds.rows[refunds.rows.length - 1]) : null,
    history: hist.rows.map((h) => ({
      fromStatus: h.from_status,
      toStatus: h.to_status,
      toStatusLabel: RETURN_STATUS_LABELS[h.to_status],
      changedBy: h.changed_by ? { id: h.changed_by, name: h.actor_name, role: h.actor_role } : { id: null, name: 'Hệ thống', role: 'system' },
      note: h.note,
      createdAt: h.created_at,
    })),
    canCancel: r.status === 'REQUESTED',
    canRetryRefund: r.status === 'REFUND_FAILED',
    receivedAt: r.received_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export const toReturnSummaryDto = (r) => ({
  code: r.code,
  orderCode: r.order_code,
  status: r.status,
  statusLabel: RETURN_STATUS_LABELS[r.status],
  reason: r.reason,
  reasonLabel: RETURN_REASON_LABELS[r.reason],
  refundAmount: r.refund_amount,
  itemCount: r.item_count,
  customer: r.customer_email ? { id: r.user_id, email: r.customer_email, fullName: r.customer_name } : undefined,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** Thông tin trả hàng gắn vào chi tiết đơn */
export async function returnInfoForOrder(db, order, items) {
  const returned = await returnedQtyMap(db, order.id);
  const deadline = order.status === 'DELIVERED' ? returnDeadline(order) : null;
  const inWindow = !!deadline && Date.now() <= deadline.getTime();
  const returnable = new Map(items.map((i) => [i.id, Math.max(0, i.quantity - (returned.get(i.id) ?? 0))]));
  const rets = (await db.query('SELECT code, status, refund_amount, created_at FROM returns WHERE order_id=$1 ORDER BY created_at, id', [order.id])).rows;
  return {
    returnable,
    canReturn: inWindow && [...returnable.values()].some((n) => n > 0),
    returnDeadline: deadline,
    returns: rets.map((x) => ({ code: x.code, status: x.status, statusLabel: RETURN_STATUS_LABELS[x.status], refundAmount: x.refund_amount, createdAt: x.created_at })),
  };
}

// ------------------------------------------------------------------
// Khách tạo / xem trước / hủy yêu cầu
// ------------------------------------------------------------------
export async function createReturn(user, orderCode, { reason, note, items }, { preview = false } = {}) {
  const out = await withTx(async (db) => {
    // Khóa đơn để hai yêu cầu đồng thời không cùng trả vượt số lượng (REQ-RET-04)
    const order = (await db.query(`SELECT * FROM orders WHERE code=$1 ${bug('B34') ? '' : 'FOR UPDATE'}`, [orderCode])).rows[0];
    if (!order || order.user_id !== user.id) throw E.notFound('Không tìm thấy đơn hàng');
    if (order.status !== 'DELIVERED') throw E.conflict('ORDER_NOT_RETURNABLE', 'Chỉ đơn hàng đã giao mới được yêu cầu trả hàng');
    const deadline = returnDeadline(order);
    if (!deadline || Date.now() > deadline.getTime()) {
      throw E.rule('RETURN_WINDOW_EXPIRED', `Đã quá ${config.business.returnWindowDays} ngày kể từ khi giao hàng, không thể yêu cầu trả hàng`);
    }
    const orderItems = (await db.query('SELECT * FROM order_items WHERE order_id=$1 ORDER BY id', [order.id])).rows;
    const calc = await computeRefund(db, order, orderItems, items, reason);
    if (preview) return { preview: calc };
    if (bug('B34')) await sleep(400); // "xử lý" chậm làm lộ race condition

    const seq = (await db.query("SELECT nextval('return_code_seq') AS n")).rows[0].n;
    const code = `RT${vnDateCode()}${String(seq).padStart(5, '0')}`;
    const ret = (
      await db.query(
        `INSERT INTO returns(code,order_id,user_id,status,reason,note,items_value,discount_share,shipping_refund,refund_amount)
         VALUES ($1,$2,$3,'REQUESTED',$4,$5,$6,$7,$8,$9) RETURNING *`,
        [code, order.id, user.id, reason, note || null, calc.itemsValue, calc.discountShare, calc.shippingRefund, calc.refundAmount]
      )
    ).rows[0];
    for (const l of calc.lines) await db.query('INSERT INTO return_items(return_id,order_item_id,quantity) VALUES ($1,$2,$3)', [ret.id, l.item.id, l.quantity]);
    await history(db, ret.id, null, 'REQUESTED', user.id, null);
    return { ret, order };
  });

  if (out.preview) {
    const p = out.preview;
    return {
      preview: true,
      itemsValue: p.itemsValue,
      discountShare: p.discountShare,
      refundAmount: p.refundAmount,
      shippingFeeRefunded: p.shippingRefund,
      items: p.lines.map((l) => ({ orderItemId: l.item.id, name: l.item.product_name, unitPrice: l.item.unit_price, quantity: l.quantity, lineValue: l.item.unit_price * l.quantity })),
    };
  }
  sendToStaff({ type: 'admin.return.created', data: { returnCode: out.ret.code, orderCode: out.order.code, refundAmount: out.ret.refund_amount } });
  return loadReturn(pool, out.ret.code);
}

export async function cancelReturn(user, code) {
  const ret = await withTx(async (db) => {
    const r = (await db.query('SELECT * FROM returns WHERE code=$1 FOR UPDATE', [code])).rows[0];
    if (!r || r.user_id !== user.id) throw E.notFound('Không tìm thấy yêu cầu trả hàng');
    if (r.status !== 'REQUESTED') throw invalidTransition(r.status, 'hủy');
    await db.query("UPDATE returns SET status='CANCELLED', updated_at=now() WHERE id=$1", [r.id]);
    await history(db, r.id, r.status, 'CANCELLED', user.id, 'Khách hủy yêu cầu');
    return r;
  });
  return loadReturn(pool, ret.code);
}

/** Khách gửi thêm một ảnh cho yêu cầu đang chờ duyệt (REQ-RET-16) */
export async function addReturnPhoto(user, code, file) {
  const ext = checkImage(file, 'photo');
  await withTx(async (db) => {
    const r = (await db.query('SELECT * FROM returns WHERE code=$1 FOR UPDATE', [code])).rows[0];
    if (!r || r.user_id !== user.id) throw E.notFound('Không tìm thấy yêu cầu trả hàng');
    if (r.status !== 'REQUESTED') throw invalidTransition(r.status, 'thêm ảnh cho');
    const max = config.business.maxReturnPhotos;
    const { n } = (await db.query('SELECT count(*)::int AS n FROM return_photos WHERE return_id=$1', [r.id])).rows[0];
    if (n >= max) throw E.rule('RETURN_PHOTO_LIMIT', `Mỗi yêu cầu tối đa ${max} ảnh`);
    await db.query('INSERT INTO return_photos(return_id, filename) VALUES ($1,$2)', [r.id, saveImage(PRIVATE_DIR, r.code, ext, file.buffer)]);
  });
  return loadReturn(pool, code);
}

/** Tên file ảnh, chỉ trả cho chủ yêu cầu hoặc staff/admin */
export async function findReturnPhoto(user, code, photoId) {
  const p = (
    await query('SELECT p.filename, r.user_id FROM return_photos p JOIN returns r ON r.id=p.return_id WHERE r.code=$1 AND p.id=$2', [code, photoId])
  ).rows[0];
  if (!p || (p.user_id !== user.id && user.role === 'customer')) throw E.notFound('Không tìm thấy ảnh');
  return p.filename;
}

// ------------------------------------------------------------------
// staff / admin xử lý
// ------------------------------------------------------------------
async function lockReturn(db, code) {
  const r = (await db.query('SELECT * FROM returns WHERE code=$1 FOR UPDATE', [code])).rows[0];
  if (!r) throw E.notFound('Không tìm thấy yêu cầu trả hàng');
  return r;
}

async function tell(ret, type, title, body) {
  sendToUser(ret.user_id, { type: 'return.updated', data: { returnCode: ret.code, status: type } });
  const user = (await query('SELECT * FROM users WHERE id=$1', [ret.user_id])).rows[0];
  await notify(ret.user_id, 'RETURN_STATUS', title, body, { returnCode: ret.code, orderId: ret.order_id, status: type }).catch(() => {});
  mails.returnUpdate(user, ret, title, body);
}

export async function approveReturn(code, actor) {
  const ret = await withTx(async (db) => {
    const r = bug('B37') ? (await db.query('SELECT * FROM returns WHERE code=$1', [code])).rows[0] : await lockReturn(db, code);
    if (!r) throw E.notFound('Không tìm thấy yêu cầu trả hàng');
    if (r.status !== 'REQUESTED') throw invalidTransition(r.status, 'duyệt');
    if (bug('B37')) await sleep(400); // làm lộ race: hai người duyệt cùng lúc đều thấy REQUESTED
    await db.query("UPDATE returns SET status='APPROVED', updated_at=now() WHERE id=$1", [r.id]);
    await history(db, r.id, r.status, 'APPROVED', actor.id, null);
    return r;
  });
  await tell(ret, 'APPROVED', `Yêu cầu trả hàng ${ret.code} đã được duyệt`, 'Vui lòng gửi hàng về cho shop. Khi nhận được hàng, shop sẽ hoàn tiền cho bạn.');
  return loadReturn(pool, code);
}

export async function rejectReturn(code, actor, reason) {
  const ret = await withTx(async (db) => {
    const r = await lockReturn(db, code);
    if (r.status !== 'REQUESTED') throw invalidTransition(r.status, 'từ chối');
    await db.query("UPDATE returns SET status='REJECTED', reject_reason=$2, updated_at=now() WHERE id=$1", [r.id, reason]);
    await history(db, r.id, r.status, 'REJECTED', actor.id, reason);
    return r;
  });
  await tell(ret, 'REJECTED', `Yêu cầu trả hàng ${ret.code} bị từ chối`, `Lý do: ${reason}`);
  return loadReturn(pool, code);
}

/** Phát lệnh hoàn tiền sang MockPay; kết quả quay lại qua webhook refund.* */
/** forceSuccess: lần thử lại sau khi thất bại luôn thành công (giả định vấn đề phía thẻ đã được xử lý) */
export function requestCardRefund(refund, payment, orderCode, returnCode, { forceSuccess = false } = {}) {
  const last4 = payment.card_last4;
  if (last4 === '0308' && !forceSuccess) return null; // thẻ "treo": MockPay không bao giờ gửi webhook hoàn tiền (mô phỏng webhook bị mất)
  const fails = last4 === '0259' && !forceSuccess;
  const event = buildEvent(fails ? 'refund.failed' : 'refund.succeeded', {
    refundId: refund.id,
    paymentId: payment.id,
    orderCode,
    returnCode,
    amount: refund.amount,
    ...(fails ? { failureReason: 'REFUND_REJECTED' } : {}),
  });
  sendWebhook(event, { delayMs: last4 === '0077' ? 10000 : 0, duplicate: last4 === '0119' });
  return event;
}

async function findRefundablePayment(db, order, amount) {
  if (order.payment_method !== 'CARD' || amount <= 0) return null;
  const pay = (
    await db.query("SELECT * FROM payments WHERE order_id=$1 AND status IN ('SUCCEEDED','PARTIALLY_REFUNDED') ORDER BY created_at DESC LIMIT 1 FOR UPDATE", [order.id])
  ).rows[0];
  if (!pay) return null;
  if (amount > pay.amount - pay.refunded_amount) {
    throw E.rule('REFUND_EXCEEDS_PAID', `Số tiền hoàn ${formatVnd(amount)} vượt quá số tiền còn có thể hoàn của giao dịch (${formatVnd(pay.amount - pay.refunded_amount)})`);
  }
  return pay;
}

/**
 * Nhận hàng trả về: nhập lại kho theo từng dòng (restock) rồi bắt đầu hoàn tiền (REQ-RET-07, 08).
 * overrides: [{ id: <return item id>, restock: boolean }]; mặc định restock = lý do khác "Sản phẩm lỗi"
 */
/**
 * Khi cả đơn đã được trả và hoàn tiền xong, mã giảm giá của đơn được hoàn lại cho khách (REQ-RET-15).
 * Hoàn một phần thì KHÔNG hoàn mã.
 */
export async function restoreCouponIfFullyReturned(db, orderId) {
  const q = (await db.query(
    `SELECT (SELECT sum(quantity) FROM order_items WHERE order_id=$1)::int AS bought,
            (SELECT coalesce(sum(ri.quantity),0) FROM return_items ri JOIN returns r ON r.id=ri.return_id WHERE r.order_id=$1 AND r.status='REFUNDED')::int AS back`,
    [orderId]
  )).rows[0];
  if (!bug('B38') && q.back < q.bought) return;
  const usages = (await db.query('DELETE FROM coupon_usages WHERE order_id=$1 RETURNING coupon_id', [orderId])).rows;
  for (const u of usages) await db.query('UPDATE coupons SET used_count = GREATEST(used_count - 1, 0) WHERE id=$1', [u.coupon_id]);
}

export async function receiveReturn(code, actor, overrides = []) {
  const out = await withTx(async (db) => {
    const ret = await lockReturn(db, code);
    if (ret.status !== 'APPROVED') throw invalidTransition(ret.status, 'xác nhận đã nhận hàng cho');
    const order = (await db.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [ret.order_id])).rows[0];
    // Cộng kho theo thứ tự id sản phẩm, giống lúc đặt hàng, để hai giao dịch không khóa chéo nhau (deadlock)
    const items = (await db.query('SELECT ri.*, oi.product_id FROM return_items ri JOIN order_items oi ON oi.id=ri.order_item_id WHERE ri.return_id=$1 ORDER BY oi.product_id, ri.id', [ret.id])).rows;
    const ids = new Set(items.map((i) => i.id));
    for (const o of overrides) if (!ids.has(o.id)) throw E.rule('RETURN_ITEM_NOT_FOUND', `Dòng trả hàng ${o.id} không thuộc yêu cầu này`);
    const ovr = new Map(overrides.map((o) => [o.id, o.restock]));

    for (const it of items) {
      const restock = ovr.has(it.id) ? ovr.get(it.id) : ret.reason !== 'DEFECTIVE';
      await db.query('UPDATE return_items SET restock=$2 WHERE id=$1', [it.id, restock]);
      if (restock || bug('B33')) {
        await db.query('UPDATE products SET stock = stock + $2 WHERE id=$1', [it.product_id, it.quantity]);
        await db.query("INSERT INTO inventory_movements(product_id,change,reason,ref_order_id,note,created_by) VALUES ($1,$2,'RETURN',$3,$4,$5)", [
          it.product_id, it.quantity, order.id, `Trả hàng ${ret.code}`, actor.id,
        ]);
      }
    }

    const pay = await findRefundablePayment(db, order, ret.refund_amount);
    const card = !!pay;
    const refund = (
      await db.query(
        'INSERT INTO refunds(return_id,payment_id,amount,method,status) VALUES ($1,$2,$3,$4,$5) RETURNING *',
        [ret.id, pay?.id ?? null, ret.refund_amount, card ? 'CARD' : 'MANUAL', card ? 'PENDING' : 'SUCCEEDED']
      )
    ).rows[0];
    const to = card ? 'REFUNDING' : 'REFUNDED';
    await db.query('UPDATE returns SET status=$2, received_at=now(), updated_at=now() WHERE id=$1', [ret.id, to]);
    if (!card) await db.query('UPDATE orders SET refunded_amount = refunded_amount + $2, updated_at=now() WHERE id=$1', [order.id, ret.refund_amount]);
    await history(db, ret.id, ret.status, to, actor.id, card ? 'Đã nhận hàng, gửi lệnh hoàn tiền về thẻ' : 'Đã nhận hàng, hoàn tiền thủ công (COD)');
    if (!card) await restoreCouponIfFullyReturned(db, order.id);
    return { ret, order, refund, pay, card };
  });

  if (out.card) requestCardRefund(out.refund, out.pay, out.order.code, out.ret.code);
  else await tell(out.ret, 'REFUNDED', `Đã hoàn tiền yêu cầu trả hàng ${out.ret.code}`, `Shop đã hoàn ${formatVnd(out.ret.refund_amount)} cho bạn (đơn COD, hoàn thủ công).`);
  return loadReturn(pool, code);
}

/** Thử lại hoàn tiền sau khi thất bại (chỉ admin ở tầng route) */
export async function retryRefund(code, actor) {
  const out = await withTx(async (db) => {
    const ret = await lockReturn(db, code);
    if (ret.status !== 'REFUND_FAILED') throw invalidTransition(ret.status, 'thử lại hoàn tiền cho');
    const order = (await db.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [ret.order_id])).rows[0];
    const pay = await findRefundablePayment(db, order, ret.refund_amount);
    if (!pay) throw E.rule('NO_REFUNDABLE_PAYMENT', 'Không tìm thấy giao dịch thẻ có thể hoàn tiền');
    const refund = (await db.query("INSERT INTO refunds(return_id,payment_id,amount,method,status) VALUES ($1,$2,$3,'CARD','PENDING') RETURNING *", [ret.id, pay.id, ret.refund_amount])).rows[0];
    await db.query("UPDATE returns SET status='REFUNDING', updated_at=now() WHERE id=$1", [ret.id]);
    await history(db, ret.id, ret.status, 'REFUNDING', actor.id, 'Thử lại hoàn tiền');
    return { ret, order, refund, pay };
  });
  requestCardRefund(out.refund, out.pay, out.order.code, out.ret.code, { forceSuccess: true });
  return loadReturn(pool, code);
}

// ------------------------------------------------------------------
// Webhook refund.succeeded / refund.failed (gọi trong transaction của handleWebhook)
// ------------------------------------------------------------------
export async function applyRefundEvent(db, payload, after) {
  const d = payload.data;
  const refund = (await db.query('SELECT * FROM refunds WHERE id::text=$1 FOR UPDATE', [String(d.refundId)])).rows[0];
  if (!refund) throw E.notFound('Không tìm thấy giao dịch hoàn tiền');
  if (Number(d.amount) !== refund.amount) throw new AppError(422, 'AMOUNT_MISMATCH', `Số tiền không khớp: hoàn tiền ${refund.amount}, webhook ${d.amount}`);
  if (refund.status !== 'PENDING') return; // sự kiện đến muộn hoặc trùng: bỏ qua
  const ret = (await db.query('SELECT * FROM returns WHERE id=$1 FOR UPDATE', [refund.return_id])).rows[0];
  const ref = `mp_rf_${crypto.randomBytes(6).toString('hex')}`;

  if (payload.type === 'refund.succeeded') {
    await db.query("UPDATE refunds SET status='SUCCEEDED', provider_ref=$2, updated_at=now() WHERE id=$1", [refund.id, ref]);
    const pay = (await db.query('SELECT * FROM payments WHERE id=$1 FOR UPDATE', [refund.payment_id])).rows[0];
    const refunded = pay.refunded_amount + refund.amount;
    const status = bug('B35') || refunded >= pay.amount ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
    await db.query('UPDATE payments SET refunded_amount=$2, status=$3, updated_at=now() WHERE id=$1', [pay.id, refunded, status]);
    await db.query('UPDATE orders SET refunded_amount = refunded_amount + $2, updated_at=now() WHERE id=$1', [ret.order_id, refund.amount]);
    await db.query("UPDATE returns SET status='REFUNDED', updated_at=now() WHERE id=$1", [ret.id]);
    await history(db, ret.id, ret.status, 'REFUNDED', null, 'MockPay xác nhận hoàn tiền thành công');
    await restoreCouponIfFullyReturned(db, ret.order_id);
    after.push(
      () => tell(ret, 'REFUNDED', `Đã hoàn tiền yêu cầu trả hàng ${ret.code}`, `Đã hoàn ${formatVnd(refund.amount)} về thẻ của bạn.`),
      () => sendToStaff({ type: 'admin.return.updated', data: { returnCode: ret.code, status: 'REFUNDED' } })
    );
  } else {
    const reason = d.failureReason ?? 'REFUND_REJECTED';
    await db.query("UPDATE refunds SET status='FAILED', failure_reason=$2, updated_at=now() WHERE id=$1", [refund.id, reason]);
    await db.query("UPDATE returns SET status='REFUND_FAILED', updated_at=now() WHERE id=$1", [ret.id]);
    await history(db, ret.id, ret.status, 'REFUND_FAILED', null, `Hoàn tiền thất bại: ${reason}`);
    after.push(
      () => tell(ret, 'REFUND_FAILED', `Hoàn tiền yêu cầu ${ret.code} chưa thành công`, 'Shop sẽ liên hệ và xử lý lại cho bạn.'),
      () => sendToStaff({ type: 'admin.refund.failed', data: { returnCode: ret.code, reason } })
    );
  }
}

export { RETURN_STATUS_LABELS };
