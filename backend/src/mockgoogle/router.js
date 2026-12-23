import express from 'express';
import { config } from '../config.js';
import { bug } from '../bugs.js';
import { query } from '../db/pool.js';
import { randomToken, sha256 } from '../utils/helpers.js';
import { oauthRedirectUri } from '../routes/security.js';

// Nhà cung cấp danh tính giả lập "MockGoogle" (khác origin với FE, giống MockPay)
const r = express.Router();
r.use(express.urlencoded({ extended: false }));

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const page = (title, body, status = 200) => ({
  status,
  html: `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} - MockGoogle</title>
<style>
 body{font-family:system-ui,Arial,sans-serif;background:#f1f5f9;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center}
 .card{background:#fff;border-radius:12px;padding:28px;box-sizing:border-box;width:min(456px,100%);box-shadow:0 6px 24px rgba(0,0,0,.12)}
 h1{font-size:20px;margin:0 0 4px;color:#1a73e8} .muted{color:#64748b;font-size:13px}
 label{display:block;font-size:13px;margin:12px 0 4px;color:#334155} input[type=text],input[type=email]{width:100%;box-sizing:border-box;padding:10px;border:1px solid #cbd5e1;border-radius:6px;font-size:16px}
 button{width:100%;padding:12px;border:0;border-radius:6px;font-size:15px;cursor:pointer;margin-top:14px}
 .allow{background:#1a73e8;color:#fff}.deny{background:#e2e8f0;color:#334155;margin-top:8px}
 .error{background:#fee2e2;color:#b91c1c;padding:10px;border-radius:6px;font-size:13px}
 .personas{font-size:12px;color:#475569;margin-top:14px}
</style></head><body><div class="card">${body}</div></body></html>`,
});

/** Kiểm tra tham số yêu cầu ủy quyền. B49: so khớp redirect_uri theo tiền tố thay vì khớp tuyệt đối. */
function checkParams(p) {
  if (p.client_id !== 'shopqa-web') return 'client_id không hợp lệ';
  if (p.response_type !== 'code') return 'response_type phải là code';
  const ru = String(p.redirect_uri ?? '');
  const ok = bug('B49') ? ru.startsWith(config.appUrl) : ru === oauthRedirectUri();
  if (!ok) return 'redirect_uri không nằm trong danh sách được phép';
  return null;
}

const hidden = (p) =>
  ['client_id', 'redirect_uri', 'response_type', 'scope', 'state'].map((k) => `<input type="hidden" name="${k}" value="${esc(p[k])}">`).join('');

r.get('/authorize', (req, res) => {
  const bad = checkParams(req.query);
  if (bad) {
    const pg = page('Lỗi', `<h1>MockGoogle</h1><div class="error" data-testid="mg-error">Yêu cầu không hợp lệ: ${esc(bad)}</div>`, 400);
    return res.status(pg.status).send(pg.html);
  }
  const pg = page(
    'Đăng nhập',
    `<h1>MockGoogle</h1><div class="muted">Đăng nhập để tiếp tục tới <b>ShopQA</b></div>
<p class="muted">ShopQA muốn xem: địa chỉ email và thông tin hồ sơ cơ bản của bạn.</p>
<form method="post" action="/mock-google/authorize" data-testid="mg-form">${hidden(req.query)}
 <label for="mg-email">Email Google</label><input id="mg-email" name="email" type="email" required data-testid="mg-email" placeholder="ban@gmail.test">
 <label for="mg-name">Họ tên</label><input id="mg-name" name="name" type="text" data-testid="mg-name" value="Người Dùng Google">
 <label><input id="mg-verified" name="verified" type="checkbox" value="1" checked data-testid="mg-verified"> Email này đã được Google xác minh</label>
 <button class="allow" type="submit" name="decision" value="allow" id="mg-allow" data-testid="mg-allow">Cho phép</button>
 <button class="deny" type="submit" name="decision" value="deny" formnovalidate id="mg-deny" data-testid="mg-deny">Từ chối</button>
</form>
<div class="personas">Gợi ý: <code>customer01@shopqa.test</code> (trùng tài khoản có sẵn), một email mới, hoặc bỏ chọn ô xác minh để thử email chưa xác minh.</div>`
  );
  res.status(pg.status).send(pg.html);
});

r.post('/authorize', async (req, res) => {
  const p = req.body;
  const bad = checkParams(p);
  if (bad) {
    const pg = page('Lỗi', `<h1>MockGoogle</h1><div class="error" data-testid="mg-error">Yêu cầu không hợp lệ: ${esc(bad)}</div>`, 400);
    return res.status(pg.status).send(pg.html);
  }
  const back = new URL(p.redirect_uri);
  if (p.state) back.searchParams.set('state', p.state);
  if (p.decision !== 'allow') {
    back.searchParams.set('error', 'access_denied');
    return res.redirect(302, back.toString());
  }
  const email = String(p.email ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 100) {
    const pg = page('Lỗi', `<h1>MockGoogle</h1><div class="error" data-testid="mg-error">Email không hợp lệ</div>`, 400);
    return res.status(pg.status).send(pg.html);
  }
  const code = randomToken(24);
  const claims = { sub: `g_${sha256(email).slice(0, 21)}`, email, name: String(p.name ?? '').slice(0, 100), email_verified: p.verified === '1' };
  await query(`INSERT INTO oauth_codes(code_hash, state_hash, claims, expires_at) VALUES ($1,$2,$3, now() + interval '5 minutes')`, [
    sha256(code), p.state ? sha256(p.state) : null, JSON.stringify(claims),
  ]);
  back.searchParams.set('code', code);
  res.redirect(302, back.toString());
});

export default r;
