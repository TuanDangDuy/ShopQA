import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { bug } from '../bugs.js';
import { query, withTx } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError, E, asyncRouter } from '../utils/errors.js';
import { rules, validate } from '../utils/validate.js';
import { revokeAllSessions, toUserDto } from '../services/tokens.js';
import { config } from '../config.js';

const r = asyncRouter();
r.use(['/users', '/addresses'], requireAuth);

// ---------------- Hồ sơ ----------------
r.get('/users/me', async (req, res) => {
  const u = (await query('SELECT * FROM users WHERE id=$1', [req.user.id])).rows[0];
  const dto = toUserDto(u);
  if (bug('B23')) dto.passwordHash = u.password_hash;
  res.json(dto);
});

const profileSchema = z.object({
  fullName: rules.fullName.optional(),
  phone: z.union([rules.phone, z.literal(''), z.null()]).optional(),
});

r.patch('/users/me', async (req, res) => {
  const parsed = profileSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw E.badRequest('Dữ liệu không hợp lệ', parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
  }
  const { fullName, phone } = parsed.data;
  const sets = [];
  const params = [req.user.id];
  if (fullName !== undefined) sets.push(`full_name=$${params.push(fullName)}`);
  if (phone !== undefined) sets.push(`phone=$${params.push(phone || null)}`);
  // REQ-ACC-02: các trường khác bị bỏ qua
  if (bug('B24') && ['customer', 'staff', 'admin'].includes(req.body?.role)) sets.push(`role=$${params.push(req.body.role)}`);
  if (sets.length) await query(`UPDATE users SET ${sets.join(', ')}, updated_at=now() WHERE id=$1`, params);
  const u = (await query('SELECT * FROM users WHERE id=$1', [req.user.id])).rows[0];
  res.json({ message: 'Cập nhật hồ sơ thành công', user: toUserDto(u) });
});

const changePwSchema = z.object({
  currentPassword: z.string({ required_error: 'Mật khẩu hiện tại là bắt buộc' }).min(1, 'Mật khẩu hiện tại là bắt buộc'),
  newPassword: rules.password,
});

r.post('/users/me/change-password', validate(changePwSchema), async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!(await bcrypt.compare(currentPassword, req.user.password_hash))) {
    throw new AppError(400, 'WRONG_PASSWORD', 'Mật khẩu hiện tại không đúng');
  }
  if (await bcrypt.compare(newPassword, req.user.password_hash)) {
    throw new AppError(422, 'SAME_PASSWORD', 'Mật khẩu mới không được trùng mật khẩu hiện tại');
  }
  const hash = await bcrypt.hash(newPassword, 10);
  await withTx(async (db) => {
    await db.query('UPDATE users SET password_hash=$2, updated_at=now() WHERE id=$1', [req.user.id, hash]);
    await revokeAllSessions(db, req.user.id);
  });
  res.json({ message: 'Đổi mật khẩu thành công. Vui lòng đăng nhập lại' });
});

// ---------------- Sổ địa chỉ (REQ-ACC-04..07) ----------------
const toAddressDto = (a) => ({
  id: a.id,
  receiverName: a.receiver_name,
  phone: a.phone,
  street: a.street,
  ward: a.ward,
  district: a.district,
  city: a.city,
  isDefault: a.is_default,
  fullAddress: `${a.street}, ${a.ward}, ${a.district}, ${a.city}`,
  createdAt: a.created_at,
});

const region = (label) => z.string({ required_error: `${label} là bắt buộc` }).trim().min(2, `${label} từ 2–100 ký tự`).max(100, `${label} từ 2–100 ký tự`);
const addressSchema = z.object({
  receiverName: z.string({ required_error: 'Tên người nhận là bắt buộc' }).trim().min(2, 'Tên người nhận từ 2–50 ký tự').max(50, 'Tên người nhận từ 2–50 ký tự'),
  phone: rules.phone,
  street: z.string({ required_error: 'Địa chỉ là bắt buộc' }).trim().min(5, 'Địa chỉ từ 5–200 ký tự').max(200, 'Địa chỉ từ 5–200 ký tự'),
  ward: region('Phường/Xã'),
  district: region('Quận/Huyện'),
  city: region('Tỉnh/Thành phố'),
  isDefault: z.boolean().optional(),
});

const listAddresses = async (userId) =>
  (await query('SELECT * FROM addresses WHERE user_id=$1 ORDER BY is_default DESC, created_at DESC', [userId])).rows.map(toAddressDto);

const findOwn = async (db, userId, id) => {
  const a = (await db.query('SELECT * FROM addresses WHERE id=$1 AND user_id=$2 FOR UPDATE', [id, userId])).rows[0];
  if (!a) throw E.notFound('Không tìm thấy địa chỉ');
  return a;
};

r.get('/addresses', async (req, res) => res.json({ items: await listAddresses(req.user.id) }));

r.post('/addresses', validate(addressSchema), async (req, res) => {
  const b = req.body;
  const created = await withTx(async (db) => {
    await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [req.user.id]); // tuần tự hóa theo user
    const { rows } = await db.query('SELECT count(*) AS n FROM addresses WHERE user_id=$1', [req.user.id]);
    if (rows[0].n >= config.business.maxAddresses) throw E.rule('ADDRESS_LIMIT', 'Bạn chỉ được lưu tối đa 5 địa chỉ');
    const makeDefault = rows[0].n === 0 || b.isDefault === true;
    if (makeDefault) await db.query('UPDATE addresses SET is_default=false WHERE user_id=$1', [req.user.id]);
    return (
      await db.query(
        'INSERT INTO addresses(user_id,receiver_name,phone,street,ward,district,city,is_default) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',
        [req.user.id, b.receiverName, b.phone, b.street, b.ward, b.district, b.city, makeDefault]
      )
    ).rows[0];
  });
  res.status(201).json(toAddressDto(created));
});

r.put('/addresses/:id', validate(z.object({ id: rules.id }), 'params'), validate(addressSchema), async (req, res) => {
  const b = req.body;
  const updated = await withTx(async (db) => {
    const a = await findOwn(db, req.user.id, req.params.id);
    if (b.isDefault === true && !a.is_default) await db.query('UPDATE addresses SET is_default=false WHERE user_id=$1', [req.user.id]);
    return (
      await db.query(
        `UPDATE addresses SET receiver_name=$2, phone=$3, street=$4, ward=$5, district=$6, city=$7,
         is_default = CASE WHEN $8::boolean THEN true ELSE is_default END, updated_at=now() WHERE id=$1 RETURNING *`,
        [a.id, b.receiverName, b.phone, b.street, b.ward, b.district, b.city, b.isDefault === true]
      )
    ).rows[0];
  });
  res.json(toAddressDto(updated));
});

r.post('/addresses/:id/default', validate(z.object({ id: rules.id }), 'params'), async (req, res) => {
  await withTx(async (db) => {
    const a = await findOwn(db, req.user.id, req.params.id);
    await db.query('UPDATE addresses SET is_default=false WHERE user_id=$1', [req.user.id]);
    await db.query('UPDATE addresses SET is_default=true, updated_at=now() WHERE id=$1', [a.id]);
  });
  res.json({ items: await listAddresses(req.user.id) });
});

r.delete('/addresses/:id', validate(z.object({ id: rules.id }), 'params'), async (req, res) => {
  await withTx(async (db) => {
    const a = await findOwn(db, req.user.id, req.params.id);
    await db.query('DELETE FROM addresses WHERE id=$1', [a.id]);
    if (a.is_default) {
      // REQ-ACC-06: địa chỉ tạo gần nhất còn lại trở thành mặc định
      await db.query(
        'UPDATE addresses SET is_default=true WHERE id = (SELECT id FROM addresses WHERE user_id=$1 ORDER BY created_at DESC, id DESC LIMIT 1)',
        [req.user.id]
      );
    }
  });
  res.status(204).end();
});

export default r;
