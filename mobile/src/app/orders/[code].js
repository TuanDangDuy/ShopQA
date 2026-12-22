import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText } from '../../api';
import { Dialog } from '../../components/Dialog';
import { LinkButton, Message, TextField } from '../../components/form';
import { LoginPrompt } from '../../components/LoginPrompt';
import { OrderStatusBadge } from '../../components/OrderStatusBadge';
import { Button, Card, Row, SummaryRow } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useSubmit } from '../../hooks/useSubmit';
import { cancelOrder, DELIVERY_LABELS, fetchOrder, fetchPaymentDeadline, fullAddress, ORDER_STATUS_LABELS, PAYMENT_LABELS } from '../../orders';
import { colors } from '../../theme';
import { formatDateTime, formatVnd } from '../../utils/format';
import { validators } from '../../utils/validators';

const POLL_MS = 2000;
const POLL_LIMIT_MS = 30000;

const PAYMENT_RESULTS = {
  checking: ['info', 'Đang xác nhận thanh toán...'],
  confirmed: ['success', 'Thanh toán thành công'],
  timeout: ['warning', 'Chưa nhận được xác nhận thanh toán. Vui lòng kéo xuống để tải lại sau ít phút'],
  late: ['warning', 'Đơn đã bị hủy trước khi nhận được thanh toán. Tiền sẽ được hoàn lại tự động'],
  failed: ['error', 'Thanh toán thất bại. Vui lòng thử lại'],
  cancelled: ['warning', 'Bạn đã hủy thanh toán'],
};

export default function OrderDetail() {
  const { code } = useLocalSearchParams();
  const { user } = useAuth();
  if (!user) return <LoginPrompt testID="orders-guest" buttonTestID="orders-login" text="Đăng nhập để xem đơn hàng của bạn" />;
  return <Detail key={`${user.id}-${code}`} code={code} />;
}

/** Theo dõi đơn sau khi MockPay báo kết quả (REQ-MOB-44). Thành công hay chưa do trạng thái đơn trên máy chủ quyết định */
function usePaymentResult(load) {
  const { payment, at } = useLocalSearchParams();
  const [result, setResult] = useState(null);
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    if (!payment) return undefined;
    setResult(payment);
    if (payment !== 'success') return undefined;
    let stopped = false;
    const poll = async () => {
      const end = Date.now() + POLL_LIMIT_MS;
      setWaiting(true);
      while (!stopped && Date.now() < end) {
        const order = await load();
        if (order && order.status !== 'PENDING_PAYMENT') break;
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      }
      if (!stopped) setWaiting(false);
    };
    poll();
    return () => {
      stopped = true;
      setWaiting(false);
    };
  }, [payment, at, load]);

  return { result, waiting, clear: useCallback(() => setResult(null), []) };
}

function paymentBanner(order, { result, waiting }) {
  if (!result) return null;
  if (order.status === 'PENDING_PAYMENT') return PAYMENT_RESULTS[result === 'success' ? (waiting ? 'checking' : 'timeout') : result];
  if (result !== 'success') return null;
  if (order.status !== 'CANCELLED') return PAYMENT_RESULTS.confirmed;
  return order.timeline.some((t) => t.status === 'CONFIRMED') ? null : PAYMENT_RESULTS.late;
}

function PaymentDeadline({ order }) {
  const [deadline, setDeadline] = useState('');
  useEffect(() => {
    fetchPaymentDeadline(order)
      .then((iso) => setDeadline(formatDateTime(iso)))
      .catch(() => {}); // không có giờ cụ thể thì vẫn nhắc còn chờ thanh toán
  }, [order]);
  return <Message testID="payment-deadline" type="warning">{deadline ? `Vui lòng thanh toán trước ${deadline}, quá hạn đơn sẽ tự động bị hủy.` : 'Đơn đang chờ thanh toán, quá hạn đơn sẽ tự động bị hủy.'}</Message>;
}

function Detail({ code }) {
  const router = useRouter();
  const { bottom } = useSafeAreaInsets();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const latest = useRef(0); // lần tải cũ về muộn không được ghi đè kết quả mới

  const show = useCallback((next) => {
    latest.current++;
    setOrder(next);
    setError(null);
  }, []);

  const load = useCallback(async () => {
    const seq = ++latest.current;
    try {
      const next = await fetchOrder(code);
      if (seq === latest.current) show(next);
      return next;
    } catch (err) {
      if (seq === latest.current) {
        if (err.status === 404) setOrder(null);
        setError(err);
      }
      return null;
    }
  }, [code, show]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const payment = usePaymentResult(load);

  const reload = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  if (!order) {
    if (!error || refreshing) return <ActivityIndicator testID="order-loading" size="large" color={colors.primary} style={styles.screen} />;
    const notFound = error.status === 404;
    return (
      <View testID={notFound ? 'not-found-page' : 'order-error-page'} style={[styles.screen, styles.state]}>
        {notFound ? <Text style={styles.title}>Không tìm thấy đơn hàng</Text> : <Message testID="order-error">{errorText(error)}</Message>}
        {notFound ? (
          <Button testID="not-found-orders" title="Xem đơn hàng của tôi" onPress={() => router.dismissTo('/orders')} />
        ) : (
          <Button testID="order-retry" title="Thử lại" onPress={reload} />
        )}
      </View>
    );
  }

  const banner = paymentBanner(order, payment);
  const canPay = order.allowedActions.includes('PAY');
  const canCancel = order.allowedActions.includes('CANCEL');
  const payNow = () => {
    payment.clear();
    router.navigate(`/pay/${code}`);
  };
  return (
    <View style={styles.screen}>
      <ScrollView testID="order-screen" style={styles.screen} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
        <Message testID="order-error">{error && errorText(error)}</Message>
        <Card>
          <View style={styles.head}>
            <Text testID="order-detail-code" accessibilityRole="header" style={styles.title}>{order.code}</Text>
            <OrderStatusBadge status={order.status} />
          </View>
          <Row label="Ngày đặt" value={formatDateTime(order.createdAt)} testID="order-created-at" />
        </Card>
        {banner && <Message testID="payment-banner" type={banner[0]}>{banner[1]}</Message>}
        {order.status === 'PENDING_PAYMENT' && <PaymentDeadline order={order} />}
        {order.status === 'CANCELLED' && order.cancelReason && <Message testID="cancel-reason" type="warning">{`Lý do hủy: ${order.cancelReason}`}</Message>}
        <Items items={order.items} onOpen={(id) => router.navigate(`/products/${id}`)} />
        <Delivery order={order} />
        <Amounts order={order} />
        <Timeline timeline={order.timeline} />
      </ScrollView>
      {(canPay || canCancel) && (
        <View style={[styles.footer, { paddingBottom: 12 + bottom }]}>
          {canPay && <Button testID="pay-now" title="Thanh toán ngay" disabled={payment.waiting} onPress={payNow} />}
          {canCancel && <Button testID="cancel-order" title="Hủy đơn" variant="danger" onPress={() => setCancelling(true)} />}
        </View>
      )}
      {cancelling && <CancelDialog code={code} onCancelled={(next) => { payment.clear(); show(next); }} onRejected={load} onClose={() => setCancelling(false)} />}
    </View>
  );
}

function Items({ items, onOpen }) {
  return (
    <Card testID="order-items">
      <Text accessibilityRole="header" style={styles.heading}>Sản phẩm</Text>
      {items.map((i) => (
        <View key={i.productId} testID="order-item" style={styles.item}>
          <Text testID="order-item-name" accessibilityRole="link" onPress={() => onOpen(i.productId)} style={styles.itemName}>{i.name}</Text>
          <Text testID="order-item-sku" style={styles.muted}>{`SKU: ${i.sku}`}</Text>
          <View style={styles.itemRow}>
            <Text testID="order-item-qty" style={styles.text}>{`${formatVnd(i.unitPrice.amount)} × ${i.quantity}`}</Text>
            <Text testID="order-item-total" style={styles.bold}>{formatVnd(i.lineTotal.amount)}</Text>
          </View>
        </View>
      ))}
    </Card>
  );
}

function Delivery({ order }) {
  const { shippingAddress: to, delivery, payment, note, groupCode } = order;
  return (
    <Card>
      <Row label="Giao đến" value={`${to.receiverName} – ${to.phone}\n${fullAddress(to)}`} testID="order-address" />
      <Row label="Cách giao hàng" value={DELIVERY_LABELS[delivery.method]} testID="order-delivery" />
      <Row label="Phương thức thanh toán" value={PAYMENT_LABELS[payment.method]} testID="order-payment-method" />
      {!!note && <Row label="Ghi chú" value={note} testID="order-note-view" />}
      {!!groupCode && <Row label="Nhóm đơn giao nhiều địa chỉ" value={groupCode} testID="order-group" />}
    </Card>
  );
}

function Amounts({ order }) {
  const { subtotal, discount, shippingFee, total, vat } = order.amounts;
  return (
    <Card testID="order-summary">
      <SummaryRow label="Tạm tính" testID="summary-subtotal" value={formatVnd(subtotal.amount)} />
      {discount.amount > 0 && <SummaryRow label={order.couponCode ? `Giảm giá (${order.couponCode})` : 'Giảm giá'} testID="summary-discount" value={`-${formatVnd(discount.amount)}`} />}
      <SummaryRow label="Phí vận chuyển" testID="summary-shipping" value={shippingFee.amount === 0 ? 'Miễn phí' : formatVnd(shippingFee.amount)} />
      <View style={styles.itemRow}>
        <Text style={styles.bold}>Tổng thanh toán</Text>
        <Text testID="summary-total" style={styles.total}>{formatVnd(total.amount)}</Text>
      </View>
      {vat && <SummaryRow label="Trong đó VAT đã gồm" testID="order-vat-amount" value={formatVnd(vat.amount)} />}
    </Card>
  );
}

function Timeline({ timeline }) {
  return (
    <Card testID="order-timeline">
      <Text accessibilityRole="header" style={styles.heading}>Lịch sử trạng thái</Text>
      {timeline.map((t) => (
        <View key={`${t.status}-${t.at}`} testID="timeline-item" style={styles.item}>
          <Text testID="timeline-status" style={styles.bold}>{ORDER_STATUS_LABELS[t.status]}</Text>
          <Text testID="timeline-time" style={styles.muted}>{formatDateTime(t.at)}</Text>
          {!!t.note && <Text testID="timeline-note" style={styles.muted}>{t.note}</Text>}
        </View>
      ))}
    </Card>
  );
}

function CancelDialog({ code, onCancelled, onRejected, onClose }) {
  const toast = useToast();
  const { busy, submit } = useSubmit();
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const confirm = () =>
    submit(async () => {
      const value = reason.trim();
      const invalid = validators.length(value, 5, 200, 'Lý do hủy');
      setError(invalid || '');
      if (invalid) return;
      try {
        onCancelled(await cancelOrder(code, value));
        onClose();
        toast('Đã hủy đơn hàng');
      } catch (err) {
        if (err.status !== 409) return setError(errorText(err));
        // Trạng thái đơn đã đổi, có thể do chính lần gửi trước bị mất phản hồi (REQ-MOB-41)
        const fresh = await onRejected();
        onClose();
        if (fresh?.status === 'CANCELLED') toast('Đơn hàng đã được hủy');
        else toast(errorText(err), 'error');
      }
    });

  const close = () => !busy && onClose();
  return (
    <Dialog visible testID="cancel-modal" title={`Hủy đơn ${code}`} onClose={close}>
      <TextField
        label="Lý do hủy"
        testID="cancel-reason-input"
        required
        hint="5–200 ký tự"
        error={error}
        value={reason}
        onChangeText={(v) => {
          setReason(v);
          setError('');
        }}
        editable={!busy}
        multiline
        maxLength={300}
        autoCapitalize="sentences"
      />
      <View style={styles.actions}>
        <LinkButton testID="cancel-modal-close" title="Đóng" onPress={close} disabled={busy} />
        <Button testID="cancel-confirm" title={busy ? 'Đang xử lý...' : 'Xác nhận hủy'} variant="danger" disabled={busy} onPress={confirm} />
      </View>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  state: { justifyContent: 'center', padding: 24, gap: 16 },
  content: { padding: 16, gap: 12 },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 20, fontWeight: '600', color: colors.text },
  heading: { fontSize: 17, fontWeight: '600', color: colors.text },
  item: { gap: 2 },
  itemName: { fontSize: 15, fontWeight: '500', color: colors.primary },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  text: { fontSize: 15, color: colors.text },
  bold: { fontSize: 15, fontWeight: '600', color: colors.text },
  muted: { fontSize: 13, color: colors.muted },
  total: { fontSize: 18, fontWeight: '700', color: colors.danger },
  footer: { gap: 8, padding: 12, backgroundColor: colors.card, borderTopWidth: 1, borderColor: colors.border },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 24 },
});
