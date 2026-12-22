// Lớp gọi API: tự gắn token, tự refresh khi 401 (REQ-AUTH-18)
const API = '/api/v1';
const KEY = 'shopqa.auth';

let session = JSON.parse(localStorage.getItem(KEY) || 'null'); // { accessToken, refreshToken, user }
const listeners = new Set();

export class ApiError extends Error {
  constructor(status, error) {
    super(error?.message || `Lỗi HTTP ${status}`);
    this.status = status;
    this.code = error?.code;
    this.details = error?.details || [];
  }
  /** { field: message } */
  get fieldErrors() {
    return Object.fromEntries(this.details.map((d) => [d.field, d.message]));
  }
}

export const getSession = () => session;
export const onSessionChange = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export function setSession(next) {
  session = next;
  if (next) localStorage.setItem(KEY, JSON.stringify(next));
  else localStorage.removeItem(KEY);
  listeners.forEach((fn) => fn(session));
}

let refreshing = null;
async function refreshTokens() {
  if (!session?.refreshToken) return false;
  if (!refreshing) {
    refreshing = fetch(`${API}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    })
      .then(async (res) => {
        if (!res.ok) return false;
        const data = await res.json();
        setSession({ accessToken: data.accessToken, refreshToken: data.refreshToken, user: data.user });
        return true;
      })
      .catch(() => false)
      .finally(() => setTimeout(() => (refreshing = null), 0));
  }
  return refreshing;
}

export async function api(path, { method = 'GET', body, headers = {}, raw = false, retry = true } = {}) {
  const h = { ...headers };
  const isForm = body instanceof FormData;
  if (body !== undefined && !isForm) h['Content-Type'] = 'application/json';
  if (session?.accessToken) h.Authorization = `Bearer ${session.accessToken}`;

  const res = await fetch(API + path, { method, headers: h, body: isForm ? body : body !== undefined ? JSON.stringify(body) : undefined });

  if (res.status === 401 && retry && session?.refreshToken && !/^\/auth\/(login|register|refresh|logout|forgot-password|reset-password|verify-email|resend-verification|2fa\/verify|oauth)/.test(path)) {
    if (await refreshTokens()) return api(path, { method, body, headers, raw, retry: false });
    setSession(null);
    window.dispatchEvent(new CustomEvent('auth:expired'));
  }
  if (raw) return res;
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error);
  return data;
}

/** Tải file (CSV) có kèm token */
export async function download(path, filename) {
  const res = await api(path, { raw: true });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, data?.error);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
