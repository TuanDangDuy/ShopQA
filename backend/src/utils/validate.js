import { z } from 'zod';
import { E } from './errors.js';

// Thông báo lỗi mặc định bằng tiếng Việt cho zod
z.setErrorMap((issue, ctx) => {
  switch (issue.code) {
    case 'invalid_type':
      if (issue.received === 'undefined' || issue.received === 'null') return { message: 'Trường này là bắt buộc' };
      return { message: 'Kiểu dữ liệu không hợp lệ' };
    case 'invalid_enum_value':
      return { message: `Giá trị không hợp lệ, chỉ chấp nhận: ${issue.options.join(', ')}` };
    case 'unrecognized_keys':
      return { message: `Trường không được hỗ trợ: ${issue.keys.join(', ')}` };
    case 'too_small':
      if (issue.type === 'string') return { message: `Tối thiểu ${issue.minimum} ký tự` };
      return { message: `Giá trị tối thiểu là ${issue.minimum}` };
    case 'too_big':
      if (issue.type === 'string') return { message: `Tối đa ${issue.maximum} ký tự` };
      return { message: `Giá trị tối đa là ${issue.maximum}` };
    case 'invalid_string':
      return { message: 'Định dạng không hợp lệ' };
    default:
      return { message: ctx.defaultError };
  }
});

/** Middleware kiểm tra dữ liệu: source = 'body' | 'query' | 'params' */
export const validate = (schema, source = 'body') => (req, res, next) => {
  const result = schema.safeParse(req[source] ?? {});
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ field: i.path.join('.') || source, message: i.message }));
    return next(E.badRequest('Dữ liệu không hợp lệ', details));
  }
  req[source] = result.data;
  next();
};

// ---- Các rule dùng chung (REQ-AUTH-01..04) ----
/** Giới hạn kiểu integer của PostgreSQL */
export const MAX_INT = 2147483647;

export const rules = {
  email: z
    .string({ required_error: 'Email là bắt buộc' })
    .trim()
    .min(1, 'Email là bắt buộc')
    .max(100, 'Email tối đa 100 ký tự')
    .email('Email không đúng định dạng')
    .transform((v) => v.toLowerCase()),
  password: z
    .string({ required_error: 'Mật khẩu là bắt buộc' })
    .regex(
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=])[^\s]{8,32}$/,
      'Mật khẩu phải từ 8–32 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt'
    ),
  fullName: z
    .string({ required_error: 'Họ tên là bắt buộc' })
    .trim()
    .regex(/^[\p{L} ]{2,50}$/u, 'Họ tên từ 2–50 ký tự, chỉ gồm chữ cái và khoảng trắng'),
  phone: z.string().trim().regex(/^0(3|5|7|8|9)\d{8}$/, 'Số điện thoại không hợp lệ'),
  id: z.coerce.number({ invalid_type_error: 'ID phải là số' }).int('ID phải là số nguyên').positive('ID phải lớn hơn 0').max(MAX_INT, 'ID không hợp lệ'),
  page: z.coerce.number().int('Số trang phải là số nguyên').min(1, 'Số trang phải ≥ 1').default(1),
  // Phân trang cursor của API v2 (REQ-APV-11)
  cursorLimit: z.coerce.number().int('limit phải là số nguyên').min(1, 'limit từ 1 đến 50').max(50, 'limit từ 1 đến 50').default(20),
  cursor: z.string().optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải có dạng YYYY-MM-DD')
    .refine((v) => {
      const d = new Date(`${v}T00:00:00Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
    }, 'Ngày không tồn tại'),
};
