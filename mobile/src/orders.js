// Gọi API đơn hàng và nhãn hiển thị, giống website (frontend/src/utils/format.js)
import { apiV1, apiV2, toQuery } from './api';
import { config } from './config';

export const ORDER_STATUS_LABELS = { PENDING_PAYMENT: 'Chờ thanh toán', CONFIRMED: 'Đã xác nhận', SHIPPING: 'Đang giao', DELIVERED: 'Đã giao', CANCELLED: 'Đã hủy' };
export const PAYMENT_LABELS = { COD: 'Thanh toán khi nhận hàng (COD)', CARD: 'Thẻ tín dụng/ghi nợ (MockPay)' };
export const DELIVERY_LABELS = { STANDARD: 'Giao tiêu chuẩn', EXPRESS: 'Giao nhanh' };

export const PAGE_SIZE = 20;

export const fetchOrders = ({ status, from, to }, cursor) => apiV2(`/orders?${toQuery({ status, from, to, limit: PAGE_SIZE, cursor })}`);
export const fetchOrder = async (code) => (await apiV2(`/orders/${encodeURIComponent(code)}`)).data;
export const cancelOrder = async (code, reason) => (await apiV2(`/orders/${encodeURIComponent(code)}/cancel`, { method: 'POST', body: { reason } })).data;

/** Địa chỉ trang MockPay của đơn. Máy chủ trả về localhost, điện thoại phải gọi qua địa chỉ của máy tính (REQ-MOB-43) */
export async function createPayment(code) {
  const { checkoutUrl } = await apiV1(`/orders/${encodeURIComponent(code)}/pay`, { method: 'POST' });
  return checkoutUrl.replace(/^https?:\/\/[^/]+/, config.apiUrl);
}

/** Hạn thanh toán của đơn thẻ: thời điểm đặt cộng số phút chờ do máy chủ quy định (REQ-ORD-12) */
export async function fetchPaymentDeadline(order) {
  const { paymentTimeoutMinutes } = await apiV1('/config');
  return new Date(new Date(order.createdAt).getTime() + paymentTimeoutMinutes * 60000).toISOString();
}

export const fullAddress = ({ street, ward, district, city }) => [street, ward, district, city].join(', ');
