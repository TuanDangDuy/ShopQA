import express from 'express';

export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const E = {
  badRequest: (message, details, code = 'VALIDATION_ERROR') => new AppError(400, code, message, details),
  unauthorized: () => new AppError(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập'),
  forbidden: () => new AppError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này'),
  notFound: (message = 'Không tìm thấy dữ liệu') => new AppError(404, 'NOT_FOUND', message),
  conflict: (code, message) => new AppError(409, code, message),
  rule: (code, message) => new AppError(422, code, message),
};

const wrap = (h) => (req, res, next) => {
  try {
    const p = h(req, res, next);
    if (p && typeof p.catch === 'function') p.catch(next);
  } catch (err) {
    next(err);
  }
};

/** Router của Express 4 nhưng tự bắt lỗi của handler async */
export function asyncRouter() {
  const r = express.Router();
  for (const m of ['get', 'post', 'put', 'patch', 'delete']) {
    const orig = r[m].bind(r);
    r[m] = (path, ...handlers) => orig(path, ...handlers.flat().map((h) => (typeof h === 'function' && h.length < 4 ? wrap(h) : h)));
  }
  return r;
}
