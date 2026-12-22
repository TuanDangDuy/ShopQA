// Cùng quy tắc và thông báo với frontend/src/utils/format.js (REQ-AUTH-01..04)
export const validators = {
  email: (v) => {
    const s = v.trim();
    if (!s) return 'Email là bắt buộc';
    if (s.length > 100) return 'Email tối đa 100 ký tự';
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? null : 'Email không đúng định dạng';
  },
  password: (v) =>
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=])[^\s]{8,32}$/.test(v)
      ? null
      : 'Mật khẩu phải từ 8–32 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt',
  fullName: (v) => (/^[\p{L} ]{2,50}$/u.test(v.trim()) ? null : 'Họ tên từ 2–50 ký tự, chỉ gồm chữ cái và khoảng trắng'),
  phone: (v) => (!v.trim() || /^0(3|5|7|8|9)\d{8}$/.test(v.trim()) ? null : 'Số điện thoại không hợp lệ'),
  length: (v, min, max, label) => (v.trim().length >= min && v.trim().length <= max ? null : `${label} từ ${min}–${max} ký tự`),
};

/** Bỏ các trường không có lỗi */
export const onlyErrors = (errors) => Object.fromEntries(Object.entries(errors).filter(([, message]) => message));
