import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { randomToken, sha256 } from '../utils/helpers.js';

export function signAccessToken(user, sid) {
  // sid = mã phiên (family_id của refresh token) để đánh dấu "phiên hiện tại" trong danh sách phiên
  return jwt.sign({ sub: user.id, email: user.email, role: user.role, ...(sid ? { sid } : {}) }, config.jwtSecret, { expiresIn: config.accessTtlSeconds });
}

/** Tạo refresh token mới (lưu hash trong DB). familyId giữ nguyên qua các lần rotate */
export async function issueRefreshToken(db, userId, { familyId, userAgent } = {}) {
  const token = randomToken(48);
  await db.query(
    `INSERT INTO refresh_tokens(user_id, token_hash, family_id, expires_at, user_agent)
     VALUES ($1, $2, $3, now() + ($4 || ' days')::interval, $5)`,
    [userId, sha256(token), familyId ?? crypto.randomUUID(), String(config.refreshTtlDays), userAgent ?? null]
  );
  return token;
}

export async function issueTokenPair(db, user, opts = {}) {
  const familyId = opts.familyId ?? crypto.randomUUID();
  const refreshToken = await issueRefreshToken(db, user.id, { ...opts, familyId });
  return {
    accessToken: signAccessToken(user, familyId),
    refreshToken,
    tokenType: 'Bearer',
    expiresIn: config.accessTtlSeconds,
  };
}

export const revokeAllSessions = (db, userId) =>
  db.query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id=$1 AND revoked_at IS NULL', [userId]);

/** Token một lần dùng cho xác thực email / đặt lại mật khẩu */
export async function createUserToken(db, userId, type, ttlMinutes) {
  const token = randomToken(32);
  await db.query(
    `INSERT INTO user_tokens(user_id, type, token_hash, expires_at) VALUES ($1, $2, $3, now() + ($4 || ' minutes')::interval)`,
    [userId, type, sha256(token), String(ttlMinutes)]
  );
  return token;
}

export const toUserDto = (u) => ({
  id: u.id,
  email: u.email,
  fullName: u.full_name,
  phone: u.phone,
  role: u.role,
  status: u.status,
  emailVerified: !!u.email_verified_at,
  emailVerifiedAt: u.email_verified_at,
  twoFactorEnabled: !!u.two_factor_enabled,
  createdAt: u.created_at,
});
