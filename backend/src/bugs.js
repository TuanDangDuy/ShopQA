import { config } from './config.js';

// Danh sách mã lỗi cố ý. Mô tả chi tiết nằm ở docs/BUGS_ANSWER_KEY.md (đừng xem trước khi tự tìm!)
export const ALL_BUGS = Array.from({ length: 50 }, (_, i) => `B${String(i + 1).padStart(2, '0')}`);

// Các lỗi nằm ở Frontend: FE đọc danh sách này qua GET /api/v1/config
export const UI_BUGS = ['B01', 'B02', 'B03', 'B04', 'B06', 'B22', 'B27'];

const enabled = new Set();

function initFromEnv() {
  enabled.clear();
  if (config.bugMode === 'on') ALL_BUGS.forEach((b) => enabled.add(b));
  config.bugs.filter((b) => ALL_BUGS.includes(b)).forEach((b) => enabled.add(b));
}
initFromEnv();

/** true nếu lỗi `id` đang bật */
export const bug = (id) => enabled.has(id);

export function bugState() {
  return {
    bugMode: enabled.size > 0,
    enabled: [...enabled].sort(),
    available: ALL_BUGS,
  };
}

/**
 * mode: 'on' | 'off' | 'env' ; enable / disable: mảng mã lỗi
 */
export function setBugs({ mode, enable = [], disable = [] } = {}) {
  if (mode === 'on') ALL_BUGS.forEach((b) => enabled.add(b));
  if (mode === 'off') enabled.clear();
  if (mode === 'env') initFromEnv();
  enable.map((b) => String(b).toUpperCase()).filter((b) => ALL_BUGS.includes(b)).forEach((b) => enabled.add(b));
  disable.map((b) => String(b).toUpperCase()).forEach((b) => enabled.delete(b));
  return bugState();
}

export function uiBugsEnabled() {
  return UI_BUGS.filter((b) => enabled.has(b));
}
