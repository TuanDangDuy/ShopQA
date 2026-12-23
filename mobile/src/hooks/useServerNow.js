import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { apiV1 } from '../api';
import { msToNextSecond, serverNow } from '../serverTime';

const listeners = new Set();
let timer;

/** Mọi đếm ngược dùng chung một đồng hồ, gọi đúng lúc sang giây mới để không bị nhảy số */
function tick() {
  listeners.forEach((notify) => notify());
  timer = setTimeout(tick, msToNextSecond());
}

// Đồng hồ chạy của máy có thể dừng khi máy ngủ: mở lại app thì hỏi lại giờ máy chủ, api.js tự ghi nhận
AppState.addEventListener('change', (state) => {
  if (state === 'active' && listeners.size) apiV1('/health').catch(() => {});
});

function subscribe(notify) {
  listeners.add(notify);
  if (listeners.size === 1) timer = setTimeout(tick, msToNextSecond());
  return () => {
    listeners.delete(notify);
    if (!listeners.size) clearTimeout(timer);
  };
}

const idle = () => () => {};
const zero = () => 0;

/** Giờ máy chủ, cập nhật mỗi giây khi enabled */
export const useServerNow = (enabled = true) => useSyncExternalStore(enabled ? subscribe : idle, enabled ? serverNow : zero);
