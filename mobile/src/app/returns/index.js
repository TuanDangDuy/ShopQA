import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CursorList, EmptyText } from '../../components/CursorList';
import { LinkButton } from '../../components/form';
import { LoginPrompt } from '../../components/LoginPrompt';
import { ReturnStatusBadge } from '../../components/StatusBadge';
import { StatusTabs } from '../../components/StatusTabs';
import { useAuth } from '../../context/AuthContext';
import { useCursorList } from '../../hooks/useCursorList';
import { useLiveReload } from '../../hooks/useLiveReload';
import { fetchReturns, RETURN_STATUS_LABELS } from '../../returns';
import { colors, radius } from '../../theme';
import { formatDateTime, formatVnd } from '../../utils/format';

export default function Returns() {
  const { user } = useAuth();
  return user ? <UserReturns key={user.id} /> : <LoginPrompt testID="returns-guest" buttonTestID="returns-login" text="Đăng nhập để xem yêu cầu trả hàng của bạn" />;
}

function UserReturns() {
  const [status, setStatus] = useState('');
  return (
    <View testID="returns-screen" style={styles.screen}>
      <View style={styles.toolbar}>
        <StatusTabs testID="returns-status-filter" itemTestID={(v) => `return-tab-${v || 'ALL'}`} labels={RETURN_STATUS_LABELS} value={status} onChange={setStatus} />
      </View>
      <ReturnList key={status} status={status} onReset={() => setStatus('')} />
    </View>
  );
}

function ReturnList({ status, onReset }) {
  const router = useRouter();
  const list = useCursorList(fetchReturns, useMemo(() => ({ status }), [status]));
  const { sync } = list;
  useFocusEffect(
    useCallback(() => {
      sync();
    }, [sync])
  );
  useLiveReload(({ type }) => type === 'return.updated', sync);

  return (
    <CursorList
      name="returns"
      testID="return-list"
      list={list}
      keyExtractor={(r) => r.code}
      renderItem={({ item }) => <ReturnCard item={item} onPress={() => router.navigate(`/returns/${item.code}`)} />}
      endText={(count) => `Đã hiện hết ${count} yêu cầu`}
      empty={
        <>
          <EmptyText testID="returns-empty">{status ? 'Không có yêu cầu phù hợp' : 'Bạn chưa có yêu cầu trả hàng nào'}</EmptyText>
          {!!status && <LinkButton testID="returns-clear-filters" title="Xóa bộ lọc" onPress={onReset} />}
        </>
      }
    />
  );
}

function ReturnCard({ item, onPress }) {
  return (
    <Pressable testID="return-row" accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.cardRow}>
        <Text testID="return-code" style={styles.code}>{item.code}</Text>
        <ReturnStatusBadge status={item.status} />
      </View>
      <Text testID="return-order-code" style={styles.muted}>{`Đơn ${item.orderCode} · ${formatDateTime(item.createdAt)}`}</Text>
      <View style={styles.cardRow}>
        <Text testID="return-reason-label" style={styles.text}>{item.reasonLabel}</Text>
        <Text testID="return-refund-amount" style={styles.total}>{formatVnd(item.refundAmount)}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  toolbar: { paddingVertical: 8, backgroundColor: colors.card, borderBottomWidth: 1, borderColor: colors.border },
  card: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: radius, padding: 14, gap: 6 },
  pressed: { opacity: 0.7 },
  cardRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  code: { fontSize: 16, fontWeight: '600', color: colors.text },
  text: { fontSize: 15, color: colors.text },
  muted: { fontSize: 13, color: colors.muted },
  total: { fontSize: 16, fontWeight: '700', color: colors.danger },
});
