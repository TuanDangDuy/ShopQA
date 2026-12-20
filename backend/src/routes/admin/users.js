import { z } from 'zod';
import { query, withTx } from '../../db/pool.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { AppError, E, asyncRouter } from '../../utils/errors.js';
import { rules, validate } from '../../utils/validate.js';
import { escapeLike } from '../../utils/helpers.js';
import { revokeAllSessions, toUserDto } from '../../services/tokens.js';
import { disconnectUser } from '../../services/ws.js';
import { audit } from './audit.js';

const r = asyncRouter();
r.use('/admin/users', requireAuth, requireRole('admin'));

const listSchema = z.object({
  q: z.string().trim().max(100).optional(),
  role: z.enum(['customer', 'staff', 'admin']).optional(),
  status: z.enum(['active', 'blocked']).optional(),
  page: rules.page,
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

r.get('/admin/users', validate(listSchema, 'query'), async (req, res) => {
  const { q, role, status, page, limit } = req.query;
  const params = [];
  const where = ['true'];
  if (q) {
    const i = params.push(`%${escapeLike(q.toLowerCase())}%`);
    where.push(`(lower(u.email) LIKE $${i} ESCAPE '\\' OR f_unaccent(lower(u.full_name)) LIKE f_unaccent($${i}) ESCAPE '\\')`);
  }
  if (role) where.push(`u.role=$${params.push(role)}`);
  if (status) where.push(`u.status=$${params.push(status)}`);
  const { rows } = await query(
    `SELECT u.*, count(*) OVER() AS total_count, (SELECT count(*) FROM orders o WHERE o.user_id=u.id) AS order_count
     FROM users u WHERE ${where.join(' AND ')} ORDER BY u.id LIMIT $${params.push(limit)} OFFSET $${params.push((page - 1) * limit)}`,
    params
  );
  const total = rows[0]?.total_count ?? 0;
  res.json({
    items: rows.map((u) => ({ ...toUserDto(u), orderCount: u.order_count, lastLoginAt: u.last_login_at, lockedUntil: u.locked_until })),
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
});

r.patch('/admin/users/:id/status', validate(z.object({ id: rules.id }), 'params'), validate(z.object({ status: z.enum(['active', 'blocked'], { required_error: 'Trạng thái là bắt buộc' }) })), async (req, res) => {
  const target = (await query('SELECT * FROM users WHERE id=$1', [req.params.id])).rows[0];
  if (!target) throw E.notFound('Không tìm thấy người dùng');
  if (target.id === req.user.id) throw new AppError(422, 'CANNOT_BLOCK_SELF', 'Không thể tự khóa tài khoản của chính mình');
  if (target.role === 'admin') throw E.forbidden();
  const updated = await withTx(async (db) => {
    const row = (await db.query('UPDATE users SET status=$2, updated_at=now() WHERE id=$1 RETURNING *', [target.id, req.body.status])).rows[0];
    if (req.body.status === 'blocked') await revokeAllSessions(db, target.id);
    await audit(db, req.user.id, req.body.status === 'blocked' ? 'USER_BLOCK' : 'USER_UNBLOCK', 'user', target.id, { status: target.status }, { status: row.status });
    return row;
  });
  if (req.body.status === 'blocked') disconnectUser(target.id);
  res.json(toUserDto(updated));
});

export default r;
