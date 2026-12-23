import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText } from '../../api';
import { DetailState } from '../../components/DetailState';
import { LinkButton, Message } from '../../components/form';
import { LoginPrompt } from '../../components/LoginPrompt';
import { PhotoButtons, PhotoGrid } from '../../components/ReturnPhotos';
import { ReturnStatusBadge } from '../../components/StatusBadge';
import { Button, Card, Row, SummaryRow } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useDetail } from '../../hooks/useDetail';
import { useLiveReload } from '../../hooks/useLiveReload';
import { useSubmit } from '../../hooks/useSubmit';
import { addReturnPhotos, cancelReturn, fetchReturn } from '../../returns';
import { colors } from '../../theme';
import { formatDateTime, formatVnd } from '../../utils/format';

export default function ReturnDetail() {
  const { code } = useLocalSearchParams();
  const { user } = useAuth();
  if (!user) return <LoginPrompt testID="returns-guest" buttonTestID="returns-login" text="Đăng nhập để xem yêu cầu trả hàng của bạn" />;
  return <Detail key={`${user.id}-${code}`} code={code} />;
}

function statusBanner({ status, rejectReason, refundAmount, refund }) {
  if (status === 'APPROVED') return ['info', 'return-approved', 'Yêu cầu đã được duyệt. Vui lòng gửi hàng về cho shop để được hoàn tiền.'];
  if (status === 'REJECTED') return ['warning', 'return-reject-reason', `Lý do từ chối: ${rejectReason}`];
  if (status === 'REFUND_FAILED') return ['error', 'return-refund-failed', 'Hoàn tiền chưa thành công. Shop sẽ liên hệ và xử lý lại cho bạn.'];
  if (status === 'REFUNDED') return ['success', 'return-refunded', `Đã hoàn ${formatVnd(refundAmount)} ${refund?.method === 'CARD' ? 'về thẻ của bạn' : '(hoàn thủ công cho đơn COD)'}.`];
  return null;
}

function Detail({ code }) {
  const router = useRouter();
  const toast = useToast();
  const { bottom } = useSafeAreaInsets();
  const { failedPhotos } = useLocalSearchParams(); // số ảnh chưa tải lên được lúc tạo yêu cầu
  const [missing, setMissing] = useState(Number(failedPhotos) || 0);
  const detail = useDetail(useCallback(() => fetchReturn(code), [code]));
  const { data: ret, error, refreshing, show, load, reload } = detail;
  const { busy, submit } = useSubmit();
  useLiveReload(({ type, data }) => type === 'return.updated' && data.returnCode === code, load);

  if (!ret) {
    return (
      <DetailState name="return" detail={detail} notFoundText="Không tìm thấy yêu cầu trả hàng">
        <Button testID="not-found-returns" title="Xem yêu cầu trả hàng của tôi" onPress={() => router.navigate('/returns')} />
      </DetailState>
    );
  }

  const cancel = () =>
    submit(async () => {
      try {
        show(await cancelReturn(code));
        toast('Đã hủy yêu cầu trả hàng');
      } catch (err) {
        // Trạng thái đã đổi, có thể do chính lần gửi trước bị mất phản hồi
        const fresh = await load();
        if (fresh?.status === 'CANCELLED') toast('Yêu cầu trả hàng đã được hủy');
        else toast(errorText(err), 'error');
      }
    });
  const confirmCancel = () =>
    Alert.alert('Hủy yêu cầu', 'Bạn chắc chắn muốn hủy yêu cầu trả hàng này?', [
      { text: 'Đóng', style: 'cancel' },
      { text: 'Hủy yêu cầu', style: 'destructive', onPress: cancel },
    ]);

  const addPhotos = (uris) =>
    submit(async () => {
      const { error: failure, failed } = await addReturnPhotos(code, uris);
      await load(); // ảnh mất phản hồi có thể đã lên máy chủ: hiện theo dữ liệu thật
      setMissing(0);
      if (failure) toast(`${failed} ảnh chưa tải lên được. ${errorText(failure)}`, 'error');
      else toast('Đã thêm ảnh');
    });

  const banner = statusBanner(ret);
  return (
    <View style={styles.screen}>
      <ScrollView testID="return-screen" style={styles.screen} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
        <Message testID="return-error">{error && errorText(error)}</Message>
        <Card>
          <View style={styles.head}>
            <Text testID="return-detail-code" accessibilityRole="header" style={styles.title}>{ret.code}</Text>
            <ReturnStatusBadge status={ret.status} />
          </View>
          <Row label="Ngày gửi" value={formatDateTime(ret.createdAt)} testID="return-created-at" />
          <Row label="Lý do" value={ret.reasonLabel} testID="return-reason-label" />
          {!!ret.note && <Row label="Mô tả" value={ret.note} testID="return-note-view" />}
        </Card>
        {banner && <Message testID={banner[1]} type={banner[0]}>{banner[2]}</Message>}
        {missing > 0 && ret.canCancel && <Message testID="return-photos-failed" type="warning">{`Yêu cầu đã được gửi nhưng ${missing} ảnh chưa tải lên được. Hãy thêm lại ảnh ở bên dưới.`}</Message>}

        <Card testID="return-detail-items">
          <Text accessibilityRole="header" style={styles.heading}>Sản phẩm trả lại</Text>
          {ret.items.map((i) => (
            <View key={i.id} testID="return-detail-item" style={styles.item}>
              <Text testID="return-item-name" style={styles.bold}>{i.name}</Text>
              <Text style={styles.muted}>{`SKU: ${i.sku}`}</Text>
              <SummaryRow label={`${formatVnd(i.unitPrice)} × ${i.quantity}`} testID="return-item-total" value={formatVnd(i.unitPrice * i.quantity)} />
            </View>
          ))}
        </Card>

        {(ret.photos.length > 0 || ret.canCancel) && (
          <Card>
            <Text accessibilityRole="header" style={styles.heading}>Ảnh sản phẩm</Text>
            <PhotoGrid photos={ret.photos.map((p) => ({ key: p.id, url: p.url }))} />
            {ret.canCancel && <PhotoButtons count={ret.photos.length} disabled={busy} onPick={addPhotos} />}
          </Card>
        )}

        <Card testID="return-summary">
          <SummaryRow label="Tiền hàng trả lại" testID="return-items-value" value={formatVnd(ret.itemsValue)} />
          <SummaryRow label="Trừ giảm giá đã hưởng" testID="return-discount-share" value={`-${formatVnd(ret.discountShare)}`} />
          {ret.shippingRefund > 0 && <SummaryRow label="Hoàn phí vận chuyển" testID="return-shipping-refund" value={`+${formatVnd(ret.shippingRefund)}`} />}
          <View style={styles.totalRow}>
            <Text style={styles.bold}>Số tiền hoàn</Text>
            <Text testID="return-refund-amount" style={styles.total}>{formatVnd(ret.refundAmount)}</Text>
          </View>
        </Card>

        <Card testID="return-timeline">
          <Text accessibilityRole="header" style={styles.heading}>Lịch sử xử lý</Text>
          {ret.history.map((h) => (
            <View key={`${h.toStatus}-${h.createdAt}`} testID="return-timeline-item" style={styles.item}>
              <Text testID="return-timeline-status" style={styles.bold}>{h.toStatusLabel}</Text>
              <Text style={styles.muted}>{formatDateTime(h.createdAt)}</Text>
              <Text style={styles.muted}>{`Bởi: ${h.changedBy.name}${h.note ? ` – ${h.note}` : ''}`}</Text>
            </View>
          ))}
        </Card>
        <LinkButton testID="return-order-link" title={`Xem đơn hàng ${ret.orderCode}`} onPress={() => router.navigate(`/orders/${ret.orderCode}`)} />
      </ScrollView>
      {ret.canCancel && (
        <View style={[styles.footer, { paddingBottom: 12 + bottom }]}>
          <Button testID="return-cancel" title={busy ? 'Đang xử lý...' : 'Hủy yêu cầu'} variant="danger" disabled={busy} onPress={confirmCancel} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12 },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 20, fontWeight: '600', color: colors.text },
  heading: { fontSize: 17, fontWeight: '600', color: colors.text },
  item: { gap: 2 },
  bold: { fontSize: 15, fontWeight: '600', color: colors.text },
  muted: { fontSize: 13, color: colors.muted },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  total: { fontSize: 18, fontWeight: '700', color: colors.danger },
  footer: { padding: 12, backgroundColor: colors.card, borderTopWidth: 1, borderColor: colors.border },
});
