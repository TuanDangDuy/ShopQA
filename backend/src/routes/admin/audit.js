import { z } from 'zod';
import { query } from '../../db/pool.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { asyncRouter } from '../../utils/errors.js';
import { rules, validate } from '../../utils/validate.js';

export const audit = (db, actorId, action, entity, entityId, before, after) =>
  db.query('INSERT INTO audit_logs(actor_id,action,entity,entity_id,before,after) VALUES ($1,$2,$3,$4,$5,$6)', [
    actorId, action, entity, String(entityId), before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null,
  ]);

const r = asyncRouter();

r.get(
  '/admin/audit-logs',
  requireAuth,
  requireRole('admin'),
  validate(z.object({ entity: z.string().optional(), action: z.string().optional(), page: rules.page, limit: z.coerce.number().int().min(1).max(100).default(20) }), 'query'),
  async (req, res) => {
    const { entity, action, page, limit } = req.query;
    const params = [];
    const where = ['true'];
    if (entity) where.push(`a.entity=$${params.push(entity)}`);
    if (action) where.push(`a.action=$${params.push(action)}`);
    const { rows } = await query(
      `SELECT a.*, u.email AS actor_email, count(*) OVER() AS total_count FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id
       WHERE ${where.join(' AND ')} ORDER BY a.created_at DESC, a.id DESC LIMIT $${params.push(limit)} OFFSET $${params.push((page - 1) * limit)}`,
      params
    );
    const total = rows[0]?.total_count ?? 0;
    res.json({
      items: rows.map((a) => ({ id: a.id, actor: { id: a.actor_id, email: a.actor_email }, action: a.action, entity: a.entity, entityId: a.entity_id, before: a.before, after: a.after, createdAt: a.created_at })),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  }
);

export default r;
