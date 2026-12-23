import { StyleSheet, Text } from 'react-native';
import { ORDER_STATUS_LABELS } from '../orders';
import { RETURN_STATUS_LABELS } from '../returns';

const YELLOW = ['#fef3c7', '#92400e'];
const BLUE = ['#dbeafe', '#1e40af'];
const INDIGO = ['#e0e7ff', '#3730a3'];
const GREEN = ['#dcfce7', '#166534'];
const GRAY = ['#f3f4f6', '#6b7280'];
const RED = ['#fee2e2', '#991b1b'];

// Cùng màu với .status-* và .rstatus-* trong frontend/src/styles.css
const ORDER_COLORS = { PENDING_PAYMENT: YELLOW, CONFIRMED: BLUE, SHIPPING: INDIGO, DELIVERED: GREEN, CANCELLED: GRAY };
const RETURN_COLORS = { REQUESTED: YELLOW, APPROVED: BLUE, REJECTED: RED, CANCELLED: GRAY, REFUNDING: INDIGO, REFUNDED: GREEN, REFUND_FAILED: RED };

const Badge = ({ testID, label, colors: [backgroundColor, color] }) => <Text testID={testID} style={[styles.badge, { backgroundColor, color }]}>{label}</Text>;

export const OrderStatusBadge = ({ status }) => <Badge testID="order-status" label={ORDER_STATUS_LABELS[status]} colors={ORDER_COLORS[status]} />;
export const ReturnStatusBadge = ({ status }) => <Badge testID="return-status" label={RETURN_STATUS_LABELS[status]} colors={RETURN_COLORS[status]} />;

const styles = StyleSheet.create({
  badge: { fontSize: 13, fontWeight: '500', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, overflow: 'hidden' },
});
