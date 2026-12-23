import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText } from '../../api';
import { DetailState } from '../../components/DetailState';
import { Dialog } from '../../components/Dialog';
import { LinkButton, Message, TextField } from '../../components/form';
import { LoginPrompt } from '../../components/LoginPrompt';
import { OrderStatusBadge, ReturnStatusBadge } from '../../components/StatusBadge';
import { Button, Card, Row, SummaryRow } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useDetail } from '../../hooks/useDetail';
import { useLiveReload } from '../../hooks/useLiveReload';
import { useSubmit } from '../../hooks/useSubmit';
import { cancelOrder, DELIVERY_LABELS, fetchOrder, fetchPaymentDeadline, fullAddress, ORDER_STATUS_LABELS, PAYMENT_LABELS } from '../../orders';
import { fetchReturnInfo } from '../../returns';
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
  const detail = useDetail(useCallback(() => fetchOrder(code), [code]));
  const { data: order, error, refreshing, show, load, reload } = detail;
  const [cancelling, setCancelling] = useState(false);
  const payment = usePaymentResult(load);
  const returns = useReturnInfo(order);
  // return.updated chỉ có mã yêu cầu: đơn Đã giao nào cũng tải lại, yêu cầu có thể vừa được tạo ở nơi khác
  useLiveReload(
    ({ type, data }) => (type === 'order.updated' && data.orderCode === code) || (type === 'return.updated' && order?.status === 'DELIVERED'),
    load
  );

  if (!order) {
    return (
      <DetailState name="order" detail={detail} notFoundText="Không tìm thấy đơn hàng">
        <Button testID="not-found-orders" title="Xem đơn hàng của tôi" onPress={() => router.dismissTo('/orders')} />
      </DetailState>
    );
  }

  const banner = paymentBanner(order, payment);
  const canPay = order.allowedActions.includes('PAY');
  const canCancel = order.allowedActions.includes('CANCEL');
  const canReturn = !!returns.info?.canReturn;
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
        <Returns {...returns} onOpen={(returnCode) => router.navigate(`/returns/${returnCode}`)} />
        <Timeline timeline={order.timeline} />
      </ScrollView>
      {(canPay || canCancel || canReturn) && (
        <View style={[styles.footer, { paddingBottom: 12 + bottom }]}>
          {canPay && <Button testID="pay-now" title="Thanh toán ngay" disabled={payment.waiting} onPress={payNow} />}
          {canCancel && <Button testID="cancel-order" title="Hủy đơn" variant="danger" onPress={() => setCancelling(true)} />}
          {canReturn && <Button testID="return-request" title="Yêu cầu trả hàng" onPress={() => router.navigate({ pathname: '/return-new', params: { order: code } })} />}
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

/** Thông tin trả hàng của đơn Đã giao, lấy lại mỗi khi đơn được tải lại (REQ-MOB-58) */
function useReturnInfo(order) {
  const [result, setResult] = useState({});
  useEffect(() => {
    if (order?.status !== 'DELIVERED') return undefined;
    let stale = false;
    fetchReturnInfo(order.code)
      .then((info) => !stale && setResult({ info }))
      .catch((error) => !stale && setResult((r) => ({ ...r, error })));
    return () => {
      stale = true;
    };
  }, [order]);
  return order?.status === 'DELIVERED' ? result : {};
}

function Returns({ info, error, onOpen }) {
  if (error) return <Message testID="order-returns-error">{`Không tải được thông tin trả hàng. ${errorText(error)}`}</Message>;
  if (!info) return null;
  const { refundedAmount, returns, canReturn, returnDeadline } = info;
  return (
    <Card testID="order-returns">
      <Text accessibilityRole="header" style={styles.heading}>Trả hàng</Text>
      {refundedAmount > 0 && <SummaryRow label="Đã hoàn tiền" testID="order-refunded" value={formatVnd(refundedAmount)} />}
      {returns.map((r) => (
        <Pressable key={r.code} testID="order-return-item" accessibilityRole="button" onPress={() => onOpen(r.code)} style={styles.returnRow}>
          <Text testID="order-return-code" style={styles.itemName}>{r.code}</Text>
          <ReturnStatusBadge status={r.status} />
        </Pressable>
      ))}
      {canReturn ? (
        <Text testID="return-deadline" style={styles.muted}>{`Hạn trả hàng: ${formatDateTime(returnDeadline)}`}</Text>
      ) : (
        <Text testID="return-unavailable" style={styles.muted}>{`Không thể yêu cầu trả hàng (đã hết hạn ${formatDateTime(returnDeadline)} hoặc đã trả hết sản phẩm).`}</Text>
      )}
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
  content: { padding: 16, gap: 12 },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 20, fontWeight: '600', color: colors.text },
  heading: { fontSize: 17, fontWeight: '600', color: colors.text },
  item: { gap: 2 },
  itemName: { fontSize: 15, fontWeight: '500', color: colors.primary },
  returnRow: { minHeight: 44, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  text: { fontSize: 15, color: colors.text },
  bold: { fontSize: 15, fontWeight: '600', color: colors.text },
  muted: { fontSize: 13, color: colors.muted },
  total: { fontSize: 18, fontWeight: '700', color: colors.danger },
  footer: { gap: 8, padding: 12, backgroundColor: colors.card, borderTopWidth: 1, borderColor: colors.border },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 24 },
});
