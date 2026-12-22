export const STATUS_LABELS = {
  PENDING_PAYMENT: 'Chờ thanh toán',
  CONFIRMED: 'Đã xác nhận',
  SHIPPING: 'Đang giao',
  DELIVERED: 'Đã giao',
  CANCELLED: 'Đã hủy',
};

export const PAYMENT_LABELS = {
  COD: 'Thanh toán khi nhận hàng (COD)',
  CARD: 'Thẻ tín dụng/ghi nợ (MockPay)',
};

export const PAYMENT_STATUS_LABELS = {
  PENDING: 'Đang chờ',
  SUCCEEDED: 'Thành công',
  FAILED: 'Thất bại',
  REFUNDED: 'Đã hoàn tiền',
  PARTIALLY_REFUNDED: 'Đã hoàn một phần',
};

export const RETURN_STATUS_LABELS = {
  REQUESTED: 'Chờ duyệt',
  APPROVED: 'Đã duyệt, chờ nhận hàng',
  REJECTED: 'Bị từ chối',
  CANCELLED: 'Khách đã hủy',
  REFUNDING: 'Đang hoàn tiền',
  REFUNDED: 'Đã hoàn tiền',
  REFUND_FAILED: 'Hoàn tiền thất bại',
};

export const RETURN_REASON_LABELS = {
  DEFECTIVE: 'Sản phẩm lỗi',
  WRONG_ITEM: 'Giao sai sản phẩm',
  NOT_AS_DESCRIBED: 'Không đúng mô tả',
  CHANGED_MIND: 'Đổi ý',
};

/** 1250000 -> "1.250.000 ₫". commaStyle dùng cho lỗi cố ý B04 */
export function formatVnd(n, commaStyle = false) {
  const num = Number(n || 0);
  const s = Math.abs(num)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, commaStyle ? ',' : '.');
  return `${num < 0 ? '-' : ''}${s} ₫`;
}

/** ISO -> "dd/MM/yyyy HH:mm" theo giờ Việt Nam (hoặc UTC khi bật lỗi B06) */
export function formatDateTime(iso, utc = false) {
  if (!iso) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: utc ? 'UTC' : 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(iso));
  const g = (t) => parts.find((p) => p.type === t)?.value;
  return `${g('day')}/${g('month')}/${g('year')} ${g('hour')}:${g('minute')}`;
}

export const formatDate = (iso) => formatDateTime(iso).slice(0, 10);

export const todayVn = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());

export const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(16).slice(2)}`);

// Quy tắc kiểm tra phía FE (giống REQ-AUTH-01..04)
export const validators = {
  email: (v) => {
    const s = (v || '').trim();
    if (!s) return 'Email là bắt buộc';
    if (s.length > 100) return 'Email tối đa 100 ký tự';
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? null : 'Email không đúng định dạng';
  },
  password: (v) =>
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=])[^\s]{8,32}$/.test(v || '')
      ? null
      : 'Mật khẩu phải từ 8–32 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt',
  fullName: (v) => (/^[\p{L} ]{2,50}$/u.test((v || '').trim()) ? null : 'Họ tên từ 2–50 ký tự, chỉ gồm chữ cái và khoảng trắng'),
  phone: (v, required = false) => {
    const s = (v || '').trim();
    if (!s) return required ? 'Số điện thoại là bắt buộc' : null;
    return /^0(3|5|7|8|9)\d{8}$/.test(s) ? null : 'Số điện thoại không hợp lệ';
  },
};
