import { WebSocketServer } from 'ws';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { query } from '../db/pool.js';

const sockets = new Map(); // userId -> Set<ws>
const staffSockets = new Set();

export function attachWebSocket(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url, 'http://localhost');
    const token = url.searchParams.get('token');
    let user;
    try {
      const payload = jwt.verify(token ?? '', config.jwtSecret);
      user = (await query('SELECT id, role, status FROM users WHERE id=$1', [payload.sub])).rows[0];
      if (!user || user.status !== 'active') throw new Error('blocked');
    } catch {
      ws.close(4401, 'Unauthorized');
      return;
    }
    if (!sockets.has(user.id)) sockets.set(user.id, new Set());
    sockets.get(user.id).add(ws);
    if (user.role !== 'customer') staffSockets.add(ws);
    ws.isAlive = true;
    ws.send(JSON.stringify({ type: 'welcome', data: { userId: user.id, role: user.role } }));

    ws.on('pong', () => (ws.isAlive = true));
    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return ws.send(JSON.stringify({ type: 'error', data: { message: 'Tin nhắn phải là JSON' } }));
      }
      // `null` là JSON hợp lệ: không có `?.` thì một tin như vậy làm sập cả máy chủ
      if (msg?.type === 'ping') ws.send(JSON.stringify({ type: 'pong', data: { time: new Date().toISOString() } }));
      else ws.send(JSON.stringify({ type: 'error', data: { message: `Không hỗ trợ type "${msg?.type}"` } }));
    });
    ws.on('close', () => {
      sockets.get(user.id)?.delete(ws);
      staffSockets.delete(ws);
    });
  });

  // heartbeat: ngắt kết nối chết
  const timer = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30000);
  wss.on('close', () => clearInterval(timer));
  return wss;
}

export function sendToUser(userId, message) {
  const set = sockets.get(userId);
  if (!set) return;
  const data = JSON.stringify(message);
  for (const ws of set) if (ws.readyState === 1) ws.send(data);
}

export function sendToStaff(message) {
  const data = JSON.stringify(message);
  for (const ws of staffSockets) if (ws.readyState === 1) ws.send(data);
}

/** Đóng mọi kết nối của user (khi bị khóa) */
export function disconnectUser(userId) {
  for (const ws of sockets.get(userId) ?? []) ws.close(4403, 'Blocked');
}
