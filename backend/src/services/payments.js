import { bug } from '../bugs.js';
import { config } from '../config.js';
import { query, withTx } from '../db/pool.js';
import { AppError, E } from '../utils/errors.js';
import { signPayload } from '../mockpay/sender.js';
import { mails } from './mailer.js';
import { notifyOrderStatus, notifyPayment, notifyRefund } from './notify.js';
import crypto from 'node:crypto';
import { applyRefundEvent } from './returns.js';

const logEvent = (eventId, type, payload, signatureValid, result, error) =>
  query('INSERT INTO webhook_events(event_id,type,payload,signature_valid,result,error) VALUES ($1,$2,$3,$4,$5,$6)', [
    eventId ?? 'unknown', type ?? null, payload ? JSON.stringify(payload) : null, signatureValid, result, error ?? null,
  ]).catch(() => {});

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

/** Xử lý webhook MockPay (REQ-PAY-05). rawBody: Buffer */
export async function handleWebhook(headers, rawBody) {
  const raw = rawBody?.toString('utf8') ?? '';
  const ts = headers['x-mockpay-timestamp'];
  const sig = headers['x-mockpay-signature'];
  let payload = null;
  try {
    payload = JSON.parse(raw);
  } catch {
    /* xử lý ở dưới */
  }
  const eventId = headers['x-mockpay-event-id'] ?? payload?.id;

  // 1. Chữ ký
  const expected = ts ? signPayload(ts, raw) : null;
  const sigOk = !!sig && !!expected && safeEqual(sig, expected);
  if (!bug('B15')) {
    if (!sigOk) {
      await logEvent(eventId, payload?.type, payload, false, 'REJECTED', 'INVALID_SIGNATURE');
      throw new AppError(401, 'INVALID_SIGNATURE', 'Chữ ký webhook không hợp lệ');
    }
    // 2. Chống replay: lệch quá 5 phút
    if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) {
      await logEvent(eventId, payload?.type, payload, true, 'REJECTED', 'TIMESTAMP_OUT_OF_RANGE');
      throw new AppError(401, 'TIMESTAMP_OUT_OF_RANGE', 'Timestamp webhook lệch quá 5 phút');
    }
  }
  if (!payload || !payload.id || !payload.type || !payload.data?.paymentId) {
    await logEvent(eventId, payload?.type, payload, sigOk, 'REJECTED', 'INVALID_PAYLOAD');
    throw E.badRequest('Payload webhook không hợp lệ', undefined, 'INVALID_PAYLOAD');
  }
  if (!['payment.succeeded', 'payment.failed', 'refund.succeeded', 'refund.failed'].includes(payload.type)) {
    await logEvent(payload.id, payload.type, payload, sigOk, 'IGNORED', 'UNSUPPORTED_TYPE');
    return { received: true, ignored: true };
  }

  const after = [];
  const result = await withTx(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [payload.id]);
    // 3. Idempotent theo event id
    if (!bug('B16')) {
      const dup = await db.query("SELECT 1 FROM webhook_events WHERE event_id=$1 AND result='PROCESSED' LIMIT 1", [payload.id]);
      if (dup.rowCount) {
        await db.query("INSERT INTO webhook_events(event_id,type,payload,signature_valid,result) VALUES ($1,$2,$3,$4,'DUPLICATE')", [payload.id, payload.type, JSON.stringify(payload), sigOk]);
        return { received: true, duplicate: true };
      }
    }
    if (payload.type.startsWith('refund.')) {
      await applyRefundEvent(db, payload, after);
      await db.query("INSERT INTO webhook_events(event_id,type,payload,signature_valid,result) VALUES ($1,$2,$3,$4,'PROCESSED')", [payload.id, payload.type, JSON.stringify(payload), sigOk]);
      return { received: true };
    }
    const pay = (await db.query('SELECT * FROM payments WHERE id::text=$1 FOR UPDATE', [String(payload.data.paymentId)])).rows[0];
    if (!pay) throw E.notFound('Không tìm thấy giao dịch');
    if (Number(payload.data.amount) !== pay.amount) {
      throw new AppError(422, 'AMOUNT_MISMATCH', `Số tiền không khớp: giao dịch ${pay.amount}, webhook ${payload.data.amount}`);
    }
    const order = (await db.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [pay.order_id])).rows[0];
    const user = (await db.query('SELECT * FROM users WHERE id=$1', [order.user_id])).rows[0];
    const ref = `mp_${crypto.randomBytes(6).toString('hex')}`;

    if (payload.type === 'payment.succeeded') {
      const alreadyDone = pay.status === 'SUCCEEDED' || pay.status === 'REFUNDED';
      if (order.status === 'PENDING_PAYMENT' || (bug('B16') && alreadyDone && order.status === 'CONFIRMED')) {
        await db.query("UPDATE payments SET status='SUCCEEDED', card_last4=COALESCE($2, card_last4), provider_ref=$3, updated_at=now() WHERE id=$1", [pay.id, payload.data.cardLast4 ?? null, ref]);
        await db.query("UPDATE orders SET status='CONFIRMED', paid_at=COALESCE(paid_at, now()), updated_at=now() WHERE id=$1", [order.id]);
        await db.query("INSERT INTO order_status_history(order_id,from_status,to_status,changed_by,note) VALUES ($1,$2,'CONFIRMED',NULL,'Thanh toán MockPay thành công')", [order.id, order.status]);
        after.push(() => notifyOrderStatus(order, 'CONFIRMED'), () => notifyPayment(order, true), () => mails.paymentSucceeded(user, order));
      } else if (order.status === 'CANCELLED' && pay.status === 'PENDING') {
        // Thanh toán đến muộn sau khi đơn đã hủy -> hoàn tiền tự động
        await db.query("UPDATE payments SET status='REFUNDED', provider_ref=$2, updated_at=now() WHERE id=$1", [pay.id, ref]);
        after.push(() => notifyRefund(order, pay.amount), () => mails.refund(user, order, pay.amount));
      }
    } else if (pay.status === 'PENDING') {
      await db.query("UPDATE payments SET status='FAILED', failure_reason=$2, updated_at=now() WHERE id=$1", [pay.id, payload.data.failureReason ?? 'CARD_DECLINED']);
      after.push(() => notifyPayment(order, false, payload.data.failureReason ?? 'CARD_DECLINED'));
    }
    await db.query("INSERT INTO webhook_events(event_id,type,payload,signature_valid,result) VALUES ($1,$2,$3,$4,'PROCESSED')", [payload.id, payload.type, JSON.stringify(payload), sigOk]);
    return { received: true };
  }).catch(async (err) => {
    if (err instanceof AppError) await logEvent(payload.id, payload.type, payload, sigOk, 'REJECTED', err.code);
    throw err;
  });
  for (const fn of after) Promise.resolve().then(fn).catch(() => {});
  return result;
}

export const webhookSecretHint = () => (config.mockpay.webhookSecret ? 'configured' : 'missing');
