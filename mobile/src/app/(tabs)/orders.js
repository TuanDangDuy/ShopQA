import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CursorList, EmptyText } from '../../components/CursorList';
import { DateField } from '../../components/DateField';
import { LinkButton, Message } from '../../components/form';
import { LoginPrompt } from '../../components/LoginPrompt';
import { OrderStatusBadge } from '../../components/OrderStatusBadge';
import { Button } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useCursorList } from '../../hooks/useCursorList';
import { fetchOrders, ORDER_STATUS_LABELS } from '../../orders';
import { colors, radius } from '../../theme';
import { formatDateTime, formatVnd } from '../../utils/format';

const TABS = [['', 'Tất cả'], ...Object.entries(ORDER_STATUS_LABELS)];
const NO_FILTERS = { status: '', from: '', to: '' };

export default function Orders() {
  const { user } = useAuth();
  return user ? <UserOrders key={user.id} /> : <LoginPrompt testID="orders-guest" buttonTestID="orders-login" text="Đăng nhập để xem đơn hàng của bạn" />;
}

function UserOrders() {
  const [filters, setFilters] = useState(NO_FILTERS);
  const { status, from, to } = filters;
  const set = (patch) => setFilters((f) => ({ ...f, ...patch }));
  const invalidDates = from && to && from > to;

  return (
    <View testID="orders-screen" style={styles.screen}>
      <View style={styles.toolbar}>
        <ScrollView testID="order-tabs" accessibilityRole="tablist" horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {TABS.map(([value, label]) => {
            const selected = status === value;
            return (
              <Pressable key={value} testID={`order-tab-${value || 'ALL'}`} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => set({ status: value })} style={[styles.tab, selected && styles.tabOn]}>
                <Text style={[styles.tabText, selected && styles.tabTextOn]}>{label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <View style={styles.dates}>
          <DateField testID="orders-from" label="Từ ngày" value={from} onChange={(v) => set({ from: v })} />
          <DateField testID="orders-to" label="Đến ngày" value={to} onChange={(v) => set({ to: v })} />
          {!!(from || to) && <LinkButton testID="orders-clear-dates" title="Xóa ngày" onPress={() => set({ from: '', to: '' })} />}
        </View>
      </View>
      {invalidDates ? (
        <View style={styles.message}>
          <Message testID="orders-date-error">Ngày bắt đầu không được sau ngày kết thúc</Message>
        </View>
      ) : (
        // key: đổi bộ lọc thì dựng danh sách mới, bắt đầu từ đầu
        <OrderList key={JSON.stringify(filters)} filters={filters} onReset={() => setFilters(NO_FILTERS)} />
      )}
    </View>
  );
}

function OrderList({ filters, onReset }) {
  const router = useRouter();
  const list = useCursorList(fetchOrders, filters);
  const { sync } = list;
  const filtered = Object.values(filters).some(Boolean);

  // Trạng thái đơn có thể đã đổi: cập nhật mỗi lần mở tab hoặc quay về từ chi tiết
  useFocusEffect(
    useCallback(() => {
      sync();
    }, [sync])
  );

  return (
    <CursorList
      name="orders"
      testID="order-list"
      list={list}
      keyExtractor={(o) => o.code}
      renderItem={({ item }) => <OrderCard order={item} onPress={() => router.navigate(`/orders/${item.code}`)} />}
      endText={(count) => `Đã hiện hết ${count} đơn hàng`}
      empty={
        <>
          <EmptyText testID="orders-empty">{filtered ? 'Không có đơn hàng phù hợp' : 'Bạn chưa có đơn hàng nào'}</EmptyText>
          {filtered ? (
            <LinkButton testID="orders-clear-filters" title="Xóa bộ lọc" onPress={onReset} />
          ) : (
            <Button testID="continue-shopping" title="Tiếp tục mua sắm" onPress={() => router.navigate('/products')} />
          )}
        </>
      }
    />
  );
}

function OrderCard({ order, onPress }) {
  const { code, status, createdAt, itemCount, amounts } = order;
  return (
    <Pressable testID="order-row" accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.cardRow}>
        <Text testID="order-code" style={styles.code}>{code}</Text>
        <OrderStatusBadge status={status} />
      </View>
      <Text testID="order-date" style={styles.muted}>{formatDateTime(createdAt)}</Text>
      <View style={styles.cardRow}>
        <Text testID="order-item-count" style={styles.text}>{`${itemCount} sản phẩm`}</Text>
        <Text testID="order-total" style={styles.total}>{formatVnd(amounts.total.amount)}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  toolbar: { paddingVertical: 8, gap: 8, backgroundColor: colors.card, borderBottomWidth: 1, borderColor: colors.border },
  tabs: { paddingHorizontal: 12, gap: 8 },
  tab: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
  tabOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: { fontSize: 14, fontWeight: '500', color: colors.text },
  tabTextOn: { color: '#fff' },
  dates: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 },
  message: { padding: 12 },
  card: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: radius, padding: 14, gap: 6 },
  pressed: { opacity: 0.7 },
  cardRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  code: { fontSize: 16, fontWeight: '600', color: colors.text },
  text: { fontSize: 15, color: colors.text },
  muted: { fontSize: 13, color: colors.muted },
  total: { fontSize: 16, fontWeight: '700', color: colors.danger },
});
