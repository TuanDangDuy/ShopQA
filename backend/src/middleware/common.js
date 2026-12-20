import crypto from 'node:crypto';
import multer from 'multer';
import { rateLimit, MemoryStore } from 'express-rate-limit';
import { config } from '../config.js';
import { bug } from '../bugs.js';
import { AppError } from '../utils/errors.js';

export function requestId(req, res, next) {
  req.id = req.get('X-Request-Id') || crypto.randomUUID();
  res.set('X-Request-Id', req.id);
  next();
}

// ---------- Rate limit (REQ-SEC-03) ----------
const stores = [];
const isTestTraffic = (req) => config.testApi.enabled && req.get('X-Test-Key') === config.testApi.key;

function makeLimiter(limit) {
  const store = new MemoryStore();
  stores.push(store);
  return rateLimit({
    windowMs: 60 * 1000,
    limit,
    store,
    standardHeaders: 'draft-6',
    legacyHeaders: false,
    validate: { xForwardedForHeader: false, trustProxy: false },
    skip: (req) => !config.rateLimit.enabled || isTestTraffic(req),
    handler: (req, res) => {
      const retry = Math.max(1, Math.ceil(((req.rateLimit?.resetTime?.getTime?.() ?? Date.now() + 60000) - Date.now()) / 1000));
      res.set('Retry-After', String(retry));
      res.status(429).json({
        error: { code: 'RATE_LIMITED', message: `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${retry} giây` },
        requestId: req.id,
      });
    },
  });
}

export const authLimiter = makeLimiter(config.rateLimit.authPerMin);
export const globalLimiter = makeLimiter(config.rateLimit.globalPerMin);
export const resetRateLimits = () => stores.forEach((s) => s.resetAll());

// ---------- Error handler (REQ-SEC-01, 02) ----------
export function notFoundHandler(req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `Không tìm thấy API ${req.method} ${req.path}` }, requestId: req.id });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) }, requestId: req.id });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Body không phải JSON hợp lệ' }, requestId: req.id });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Dữ liệu gửi lên quá lớn' }, requestId: req.id });
  }
  if (err instanceof multer.MulterError) {
    const tooBig = req.originalUrl.includes('/playground/') ? 'File tối đa 5MB' : 'Ảnh tối đa 2MB';
    const message = err.code === 'LIMIT_FILE_SIZE' ? tooBig : `Upload lỗi: ${err.message}`;
    return res.status(400).json({ error: { code: 'INVALID_FILE', message }, requestId: req.id });
  }
  if (/Unexpected end of form|Malformed part header|Multipart: Boundary not found|Unexpected end of multipart/i.test(err.message ?? '')) {
    return res.status(400).json({ error: { code: 'INVALID_FILE', message: 'Dữ liệu multipart không hợp lệ' }, requestId: req.id });
  }
  console.error(`[error] ${req.method} ${req.originalUrl} (${req.id}):`, err.message);
  const body = { error: { code: 'INTERNAL_ERROR', message: 'Đã có lỗi xảy ra, vui lòng thử lại sau' }, requestId: req.id };
  if (bug('B30')) {
    body.error.debug = { message: err.message, detail: err.detail, sql: err.sql, stack: err.stack?.split('\n').slice(0, 8) };
  }
  res.status(500).json(body);
}
