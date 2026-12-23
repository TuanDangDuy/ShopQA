import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRIVATE_DIR, UPLOAD_DIR } from '../utils/images.js';
import { pool } from './pool.js';
import { seed } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
const returnsSql = fs.readFileSync(path.join(__dirname, 'schema-returns.sql'), 'utf8');
const flashSql = fs.readFileSync(path.join(__dirname, 'schema-flash.sql'), 'utf8');
const shipSql = fs.readFileSync(path.join(__dirname, 'schema-ship.sql'), 'utf8');
const authSql = fs.readFileSync(path.join(__dirname, 'schema-auth.sql'), 'utf8');

/** Xóa ảnh đã upload của sản phẩm và yêu cầu trả hàng (dữ liệu mẫu không dùng các file này) */
function removeUploadedImages() {
  for (const [dir, pattern] of [[UPLOAD_DIR, /^p\d+-[0-9a-f]+\.(png|jpe?g|webp)$/i], [PRIVATE_DIR, /^RT\d+-[0-9a-f]+\.(png|jpg|webp)$/]]) {
    for (const f of fs.readdirSync(dir)) if (pattern.test(f)) fs.rmSync(path.join(dir, f), { force: true });
  }
}

/** Xóa sạch schema public, tạo lại bảng và nạp dữ liệu mẫu */
export async function resetDatabase() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(424242)');
    await client.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public; GRANT USAGE ON SCHEMA public TO public; REVOKE CREATE ON SCHEMA public FROM public;');
    await client.query(schemaSql);
    await client.query(returnsSql);
    await client.query(flashSql);
    await client.query(authSql);
    await client.query(shipSql);
    const stats = await seed(client);
    await client.query('COMMIT');
    removeUploadedImages();
    return stats;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Chờ DB sẵn sàng, tạo dữ liệu nếu DB còn trống */
export async function ensureDatabase() {
  for (let i = 1; i <= 30; i++) {
    try {
      await pool.query('SELECT 1');
      break;
    } catch (err) {
      console.log(`[db] chờ PostgreSQL... (${i}/30) ${err.code ?? err.message}`);
      await new Promise((r) => setTimeout(r, 2000));
      if (i === 30) throw err;
    }
  }
  const { rows } = await pool.query("SELECT to_regclass('public.users') AS t");
  if (!rows[0].t) {
    console.log('[db] DB trống -> tạo schema và dữ liệu mẫu');
    const stats = await resetDatabase();
    console.log('[db] seed xong:', stats);
  } else {
    // schema-returns.sql chạy lại được nhiều lần: DB cũ tự nhận bảng/cột mới của tính năng trả hàng
    await pool.query(returnsSql);
    await pool.query(flashSql);
    await pool.query(authSql);
    await pool.query(shipSql);
  }
}
