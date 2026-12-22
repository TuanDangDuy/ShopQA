import { StyleSheet, Text } from 'react-native';
import { ORDER_STATUS_LABELS } from '../orders';

// Cùng màu với .status-* trong frontend/src/styles.css
const COLORS = {
  PENDING_PAYMENT: ['#fef3c7', '#92400e'],
  CONFIRMED: ['#dbeafe', '#1e40af'],
  SHIPPING: ['#e0e7ff', '#3730a3'],
  DELIVERED: ['#dcfce7', '#166534'],
  CANCELLED: ['#f3f4f6', '#6b7280'],
};

export function OrderStatusBadge({ status, testID = 'order-status' }) {
  const [backgroundColor, color] = COLORS[status];
  return <Text testID={testID} style={[styles.badge, { backgroundColor, color }]}>{ORDER_STATUS_LABELS[status]}</Text>;
}

const styles = StyleSheet.create({
  badge: { fontSize: 13, fontWeight: '500', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, overflow: 'hidden' },
});
