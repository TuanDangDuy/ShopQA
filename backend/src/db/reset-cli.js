import { resetDatabase } from './reset.js';
import { pool } from './pool.js';

const t = Date.now();
resetDatabase()
  .then((stats) => console.log(`Reset DB xong sau ${Date.now() - t} ms:`, stats))
  .catch((err) => {
    console.error('Reset DB lỗi:', err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
