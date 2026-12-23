import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { AppError, E } from './errors.js';

/** Ảnh công khai (sản phẩm), xem được qua /uploads */
export const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
/** Ảnh riêng của khách (trả hàng), chỉ xem được qua API có kiểm tra quyền. Không đặt trong uploads/ vì thư mục đó công khai */
export const PRIVATE_DIR = path.resolve(process.cwd(), 'private');
for (const dir of [UPLOAD_DIR, PRIVATE_DIR]) fs.mkdirSync(dir, { recursive: true });

/** Nhận một file ảnh vào req.file, tối đa 2 MB */
export const imageUpload = (field) => multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } }).single(field);

function sniffImage(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}

/** Kiểm tra cả nội dung và đuôi file, trả về đuôi file theo nội dung */
export function checkImage(file, field) {
  if (!file) throw E.badRequest(`Vui lòng chọn ảnh (field "${field}")`, undefined, 'INVALID_FILE');
  const ext = sniffImage(file.buffer);
  if (!ext || !/\.(jpe?g|png|webp)$/i.test(file.originalname)) throw new AppError(400, 'INVALID_FILE', 'Chỉ chấp nhận ảnh JPG, PNG, WEBP');
  return ext;
}

/** Ghi ảnh với tên ngẫu nhiên, trả về tên file */
export function saveImage(dir, prefix, ext, buffer) {
  const filename = `${prefix}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  return filename;
}
