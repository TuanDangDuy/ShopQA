// PostgreSQL 16 chạy trên máy, không cần Docker.
// Dùng khi chưa cài được Docker: cd scripts/local-db && npm install && npm start
// Giữ cửa sổ này mở; Ctrl+C để dừng. Backend tự tạo bảng và dữ liệu mẫu ở lần chạy đầu.
import fs from 'node:fs';
import EmbeddedPostgres from 'embedded-postgres';

const dataDir = new URL('./data', import.meta.url).pathname;
const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'shopqa',
  password: 'shopqa',
  port: Number(process.env.PGPORT || 5432),
  persistent: true,
  initdbFlags: ['--encoding=UTF8', '--locale=en_US.UTF-8'],
});

if (!fs.existsSync(`${dataDir}/PG_VERSION`)) await pg.initialise();
await pg.start();
try {
  await pg.createDatabase('shopqa');
} catch {
  // database đã có
}
console.log(`PostgreSQL sẵn sàng: postgres://shopqa:shopqa@localhost:${process.env.PGPORT || 5432}/shopqa (Ctrl+C để dừng)`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);
