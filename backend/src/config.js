import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Nạp file .env ở thư mục gốc project khi chạy local (Docker đã tự nạp qua env_file)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.resolve(__dirname, '../../.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const env = process.env;
const num = (v, d) => (v === undefined || v === '' ? d : Number(v));
const bool = (v, d) => (v === undefined || v === '' ? d : ['1', 'true', 'on', 'yes'].includes(String(v).toLowerCase()));

export const config = {
  version: '1.0.0',
  port: num(env.PORT, 4000),
  databaseUrl: env.DATABASE_URL || 'postgres://shopqa:shopqa@localhost:5432/shopqa',
  appUrl: env.APP_URL || 'http://localhost:3000',
  mobileAppUrl: env.MOBILE_APP_URL || 'shopqa://',
  apiPublicUrl: env.API_PUBLIC_URL || 'http://localhost:4000',
  jwtSecret: env.JWT_SECRET || 'shopqa-dev-secret-change-me',
  accessTtlSeconds: num(env.ACCESS_TOKEN_TTL_SECONDS, 900),
  refreshTtlDays: num(env.REFRESH_TOKEN_TTL_DAYS, 7),
  paymentTimeoutMinutes: num(env.PAYMENT_TIMEOUT_MINUTES, 15),
  loginMaxFailed: num(env.LOGIN_MAX_FAILED, 5),
  loginLockMinutes: num(env.LOGIN_LOCK_MINUTES, 15),
  smtp: { host: env.SMTP_HOST || 'localhost', port: num(env.SMTP_PORT, 1025) },
  mockpay: {
    webhookSecret: env.MOCKPAY_WEBHOOK_SECRET || 'whsec_shopqa_local',
    webhookUrl: env.MOCKPAY_WEBHOOK_URL || `http://localhost:${num(env.PORT, 4000)}/api/v1/payments/webhook`,
  },
  rateLimit: {
    enabled: bool(env.RATE_LIMIT_ENABLED, true),
    authPerMin: num(env.RATE_LIMIT_AUTH_PER_MIN, 30),
    globalPerMin: num(env.RATE_LIMIT_GLOBAL_PER_MIN, 600),
  },
  testApi: { enabled: bool(env.ENABLE_TEST_API, true), key: env.TEST_API_KEY || 'qa-secret-key' },
  bugMode: (env.BUG_MODE || 'off').toLowerCase(),
  bugs: (env.BUGS || '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean),
  // API v1 của sản phẩm và đơn hàng đã có bản v2 (REQ-APV-04)
  apiV1: { deprecatedAt: new Date('2027-01-01T00:00:00Z'), sunsetAt: new Date('2027-06-30T23:59:59Z') },
  business: {
    lowStockThreshold: 5,
    shippingFee: 30000,
    freeShippingThreshold: 500000,
    codLimit: 20000000,
    maxQtyPerItem: 10,
    maxCartLines: 20,
    maxAddresses: 5,
    returnWindowDays: 7,
    maxReturnPhotos: 5,
    expressFee: 25000,
    maxShipments: 5,
    // Phí giao tiêu chuẩn theo vùng (REQ-SHP-01). Tên tỉnh/thành so khớp sau khi bỏ dấu, bỏ "TP."/"Tỉnh".
    zoneFees: { INNER: 30000, PROVINCE: 40000, REMOTE: 60000 },
    innerCities: ['ho chi minh', 'ha noi', 'da nang', 'can tho', 'hai phong'],
    remoteCities: ['cao bang', 'ha giang', 'lai chau', 'dien bien', 'son la', 'ca mau', 'bac lieu', 'kien giang', 'lai cai'],
    vatRateDefault: 10,
    vatRateBooks: 5,
    vatRateShipping: 10,
  },
};
