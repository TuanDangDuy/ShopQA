import { z } from 'zod';
import { bug } from '../bugs.js';
import { pool, query, withTx } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError, E, asyncRouter } from '../utils/errors.js';
import { MAX_INT, rules, validate } from '../utils/validate.js';
import { escapeLike, maskName, sleep } from '../utils/helpers.js';
import { attachFlash, toFlashBrief } from '../services/flash.js';

const r = asyncRouter();

export const toProductDto = (p) => {
  const effective = p.sale_price ?? p.price;
  return {
    id: p.id,
    sku: p.sku,
    name: p.name,
    slug: p.slug,
    description: p.description,
    category: p.category_id ? { id: p.category_id, name: p.category_name, slug: p.category_slug } : undefined,
    price: p.price,
    salePrice: p.sale_price,
    effectivePrice: effective,
    currentPrice: p.flash && (p.flash.state === 'LIVE' || p.flash.state === 'SOLD_OUT') ? p.flash.flash_price : effective,
    flashSale: p.flash ? toFlashBrief(p.flash) : null,
    discountPercent: p.sale_price ? Math.round(((p.price - p.sale_price) / p.price) * 100) : 0,
    stock: p.stock,
    inStock: p.stock > 0,
    status: p.status,
    imageUrl: p.image_url,
    ratingAvg: Number(p.rating_avg),
    ratingCount: p.rating_count,
    createdAt: p.created_at,
    ...(p.deleted_at !== undefined && p.deleted_at !== null ? { deletedAt: p.deleted_at } : {}),
  };
};

const toPublicDto = (p) => {
  const dto = toProductDto(p);
  if (bug('B62') && dto.salePrice === null) delete dto.salePrice;
  return dto;
};

// ---------------- Danh mục ----------------
r.get('/categories', async (req, res) => {
  const { rows } = await query(`
    SELECT c.*, (SELECT count(*) FROM products p WHERE p.category_id=c.id AND p.status='active' AND p.deleted_at IS NULL) AS product_count
    FROM categories c ORDER BY sort_order, id`);
  const map = new Map(rows.map((c) => [c.id, { id: c.id, name: c.name, slug: c.slug, parentId: c.parent_id, productCount: c.product_count, children: [] }]));
  const roots = [];
  for (const c of map.values()) {
    if (c.parentId) {
      const parent = map.get(c.parentId);
      parent.children.push(c);
      parent.productCount += c.productCount;
    } else roots.push(c);
  }
  res.json({ items: roots });
});

// ---------------- Danh sách sản phẩm (REQ-CAT-05..09) ----------------
const SORTS = {
  newest: 'p.created_at DESC, p.id DESC',
  price_asc: 'eff ASC, p.id ASC',
  price_desc: 'eff DESC, p.id ASC',
  name_asc: 'p.name COLLATE "und-x-icu" ASC, p.id ASC',
  rating_desc: 'p.rating_avg DESC, p.rating_count DESC, p.id ASC',
};

const listSchema = z
  .object({
    q: z.string().trim().max(100, 'Từ khóa tối đa 100 ký tự').optional(),
    category: z.string().trim().optional(),
    minPrice: z.coerce.number({ invalid_type_error: 'minPrice phải là số' }).int('minPrice phải là số nguyên').min(0, 'minPrice phải ≥ 0').max(MAX_INT, 'minPrice quá lớn').optional(),
    maxPrice: z.coerce.number({ invalid_type_error: 'maxPrice phải là số' }).int('maxPrice phải là số nguyên').min(0, 'maxPrice phải ≥ 0').max(MAX_INT, 'maxPrice quá lớn').optional(),
    sort: z.enum(Object.keys(SORTS)).default('newest'),
    inStock: z.enum(['true', 'false']).optional(),
    page: rules.page,
    limit: z.coerce.number().int('limit phải là số nguyên').min(1, 'limit từ 1 đến 100').max(100, 'limit từ 1 đến 100').default(12),
  })
  .refine((v) => v.minPrice === undefined || v.maxPrice === undefined || v.minPrice <= v.maxPrice, {
    message: 'Giá tối thiểu không được lớn hơn giá tối đa',
    path: ['minPrice'],
  });

r.get('/products', validate(listSchema, 'query'), async (req, res) => {
  const { q, category, minPrice, maxPrice, sort, inStock, page, limit } = req.query;
  const params = [];
  const where = ["p.status='active'"];
  const hasQ = q !== undefined && q !== '';
  if (!(bug('B26') && hasQ)) where.push('p.deleted_at IS NULL');

  if (hasQ) {
    if (bug('B18')) {
      where.push(`(f_unaccent(lower(p.name)) LIKE '%' || f_unaccent(lower('${q}')) || '%' OR lower(p.sku) LIKE '%' || lower('${q}') || '%')`);
    } else {
      const i = params.push(`%${escapeLike(q.toLowerCase())}%`);
      where.push(`(f_unaccent(lower(p.name)) LIKE f_unaccent($${i}) ESCAPE '\\' OR lower(p.sku) LIKE $${i} ESCAPE '\\')`);
    }
  }
  if (category) {
    const i = params.push(category);
    const cond = /^\d+$/.test(category) && Number(category) <= MAX_INT ? `id = $${i}::int` : `slug = $${i}`;
    where.push(`p.category_id IN (SELECT id FROM categories WHERE ${cond} UNION SELECT id FROM categories WHERE parent_id IN (SELECT id FROM categories WHERE ${cond}))`);
  }
  if (minPrice !== undefined) where.push(`COALESCE(p.sale_price, p.price) >= $${params.push(minPrice)}`);
  if (maxPrice !== undefined) where.push(`COALESCE(p.sale_price, p.price) <= $${params.push(maxPrice)}`);
  if (inStock === 'true') where.push('p.stock > 0');

  let orderBy = SORTS[sort];
  if (bug('B05') && sort === 'price_desc') orderBy = 'COALESCE(p.sale_price, p.price)::text DESC, p.id ASC';
  const li = params.push(limit);
  const oi = params.push((page - 1) * limit);
  const slow = bug('B29');
  const sql = `
    SELECT p.*, ${slow ? '' : 'c.name AS category_name, c.slug AS category_slug,'} COALESCE(p.sale_price, p.price) AS eff, count(*) OVER() AS total_count
    FROM products p ${slow ? '' : 'JOIN categories c ON c.id = p.category_id'}
    WHERE ${where.join(' AND ')}
    ORDER BY ${orderBy}
    LIMIT $${li} OFFSET $${oi}`;

  let rows;
  try {
    ({ rows } = await pool.query(sql, params));
  } catch (err) {
    err.sql = sql;
    throw err;
  }
  let total = rows[0]?.total_count;
  if (total === undefined) {
    const countSql = `SELECT count(*) AS n FROM products p WHERE ${where.join(' AND ')}`;
    total = (await pool.query(countSql, params.slice(0, li - 1))).rows[0].n;
  }
  if (slow) {
    // N+1: mỗi sản phẩm một truy vấn danh mục + độ trễ
    for (const p of rows) {
      const c = (await query('SELECT name, slug FROM categories WHERE id=$1', [p.category_id])).rows[0];
      p.category_name = c.name;
      p.category_slug = c.slug;
      await sleep(120);
    }
  }
  await attachFlash(pool, rows);
  res.json({ items: rows.map(toPublicDto), meta: { page, limit, total, totalPages: Math.ceil(total / limit) } });
});

// ---------------- Chi tiết sản phẩm ----------------
export async function findVisibleProduct(idOrSlug) {
  const byId = /^\d+$/.test(String(idOrSlug));
  if (byId && Number(idOrSlug) > MAX_INT) throw E.notFound('Không tìm thấy sản phẩm');
  const { rows } = await query(
    `SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM products p JOIN categories c ON c.id=p.category_id
     WHERE ${byId ? 'p.id=$1::int' : 'p.slug=$1'} AND p.status='active' AND p.deleted_at IS NULL`,
    [String(idOrSlug)]
  );
  if (!rows[0]) throw E.notFound('Không tìm thấy sản phẩm');
  return rows[0];
}

r.get('/products/:id', async (req, res) => {
  const p = await findVisibleProduct(req.params.id);
  await attachFlash(pool, [p]);
  res.json(toPublicDto(p));
});

// ---------------- Đánh giá (REQ-REV) ----------------
const toReviewDto = (rv) => ({
  id: rv.id,
  productId: rv.product_id,
  rating: rv.rating,
  comment: rv.comment,
  reviewerName: maskName(rv.full_name),
  createdAt: rv.created_at,
});

r.get('/products/:id/reviews', validate(z.object({ page: rules.page, limit: z.coerce.number().int().min(1).max(50).default(5) }), 'query'), async (req, res) => {
  const p = await findVisibleProduct(req.params.id);
  const { page, limit } = req.query;
  const { rows } = await query(
    `SELECT r.*, u.full_name, count(*) OVER() AS total_count FROM reviews r JOIN users u ON u.id=r.user_id
     WHERE r.product_id=$1 ORDER BY r.created_at DESC, r.id DESC LIMIT $2 OFFSET $3`,
    [p.id, limit, (page - 1) * limit]
  );
  const total = rows[0]?.total_count ?? (await query('SELECT count(*) AS n FROM reviews WHERE product_id=$1', [p.id])).rows[0].n;
  res.json({ items: rows.map(toReviewDto), meta: { page, limit, total, totalPages: Math.ceil(total / limit) }, ratingAvg: Number(p.rating_avg), ratingCount: p.rating_count });
});

const reviewSchema = z.object({
  rating: z.number({ required_error: 'Số sao là bắt buộc', invalid_type_error: 'Số sao phải là số' }).int('Số sao phải là số nguyên').min(1, 'Số sao từ 1 đến 5').max(5, 'Số sao từ 1 đến 5'),
  comment: z.string({ required_error: 'Nội dung là bắt buộc' }).trim().min(10, 'Nội dung đánh giá từ 10–1000 ký tự').max(1000, 'Nội dung đánh giá từ 10–1000 ký tự'),
});

r.post('/products/:id/reviews', requireAuth, validate(reviewSchema), async (req, res) => {
  const p = await findVisibleProduct(req.params.id);
  const review = await withTx(async (db) => {
    const bought = await db.query(
      `SELECT 1 FROM orders o JOIN order_items i ON i.order_id=o.id WHERE o.user_id=$1 AND i.product_id=$2 AND o.status='DELIVERED' LIMIT 1`,
      [req.user.id, p.id]
    );
    if (!bought.rowCount) throw new AppError(403, 'REVIEW_NOT_ALLOWED', 'Bạn chỉ có thể đánh giá sản phẩm đã mua và đã nhận hàng');
    const ins = await db
      .query('INSERT INTO reviews(product_id,user_id,rating,comment) VALUES ($1,$2,$3,$4) RETURNING *', [p.id, req.user.id, req.body.rating, req.body.comment])
      .catch((err) => {
        if (err.code === '23505') throw E.conflict('REVIEW_EXISTS', 'Bạn đã đánh giá sản phẩm này');
        throw err;
      });
    await db.query(
      `UPDATE products SET rating_avg = (SELECT round(avg(rating)::numeric, 1) FROM reviews WHERE product_id=$1),
                           rating_count = (SELECT count(*) FROM reviews WHERE product_id=$1) WHERE id=$1`,
      [p.id]
    );
    return { ...ins.rows[0], full_name: req.user.full_name };
  });
  res.status(201).json(toReviewDto(review));
});

export default r;
