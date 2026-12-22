import { Stack, useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiV1, apiV2, errorText } from '../api';
import { LinkButton, Message, RadioOption, TextField } from '../components/form';
import { LoginPrompt } from '../components/LoginPrompt';
import { Button, Card, Row, SummaryRow } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { useSubmit } from '../hooks/useSubmit';
import { DELIVERY_LABELS, fullAddress, ORDER_STATUS_LABELS, PAYMENT_LABELS } from '../orders';
import { colors } from '../theme';
import { formatVnd } from '../utils/format';

const MAX_NOTE = 500;
const NO_RESPONSE = 'Chưa nhận được phản hồi nên chưa biết đơn đã được tạo hay chưa. Bấm "Đặt hàng" để gửi lại, đơn sẽ không bị tạo trùng';

export default function Checkout() {
  const { user } = useAuth();
  const [placed, setPlaced] = useState(null); // { userId, order }: không hiện đơn của người trước khi đổi tài khoản
  if (!user) return <LoginPrompt testID="checkout-guest" buttonTestID="checkout-login" text="Đăng nhập để đặt hàng" />;
  if (placed?.userId === user.id) return <Placed order={placed.order} />;
  return <CheckoutForm key={user.id} onPlaced={(order) => setPlaced({ userId: user.id, order })} />;
}

/** Địa chỉ đã lưu và địa chỉ đang chọn. Tải lại mỗi khi quay về màn hình này */
function useAddresses(onLoaded) {
  const { addressId: added } = useLocalSearchParams(); // địa chỉ vừa thêm ở màn hình Thêm địa chỉ
  const [addresses, setAddresses] = useState(null);
  const [picked, setPicked] = useState(null);
  const [error, setError] = useState('');
  const [fresh, setFresh] = useState(false); // danh sách là kết quả của lần tải mới nhất

  useEffect(() => {
    if (added) setPicked(Number(added));
  }, [added]);

  const load = useCallback(async () => {
    setError('');
    setFresh(false);
    try {
      setAddresses((await apiV1('/addresses')).items);
      setFresh(true);
    } catch (err) {
      setError(errorText(err));
    }
    onLoaded();
  }, [onLoaded]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const byId = (id) => addresses?.find((a) => a.id === id);
  // Địa chỉ vừa thêm chưa có trong danh sách cũ: chờ tải xong, không tự chuyển sang địa chỉ khác
  const waiting = picked !== null && !byId(picked) && !fresh;
  const address = waiting ? undefined : (byId(picked) ?? addresses?.find((a) => a.isDefault) ?? addresses?.[0]);
  return { addresses, address, pick: setPicked, error, load };
}

/** Bản xem trước tiền của máy chủ cho địa chỉ và cách giao đang chọn (REQ-SHP-08) */
function usePreview(addressId, delivery, version, onExpressUnavailable) {
  const key = addressId ? `${addressId}|${delivery}|${version}` : null;
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!addressId) return undefined;
    let stale = false;
    apiV1('/checkout/preview', { method: 'POST', body: { addressId, deliveryMethod: delivery } })
      .then((data) => !stale && setResult({ key, preview: data.orders[0], items: data.orders[0].items }))
      .catch((error) => {
        if (stale) return;
        if (error.code === 'EXPRESS_NOT_AVAILABLE') onExpressUnavailable();
        else setResult((r) => ({ key, error, items: r?.items }));
      });
    return () => {
      stale = true;
    };
  }, [key, addressId, delivery, onExpressUnavailable]);

  // Kết quả của lựa chọn trước không được hiện cạnh lựa chọn mới, trừ danh sách sản phẩm
  const current = result?.key === key ? result : null;
  return { preview: current?.preview, error: current?.error, items: result?.items, loading: !!key && !current };
}

function CheckoutForm({ onPlaced }) {
  const router = useRouter();
  const navigation = useNavigation();
  const headerHeight = useHeaderHeight();
  const { bottom } = useSafeAreaInsets();
  const toast = useToast();
  const { refresh: refreshCart } = useCart();
  const { busy, submit } = useSubmit();
  const [version, setVersion] = useState(0);
  const [delivery, setDelivery] = useState('STANDARD');
  const [method, setMethod] = useState('COD');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const attempt = useRef(null); // { content, key, unknown }: lần gửi gần nhất

  const recalculate = useCallback(() => setVersion((v) => v + 1), []);
  const toStandard = useCallback(() => setDelivery('STANDARD'), []);
  const { addresses, address, pick, error: addressError, load } = useAddresses(recalculate);
  const { preview, error: previewError, items, loading } = usePreview(address?.id, delivery, version, toStandard);

  const noteError = note.trim().length > MAX_NOTE ? `Ghi chú tối đa ${MAX_NOTE} ký tự` : '';
  const remote = preview?.zone === 'REMOTE';
  const choose = (setter) => (value) => {
    setError('');
    setter(value);
  };

  const placeOrder = () =>
    submit(async () => {
      setError(noteError);
      if (noteError) return;
      const body = { addressId: address.id, payment: { method }, delivery: { method: delivery }, note: note.trim() || undefined };
      const content = JSON.stringify(body);
      // Cùng nội dung thì giữ khóa cũ: lần trước đã thành công mà mất phản hồi thì nhận lại đúng đơn đó (REQ-MOB-34)
      if (attempt.current?.content !== content) attempt.current = { content, key: newKey(), unknown: attempt.current?.unknown };
      try {
        const { data } = await apiV2('/orders', { method: 'POST', body, headers: { 'Idempotency-Key': attempt.current.key } });
        refreshCart().catch(() => {});
        toast('Đặt hàng thành công');
        if (data.payment.method !== 'CARD') return onPlaced(data);
        if (!navigation.isFocused()) return; // đã bấm Quay lại trong lúc chờ máy chủ
        router.replace(`/orders/${data.code}`); // bấm quay lại từ trang thanh toán thì về chi tiết đơn (REQ-MOB-42)
        router.push(`/pay/${data.code}`);
      } catch (err) {
        // Chưa biết kết quả: giữ nguyên màn hình để gửi lại được, kể cả khi giỏ trên máy chủ đã trống
        if (err.status === 0 || err.status >= 500) {
          attempt.current.unknown = true;
          return setError(NO_RESPONSE);
        }
        setError(errorText(err));
        if (err.code === 'REQUEST_IN_PROGRESS') return;
        refreshCart().catch(() => {});
        load();
      }
    });

  if (previewError?.code === 'CART_EMPTY') return <EmptyCart maybePlaced={attempt.current?.unknown} />;
  if (!addresses) {
    return (
      <View testID="checkout-screen" style={styles.center}>
        {addressError ? (
          <>
            <Message testID="checkout-load-error">{addressError}</Message>
            <Button testID="checkout-retry" title="Thử lại" onPress={load} />
          </>
        ) : (
          <ActivityIndicator testID="checkout-loading" size="large" color={colors.primary} />
        )}
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} style={styles.flex}>
      <ScrollView testID="checkout-screen" style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Message testID="checkout-load-error">{addressError}</Message>
        {addressError && !previewError && <Button testID="checkout-retry" title="Thử lại" onPress={load} />}
        <Card>
          <Text accessibilityRole="header" style={styles.heading}>Địa chỉ giao hàng</Text>
          {!addresses.length && <Text testID="no-address" style={styles.text}>Bạn chưa có địa chỉ giao hàng</Text>}
          {addresses.map((a) => (
            <RadioOption key={a.id} testID="address-option" label={`${a.receiverName}, ${a.phone}, ${a.fullAddress}`} selected={a.id === address?.id} disabled={busy} onPress={() => choose(pick)(a.id)}>
              <Text style={styles.bold}>
                {`${a.receiverName} – ${a.phone}`}
                {a.isDefault && <Text style={styles.default}>  Mặc định</Text>}
              </Text>
              <Text style={styles.muted}>{a.fullAddress}</Text>
            </RadioOption>
          ))}
          <LinkButton testID="add-address-link" title="Thêm địa chỉ" onPress={() => router.navigate('/address-new')} disabled={busy} />
        </Card>

        <Card>
          <Text accessibilityRole="header" style={styles.heading}>Cách giao hàng</Text>
          <RadioOption testID="delivery-standard" label={DELIVERY_LABELS.STANDARD} selected={delivery === 'STANDARD'} disabled={busy} onPress={() => choose(setDelivery)('STANDARD')} />
          <RadioOption testID="delivery-express" label={`${DELIVERY_LABELS.EXPRESS} (+25.000 ₫)`} selected={delivery === 'EXPRESS'} disabled={busy || remote} onPress={() => choose(setDelivery)('EXPRESS')} />
          {remote && <Text testID="express-unavailable" style={styles.muted}>Giao nhanh không hỗ trợ khu vực vùng xa</Text>}
          {preview && <Text testID="zone-note" style={styles.muted}>{`Khu vực: ${preview.zoneLabel}`}</Text>}
        </Card>

        <Card>
          <Text accessibilityRole="header" style={styles.heading}>Phương thức thanh toán</Text>
          <RadioOption testID="payment-cod" label={PAYMENT_LABELS.COD} selected={method === 'COD'} disabled={busy} onPress={() => choose(setMethod)('COD')} />
          <Text style={styles.muted}>Áp dụng cho đơn không quá 20.000.000 ₫</Text>
          <RadioOption testID="payment-card" label={PAYMENT_LABELS.CARD} selected={method === 'CARD'} disabled={busy} onPress={() => choose(setMethod)('CARD')} />
        </Card>

        <Card>
          <TextField
            label="Ghi chú cho đơn hàng"
            testID="order-note"
            value={note}
            onChangeText={choose(setNote)}
            hint={`${note.trim().length}/${MAX_NOTE}`}
            error={noteError}
            editable={!busy}
            multiline
            maxLength={600}
            autoCapitalize="sentences"
          />
        </Card>

        {items && (
          <Card testID="checkout-items">
            <Text accessibilityRole="header" style={styles.heading}>Sản phẩm</Text>
            {items.map((i) => (
              <SummaryRow key={i.productId} testID="checkout-item-total" label={`${i.name} × ${i.quantity}`} value={formatVnd(i.lineTotal)} />
            ))}
          </Card>
        )}
        {(loading || (!address && addresses.length > 0 && !addressError)) && <ActivityIndicator testID="preview-loading" color={colors.primary} />}
        {preview && <Amounts preview={preview} />}
        {previewError && (
          <>
            {!error && <Message testID="preview-error">{errorText(previewError)}</Message>}
            <Button testID="preview-retry" title="Thử lại" onPress={() => { setError(''); load(); }} />
            <LinkButton testID="back-to-cart" title="Quay lại giỏ hàng" onPress={() => router.dismissTo('/cart')} />
          </>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: 12 + bottom }]}>
        <Message testID="checkout-error">{error}</Message>
        <View style={styles.footerRow}>
          <View style={styles.shrink}>
            <Text style={styles.muted}>Tổng thanh toán</Text>
            <Text testID="preview-total" style={styles.total}>{preview ? formatVnd(preview.total) : '—'}</Text>
          </View>
          <View style={styles.place}>
            <Button testID="place-order" title={busy ? 'Đang xử lý...' : 'Đặt hàng'} disabled={busy || !preview} onPress={placeOrder} />
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const newKey = () => `mobile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

function Amounts({ preview }) {
  const { subtotal, discount, baseShippingFee, expressFee, vatAmount } = preview;
  return (
    <Card testID="preview-single">
      <SummaryRow label="Tạm tính" testID="preview-subtotal" value={formatVnd(subtotal)} />
      {discount > 0 && <SummaryRow label="Giảm giá" testID="preview-discount" value={`-${formatVnd(discount)}`} />}
      <SummaryRow label="Phí vận chuyển cơ bản" testID="preview-base-fee" value={baseShippingFee === 0 ? 'Miễn phí' : formatVnd(baseShippingFee)} />
      {expressFee > 0 && <SummaryRow label="Phụ phí giao nhanh" testID="preview-express-fee" value={formatVnd(expressFee)} />}
      <SummaryRow label="Trong đó VAT đã gồm" testID="preview-vat" value={formatVnd(vatAmount)} />
    </Card>
  );
}

function EmptyCart({ maybePlaced }) {
  const router = useRouter();
  return (
    <View testID="checkout-empty" style={styles.center}>
      <Text style={styles.title}>Giỏ hàng đang trống</Text>
      {maybePlaced && <Message testID="maybe-placed" type="warning">Đơn hàng có thể đã được tạo ở lần gửi trước. Hãy kiểm tra Đơn hàng trước khi đặt lại</Message>}
      {maybePlaced && <Button testID="view-orders" title="Xem đơn hàng của tôi" onPress={() => router.dismissTo('/orders')} />}
      <Button testID="continue-shopping" title="Tiếp tục mua sắm" onPress={() => router.dismissTo('/products')} />
    </View>
  );
}

function Placed({ order }) {
  const router = useRouter();
  const { bottom } = useSafeAreaInsets();
  const { shippingAddress: to, amounts } = order;
  return (
    <ScrollView testID="order-success-screen" style={styles.flex} contentContainerStyle={[styles.content, { paddingBottom: 16 + bottom }]}>
      <Stack.Screen options={{ title: 'Đặt hàng thành công' }} />
      <Message testID="order-placed" type="success">Đặt hàng thành công! Cảm ơn bạn đã mua sắm tại ShopQA.</Message>
      <Card>
        <Row label="Mã đơn hàng" value={order.code} testID="order-detail-code" />
        <Row label="Trạng thái" value={ORDER_STATUS_LABELS[order.status]} testID="order-status" />
        <Row label="Giao đến" value={`${to.receiverName} – ${to.phone}\n${fullAddress(to)}`} testID="order-address" />
        <Row label="Cách giao hàng" value={DELIVERY_LABELS[order.delivery.method]} testID="order-delivery" />
        <Row label="Phương thức thanh toán" value={PAYMENT_LABELS[order.payment.method]} testID="order-payment" />
        <Row label="Tổng thanh toán" value={formatVnd(amounts.total.amount)} testID="order-total" />
        <Row label="Trong đó VAT đã gồm" value={formatVnd(amounts.vat.amount)} testID="order-vat" />
      </Card>
      <Button testID="view-order" title="Xem đơn hàng" onPress={() => router.replace(`/orders/${order.code}`)} />
      <LinkButton testID="continue-shopping" title="Tiếp tục mua sắm" onPress={() => router.dismissTo('/products')} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  shrink: { flexShrink: 1 },
  center: { flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.bg },
  title: { fontSize: 20, fontWeight: '600', color: colors.text, textAlign: 'center' },
  content: { padding: 16, gap: 12 },
  heading: { fontSize: 17, fontWeight: '600', color: colors.text },
  text: { fontSize: 15, color: colors.text },
  bold: { fontSize: 15, fontWeight: '500', color: colors.text },
  default: { fontSize: 13, fontWeight: '600', color: colors.primary },
  muted: { fontSize: 13, color: colors.muted },
  footer: { padding: 12, gap: 8, backgroundColor: colors.card, borderTopWidth: 1, borderColor: colors.border },
  footerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  total: { fontSize: 19, fontWeight: '700', color: colors.danger },
  place: { minWidth: 140 },
});
