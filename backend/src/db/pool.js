import pg from 'pg';
import { config } from '../config.js';

// Trả số cho COUNT/SUM (int8) và numeric thay vì chuỗi
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 20 });

pool.on('error', (err) => console.error('[db] lỗi pool:', err.message));

export const query = (text, params) => pool.query(text, params);

/** Chạy fn(client) trong một transaction; tự ROLLBACK khi có lỗi */
export async function withTx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
