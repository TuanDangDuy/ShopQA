// Lớp gọi API. Đăng nhập và tự refresh token sẽ thêm cùng phần tài khoản.
import { config } from './config';

export class ApiError extends Error {
  constructor(status, { code, message, details } = {}) {
    super(message || `Lỗi HTTP ${status}`);
    this.name = 'ApiError';
    this.status = status; // 0: chưa nhận được phản hồi từ máy chủ
    this.code = code;
    this.details = details || [];
  }
  /** { field: message } */
  get fieldErrors() {
    return Object.fromEntries(this.details.map((d) => [d.field, d.message]));
  }
}

/** v1 trả { error: { code, message, details } }, v2 trả application/problem+json (REQ-APV-06) */
function toApiError(status, data) {
  if (data?.error) return new ApiError(status, data.error);
  return new ApiError(status, { code: data?.code, message: data?.detail, details: data?.errors });
}

async function request(version, path, { method = 'GET', body, headers = {} } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  try {
    const res = await fetch(`${config.apiUrl}/api/${version}${path}`, {
      method,
      headers: { Accept: 'application/json', ...(body !== undefined && { 'Content-Type': 'application/json' }), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      if (res.ok) throw new ApiError(res.status, { code: 'INVALID_RESPONSE', message: 'Máy chủ trả về dữ liệu không hợp lệ' });
    }
    if (!res.ok) throw toApiError(res.status, data);
    return data;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (controller.signal.aborted) throw new ApiError(0, { code: 'TIMEOUT', message: 'Máy chủ phản hồi quá lâu. Vui lòng thử lại' });
    throw new ApiError(0, { code: 'NETWORK_ERROR', message: 'Không kết nối được máy chủ. Vui lòng kiểm tra mạng và thử lại' });
  } finally {
    clearTimeout(timer);
  }
}

/** API v1: tài khoản, giỏ hàng, thanh toán, trả hàng… */
export const apiV1 = (path, options) => request('v1', path, options);
/** API v2: sản phẩm và đơn hàng */
export const apiV2 = (path, options) => request('v2', path, options);
