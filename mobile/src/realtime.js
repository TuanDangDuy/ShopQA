// Nhận sự kiện của máy chủ qua WebSocket (REQ-NTF-03, 04; REQ-MOB-65..67)
import { apiV1 } from './api';
import { config } from './config';
import { getSession } from './session';

const RETRY_MIN_MS = 1000;
const RETRY_MAX_MS = 10000;
const PING_MS = 25000;
const PONG_TIMEOUT_MS = 10000;

const listeners = new Set();

/** fn({ type, data }). Ngoài các type của máy chủ còn có `resync`: vừa nối lại, có thể đã lỡ sự kiện */
export function onRealtime(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const emit = (message) => listeners.forEach((fn) => fn(message));

/** Giữ kết nối cho tới khi gọi hàm trả về. missed: trước đó đã ngắt nên cần đồng bộ lại ngay khi nối được */
export function connectRealtime(missed) {
  let stopped = false;
  let socket = null;
  let timer = null; // chờ nối lại, hoặc nhịp kiểm tra khi đang nối
  let delay = RETRY_MIN_MS;

  const retry = () => {
    clearTimeout(timer);
    timer = setTimeout(open, delay);
    delay = Math.min(delay * 2, RETRY_MAX_MS);
  };

  const drop = (ws) => {
    if (ws !== socket) return;
    socket = null;
    missed = true;
    ws.close();
    if (!stopped) retry();
  };

  // Mất Wi-Fi thì kết nối có thể chết mà không có sự kiện nào: hỏi định kỳ, không ai trả lời là đứt
  const watch = (ws) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      ws.send(JSON.stringify({ type: 'ping' }));
      timer = setTimeout(() => drop(ws), PONG_TIMEOUT_MS);
    }, PING_MS);
  };

  function open() {
    const token = getSession()?.accessToken;
    if (stopped || !token) return;
    const ws = new WebSocket(`${config.apiUrl.replace(/^http/, 'ws')}/ws?token=${encodeURIComponent(token)}`);
    socket = ws;
    timer = setTimeout(() => drop(ws), config.requestTimeoutMs);

    // Android bỏ qua close() khi còn đang nối: kết nối đã bỏ mà vẫn mở được thì đóng tại đây
    ws.onopen = () => {
      if (ws !== socket) ws.close();
    };
    ws.onmessage = ({ data }) => {
      if (ws !== socket) return;
      watch(ws);
      const message = JSON.parse(data);
      if (message.type !== 'welcome') return emit(message);
      delay = RETRY_MIN_MS;
      if (missed) emit({ type: 'resync' });
      missed = false;
    };
    ws.onclose = async ({ code }) => {
      // 4401: token hết hạn, 4403: tài khoản bị khóa. Một lời gọi API bất kỳ sẽ refresh token hoặc kết thúc phiên
      if (ws === socket && (code === 4401 || code === 4403)) await apiV1('/users/me').catch(() => {});
      drop(ws);
    };
  }

  open();
  return () => {
    stopped = true;
    clearTimeout(timer);
    socket?.close();
    socket = null;
  };
}
