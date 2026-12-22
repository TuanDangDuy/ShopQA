// Gọi API đơn hàng và nhãn hiển thị, giống website (frontend/src/utils/format.js)
import { apiV2, toQuery } from './api';

export const ORDER_STATUS_LABELS = { PENDING_PAYMENT: 'Chờ thanh toán', CONFIRMED: 'Đã xác nhận', SHIPPING: 'Đang giao', DELIVERED: 'Đã giao', CANCELLED: 'Đã hủy' };
export const PAYMENT_LABELS = { COD: 'Thanh toán khi nhận hàng (COD)', CARD: 'Thẻ tín dụng/ghi nợ (MockPay)' };
export const DELIVERY_LABELS = { STANDARD: 'Giao tiêu chuẩn', EXPRESS: 'Giao nhanh' };

export const PAGE_SIZE = 20;

export const fetchOrders = ({ status, from, to }, cursor) => apiV2(`/orders?${toQuery({ status, from, to, limit: PAGE_SIZE, cursor })}`);
export const fetchOrder = async (code) => (await apiV2(`/orders/${encodeURIComponent(code)}`)).data;
export const cancelOrder = async (code, reason) => (await apiV2(`/orders/${encodeURIComponent(code)}/cancel`, { method: 'POST', body: { reason } })).data;

export const fullAddress = ({ street, ward, district, city }) => [street, ward, district, city].join(', ');
