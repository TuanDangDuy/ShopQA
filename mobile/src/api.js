// Lớp gọi API: tự gắn token, tự refresh khi access token hết hạn (REQ-MOB-11, 12)
import { config } from './config';
import { noteServerTime } from './serverTime';
import { expireSession, getSession, setSession } from './session';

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

/** Thông báo cụ thể của trường bị sai, nếu có */
export const errorText = (err) => err.details?.[0]?.message ?? err.message;

/** Chuỗi query chỉ gồm tham số có giá trị: API v2 từ chối tham số rỗng (REQ-APV-10) */
export const toQuery = (params) =>
  Object.entries(params)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');

/** v1 trả { error: { code, message, details } }, v2 trả application/problem+json (REQ-APV-06) */
function toApiError(status, data) {
  if (data?.error) return new ApiError(status, data.error);
  return new ApiError(status, { code: data?.code, message: data?.detail, details: data?.errors });
}

/** binary: trả { type, bytes } thay cho JSON, dùng cho ảnh cần quyền xem */
async function send(version, path, { method = 'GET', body, headers = {}, timeoutMs = config.requestTimeoutMs, binary = false } = {}, accessToken) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const json = body !== undefined && !(body instanceof FormData); // FormData tự đặt Content-Type kèm boundary
  try {
    const res = await fetch(`${config.apiUrl}/api/${version}${path}`, {
      method,
      headers: { Accept: 'application/json', ...(json && { 'Content-Type': 'application/json' }), ...(accessToken && { Authorization: `Bearer ${accessToken}` }), ...headers },
      body: json ? JSON.stringify(body) : body,
      signal: controller.signal,
    });
    noteServerTime(res.headers.get('date'));
    if (binary && res.ok) return { type: res.headers.get('content-type'), bytes: new Uint8Array(await res.arrayBuffer()) };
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

let refreshing = null;
/** Nhiều yêu cầu cùng gặp 401 dùng chung một lần refresh: gửi lại token cũ sẽ bị thu hồi mọi phiên (REQ-AUTH-17) */
function refreshSession() {
  refreshing ??= doRefresh().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function doRefresh() {
  const { refreshToken } = getSession();
  const unchanged = () => getSession()?.refreshToken === refreshToken;
  let data;
  try {
    data = await send('v1', '/auth/refresh', { method: 'POST', body: { refreshToken } });
  } catch (err) {
    // Chỉ xóa phiên khi máy chủ từ chối; mất mạng, 429 hay 5xx thì giữ lại
    if (unchanged() && err.status === 401) expireSession('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại');
    if (unchanged() && err.code === 'ACCOUNT_BLOCKED') expireSession(err.message);
    throw err;
  }
  if (unchanged()) {
    await setSession({ accessToken: data.accessToken, refreshToken: data.refreshToken, user: data.user });
  } else {
    // Người dùng đã đăng xuất trong lúc chờ: thu hồi luôn token vừa được cấp
    send('v1', '/auth/logout', { method: 'POST', body: { refreshToken: data.refreshToken } }).catch(() => {});
  }
}

async function request(version, path, options) {
  const token = getSession()?.accessToken;
  const userId = getSession()?.user.id;
  const sameUser = () => getSession()?.user.id === userId; // đăng xuất hoặc đổi tài khoản trong lúc chờ thì không gửi lại bằng token của người khác
  try {
    return await send(version, path, options, token);
  } catch (err) {
    if (!token || !sameUser()) throw err;
    if (err.code === 'ACCOUNT_BLOCKED') expireSession(err.message);
    if (err.code !== 'UNAUTHORIZED') throw err;
    // Token khác nghĩa là một yêu cầu khác vừa refresh xong, chỉ cần gửi lại
    if (getSession().accessToken === token) await refreshSession();
    if (!sameUser()) throw err;
    return send(version, path, options, getSession()?.accessToken);
  }
}

/** API v1: tài khoản, giỏ hàng, thanh toán, trả hàng… */
export const apiV1 = (path, options) => request('v1', path, options);
/** API v2: sản phẩm và đơn hàng */
export const apiV2 = (path, options) => request('v2', path, options);
