import express from 'express';
import { config } from '../config.js';
import { query } from '../db/pool.js';
import { formatVnd } from '../utils/helpers.js';
import { buildEvent, sendWebhook } from './sender.js';

// Cổng thanh toán giả lập (khác origin với FE: localhost:4000 so với localhost:3000)
const r = express.Router();
r.use(express.urlencoded({ extended: false }));

// REQ-PAY-03
export const TEST_CARDS = {
  '4111111111111111': { ok: true },
  '4000000000000077': { ok: true, delayMs: 10000 },
  '4000000000000119': { ok: true, duplicate: true },
  '4000000000000259': { ok: true }, // thanh toán được, nhưng khi hoàn tiền sẽ bị từ chối (REQ-RET-11)
  '4000000000000308': { ok: true }, // thanh toán được, nhưng webhook hoàn tiền không bao giờ được gửi (REQ-RET-11)
  '4000000000000002': { ok: false, reason: 'CARD_DECLINED' },
  '4000000000009995': { ok: false, reason: 'INSUFFICIENT_FUNDS' },
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function page(title, body) {
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} - MockPay</title>
<style>
 body{font-family:system-ui,Arial,sans-serif;background:#0f172a;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center}
 .card{background:#fff;border-radius:12px;padding:28px;box-sizing:border-box;width:min(436px,100%);box-shadow:0 10px 30px rgba(0,0,0,.3)}
 h1{font-size:20px;margin:0 0 4px;color:#7c3aed} .muted{color:#64748b;font-size:13px}
 label{display:block;font-size:13px;margin:12px 0 4px;color:#334155} input{width:100%;box-sizing:border-box;padding:10px;border:1px solid #cbd5e1;border-radius:6px;font-size:16px}
 .row{display:flex;gap:12px}.row>div{flex:1} .amount{font-size:26px;font-weight:700;margin:12px 0}
 button{width:100%;padding:12px;border:0;border-radius:6px;font-size:15px;cursor:pointer;margin-top:16px}
 .pay{background:#7c3aed;color:#fff}.cancel{background:#e2e8f0;color:#334155;margin-top:8px}
 .error{background:#fee2e2;color:#b91c1c;padding:10px;border-radius:6px;font-size:13px;margin-top:12px}
 table{font-size:12px;width:100%;margin-top:16px;border-collapse:collapse} td{padding:2px 4px;border-bottom:1px solid #eee}
</style></head><body><div class="card">${body}</div></body></html>`;
}

async function loadPayment(id) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return (
    await query('SELECT p.*, o.code AS order_code, o.status AS order_status FROM payments p JOIN orders o ON o.id=p.order_id WHERE p.id=$1', [id])
  ).rows[0];
}

function form(p, values = {}, errors = []) {
  return page(
    'Thanh toán',
    `<h1>MockPay</h1><div class="muted">Cổng thanh toán giả lập – không dùng thẻ thật</div>
    <div class="muted" style="margin-top:12px">Đơn hàng <b data-testid="mp-order-code">${esc(p.order_code)}</b></div>
    <div class="amount" data-testid="mp-amount">${formatVnd(p.amount)}</div>
    ${errors.length ? `<div class="error" data-testid="mp-error" role="alert">${errors.map(esc).join('<br>')}</div>` : ''}
    <form method="post" id="pay-form" novalidate>
      <label for="cardNumber">Số thẻ</label>
      <input id="cardNumber" name="cardNumber" data-testid="mp-card-number" inputmode="numeric" autocomplete="off" placeholder="4111 1111 1111 1111" value="${esc(values.cardNumber)}">
      <label for="cardName">Tên chủ thẻ</label>
      <input id="cardName" name="cardName" data-testid="mp-card-name" autocomplete="off" placeholder="NGUYEN VAN A" value="${esc(values.cardName)}">
      <div class="row">
        <div><label for="expiry">Hết hạn (MM/YY)</label><input id="expiry" name="expiry" data-testid="mp-expiry" placeholder="12/30" value="${esc(values.expiry)}"></div>
        <div><label for="cvv">CVV</label><input id="cvv" name="cvv" data-testid="mp-cvv" type="password" maxlength="3" placeholder="123" value=""></div>
      </div>
      <button class="pay" type="submit" name="action" value="pay" data-testid="mp-pay">Thanh toán</button>
      <button class="cancel" type="submit" name="action" value="cancel" data-testid="mp-cancel" formnovalidate>Hủy giao dịch</button>
    </form>
    <table aria-label="Thẻ test"><tr><td colspan="2"><b>Thẻ test</b></td></tr>
      <tr><td>4111 1111 1111 1111</td><td>Thành công</td></tr><tr><td>4000 0000 0000 0077</td><td>Thành công, webhook trễ 10s</td></tr>
      <tr><td>4000 0000 0000 0119</td><td>Thành công, webhook gửi 2 lần</td></tr><tr><td>4000 0000 0000 0002</td><td>Bị từ chối</td></tr>
      <tr><td>4000 0000 0000 9995</td><td>Không đủ số dư</td></tr><tr><td>4000 0000 0000 0259</td><td>Thành công, nhưng hoàn tiền bị từ chối</td></tr><tr><td>4000 0000 0000 0308</td><td>Thành công, nhưng webhook hoàn tiền không được gửi</td></tr></table>`
  );
}

r.get('/checkout/:id', async (req, res, next) => {
  try {
    const p = await loadPayment(req.params.id);
    if (!p) return res.status(404).send(page('Không tìm thấy', '<h1>MockPay</h1><p data-testid="mp-message">Không tìm thấy giao dịch</p>'));
    if (p.status !== 'PENDING') {
      return res.send(page('Đã xử lý', `<h1>MockPay</h1><p data-testid="mp-message">Giao dịch đã được xử lý (${esc(p.status)})</p><a href="${config.appUrl}/orders/${p.order_code}">Quay lại cửa hàng</a>`));
    }
    res.send(form(p));
  } catch (err) {
    next(err);
  }
});

r.post('/checkout/:id', async (req, res, next) => {
  try {
    const p = await loadPayment(req.params.id);
    if (!p) return res.status(404).send(page('Không tìm thấy', '<p data-testid="mp-message">Không tìm thấy giao dịch</p>'));
    const back = (result) => res.redirect(303, `${config.appUrl}/orders/${p.order_code}?payment=${result}`);
    if (req.body.action === 'cancel') return back('cancelled');
    if (p.status !== 'PENDING' || p.order_status !== 'PENDING_PAYMENT') {
      return res.send(page('Đã xử lý', `<p data-testid="mp-message">Giao dịch đã được xử lý hoặc đơn không còn chờ thanh toán</p><a href="${config.appUrl}/orders/${p.order_code}">Quay lại cửa hàng</a>`));
    }
    const { cardNumber = '', cardName = '', expiry = '', cvv = '' } = req.body;
    const number = cardNumber.replace(/\s+/g, '');
    const errors = [];
    if (!/^\d{16}$/.test(number)) errors.push('Số thẻ phải gồm 16 chữ số');
    if (!cardName.trim()) errors.push('Vui lòng nhập tên chủ thẻ');
    const m = expiry.trim().match(/^(0[1-9]|1[0-2])\/(\d{2})$/);
    if (!m) errors.push('Ngày hết hạn phải có dạng MM/YY');
    else {
      const endOfMonth = new Date(2000 + Number(m[2]), Number(m[1]), 1);
      if (endOfMonth <= new Date()) errors.push('Thẻ đã hết hạn');
    }
    if (!/^\d{3}$/.test(cvv)) errors.push('CVV phải gồm 3 chữ số');
    if (errors.length) return res.status(400).send(form(p, req.body, errors));

    const card = TEST_CARDS[number] ?? { ok: false, reason: 'CARD_DECLINED' };
    const event = buildEvent(card.ok ? 'payment.succeeded' : 'payment.failed', {
      paymentId: p.id,
      orderCode: p.order_code,
      amount: p.amount,
      cardLast4: number.slice(-4),
      ...(card.ok ? {} : { failureReason: card.reason }),
    });
    sendWebhook(event, { delayMs: card.delayMs ?? 0, duplicate: !!card.duplicate });
    // chờ một chút để webhook "ngay lập tức" kịp tới trước khi FE hỏi trạng thái
    if (!card.delayMs) await new Promise((r2) => setTimeout(r2, 300));
    back(card.ok ? 'success' : 'failed');
  } catch (err) {
    next(err);
  }
});

export default r;
