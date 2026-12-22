import { z } from 'zod';
import { query } from '../db/pool.js';
import { E, asyncRouter } from '../utils/errors.js';
import { MAX_INT, validate } from '../utils/validate.js';
import { FLASH_SELECT, STATE_SQL, toFlashDto } from '../services/flash.js';

const r = asyncRouter();

// REQ-FLS-09: chương trình LIVE, SOLD_OUT và UPCOMING bắt đầu trong 24 giờ tới
r.get('/flash-sales', async (req, res) => {
  const { rows } = await query(
    `${FLASH_SELECT} WHERE f.status = 'active' AND f.ends_at > now() AND f.starts_at <= now() + interval '24 hours'
     ORDER BY (CASE WHEN f.starts_at <= now() THEN 0 ELSE 1 END), f.starts_at, f.id`
  );
  res.json({ items: rows.map(toFlashDto), serverTime: new Date().toISOString() });
});

r.get('/flash-sales/:id', validate(z.object({ id: z.coerce.number().int().min(1).max(MAX_INT) }), 'params'), async (req, res) => {
  const f = (await query(`${FLASH_SELECT} WHERE f.id = $1 AND f.status = 'active'`, [req.params.id])).rows[0];
  if (!f) throw E.notFound('Không tìm thấy flash sale');
  res.json({ ...toFlashDto(f), serverTime: new Date().toISOString() });
});

export default r;
