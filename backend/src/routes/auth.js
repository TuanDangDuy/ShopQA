import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { config } from '../config.js';
import { bug } from '../bugs.js';
import { pool, query, withTx } from '../db/pool.js';
import { authLimiter } from '../middleware/common.js';
import { AppError, E, asyncRouter } from '../utils/errors.js';
import { rules, validate } from '../utils/validate.js';
import { sha256, sleep } from '../utils/helpers.js';
import { createChallenge } from '../services/mfa.js';
import { createUserToken, issueTokenPair, revokeAllSessions, toUserDto } from '../services/tokens.js';
import { mails } from '../services/mailer.js';

const r = asyncRouter();
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 10);

const registerSchema = z.object({
  email: rules.email,
  password: rules.password,
  fullName: rules.fullName,
  phone: z.union([rules.phone, z.literal(''), z.null()]).optional(),
});

r.post('/register', authLimiter, validate(registerSchema), async (req, res) => {
  const { email, password, fullName, phone } = req.body;
  const hash = await bcrypt.hash(password, 10);
  const user = await withTx(async (db) => {
    const exists = await db.query('SELECT 1 FROM users WHERE lower(email)=$1', [email]);
    if (exists.rowCount) throw E.conflict('EMAIL_EXISTS', 'Email đã được sử dụng');
    const u = (
      await db.query('INSERT INTO users(email,password_hash,full_name,phone) VALUES ($1,$2,$3,$4) RETURNING *', [email, hash, fullName, phone || null])
    ).rows[0];
    u.verifyToken = await createUserToken(db, u.id, 'VERIFY_EMAIL', 24 * 60);
    return u;
  }).catch((err) => {
    if (err.code === '23505') throw E.conflict('EMAIL_EXISTS', 'Email đã được sử dụng');
    throw err;
  });
  mails.verifyEmail(user, user.verifyToken);
  res.status(201).json({ message: 'Đăng ký thành công. Vui lòng kiểm tra email để xác thực tài khoản', user: toUserDto(user) });
});

const loginSchema = z.object({
  email: z.string({ required_error: 'Email là bắt buộc' }).trim().min(1, 'Email là bắt buộc').transform((v) => v.toLowerCase()),
  password: z.string({ required_error: 'Mật khẩu là bắt buộc' }).min(1, 'Mật khẩu là bắt buộc'),
});

r.post('/login', authLimiter, validate(loginSchema), async (req, res) => {
  const { email, password } = req.body;
  const user = (await query('SELECT * FROM users WHERE lower(email)=$1', [email])).rows[0];
  const invalid = () => new AppError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng');
  const lockedError = () =>
    new AppError(423, 'ACCOUNT_TEMP_LOCKED', `Tài khoản tạm khóa do đăng nhập sai nhiều lần. Vui lòng thử lại sau ${config.loginLockMinutes} phút`);

  if (!user) {
    await bcrypt.compare(password, DUMMY_HASH); // chống dò email qua thời gian phản hồi
    throw invalid();
  }
  const lockOn = !bug('B21');
  if (lockOn && user.locked_until && new Date(user.locked_until) > new Date()) throw lockedError();
  if (lockOn && user.locked_until) {
    // hết thời gian khóa -> đếm lại từ đầu
    await query('UPDATE users SET failed_login_count=0, locked_until=NULL WHERE id=$1', [user.id]);
    user.failed_login_count = 0;
  }

  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) {
    if (!lockOn) throw invalid();
    const failed = user.failed_login_count + 1;
    if (failed >= config.loginMaxFailed) {
      await query(`UPDATE users SET failed_login_count=$2, locked_until=now() + ($3 || ' minutes')::interval WHERE id=$1`, [
        user.id, failed, String(config.loginLockMinutes),
      ]);
      throw lockedError();
    }
    await query('UPDATE users SET failed_login_count=$2 WHERE id=$1', [user.id, failed]);
    throw invalid();
  }
  if (user.status === 'blocked') throw new AppError(403, 'ACCOUNT_BLOCKED', 'Tài khoản đã bị khóa. Vui lòng liên hệ hỗ trợ');

  // REQ-MFA-04: đúng mật khẩu nhưng tài khoản bật 2FA -> chưa cấp token, trả phiên chờ mã thứ hai
  if (user.two_factor_enabled) {
    await query('UPDATE users SET failed_login_count=0, locked_until=NULL WHERE id=$1', [user.id]);
    const challenge = await createChallenge(pool, user.id);
    return res.json({ twoFactorRequired: true, ...challenge });
  }
  await query('UPDATE users SET failed_login_count=0, locked_until=NULL, last_login_at=now() WHERE id=$1', [user.id]);
  const tokens = await issueTokenPair(pool, user, { userAgent: req.get('User-Agent') });
  res.json({ ...tokens, user: toUserDto(user) });
});

const refreshSchema = z.object({ refreshToken: z.string({ required_error: 'refreshToken là bắt buộc' }).min(1, 'refreshToken là bắt buộc') });

r.post('/refresh', validate(refreshSchema), async (req, res) => {
  const invalid = () => new AppError(401, 'INVALID_REFRESH_TOKEN', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn');
  const result = await withTx(async (db) => {
    // B48: không khóa dòng -> hai yêu cầu refresh đồng thời cùng thấy token còn hiệu lực và cùng được cấp token mới
    const row = (await db.query(`SELECT * FROM refresh_tokens WHERE token_hash=$1 ${bug('B48') ? '' : 'FOR UPDATE'}`, [sha256(req.body.refreshToken)])).rows[0];
    if (!row) throw invalid();
    if (row.revoked_at) {
      // REQ-AUTH-17: token đã thu hồi bị dùng lại -> thu hồi toàn bộ phiên (B50: bỏ bước này)
      if (!bug('B50')) await revokeAllSessions(db, row.user_id);
      return { reuse: true };
    }
    if (bug('B48')) await sleep(300);
    if (new Date(row.expires_at) < new Date()) throw invalid();
    const user = (await db.query('SELECT * FROM users WHERE id=$1', [row.user_id])).rows[0];
    if (user.status === 'blocked') throw new AppError(403, 'ACCOUNT_BLOCKED', 'Tài khoản đã bị khóa. Vui lòng liên hệ hỗ trợ');
    await db.query('UPDATE refresh_tokens SET revoked_at=now() WHERE id=$1', [row.id]);
    const tokens = await issueTokenPair(db, user, { familyId: row.family_id, userAgent: req.get('User-Agent') });
    return { tokens, user };
  });
  if (result.reuse) throw invalid();
  res.json({ ...result.tokens, user: toUserDto(result.user) });
});

r.post('/logout', async (req, res) => {
  const token = req.body?.refreshToken;
  if (token) await query('UPDATE refresh_tokens SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL', [sha256(token)]);
  res.status(204).end();
});

const tokenSchema = z.object({ token: z.string({ required_error: 'token là bắt buộc' }).min(1, 'token là bắt buộc') });

r.post('/verify-email', validate(tokenSchema), async (req, res) => {
  const ok = await withTx(async (db) => {
    const t = (
      await db.query(
        "SELECT * FROM user_tokens WHERE token_hash=$1 AND type='VERIFY_EMAIL' AND used_at IS NULL AND expires_at > now() FOR UPDATE",
        [sha256(req.body.token)]
      )
    ).rows[0];
    if (!t) return false;
    await db.query('UPDATE user_tokens SET used_at=now() WHERE id=$1', [t.id]);
    await db.query('UPDATE users SET email_verified_at=COALESCE(email_verified_at, now()), updated_at=now() WHERE id=$1', [t.user_id]);
    return true;
  });
  if (!ok) throw new AppError(400, 'INVALID_TOKEN', 'Liên kết xác thực không hợp lệ hoặc đã hết hạn');
  res.json({ message: 'Xác thực email thành công' });
});

const emailOnly = z.object({ email: rules.email });

r.post('/resend-verification', authLimiter, validate(emailOnly), async (req, res) => {
  const user = (await query('SELECT * FROM users WHERE lower(email)=$1', [req.body.email])).rows[0];
  if (user && !user.email_verified_at) {
    const token = await withTx(async (db) => {
      await db.query("UPDATE user_tokens SET used_at=now() WHERE user_id=$1 AND type='VERIFY_EMAIL' AND used_at IS NULL", [user.id]);
      return createUserToken(db, user.id, 'VERIFY_EMAIL', 24 * 60);
    });
    mails.verifyEmail(user, token);
  }
  res.json({ message: 'Nếu email tồn tại và chưa xác thực, chúng tôi đã gửi lại email xác thực' });
});

r.post('/forgot-password', authLimiter, validate(emailOnly), async (req, res) => {
  const user = (await query('SELECT * FROM users WHERE lower(email)=$1', [req.body.email])).rows[0];
  if (user) {
    const token = await withTx(async (db) => {
      // REQ-AUTH-22: tối đa 3 email / giờ
      const { rows } = await db.query(
        "SELECT count(*) AS n FROM user_tokens WHERE user_id=$1 AND type='RESET_PASSWORD' AND created_at > now() - interval '1 hour'",
        [user.id]
      );
      if (rows[0].n >= 3) return null;
      await db.query("UPDATE user_tokens SET used_at=now() WHERE user_id=$1 AND type='RESET_PASSWORD' AND used_at IS NULL", [user.id]);
      return createUserToken(db, user.id, 'RESET_PASSWORD', 30);
    });
    if (token) mails.resetPassword(user, token);
  }
  res.json({ message: 'Nếu email tồn tại trong hệ thống, chúng tôi đã gửi hướng dẫn đặt lại mật khẩu' });
});

const resetSchema = z.object({
  token: z.string({ required_error: 'token là bắt buộc' }).min(1, 'token là bắt buộc'),
  newPassword: rules.password,
});

r.post('/reset-password', validate(resetSchema), async (req, res) => {
  const { token, newPassword } = req.body;
  await withTx(async (db) => {
    const usedFilter = bug('B20') ? '' : 'AND used_at IS NULL';
    const t = (
      await db.query(`SELECT * FROM user_tokens WHERE token_hash=$1 AND type='RESET_PASSWORD' ${usedFilter} AND expires_at > now() FOR UPDATE`, [sha256(token)])
    ).rows[0];
    if (!t) throw new AppError(400, 'INVALID_TOKEN', 'Liên kết không hợp lệ hoặc đã hết hạn');
    const user = (await db.query('SELECT * FROM users WHERE id=$1', [t.user_id])).rows[0];
    if (await bcrypt.compare(newPassword, user.password_hash)) {
      throw new AppError(422, 'SAME_PASSWORD', 'Mật khẩu mới không được trùng mật khẩu hiện tại');
    }
    const hash = await bcrypt.hash(newPassword, 10);
    await db.query('UPDATE users SET password_hash=$2, failed_login_count=0, locked_until=NULL, updated_at=now() WHERE id=$1', [user.id, hash]);
    if (!bug('B20')) await db.query('UPDATE user_tokens SET used_at=now() WHERE id=$1', [t.id]);
    await revokeAllSessions(db, user.id);
  });
  res.json({ message: 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập' });
});

export default r;
