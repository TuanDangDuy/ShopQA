import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';
import { config } from './config.js';
import { apiVersion, errorHandler, globalLimiter, notFoundHandler, requestId } from './middleware/common.js';
import { asyncRouter } from './utils/errors.js';
import { handleWebhook } from './services/payments.js';
import authRoutes from './routes/auth.js';
import securityRoutes from './routes/security.js';
import checkoutRoutes from './routes/checkout.js';
import mockGoogle from './mockgoogle/router.js';
import userRoutes from './routes/users.js';
import catalogRoutes from './routes/catalog.js';
import cartRoutes from './routes/cart.js';
import orderRoutes from './routes/orders.js';
import returnRoutes from './routes/returns.js';
import adminReturns from './routes/admin/returns.js';
import flashRoutes from './routes/flash.js';
import adminFlash from './routes/admin/flash.js';
import miscRoutes from './routes/misc.js';
import adminProducts from './routes/admin/products.js';
import adminOrders from './routes/admin/orders.js';
import adminCoupons from './routes/admin/coupons.js';
import adminUsers from './routes/admin/users.js';
import adminStats from './routes/admin/stats.js';
import adminAudit from './routes/admin/audit.js';
import v2Products from './routes/v2/products.js';
import v2Orders from './routes/v2/orders.js';
import mockpay from './mockpay/router.js';
import { UPLOAD_DIR } from './routes/admin/products.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestId);
  app.use(apiVersion);
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: [config.appUrl, 'http://localhost:5173', 'http://127.0.0.1:3000'],
      credentials: true,
      exposedHeaders: ['X-Request-Id', 'Idempotent-Replayed', 'Retry-After', 'RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset', 'Content-Disposition', 'API-Version', 'Deprecation', 'Sunset', 'Link', 'Location'],
    })
  );
  app.use((req, res, next) => {
    const t = Date.now();
    res.on('finish', () => {
      if (req.path !== '/api/v1/health') console.log(`${new Date().toISOString()} ${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - t}ms`);
    });
    next();
  });

  // Webhook cần raw body để kiểm tra chữ ký -> đặt trước express.json
  const webhook = asyncRouter();
  webhook.post('/api/v1/payments/webhook', express.raw({ type: '*/*', limit: '100kb' }), async (req, res) => {
    res.json(await handleWebhook(req.headers, req.body));
  });
  app.use(webhook);

  app.use(express.json({ limit: '200kb' }));
  app.use('/api', globalLimiter);

  // Tài liệu API
  const readSpec = (file) => YAML.parse(fs.readFileSync(path.join(__dirname, file), 'utf8'));
  const spec = readSpec('openapi.yaml');
  const specV2 = readSpec('openapi-v2.yaml');
  app.get('/api-docs.json', (req, res) => res.json(spec));
  app.get('/api-docs-v2.json', (req, res) => res.json(specV2));
  // swagger-ui-express chèn spec vào JS bằng String.replace nên "$`", "$'", "$&" trong mô tả (ví dụ regex ...$`) bị
  // hiểu là mẫu thay thế và làm hỏng trang. Nhân đôi "$" để nó được trả về đúng nguyên văn.
  // Dùng serveFiles (không dùng serve) vì serve giữ chung một spec cho mọi trang tài liệu.
  const docs = (route, doc, customSiteTitle) => {
    const uiSpec = JSON.parse(JSON.stringify(doc).replace(/\$/g, '$$$$'));
    const opts = { customSiteTitle, swaggerOptions: { persistAuthorization: true } };
    app.use(route, swaggerUi.serveFiles(uiSpec, opts), swaggerUi.setup(uiSpec, opts));
  };
  docs('/api-docs/v2', specV2, 'ShopQA API v2');
  docs('/api-docs', spec, 'ShopQA API');

  app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '1h' }));
  app.use('/mockpay', mockpay);
  app.use('/mock-google', mockGoogle);

  const api = express.Router();
  api.use('/auth', authRoutes);
  api.use('/auth', securityRoutes);
  api.use(userRoutes);
  api.use(catalogRoutes);
  api.use(flashRoutes);
  api.use(checkoutRoutes);
  api.use(cartRoutes);
  api.use(orderRoutes);
  api.use(returnRoutes);
  api.use(adminProducts);
  api.use(adminOrders);
  api.use(adminReturns);
  api.use(adminFlash);
  api.use(adminCoupons);
  api.use(adminUsers);
  api.use(adminStats);
  api.use(adminAudit);
  api.use(miscRoutes);
  app.use('/api/v1', api);

  const apiV2 = express.Router();
  apiV2.use(v2Products);
  apiV2.use(v2Orders);
  app.use('/api/v2', apiV2);

  app.get('/', (req, res) =>
    res.json({ name: 'ShopQA API', version: config.version, docs: `${config.apiPublicUrl}/api-docs`, health: `${config.apiPublicUrl}/api/v1/health`, frontend: config.appUrl })
  );
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
