import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { z } from 'zod';
import { bug } from '../../bugs.js';
import { query, withTx } from '../../db/pool.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { AppError, E, asyncRouter } from '../../utils/errors.js';
import { rules, validate } from '../../utils/validate.js';
import { escapeLike, slugify } from '../../utils/helpers.js';
import { toProductDto } from '../catalog.js';
import { audit } from './audit.js';

const r = asyncRouter();
export const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const staffOrAdmin = [requireAuth, requireRole('staff', 'admin')];
const adminOnly = [requireAuth, requireRole('admin')];

const productSchema = z
  .object({
    sku: z.string({ required_error: 'SKU là bắt buộc' }).trim().regex(/^[A-Z0-9-]{3,20}$/, 'SKU 3–20 ký tự, chỉ gồm chữ in hoa, số và dấu gạch ngang'),
    name: z.string({ required_error: 'Tên sản phẩm là bắt buộc' }).trim().min(3, 'Tên sản phẩm từ 3–200 ký tự').max(200, 'Tên sản phẩm từ 3–200 ký tự'),
    description: z.string().max(5000, 'Mô tả tối đa 5000 ký tự').optional().nullable(),
    categoryId: rules.id,
    price: z.number({ required_error: 'Giá gốc là bắt buộc', invalid_type_error: 'Giá gốc phải là số' }).int('Giá gốc phải là số nguyên').min(1000, 'Giá gốc từ 1.000 đến 1.000.000.000').max(1000000000, 'Giá gốc từ 1.000 đến 1.000.000.000'),
    salePrice: z.number({ invalid_type_error: 'Giá khuyến mãi phải là số' }).int('Giá khuyến mãi phải là số nguyên').min(1000, 'Giá khuyến mãi phải từ 1.000').nullable().optional(),
    stock: z.number({ required_error: 'Tồn kho là bắt buộc', invalid_type_error: 'Tồn kho phải là số' }).int('Tồn kho phải là số nguyên').min(0, 'Tồn kho từ 0 đến 100.000').max(100000, 'Tồn kho từ 0 đến 100.000'),
    status: z.enum(['active', 'inactive']).default('active'),
  })
  .refine((v) => v.salePrice == null || v.salePrice < v.price, { message: 'Giá khuyến mãi phải nhỏ hơn giá gốc', path: ['salePrice'] });

const listSchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'inactive', 'deleted', 'all']).default('all'),
  categoryId: z.coerce.number().int().positive().max(2147483647).optional(),
  page: rules.page,
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

async function loadProduct(db, id, { includeDeleted = false, lock = false } = {}) {
  const p = (
    await db.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM products p JOIN categories c ON c.id=p.category_id WHERE p.id=$1 ${includeDeleted ? '' : 'AND p.deleted_at IS NULL'} ${lock ? 'FOR UPDATE OF p' : ''}`,
      [id]
    )
  ).rows[0];
  if (!p) throw E.notFound('Không tìm thấy sản phẩm');
  return p;
}

const ensureCategory = async (db, id) => {
  if (!(await db.query('SELECT 1 FROM categories WHERE id=$1', [id])).rowCount) throw E.badRequest('Dữ liệu không hợp lệ', [{ field: 'categoryId', message: 'Danh mục không tồn tại' }]);
};

r.get('/admin/products', staffOrAdmin, validate(listSchema, 'query'), async (req, res) => {
  const { q, status, categoryId, page, limit } = req.query;
  const params = [];
  const where = ['true'];
  if (q) {
    const i = params.push(`%${escapeLike(q.toLowerCase())}%`);
    where.push(`(f_unaccent(lower(p.name)) LIKE f_unaccent($${i}) ESCAPE '\\' OR lower(p.sku) LIKE $${i} ESCAPE '\\')`);
  }
  if (status === 'deleted') where.push('p.deleted_at IS NOT NULL');
  else if (status !== 'all') where.push(`p.deleted_at IS NULL AND p.status=$${params.push(status)}`);
  if (categoryId) where.push(`p.category_id=$${params.push(categoryId)}`);
  const { rows } = await query(
    `SELECT p.*, c.name AS category_name, c.slug AS category_slug, count(*) OVER() AS total_count
     FROM products p JOIN categories c ON c.id=p.category_id WHERE ${where.join(' AND ')}
     ORDER BY p.id DESC LIMIT $${params.push(limit)} OFFSET $${params.push((page - 1) * limit)}`,
    params
  );
  const total = rows[0]?.total_count ?? 0;
  res.json({ items: rows.map((p) => ({ ...toProductDto(p), deletedAt: p.deleted_at })), meta: { page, limit, total, totalPages: Math.ceil(total / limit) } });
});

r.get('/admin/products/:id', staffOrAdmin, validate(z.object({ id: rules.id }), 'params'), async (req, res) => {
  const p = await loadProduct({ query }, req.params.id, { includeDeleted: true });
  res.json({ ...toProductDto(p), deletedAt: p.deleted_at });
});

r.post('/admin/products', adminOnly, validate(productSchema), async (req, res) => {
  const b = req.body;
  const p = await withTx(async (db) => {
    await ensureCategory(db, b.categoryId);
    const row = (
      await db
        .query(
          `INSERT INTO products(sku,name,slug,description,category_id,price,sale_price,stock,status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
          [b.sku, b.name, `${slugify(b.name)}-${b.sku.toLowerCase()}`, b.description ?? null, b.categoryId, b.price, b.salePrice ?? null, b.stock, b.status]
        )
        .catch((err) => {
          if (err.code === '23505') throw E.conflict('SKU_EXISTS', 'SKU đã tồn tại');
          throw err;
        })
    ).rows[0];
    if (b.stock > 0) await db.query("INSERT INTO inventory_movements(product_id,change,reason,note,created_by) VALUES ($1,$2,'INITIAL','Tạo sản phẩm',$3)", [row.id, b.stock, req.user.id]);
    await audit(db, req.user.id, 'PRODUCT_CREATE', 'product', row.id, null, row);
    return loadProduct(db, row.id);
  });
  res.status(201).json(toProductDto(p));
});

// B19: thiếu kiểm tra vai trò ở API sửa sản phẩm
const updateGuard = (req, res, next) => (bug('B19') ? requireAuth(req, res, next) : requireAuth(req, res, (err) => (err ? next(err) : requireRole('admin')(req, res, next))));

r.put('/admin/products/:id', updateGuard, validate(z.object({ id: rules.id }), 'params'), validate(productSchema), async (req, res) => {
  const b = req.body;
  const p = await withTx(async (db) => {
    const before = await loadProduct(db, req.params.id, { lock: true });
    await ensureCategory(db, b.categoryId);
    const newStock = b.stock;
    await db
      .query(
        `UPDATE products SET sku=$2, name=$3, description=$4, category_id=$5, price=$6, sale_price=$7, stock=$8, status=$9 WHERE id=$1`,
        [before.id, b.sku, b.name, b.description ?? null, b.categoryId, b.price, b.salePrice ?? null, newStock, b.status]
      )
      .catch((err) => {
        if (err.code === '23505') throw E.conflict('SKU_EXISTS', 'SKU đã tồn tại');
        throw err;
      });
    if (newStock !== before.stock) {
      await db.query("INSERT INTO inventory_movements(product_id,change,reason,note,created_by) VALUES ($1,$2,'ADJUST','Sửa sản phẩm',$3)", [before.id, newStock - before.stock, req.user.id]);
    }
    const after = await loadProduct(db, before.id);
    await audit(db, req.user.id, 'PRODUCT_UPDATE', 'product', before.id, before, after);
    return after;
  });
  res.json(toProductDto(p));
});

r.delete('/admin/products/:id', adminOnly, validate(z.object({ id: rules.id }), 'params'), async (req, res) => {
  await withTx(async (db) => {
    const before = await loadProduct(db, req.params.id, { lock: true });
    await db.query('UPDATE products SET deleted_at=now() WHERE id=$1', [before.id]);
    await audit(db, req.user.id, 'PRODUCT_DELETE', 'product', before.id, before, null);
  });
  res.status(204).end();
});

const stockSchema = z.object({
  delta: z.number({ required_error: 'delta là bắt buộc', invalid_type_error: 'delta phải là số' }).int('delta phải là số nguyên').refine((v) => v !== 0, 'delta phải khác 0'),
  reason: z.string({ required_error: 'Lý do là bắt buộc' }).trim().min(3, 'Lý do từ 3–200 ký tự').max(200, 'Lý do từ 3–200 ký tự'),
});

r.patch('/admin/products/:id/stock', adminOnly, validate(z.object({ id: rules.id }), 'params'), validate(stockSchema), async (req, res) => {
  const p = await withTx(async (db) => {
    const before = await loadProduct(db, req.params.id, { lock: true });
    if (before.stock + req.body.delta < 0) throw E.rule('NEGATIVE_STOCK', 'Tồn kho sau điều chỉnh không được âm');
    await db.query('UPDATE products SET stock = stock + $2 WHERE id=$1', [before.id, req.body.delta]);
    await db.query("INSERT INTO inventory_movements(product_id,change,reason,note,created_by) VALUES ($1,$2,'ADJUST',$3,$4)", [before.id, req.body.delta, req.body.reason, req.user.id]);
    const after = await loadProduct(db, before.id);
    await audit(db, req.user.id, 'PRODUCT_STOCK_ADJUST', 'product', before.id, { stock: before.stock }, { stock: after.stock, reason: req.body.reason });
    return after;
  });
  res.json(toProductDto(p));
});

r.get('/admin/products/:id/inventory', staffOrAdmin, validate(z.object({ id: rules.id }), 'params'), async (req, res) => {
  await loadProduct({ query }, req.params.id, { includeDeleted: true });
  const { rows } = await query('SELECT * FROM inventory_movements WHERE product_id=$1 ORDER BY created_at DESC, id DESC LIMIT 200', [req.params.id]);
  res.json({ items: rows.map((m) => ({ id: m.id, change: m.change, reason: m.reason, refOrderId: m.ref_order_id, note: m.note, createdBy: m.created_by, createdAt: m.created_at })) });
});

// ---------------- Upload ảnh (REQ-ADM-03) ----------------
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });

function sniffImage(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}

r.post('/admin/products/:id/image', adminOnly, validate(z.object({ id: rules.id }), 'params'), upload.single('image'), async (req, res) => {
  if (!req.file) throw E.badRequest('Vui lòng chọn ảnh (field "image")', undefined, 'INVALID_FILE');
  const ext = sniffImage(req.file.buffer);
  const allowedExt = /\.(jpe?g|png|webp)$/i.test(req.file.originalname);
  if (!ext || !allowedExt) throw new AppError(400, 'INVALID_FILE', 'Chỉ chấp nhận ảnh JPG, PNG, WEBP');
  const before = await loadProduct({ query }, req.params.id);
  const filename = `p${before.id}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, filename), req.file.buffer);
  await query('UPDATE products SET image_url=$2 WHERE id=$1', [before.id, `/uploads/${filename}`]);
  await audit({ query }, req.user.id, 'PRODUCT_IMAGE', 'product', before.id, { imageUrl: before.image_url }, { imageUrl: `/uploads/${filename}` });
  res.json(toProductDto(await loadProduct({ query }, before.id)));
});

export default r;
