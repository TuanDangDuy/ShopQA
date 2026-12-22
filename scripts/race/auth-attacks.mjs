#!/usr/bin/env node
// Luyện test bảo mật luồng đăng nhập nâng cao: chạy các "đòn tấn công" và báo cáo cái nào lọt qua.
// Không cần cài thêm gói nào (Node 18+). Dùng:
//   node scripts/race/auth-attacks.mjs [--only refresh|replay|brute|oauth|takeover|reuse] [--base http://localhost:4000] [--key qa-secret-key]
// Mỗi đòn in "AN TOÀN" khi hệ thống chặn đúng SPEC mục 22, hoặc "LỌT QUA" khi có lỗ hổng.
// Bật từng lỗi để thấy kết quả đổi: PUT /test/bugs {"enable":["B48"]} (refresh song song), B43 (replay TOTP), B44 (brute force),
// B46 (OAuth state), B47 (chiếm tài khoản qua email chưa xác minh), B50 (reuse không thu hồi phiên).
const arg = (n, d) => {
  const i = process.argv.indexOf('--' + n);
  return i > -1 ? process.argv[i + 1] : d;
};
const ORIGIN = arg('base', 'http://localhost:4000');
const BASE = `${ORIGIN}/api/v1`;
const KEY = arg('key', 'qa-secret-key');
const ONLY = arg('only', null);

const call = async (method, path, body, token) => {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Test-Key': KEY, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json().catch(() => null) };
};
let n = 0;
const newUser = async (extra = {}) => {
  const email = `atk.${Date.now()}.${++n}@shopqa.test`;
  const r = await call('POST', '/test/users', { email, fullName: 'Nan Nhan', ...extra });
  return { email, password: 'Customer@123', ...r.data };
};
const login = (u) => call('POST', '/auth/login', { email: u.email, password: u.password });
const totp = async (email, off = 0) => (await call('GET', `/test/users/${encodeURIComponent(email)}/totp?offset=${off}`)).data.code;
const verdict = (name, leaked, detail) => console.log(`${leaked ? '🔴 LỌT QUA' : '🟢 AN TOÀN '} ${name}\n     ${detail}`);

const attacks = {
  // 5 yêu cầu refresh cùng lúc với một refresh token: chỉ được 1 cái thành công (REQ-MFA-15)
  async refresh() {
    const u = await newUser();
    const t = (await login(u)).data;
    const rs = await Promise.all(Array.from({ length: 8 }, () => call('POST', '/auth/refresh', { refreshToken: t.refreshToken })));
    const ok = rs.filter((r) => r.status === 200).length;
    verdict('Refresh song song cùng một token (B48)', ok > 1, `${ok}/8 yêu cầu được cấp token mới (đúng: tối đa 1). Mã trả về: ${rs.map((r) => r.status).join(' ')}`);
  },
  // dùng lại mã TOTP đã dùng (REQ-MFA-06)
  async replay() {
    const u = await newUser({ twoFactor: true });
    const code = await totp(u.email);
    const a = await call('POST', '/auth/2fa/verify', { challengeToken: (await login(u)).data.challengeToken, code });
    const b = await call('POST', '/auth/2fa/verify', { challengeToken: (await login(u)).data.challengeToken, code });
    verdict('Replay mã TOTP đã dùng (B43)', a.status === 200 && b.status === 200, `lần 1: ${a.status}, dùng lại cùng mã: ${b.status} (đúng: 401)`);
    const r1 = u.twoFactor.recoveryCodes[0];
    const c = await call('POST', '/auth/2fa/verify', { challengeToken: (await login(u)).data.challengeToken, recoveryCode: r1 });
    const d = await call('POST', '/auth/2fa/verify', { challengeToken: (await login(u)).data.challengeToken, recoveryCode: r1 });
    verdict('Dùng lại mã khôi phục (B45)', c.status === 200 && d.status === 200, `lần 1: ${c.status}, dùng lại: ${d.status} (đúng: 401)`);
  },
  // đoán mã 6 chữ số: bao nhiêu lần thử trước khi bị chặn (REQ-MFA-05)
  async brute() {
    const u = await newUser({ twoFactor: true });
    const ch = (await login(u)).data.challengeToken;
    let locked = 0;
    for (let i = 1; i <= 30; i++) {
      const r = await call('POST', '/auth/2fa/verify', { challengeToken: ch, code: String(100000 + i) });
      if (r.status === 423) { locked = i; break; }
    }
    verdict('Đoán mã 2FA không giới hạn (B44)', !locked, locked ? `bị khóa sau ${locked} lần sai (đúng: 5)` : '30 lần sai liên tiếp vẫn không bị khóa. 10^6 khả năng, kẻ tấn công thử hết được');
  },
  // OAuth: callback không có state hợp lệ (CSRF đăng nhập) (REQ-MFA-11)
  async oauth() {
    const g = (await call('GET', '/auth/oauth/google/url')).data;
    const q = Object.fromEntries(new URL(g.url).searchParams);
    const r = await fetch(`${ORIGIN}/mock-google/authorize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ ...q, decision: 'allow', email: `evil.${Date.now()}@gmail.test`, name: 'Ke Tan Cong', verified: '1' }),
      redirect: 'manual',
    });
    const code = new URL(r.headers.get('location')).searchParams.get('code');
    const cb = await call('POST', '/auth/oauth/google/callback', { code, state: 'state-do-ke-tan-cong-tu-nghi-ra' });
    verdict('OAuth callback với state giả (B46)', cb.status === 200, `HTTP ${cb.status} (đúng: 400 INVALID_OAUTH_STATE). Kẻ tấn công ép nạn nhân đăng nhập vào tài khoản của kẻ tấn công`);
    const bad = await fetch(`${g.url.replace(/redirect_uri=[^&]+/, 'redirect_uri=' + encodeURIComponent('http://localhost:3000.evil.test/oauth/callback'))}`);
    verdict('redirect_uri chỉ trùng tiền tố (B49)', bad.status === 200, `trang MockGoogle trả HTTP ${bad.status} (đúng: 400). Code ủy quyền có thể bị chuyển tới tên miền của kẻ tấn công`);
  },
  // chiếm tài khoản: Google "chưa xác minh" email của nạn nhân (REQ-MFA-12)
  async takeover() {
    const victim = await newUser();
    const g = (await call('GET', '/auth/oauth/google/url')).data;
    const q = Object.fromEntries(new URL(g.url).searchParams);
    const r = await fetch(`${ORIGIN}/mock-google/authorize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ ...q, decision: 'allow', email: victim.email, name: 'Ke Tan Cong' }), // không gửi verified
      redirect: 'manual',
    });
    const u = new URL(r.headers.get('location'));
    const cb = await call('POST', '/auth/oauth/google/callback', { code: u.searchParams.get('code'), state: u.searchParams.get('state') });
    verdict('Chiếm tài khoản bằng email Google chưa xác minh (B47)', cb.status === 200 && !!cb.data?.accessToken, `HTTP ${cb.status}${cb.data?.error ? ' ' + cb.data.error.code : ''} (đúng: 403 OAUTH_EMAIL_NOT_VERIFIED)`);
  },
  // reuse detection: kẻ trộm dùng token cũ thì mọi phiên phải bị thu hồi (REQ-AUTH-17)
  async reuse() {
    const u = await newUser();
    const t0 = (await login(u)).data;
    const t1 = (await call('POST', '/auth/refresh', { refreshToken: t0.refreshToken })).data; // người dùng thật refresh
    await call('POST', '/auth/refresh', { refreshToken: t0.refreshToken }); // kẻ trộm dùng token cũ
    const after = await call('POST', '/auth/refresh', { refreshToken: t1.refreshToken });
    verdict('Reuse token cũ phải thu hồi cả phiên (B50)', after.status === 200, `token mới nhất sau khi bị reuse: HTTP ${after.status} (đúng: 401)`);
  },
};

console.log('Kiểm tra bảo mật luồng đăng nhập nâng cao (SPEC mục 22)\n');
await call('POST', '/test/reset');
for (const [k, fn] of Object.entries(attacks)) if (!ONLY || ONLY === k) await fn();
