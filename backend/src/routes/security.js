import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { bug } from '../bugs.js';
import { config } from '../config.js';
import { pool, query, withTx } from '../db/pool.js';
import { authLimiter } from '../middleware/common.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError, E, asyncRouter } from '../utils/errors.js';
import { validate } from '../utils/validate.js';
import { randomToken, sha256 } from '../utils/helpers.js';
import { DIGITS, PERIOD, generateSecret, matchTotp, otpauthUrl } from '../utils/totp.js';
import { completeChallenge, createChallenge, newRecoveryCodes, recoveryRemaining, storeRecoveryCodes, verifySecondFactor } from '../services/mfa.js';
import { issueTokenPair, toUserDto } from '../services/tokens.js';
import { mails } from '../services/mailer.js';

const r = asyncRouter();

const codeRule = z.string().trim().regex(/^\d{6}$/, 'Mã xác thực gồm đúng 6 chữ số');
const recoveryRule = z.string().trim().min(8, 'Mã khôi phục không hợp lệ').max(12, 'Mã khôi phục không hợp lệ');
const secondFactor = z.object({ code: codeRule.optional(), recoveryCode: recoveryRule.optional() });
const needOne = (b) => {
  if (!b.code && !b.recoveryCode) throw E.badRequest('Dữ liệu không hợp lệ', [{ field: 'code', message: 'Nhập mã xác thực hoặc mã khôi phục' }]);
  if (b.code && b.recoveryCode) throw E.badRequest('Dữ liệu không hợp lệ', [{ field: 'code', message: 'Chỉ nhập một trong hai: mã xác thực hoặc mã khôi phục' }]);
};

// ======================= Đăng nhập bước 2 (REQ-MFA-04, 05) =======================
r.post(
  '/2fa/verify',
  authLimiter,
  validate(secondFactor.extend({ challengeToken: z.string({ required_error: 'challengeToken là bắt buộc' }).min(1, 'challengeToken là bắt buộc') })),
  async (req, res) => {
    needOne(req.body);
    const { user, method } = await completeChallenge(withTx, req.body.challengeToken, req.body);
    const tokens = await issueTokenPair(pool, user, { userAgent: req.get('User-Agent') });
    res.json({ ...tokens, user: toUserDto(user), twoFactorMethod: method, recoveryCodesRemaining: await recoveryRemaining(pool, user.id) });
  }
);

// ======================= Quản lý 2FA (REQ-MFA-01..03, 08) =======================
const passwordField = z.string().optional();

async function assertPassword(user, password) {
  if (!user.password_set) return; // tài khoản chỉ đăng nhập bằng OAuth chưa có mật khẩu
  if (!password) throw E.badRequest('Dữ liệu không hợp lệ', [{ field: 'password', message: 'Mật khẩu là bắt buộc' }]);
  if (!(await bcrypt.compare(password, user.password_hash))) throw new AppError(400, 'WRONG_PASSWORD', 'Mật khẩu không đúng');
}

r.get('/security', requireAuth, async (req, res) => {
  const u = req.user;
  const ids = (await query('SELECT provider, email, created_at FROM oauth_identities WHERE user_id=$1 ORDER BY id', [u.id])).rows;
  res.json({
    twoFactorEnabled: !!u.two_factor_enabled,
    recoveryCodesRemaining: u.two_factor_enabled ? await recoveryRemaining(pool, u.id) : 0,
    passwordSet: !!u.password_set,
    oauthIdentities: ids.map((i) => ({ provider: i.provider, email: i.email, linkedAt: i.created_at })),
  });
});

r.post('/2fa/setup', requireAuth, authLimiter, async (req, res) => {
  if (req.user.two_factor_enabled) throw E.conflict('TWO_FACTOR_ALREADY_ENABLED', 'Xác thực hai bước đã được bật');
  const secret = generateSecret();
  await query(
    `INSERT INTO user_two_factor(user_id, secret) VALUES ($1,$2)
     ON CONFLICT (user_id) DO UPDATE SET secret=$2, confirmed_at=NULL, last_used_step=NULL, updated_at=now()`,
    [req.user.id, secret]
  );
  res.json({ secret, otpauthUrl: otpauthUrl(req.user.email, secret), algorithm: 'SHA1', digits: DIGITS, period: PERIOD });
});

r.post('/2fa/enable', requireAuth, authLimiter, validate(z.object({ code: codeRule })), async (req, res) => {
  const result = await withTx(async (db) => {
    const u = (await db.query('SELECT two_factor_enabled FROM users WHERE id=$1 FOR UPDATE', [req.user.id])).rows[0];
    if (u.two_factor_enabled) throw E.conflict('TWO_FACTOR_ALREADY_ENABLED', 'Xác thực hai bước đã được bật');
    const tf = (await db.query('SELECT * FROM user_two_factor WHERE user_id=$1 FOR UPDATE', [req.user.id])).rows[0];
    if (!tf) throw E.conflict('TWO_FACTOR_NOT_SETUP', 'Chưa tạo khóa bí mật. Hãy gọi bước thiết lập trước');
    const step = matchTotp(tf.secret, req.body.code);
    if (step === null) throw new AppError(400, 'INVALID_TWO_FACTOR_CODE', 'Mã xác thực không đúng hoặc đã hết hạn');
    await db.query('UPDATE user_two_factor SET confirmed_at=now(), last_used_step=$2, updated_at=now() WHERE user_id=$1', [req.user.id, step]);
    await db.query('UPDATE users SET two_factor_enabled=true, updated_at=now() WHERE id=$1', [req.user.id]);
    const codes = newRecoveryCodes();
    await storeRecoveryCodes(db, req.user.id, codes);
    return codes;
  });
  mails.securityChange(req.user, 'Đã bật xác thực hai bước', 'Xác thực hai bước (2FA) vừa được bật cho tài khoản của bạn.');
  res.json({ message: 'Đã bật xác thực hai bước. Hãy lưu các mã khôi phục ở nơi an toàn, chúng chỉ hiện một lần', recoveryCodes: result });
});

r.post('/2fa/disable', requireAuth, authLimiter, validate(secondFactor.extend({ password: passwordField })), async (req, res) => {
  needOne(req.body);
  if (!req.user.two_factor_enabled) throw E.conflict('TWO_FACTOR_NOT_ENABLED', 'Xác thực hai bước chưa được bật');
  await assertPassword(req.user, req.body.password);
  await withTx(async (db) => {
    if (!(await verifySecondFactor(db, req.user.id, req.body))) throw new AppError(400, 'INVALID_TWO_FACTOR_CODE', 'Mã xác thực không đúng hoặc đã hết hạn');
    await db.query('DELETE FROM user_two_factor WHERE user_id=$1', [req.user.id]);
    await db.query('DELETE FROM recovery_codes WHERE user_id=$1', [req.user.id]);
    await db.query('UPDATE users SET two_factor_enabled=false, updated_at=now() WHERE id=$1', [req.user.id]);
  });
  mails.securityChange(req.user, 'Đã tắt xác thực hai bước', 'Xác thực hai bước (2FA) vừa được tắt cho tài khoản của bạn.');
  res.json({ message: 'Đã tắt xác thực hai bước' });
});

r.post('/2fa/recovery-codes', requireAuth, authLimiter, validate(secondFactor.extend({ password: passwordField })), async (req, res) => {
  needOne(req.body);
  if (!req.user.two_factor_enabled) throw E.conflict('TWO_FACTOR_NOT_ENABLED', 'Xác thực hai bước chưa được bật');
  await assertPassword(req.user, req.body.password);
  const codes = await withTx(async (db) => {
    if (!(await verifySecondFactor(db, req.user.id, req.body))) throw new AppError(400, 'INVALID_TWO_FACTOR_CODE', 'Mã xác thực không đúng hoặc đã hết hạn');
    const c = newRecoveryCodes();
    await storeRecoveryCodes(db, req.user.id, c); // mã cũ mất hiệu lực
    return c;
  });
  res.json({ message: 'Đã tạo bộ mã khôi phục mới, mã cũ không còn dùng được', recoveryCodes: codes });
});

// ======================= Phiên đăng nhập (REQ-MFA-14, 15) =======================
r.get('/sessions', requireAuth, async (req, res) => {
  const rows = (
    await query(
      `SELECT family_id, min(created_at) AS started_at, max(created_at) AS last_active,
              (array_agg(user_agent ORDER BY created_at DESC))[1] AS user_agent
         FROM refresh_tokens WHERE user_id=$1 AND revoked_at IS NULL AND expires_at > now()
        GROUP BY family_id ORDER BY max(created_at) DESC`,
      [req.user.id]
    )
  ).rows;
  res.json({
    items: rows.map((s) => ({ id: s.family_id, userAgent: s.user_agent, startedAt: s.started_at, lastActiveAt: s.last_active, current: s.family_id === req.user.sid })),
  });
});

r.delete('/sessions/:id', requireAuth, async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw E.badRequest('Mã phiên không hợp lệ', [{ field: 'id', message: 'Mã phiên không hợp lệ' }]);
  // REQ-MFA-15: chỉ thu hồi được phiên của chính mình; phiên người khác coi như không tồn tại
  const { rowCount } = await query('UPDATE refresh_tokens SET revoked_at=now() WHERE family_id=$1 AND user_id=$2 AND revoked_at IS NULL', [req.params.id, req.user.id]);
  if (!rowCount) throw E.notFound('Không tìm thấy phiên đăng nhập');
  res.status(204).end();
});

r.post('/logout-all', requireAuth, async (req, res) => {
  await query('UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [req.user.id]);
  res.status(204).end();
});

// ======================= OAuth giả lập Google (REQ-MFA-09..13) =======================
const OAUTH_STATE_TTL_MIN = 10;

export const oauthRedirectUri = () => `${config.appUrl}/oauth/callback`;

r.get('/oauth/google/url', authLimiter, async (req, res) => {
  const state = randomToken(24);
  await query(`INSERT INTO oauth_states(state_hash, expires_at) VALUES ($1, now() + ($2 || ' minutes')::interval)`, [sha256(state), String(OAUTH_STATE_TTL_MIN)]);
  const params = new URLSearchParams({
    client_id: 'shopqa-web',
    redirect_uri: oauthRedirectUri(),
    response_type: 'code',
    scope: 'openid email profile',
    state,
  });
  res.json({ url: `${config.apiPublicUrl}/mock-google/authorize?${params}`, state });
});

const callbackSchema = z.object({
  code: z.string({ required_error: 'code là bắt buộc' }).min(1, 'code là bắt buộc'),
  state: z.string().optional(),
});

const safeName = (n, email) => {
  const cleaned = String(n || '').replace(/[^\p{L}\s]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 50);
  return cleaned.length >= 2 ? cleaned : email.split('@')[0].replace(/[^\p{L}]/gu, '').slice(0, 20).padEnd(2, 'x');
};

r.post('/oauth/google/callback', authLimiter, validate(callbackSchema), async (req, res) => {
  const { code, state } = req.body;
  const out = await withTx(async (db) => {
    // 1) state chống CSRF: phải do chính server cấp, chưa dùng, chưa hết hạn
    if (!bug('B46')) {
      if (!state) throw new AppError(400, 'INVALID_OAUTH_STATE', 'Thiếu tham số state');
      const st = (await db.query('SELECT 1 FROM oauth_states WHERE state_hash=$1 AND used_at IS NULL AND expires_at > now() FOR UPDATE', [sha256(state)])).rowCount;
      if (!st) throw new AppError(400, 'INVALID_OAUTH_STATE', 'State không hợp lệ hoặc đã hết hạn');
      await db.query('UPDATE oauth_states SET used_at=now() WHERE state_hash=$1', [sha256(state)]);
    }
    // 2) code dùng một lần, gắn với đúng state đã khởi tạo
    const c = (await db.query('SELECT * FROM oauth_codes WHERE code_hash=$1 AND used_at IS NULL AND expires_at > now() FOR UPDATE', [sha256(code)])).rows[0];
    if (!c) throw new AppError(400, 'INVALID_OAUTH_CODE', 'Mã ủy quyền không hợp lệ hoặc đã hết hạn');
    if (!bug('B46') && c.state_hash !== sha256(state)) throw new AppError(400, 'INVALID_OAUTH_STATE', 'State không khớp với yêu cầu ủy quyền');
    await db.query('UPDATE oauth_codes SET used_at=now() WHERE code_hash=$1', [sha256(code)]);
    const claims = c.claims;

    // 3) tìm hoặc tạo tài khoản
    let user;
    let isNewUser = false;
    let linked = false;
    const ident = (await db.query('SELECT user_id FROM oauth_identities WHERE provider=$1 AND subject=$2', ['google', claims.sub])).rows[0];
    if (ident) {
      user = (await db.query('SELECT * FROM users WHERE id=$1', [ident.user_id])).rows[0];
    } else {
      const email = String(claims.email).toLowerCase();
      const existing = (await db.query('SELECT * FROM users WHERE lower(email)=$1', [email])).rows[0];
      // REQ-MFA-11: chỉ liên kết / tạo tài khoản khi Google xác nhận email
      if (!claims.email_verified && !(bug('B47') && existing)) {
        throw new AppError(403, 'OAUTH_EMAIL_NOT_VERIFIED', 'Email Google chưa được xác minh nên không thể đăng nhập bằng Google');
      }
      if (existing) {
        user = existing;
        linked = true;
        if (claims.email_verified && !existing.email_verified_at) await db.query('UPDATE users SET email_verified_at=now(), updated_at=now() WHERE id=$1', [existing.id]);
      } else {
        const hash = await bcrypt.hash(randomToken(16), 10);
        user = (
          await db.query(
            `INSERT INTO users(email, password_hash, full_name, email_verified_at, password_set) VALUES ($1,$2,$3, now(), false) RETURNING *`,
            [email, hash, safeName(claims.name, email)]
          )
        ).rows[0];
        isNewUser = true;
      }
      await db.query('INSERT INTO oauth_identities(provider, subject, user_id, email) VALUES ($1,$2,$3,$4)', ['google', claims.sub, user.id, email]);
    }
    if (user.status === 'blocked') throw new AppError(403, 'ACCOUNT_BLOCKED', 'Tài khoản đã bị khóa. Vui lòng liên hệ hỗ trợ');
    // 4) 2FA vẫn áp dụng khi đăng nhập bằng OAuth (REQ-MFA-12)
    if (user.two_factor_enabled) return { user, isNewUser, linked, challenge: await createChallenge(db, user.id) };
    await db.query('UPDATE users SET last_login_at=now() WHERE id=$1', [user.id]);
    return { user, isNewUser, linked };
  });
  const oauth = { provider: 'google', isNewUser: out.isNewUser, linked: out.linked };
  if (out.challenge) return res.json({ twoFactorRequired: true, ...out.challenge, oauth });
  const tokens = await issueTokenPair(pool, out.user, { userAgent: req.get('User-Agent') });
  res.json({ ...tokens, user: toUserDto(out.user), oauth });
});

export default r;
