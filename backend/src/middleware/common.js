import crypto from 'node:crypto';
import multer from 'multer';
import { rateLimit, MemoryStore } from 'express-rate-limit';
import { config } from '../config.js';
import { bug } from '../bugs.js';
import { AppError } from '../utils/errors.js';

const isV2 = (req) => /^\/api\/v2(?=[/?]|$)/i.test(req.originalUrl);

// Các API v1 đã có bản v2 (REQ-APV-04)
const SUCCEEDED = [
  ['GET', /^\/api\/v1(\/(?:products|orders)(?:\/[^/]+)?)\/?$/i],
  ['POST', /^\/api\/v1(\/orders(?:\/[^/]+\/cancel)?)\/?$/i],
];

/** Header API-Version, và Deprecation / Sunset / Link cho API v1 đã có bản v2 (REQ-APV-02, 04) */
export function apiVersion(req, res, next) {
  const v = req.path.match(/^\/api\/v([12])(?=\/|$)/i)?.[1];
  if (v) res.set('API-Version', v);
  const method = req.method === 'HEAD' ? 'GET' : req.method;
  const hit = SUCCEEDED.filter(([m]) => m === method).map(([, re]) => req.path.match(re)).find(Boolean);
  if (hit) {
    res.set('Deprecation', `@${config.apiV1.deprecatedAt.getTime() / 1000}`);
    res.set('Sunset', config.apiV1.sunsetAt.toUTCString());
    res.set('Link', `</api/v2${hit[1].replace(/[<>"]/g, encodeURIComponent)}>; rel="successor-version"`);
  }
  next();
}

const TITLES = { 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict', 413: 'Content Too Large', 422: 'Unprocessable Content', 429: 'Too Many Requests', 500: 'Internal Server Error' };

/** Trả lỗi theo định dạng của phiên bản đang gọi: v1 REQ-SEC-01, v2 REQ-APV-06 */
function sendError(req, res, status, { code, message, details, debug }) {
  if (isV2(req) && !(bug('B59') && status === 404)) {
    // Phải dùng res.json: idempotency() bọc hàm này để giải phóng khóa khi yêu cầu lỗi (REQ-ORD-08)
    return res.status(status).type('application/problem+json').json({
      type: `urn:shopqa:error:${code.toLowerCase().replaceAll('_', '-')}`,
      title: TITLES[status] ?? 'Error',
      status,
      detail: message,
      code,
      errors: details ?? [],
      requestId: req.id,
      ...(debug ? { debug } : {}),
    });
  }
  return res.status(status).json({ error: { code, message, ...(details ? { details } : {}), ...(debug ? { debug } : {}) }, requestId: req.id });
}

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
      sendError(req, res, 429, { code: 'RATE_LIMITED', message: `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${retry} giây` });
    },
  });
}

export const authLimiter = makeLimiter(config.rateLimit.authPerMin);
export const globalLimiter = makeLimiter(config.rateLimit.globalPerMin);
export const resetRateLimits = () => stores.forEach((s) => s.resetAll());

// ---------- Error handler (REQ-SEC-01, 02) ----------
export function notFoundHandler(req, res) {
  sendError(req, res, 404, { code: 'NOT_FOUND', message: `Không tìm thấy API ${req.method} ${req.path}` });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return sendError(req, res, err.status, err);
  }
  if (err.type === 'entity.parse.failed') {
    return sendError(req, res, 400, { code: 'INVALID_JSON', message: 'Body không phải JSON hợp lệ' });
  }
  if (err.type === 'entity.too.large') {
    return sendError(req, res, 413, { code: 'PAYLOAD_TOO_LARGE', message: 'Dữ liệu gửi lên quá lớn' });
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
  const body = { code: 'INTERNAL_ERROR', message: 'Đã có lỗi xảy ra, vui lòng thử lại sau' };
  if (bug('B30')) {
    body.debug = { message: err.message, detail: err.detail, sql: err.sql, stack: err.stack?.split('\n').slice(0, 8) };
  }
  sendError(req, res, 500, body);
}
