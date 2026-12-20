import http from 'node:http';
import { config } from './config.js';
import { bugState } from './bugs.js';
import { createApp } from './app.js';
import { ensureDatabase } from './db/reset.js';
import { attachWebSocket } from './services/ws.js';
import { startJobs } from './services/orders.js';

await ensureDatabase();
const app = createApp();
const server = http.createServer(app);
attachWebSocket(server);
startJobs();

server.listen(config.port, () => {
  const b = bugState();
  console.log(`
  ShopQA API đang chạy
  - API:       ${config.apiPublicUrl}/api/v1
  - Swagger:   ${config.apiPublicUrl}/api-docs
  - WebSocket: ws://localhost:${config.port}/ws?token=<accessToken>
  - Bug mode:  ${b.bugMode ? `BẬT (${b.enabled.join(', ')})` : 'tắt'}
  `);
});

const shutdown = () => server.close(() => process.exit(0));
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
