// Gọi API trả hàng (v1) và nhãn hiển thị, giống website (frontend/src/utils/format.js)
import { File } from 'expo-file-system';
import { apiV1, toQuery } from './api';
import { PAGE_SIZE } from './orders';

export const RETURN_STATUS_LABELS = {
  REQUESTED: 'Chờ duyệt',
  APPROVED: 'Đã duyệt, chờ nhận hàng',
  REJECTED: 'Bị từ chối',
  CANCELLED: 'Khách đã hủy',
  REFUNDING: 'Đang hoàn tiền',
  REFUNDED: 'Đã hoàn tiền',
  REFUND_FAILED: 'Hoàn tiền thất bại',
};
export const RETURN_REASON_LABELS = { DEFECTIVE: 'Sản phẩm lỗi', WRONG_ITEM: 'Giao sai sản phẩm', NOT_AS_DESCRIBED: 'Không đúng mô tả', CHANGED_MIND: 'Đổi ý' };
export const MAX_PHOTOS = 5;

const UPLOAD_TIMEOUT_MS = 60000; // ảnh lớn hơn nhiều so với JSON, mạng chậm cần thêm thời gian
const path = (code) => `/returns/${encodeURIComponent(code)}`;

/** Đơn hàng theo API v1: chỉ bản này có hạn trả, số lượng còn trả được và các yêu cầu của đơn */
export const fetchReturnInfo = (orderCode) => apiV1(`/orders/${encodeURIComponent(orderCode)}`);
export const previewReturn = (orderCode, body) => apiV1(`/orders/${encodeURIComponent(orderCode)}/returns/preview`, { method: 'POST', body });
export const createReturn = (orderCode, body) => apiV1(`/orders/${encodeURIComponent(orderCode)}/returns`, { method: 'POST', body });
export const fetchReturn = (code) => apiV1(path(code));
export const cancelReturn = (code) => apiV1(`${path(code)}/cancel`, { method: 'POST' });

/** API v1 phân trang theo số trang: dùng số trang kế tiếp làm cursor cho useCursorList */
export async function fetchReturns({ status }, page = 1) {
  const { items, meta } = await apiV1(`/returns?${toQuery({ status, page, limit: PAGE_SIZE })}`);
  return { data: items, pagination: { nextCursor: page < meta.totalPages ? page + 1 : null } };
}

/**
 * Tải ảnh của yêu cầu thành data URI. Không đưa thẳng URL và token cho Image: ảnh cần quyền xem,
 * trên Android token không được gửi kèm và khi token hết hạn Image không tự refresh được
 */
export async function fetchReturnPhoto(url) {
  const { type, bytes } = await apiV1(url.replace('/api/v1', ''), { binary: true, timeoutMs: UPLOAD_TIMEOUT_MS });
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return `data:${type};base64,${btoa(binary)}`;
}

export function addReturnPhoto(code, uri) {
  const body = new FormData();
  body.append('photo', new File(uri)); // fetch của Expo không nhận kiểu { uri, name, type } của React Native
  return apiV1(`${path(code)}/photos`, { method: 'POST', body, timeoutMs: UPLOAD_TIMEOUT_MS });
}

/**
 * Tải lần lượt từng ảnh. Trả { latest, error, failed }: yêu cầu sau ảnh cuối tải được, lỗi gần nhất và số ảnh chưa tải được.
 * Mất kết nối thì dừng, không chờ hết thời gian của từng ảnh còn lại
 */
export async function addReturnPhotos(code, uris, onProgress) {
  let latest = null;
  let error = null;
  let done = 0;
  for (const [i, uri] of uris.entries()) {
    onProgress?.(i + 1);
    try {
      latest = await addReturnPhoto(code, uri);
      done++;
    } catch (err) {
      error = err;
      if (err.status === 0) break;
    }
  }
  return { latest, error, failed: uris.length - done };
}
