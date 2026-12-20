import crypto from 'node:crypto';
import { config } from '../config.js';

/** Chữ ký REQ-PAY-05: hex(HMAC-SHA256(secret, "<timestamp>.<rawBody>")) */
export function signPayload(timestamp, rawBody, secret = config.mockpay.webhookSecret) {
  return crypto.createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
}

export function buildEvent(type, data) {
  return { id: `evt_${crypto.randomBytes(12).toString('hex')}`, type, data, createdAt: new Date().toISOString() };
}

const BACKOFF = [1000, 3000, 9000];

async function deliver(event, attempt = 0) {
  const raw = JSON.stringify(event);
  const ts = Math.floor(Date.now() / 1000);
  try {
    const res = await fetch(config.mockpay.webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'MockPay-Webhook/1.0',
        'X-MockPay-Event-Id': event.id,
        'X-MockPay-Timestamp': String(ts),
        'X-MockPay-Signature': signPayload(ts, raw),
      },
      body: raw,
    });
    if (res.ok) return true;
    console.warn(`[mockpay] webhook ${event.id} nhận HTTP ${res.status} (lần ${attempt + 1})`);
  } catch (err) {
    console.warn(`[mockpay] webhook ${event.id} lỗi mạng (lần ${attempt + 1}): ${err.message}`);
  }
  if (attempt < BACKOFF.length) {
    await new Promise((r) => setTimeout(r, BACKOFF[attempt]));
    return deliver(event, attempt + 1);
  }
  console.error(`[mockpay] bỏ cuộc sau ${attempt + 1} lần gửi webhook ${event.id}`);
  return false;
}

/** Gửi webhook (có thể trễ, có thể gửi trùng) – chạy nền */
export function sendWebhook(event, { delayMs = 0, duplicate = false } = {}) {
  setTimeout(async () => {
    await deliver(event);
    if (duplicate) setTimeout(() => deliver(event), 1500);
  }, delayMs);
  return event;
}
