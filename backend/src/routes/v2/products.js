import { z } from 'zod';
import { pool, query } from '../../db/pool.js';
import { attachFlash } from '../../services/flash.js';
import { toProductV2 } from '../../services/v2-dto.js';
import { decodeCursor, fingerprint, keySelect, keysetWhere, orderBySql, toPage } from '../../utils/cursor.js';
import { asyncRouter } from '../../utils/errors.js';
import { escapeLike } from '../../utils/helpers.js';
import { MAX_INT, rules, validate } from '../../utils/validate.js';
import { findVisibleProduct } from '../catalog.js';

const r = asyncRouter();

const EFF = 'COALESCE(p.sale_price, p.price)';
const id = (desc) => ({ sql: 'p.id', cast: 'int', desc });
// Cùng thứ tự với v1 (REQ-APV-14)
const SORTS = {
  '-createdAt': [{ sql: 'p.created_at', cast: 'timestamptz', desc: true }, id(true)],
  price: [{ sql: EFF, cast: 'int' }, id()],
  '-price': [{ sql: EFF, cast: 'int', desc: true }, id()],
  name: [{ sql: 'p.name COLLATE "und-x-icu"', cast: 'text' }, id()],
  '-rating': [{ sql: 'p.rating_avg', cast: 'numeric', desc: true }, { sql: 'p.rating_count', cast: 'int', desc: true }, id()],
};

const price = (name) =>
  z.coerce.number({ invalid_type_error: `${name} phải là số` }).int(`${name} phải là số nguyên`).min(0, `${name} phải ≥ 0`).max(MAX_INT, `${name} quá lớn`).optional();

const listSchema = z
  .object({
    q: z.string().trim().max(100, 'Từ khóa tối đa 100 ký tự').optional(),
    category: z.string().trim().optional(),
    minPrice: price('minPrice'),
    maxPrice: price('maxPrice'),
    inStock: z.enum(['true', 'false']).optional(),
    sort: z.enum(Object.keys(SORTS)).default('-createdAt'),
    limit: rules.cursorLimit,
    cursor: rules.cursor,
  })
  .strict()
  .refine((v) => v.minPrice === undefined || v.maxPrice === undefined || v.minPrice <= v.maxPrice, {
    message: 'Giá tối thiểu không được lớn hơn giá tối đa',
    path: ['minPrice'],
  });

r.get('/products', validate(listSchema, 'query'), async (req, res) => {
  const { q, category, minPrice, maxPrice, inStock, sort, limit, cursor } = req.query;
  const keys = SORTS[sort];
  const print = fingerprint(['products', sort, q || null, category || null, minPrice ?? null, maxPrice ?? null, inStock === 'true']);
  const params = [];
  const where = ["p.status='active'", 'p.deleted_at IS NULL'];
  if (q) {
    const i = params.push(`%${escapeLike(q.toLowerCase())}%`);
    where.push(`(f_unaccent(lower(p.name)) LIKE f_unaccent($${i}) ESCAPE '\\' OR lower(p.sku) LIKE $${i} ESCAPE '\\')`);
  }
  if (category) {
    const i = params.push(category);
    const cond = /^\d+$/.test(category) && Number(category) <= MAX_INT ? `id = $${i}::int` : `slug = $${i}`;
    where.push(`p.category_id IN (SELECT id FROM categories WHERE ${cond} UNION SELECT id FROM categories WHERE parent_id IN (SELECT id FROM categories WHERE ${cond}))`);
  }
  if (minPrice !== undefined) where.push(`${EFF} >= $${params.push(minPrice)}`);
  if (maxPrice !== undefined) where.push(`${EFF} <= $${params.push(maxPrice)}`);
  if (inStock === 'true') where.push('p.stock > 0');
  if (cursor !== undefined) where.push(keysetWhere(keys, decodeCursor(cursor, print, keys), params));

  const { rows } = await query(
    `SELECT p.*, c.name AS category_name, c.slug AS category_slug, ${keySelect(keys)}
     FROM products p JOIN categories c ON c.id = p.category_id
     WHERE ${where.join(' AND ')} ORDER BY ${orderBySql(keys)} LIMIT $${params.push(limit + 1)}`,
    params
  );
  const { page, pagination } = toPage(rows, limit, print);
  await attachFlash(pool, page);
  res.json({ data: page.map(toProductV2), pagination });
});

r.get('/products/:id', async (req, res) => {
  const p = await findVisibleProduct(req.params.id);
  await attachFlash(pool, [p]);
  res.json({ data: toProductV2(p) });
});

export default r;
