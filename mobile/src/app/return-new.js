import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText } from '../api';
import { DetailState } from '../components/DetailState';
import { LinkButton, Message, RadioOption, TextField } from '../components/form';
import { LoginPrompt } from '../components/LoginPrompt';
import { QuantityStepper } from '../components/QuantityStepper';
import { PhotoButtons, PhotoGrid } from '../components/ReturnPhotos';
import { Button, Card, SummaryRow } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useDetail } from '../hooks/useDetail';
import { useSubmit } from '../hooks/useSubmit';
import { addReturnPhotos, createReturn, fetchReturnInfo, previewReturn, RETURN_REASON_LABELS } from '../returns';
import { colors } from '../theme';
import { formatDateTime, formatVnd } from '../utils/format';

const MAX_NOTE = 500;
const NO_RESPONSE = 'Chưa nhận được phản hồi nên chưa biết yêu cầu đã được gửi hay chưa. Bấm "Gửi yêu cầu" để thử lại, yêu cầu sẽ không bị gửi trùng';
const QTY_IDS = { decrease: 'return-item-decrease', value: 'return-item-qty', increase: 'return-item-increase' };

/** Gửi yêu cầu trả hàng cho đơn ?order=<mã đơn> (REQ-MOB-59..62) */
export default function ReturnNew() {
  const { order } = useLocalSearchParams();
  const { user } = useAuth();
  if (!user) return <LoginPrompt testID="return-guest" buttonTestID="return-login" text="Đăng nhập để yêu cầu trả hàng" />;
  return <LoadOrder key={`${user.id}-${order}`} code={order} />;
}

function LoadOrder({ code }) {
  const router = useRouter();
  const detail = useDetail(useCallback(() => fetchReturnInfo(code), [code]));
  const { data: order, load } = detail;
  if (!order) {
    return (
      <DetailState name="return-form" detail={detail} notFoundText="Không tìm thấy đơn hàng">
        <Button testID="not-found-orders" title="Xem đơn hàng của tôi" onPress={() => router.dismissTo('/orders')} />
      </DetailState>
    );
  }
  if (!order.canReturn) {
    return (
      <View style={styles.center}>
        <Message testID="return-unavailable" type="warning">Đơn hàng này không thể yêu cầu trả hàng: chưa giao, đã hết hạn hoặc đã trả hết sản phẩm.</Message>
        <Button testID="view-order" title="Xem đơn hàng" onPress={() => router.dismissTo(`/orders/${code}`)} />
      </View>
    );
  }
  return <ReturnForm order={order} onStale={load} />;
}

/** Số tiền hoàn do máy chủ tính cho lựa chọn hiện tại (REQ-RET-06) */
function useRefundPreview(orderCode, items, reason) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState(null);
  const body = JSON.stringify({ items, reason: reason || undefined });
  const key = items.length ? `${body}|${version}` : null;

  useEffect(() => {
    if (!key) return undefined;
    let stale = false;
    previewReturn(orderCode, JSON.parse(body))
      .then((preview) => !stale && setResult({ key, preview }))
      .catch((error) => !stale && setResult({ key, error }));
    return () => {
      stale = true;
    };
  }, [orderCode, key, body]);

  // Số tiền của lựa chọn trước không được hiện cạnh lựa chọn mới
  const current = key && result?.key === key ? result : null;
  return { preview: current?.preview, error: current?.error, loading: !!key && !current, retry: () => setVersion((v) => v + 1) };
}

function ReturnForm({ order, onStale }) {
  const router = useRouter();
  const navigation = useNavigation();
  const headerHeight = useHeaderHeight();
  const { bottom } = useSafeAreaInsets();
  const toast = useToast();
  const { busy, submit } = useSubmit();
  const [quantities, setQuantities] = useState({}); // { orderItemId: số lượng }
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState([]); // uri ảnh đã thu nhỏ
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const known = useRef(null); // mã các yêu cầu đã có trước lần gửi đầu tiên
  const unknown = useRef(false); // lần gửi trước mất phản hồi

  const items = Object.entries(quantities)
    .filter(([, quantity]) => quantity > 0)
    .map(([id, quantity]) => ({ orderItemId: Number(id), quantity }));
  const { preview, error: previewError, loading, retry } = useRefundPreview(order.code, items, reason);
  const noteError = note.trim().length > MAX_NOTE ? `Ghi chú tối đa ${MAX_NOTE} ký tự` : '';

  const change = (field, setter) => (value) => {
    setter(value);
    setErrors((e) => ({ ...e, [field]: undefined }));
    setError('');
  };
  const setQuantity = (id) => change('items', (quantity) => setQuantities((q) => ({ ...q, [id]: quantity })));

  /** API tạo yêu cầu không có Idempotency-Key: sau khi mất phản hồi, tìm yêu cầu mới của đơn trước khi gửi lại (REQ-MOB-62) */
  const findLost = async () => {
    const { returns } = await fetchReturnInfo(order.code);
    return returns.find((r) => !known.current.has(r.code));
  };

  const send = () =>
    submit(async () => {
      const errs = { items: !items.length && 'Chọn ít nhất một sản phẩm để trả', reason: !reason && 'Vui lòng chọn lý do trả hàng' };
      setErrors(errs);
      setError('');
      if (errs.items || errs.reason || noteError) return setError('Vui lòng kiểm tra lại thông tin');

      known.current ??= new Set(order.returns.map((r) => r.code));
      let created;
      try {
        created = unknown.current ? await findLost() : undefined;
        created ??= await createReturn(order.code, { reason, note: note.trim() || undefined, items });
      } catch (err) {
        if (err.status === 0 || err.status >= 500) {
          unknown.current = true;
          return setError(NO_RESPONSE);
        }
        setError(errorText(err));
        onStale(); // số lượng còn trả được hoặc hạn trả có thể đã đổi
        return;
      }

      const { failed } = await addReturnPhotos(created.code, photos, (n) => setProgress(`Đang tải ảnh ${n}/${photos.length}...`));
      toast('Đã gửi yêu cầu trả hàng');
      if (!navigation.isFocused()) return; // đã bấm Quay lại trong lúc chờ
      router.replace({ pathname: `/returns/${created.code}`, params: failed ? { failedPhotos: failed } : {} });
    });

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} style={styles.flex}>
      <ScrollView testID="return-form" style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card>
          <Text testID="return-order-code" accessibilityRole="header" style={styles.heading}>{`Đơn hàng ${order.code}`}</Text>
          <Text testID="return-deadline" style={styles.text}>{`Hạn trả hàng: ${formatDateTime(order.returnDeadline)}`}</Text>
          <Text style={styles.muted}>Phí vận chuyển chỉ được hoàn khi trả toàn bộ đơn vì lỗi từ shop (sản phẩm lỗi, giao nhầm, sai mô tả).</Text>
        </Card>

        <Card testID="return-items">
          <Text accessibilityRole="header" style={styles.heading}>Sản phẩm muốn trả</Text>
          {order.items.map((i) => (
            <View key={i.id} testID="return-item-row" style={styles.item}>
              <View style={styles.shrink}>
                <Text testID="return-item-name" style={styles.bold}>{i.name}</Text>
                <Text style={styles.muted}>{formatVnd(i.unitPrice)}</Text>
                <Text testID="return-item-max" style={styles.muted}>{`Có thể trả: ${i.returnableQty}`}</Text>
              </View>
              <QuantityStepper value={quantities[i.id] ?? 0} min={0} max={i.returnableQty} disabled={busy} onChange={setQuantity(i.id)} ids={QTY_IDS} name={i.name} />
            </View>
          ))}
          {errors.items && <Text testID="return-items-error" style={styles.error}>{errors.items}</Text>}
        </Card>

        <Card>
          <Text accessibilityRole="header" style={styles.heading}>Lý do trả hàng</Text>
          {Object.entries(RETURN_REASON_LABELS).map(([value, label]) => (
            <RadioOption key={value} testID={`return-reason-${value}`} label={label} selected={reason === value} disabled={busy} onPress={() => change('reason', setReason)(value)} />
          ))}
          {errors.reason && <Text testID="return-reason-error" style={styles.error}>{errors.reason}</Text>}
        </Card>

        <Card>
          <TextField
            label="Mô tả thêm"
            testID="return-note"
            value={note}
            onChangeText={change('note', setNote)}
            hint={`${note.trim().length}/${MAX_NOTE}`}
            error={noteError}
            editable={!busy}
            multiline
            maxLength={600}
            autoCapitalize="sentences"
          />
        </Card>

        <Card>
          <Text accessibilityRole="header" style={styles.heading}>Ảnh sản phẩm</Text>
          <Text style={styles.muted}>Không bắt buộc. Ảnh giúp shop duyệt nhanh hơn.</Text>
          <PhotoGrid photos={photos.map((uri) => ({ key: uri, uri }))} disabled={busy} onRemove={(uri) => setPhotos((p) => p.filter((x) => x !== uri))} />
          <PhotoButtons count={photos.length} disabled={busy} onPick={(uris) => setPhotos((p) => [...p, ...uris])} />
        </Card>

        {loading && <ActivityIndicator testID="return-preview-loading" color={colors.primary} />}
        {preview && (
          <Card testID="return-preview">
            <SummaryRow label="Tiền hàng trả lại" testID="return-preview-items" value={formatVnd(preview.itemsValue)} />
            <SummaryRow label="Trừ phần giảm giá đã hưởng" testID="return-preview-discount" value={`-${formatVnd(preview.discountShare)}`} />
            {preview.shippingFeeRefunded > 0 && <SummaryRow label="Hoàn phí vận chuyển" testID="return-preview-shipping" value={`+${formatVnd(preview.shippingFeeRefunded)}`} />}
          </Card>
        )}
        {previewError && (
          <>
            <Message testID="return-preview-error">{errorText(previewError)}</Message>
            <LinkButton testID="return-preview-retry" title="Thử lại" onPress={retry} />
          </>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: 12 + bottom }]}>
        <Message testID="return-error">{error}</Message>
        <View style={styles.footerRow}>
          <View style={styles.shrink}>
            <Text style={styles.muted}>Dự kiến hoàn</Text>
            <Text testID="return-preview-refund" style={styles.total}>{preview ? formatVnd(preview.refundAmount) : '—'}</Text>
          </View>
          <View style={styles.send}>
            <Button testID="return-submit" title={busy ? progress || 'Đang gửi...' : 'Gửi yêu cầu'} disabled={busy} onPress={send} />
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12 },
  heading: { fontSize: 17, fontWeight: '600', color: colors.text },
  text: { fontSize: 15, color: colors.text },
  bold: { fontSize: 15, fontWeight: '600', color: colors.text },
  muted: { fontSize: 13, color: colors.muted },
  error: { fontSize: 14, color: colors.danger },
  item: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  shrink: { flexShrink: 1, gap: 2 },
  footer: { gap: 8, padding: 12, backgroundColor: colors.card, borderTopWidth: 1, borderColor: colors.border },
  footerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  send: { minWidth: 160 },
  total: { fontSize: 18, fontWeight: '700', color: colors.danger },
});
