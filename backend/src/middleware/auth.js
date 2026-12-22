import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { query } from '../db/pool.js';
import { AppError, E } from '../utils/errors.js';

async function loadUser(req) {
  const h = req.get('Authorization') || '';
  if (!h.startsWith('Bearer ')) return null;
  let payload;
  try {
    payload = jwt.verify(h.slice(7).trim(), config.jwtSecret);
  } catch {
    throw E.unauthorized();
  }
  // REQ-RBAC-03: kiểm tra trạng thái/vai trò ở mỗi request
  const user = (await query('SELECT id, email, full_name, phone, role, status, email_verified_at, password_hash, password_set, two_factor_enabled FROM users WHERE id=$1', [payload.sub])).rows[0];
  if (!user) throw E.unauthorized();
  user.sid = payload.sid ?? null;
  if (user.status === 'blocked') throw new AppError(403, 'ACCOUNT_BLOCKED', 'Tài khoản đã bị khóa. Vui lòng liên hệ hỗ trợ');
  return user;
}

export const requireAuth = (req, res, next) => {
  loadUser(req)
    .then((user) => {
      if (!user) throw E.unauthorized();
      req.user = user;
      next();
    })
    .catch(next);
};

export const optionalAuth = (req, res, next) => {
  loadUser(req)
    .then((user) => {
      req.user = user;
      next();
    })
    .catch(() => next());
};

export const requireRole =
  (...roles) =>
  (req, res, next) =>
    roles.includes(req.user?.role) ? next() : next(E.forbidden());
