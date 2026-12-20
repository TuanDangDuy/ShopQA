import { query } from '../db/pool.js';
import { sendToUser } from './ws.js';
import { STATUS_LABELS, formatVnd } from '../utils/helpers.js';

export const toNotificationDto = (n) => ({
  id: n.id,
  type: n.type,
  title: n.title,
  body: n.body,
  data: n.data,
  read: !!n.read_at,
  readAt: n.read_at,
  createdAt: n.created_at,
});

/** Lưu thông báo rồi đẩy realtime qua WebSocket (REQ-NTF-01, 03) */
export async function notify(userId, type, title, body, data = {}) {
  const { rows } = await query('INSERT INTO notifications(user_id,type,title,body,data) VALUES ($1,$2,$3,$4,$5) RETURNING *', [
    userId, type, title, body, JSON.stringify(data),
  ]);
  sendToUser(userId, { type: 'notification', data: toNotificationDto(rows[0]) });
  return rows[0];
}

export async function notifyOrderStatus(order, status) {
  sendToUser(order.user_id, { type: 'order.updated', data: { orderCode: order.code, status, statusLabel: STATUS_LABELS[status] } });
  const titles = {
    CONFIRMED: `Đơn hàng ${order.code} đã được xác nhận`,
    SHIPPING: `Đơn hàng ${order.code} đang được giao`,
    DELIVERED: `Đơn hàng ${order.code} đã giao thành công`,
    CANCELLED: `Đơn hàng ${order.code} đã bị hủy`,
  };
  if (!titles[status]) return;
  await notify(order.user_id, 'ORDER_STATUS', titles[status], `Trạng thái mới: ${STATUS_LABELS[status]}.`, { orderCode: order.code, status });
}

export const notifyOrderPlaced = (order) =>
  notify(order.user_id, 'ORDER_PLACED', `Đặt hàng thành công ${order.code}`, `Tổng thanh toán ${formatVnd(order.total)}.`, { orderCode: order.code, status: order.status });

export const notifyPayment = (order, ok, reason) =>
  notify(
    order.user_id,
    ok ? 'PAYMENT_SUCCEEDED' : 'PAYMENT_FAILED',
    ok ? `Thanh toán thành công đơn ${order.code}` : `Thanh toán thất bại đơn ${order.code}`,
    ok ? `Đã nhận ${formatVnd(order.total)}.` : `Lý do: ${reason}. Bạn có thể thử thanh toán lại.`,
    { orderCode: order.code }
  );

export const notifyRefund = (order, amount) =>
  notify(order.user_id, 'REFUND', `Hoàn tiền đơn ${order.code}`, `Đã hoàn ${formatVnd(amount)} về thẻ của bạn.`, { orderCode: order.code });
