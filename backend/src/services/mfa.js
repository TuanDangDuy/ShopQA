import crypto from 'node:crypto';
import { bug } from '../bugs.js';
import { AppError } from '../utils/errors.js';
import { randomToken, sha256, sleep } from '../utils/helpers.js';
import { matchTotp } from '../utils/totp.js';

export const CHALLENGE_TTL_SECONDS = 300;
export const MAX_CHALLENGE_ATTEMPTS = 5;
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const randomChars = (n) => Array.from(crypto.randomBytes(n), (b) => RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length]).join('');
export const newRecoveryCodes = (n = 10) => Array.from({ length: n }, () => `${randomChars(4)}-${randomChars(4)}`);
export const normalizeRecovery = (s) => String(s).replace(/[\s-]/g, '').toUpperCase();

export async function storeRecoveryCodes(db, userId, codes) {
  await db.query('DELETE FROM recovery_codes WHERE user_id=$1', [userId]);
  for (const c of codes) await db.query('INSERT INTO recovery_codes(user_id, code_hash) VALUES ($1,$2)', [userId, sha256(normalizeRecovery(c))]);
}

export const recoveryRemaining = async (db, userId) =>
  Number((await db.query('SELECT count(*) AS n FROM recovery_codes WHERE user_id=$1 AND used_at IS NULL', [userId])).rows[0].n);

/** Tạo "phiên chờ 2FA" sau khi đã đúng mật khẩu / OAuth. Trả token thô (chỉ lưu hash). */
export async function createChallenge(db, userId) {
  const token = randomToken(32);
  await db.query(`INSERT INTO auth_challenges(user_id, token_hash, expires_at) VALUES ($1,$2, now() + ($3 || ' seconds')::interval)`, [
    userId, sha256(token), String(CHALLENGE_TTL_SECONDS),
  ]);
  return { challengeToken: token, expiresIn: CHALLENGE_TTL_SECONDS };
}

/**
 * Kiểm tra yếu tố thứ hai của user: mã TOTP hoặc mã khôi phục. Chạy trong transaction `db`.
 * REQ-MFA-06 (mã TOTP chỉ dùng một lần), REQ-MFA-07 (mã khôi phục chỉ dùng một lần).
 */
export async function verifySecondFactor(db, userId, { code, recoveryCode }) {
  if (recoveryCode) {
    const row = (
      await db.query('SELECT id FROM recovery_codes WHERE user_id=$1 AND code_hash=$2 AND used_at IS NULL FOR UPDATE', [userId, sha256(normalizeRecovery(recoveryCode))])
    ).rows[0];
    if (!row) return false;
    if (!bug('B45')) await db.query('UPDATE recovery_codes SET used_at=now() WHERE id=$1', [row.id]);
    return true;
  }
  const tf = (await db.query('SELECT * FROM user_two_factor WHERE user_id=$1 AND confirmed_at IS NOT NULL FOR UPDATE', [userId])).rows[0];
  if (!tf) return false;
  const step = matchTotp(tf.secret, code, { lastUsedStep: bug('B43') ? null : tf.last_used_step });
  if (step === null) return false;
  await db.query('UPDATE user_two_factor SET last_used_step=$2, updated_at=now() WHERE user_id=$1', [userId, Math.max(step, Number(tf.last_used_step ?? 0))]);
  return true;
}

/**
 * Hoàn tất "phiên chờ 2FA". Trả { user } khi đúng. Ném lỗi sau khi đã COMMIT bộ đếm sai (REQ-MFA-05).
 */
export async function completeChallenge(withTx, token, input) {
  const invalid = () => new AppError(401, 'INVALID_CHALLENGE', 'Phiên xác thực không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại');
  const out = await withTx(async (db) => {
    const ch = (
      await db.query('SELECT * FROM auth_challenges WHERE token_hash=$1 AND used_at IS NULL AND expires_at > now() FOR UPDATE', [sha256(token)])
    ).rows[0];
    if (!ch) return { error: invalid() };
    const user = (await db.query('SELECT * FROM users WHERE id=$1', [ch.user_id])).rows[0];
    if (!user || !user.two_factor_enabled) return { error: invalid() };
    if (user.status === 'blocked') return { error: new AppError(403, 'ACCOUNT_BLOCKED', 'Tài khoản đã bị khóa. Vui lòng liên hệ hỗ trợ') };
    if (!bug('B44') && ch.attempts >= MAX_CHALLENGE_ATTEMPTS) return { error: lockedError() };
    if (bug('B44')) await sleep(0);
    const ok = await verifySecondFactor(db, user.id, input);
    if (!ok) {
      if (!bug('B44')) {
        const attempts = ch.attempts + 1;
        // đủ số lần sai: hủy hẳn phiên chờ, bắt đăng nhập lại từ đầu bằng mật khẩu
        await db.query('UPDATE auth_challenges SET attempts=$2::int, used_at = CASE WHEN $2::int >= $3::int THEN now() ELSE used_at END WHERE id=$1', [ch.id, attempts, MAX_CHALLENGE_ATTEMPTS]);
        if (attempts >= MAX_CHALLENGE_ATTEMPTS) return { error: lockedError() };
      }
      return { error: new AppError(401, 'INVALID_TWO_FACTOR_CODE', input.recoveryCode ? 'Mã khôi phục không đúng' : 'Mã xác thực không đúng hoặc đã hết hạn') };
    }
    await db.query('UPDATE auth_challenges SET used_at=now() WHERE id=$1', [ch.id]);
    await db.query('UPDATE users SET failed_login_count=0, locked_until=NULL, last_login_at=now() WHERE id=$1', [user.id]);
    return { user, method: input.recoveryCode ? 'recovery' : 'totp' };
  });
  if (out.error) throw out.error;
  return out;
}

const lockedError = () =>
  new AppError(423, 'TWO_FACTOR_LOCKED', `Nhập sai mã quá ${MAX_CHALLENGE_ATTEMPTS} lần. Vui lòng đăng nhập lại bằng mật khẩu`);
