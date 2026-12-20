import crypto from 'node:crypto';

export const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('hex');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 1250000 -> "1.250.000 ₫" */
export const formatVnd = (n) => `${Number(n).toLocaleString('vi-VN')} ₫`;

/** Ngày theo giờ Việt Nam dạng yyMMdd (dùng cho mã đơn) */
export function vnDateCode(date = new Date()) {
  const s = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(date); // 2026-12-19
  return s.slice(2).replaceAll('-', '');
}

/** Ngày theo giờ Việt Nam dạng YYYY-MM-DD */
export const vnDate = (date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(date);

export const STATUS_LABELS = {
  PENDING_PAYMENT: 'Chờ thanh toán',
  CONFIRMED: 'Đã xác nhận',
  SHIPPING: 'Đang giao',
  DELIVERED: 'Đã giao',
  CANCELLED: 'Đã hủy',
};

/** "Nguyễn Văn An" -> "Nguyễn V***" */
export function maskName(name = '') {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return `${parts[0].charAt(0)}***`;
  return `${parts[0]} ${parts[1].charAt(0)}***`;
}

export function slugify(s) {
  return String(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 200);
}

/** Escape ký tự đặc biệt của LIKE để tìm kiếm "%" hoặc "_" theo nghĩa đen */
export const escapeLike = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
