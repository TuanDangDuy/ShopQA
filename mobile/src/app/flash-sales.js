import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText } from '../api';
import { EmptyText } from '../components/CursorList';
import { FlashInfo } from '../components/FlashInfo';
import { Message } from '../components/form';
import { CardAction, CardShell, Price, SaleBadge } from '../components/product';
import { Button } from '../components/ui';
import { useAddToCart } from '../context/CartContext';
import { fetchFlashSales } from '../flash';
import { useFlash } from '../hooks/useFlash';
import { GRID_GAP, useGrid } from '../hooks/useGrid';
import { useSubmit } from '../hooks/useSubmit';
import { colors } from '../theme';

const POLL_MS = 10_000;
const PRICE_IDS = { price: 'flash-price', original: 'flash-original-price' };
const BUY_TITLES = { LIVE: 'Mua ngay', SOLD_OUT: 'Hết suất', UPCOMING: 'Sắp diễn ra' };

export default function FlashSales() {
  const router = useRouter();
  const { bottom } = useSafeAreaInsets();
  const add = useAddToCart();
  const { columns, cardWidth, listProps } = useGrid();
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const { busy: refreshing, submit: refresh } = useSubmit();
  const latest = useRef(0);
  const pending = useRef(0);

  const load = useCallback(async () => {
    const seq = ++latest.current;
    let next = null;
    let failure = null;
    pending.current++;
    try {
      next = await fetchFlashSales();
    } catch (err) {
      failure = err;
    } finally {
      pending.current--;
    }
    if (seq !== latest.current) return; // chỉ nhận kết quả của lần tải mới nhất
    if (next) setItems(next);
    setError(failure);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      const timer = setInterval(() => pending.current || load(), POLL_MS); // mạng chậm thì chờ lần đang tải xong
      return () => clearInterval(timer);
    }, [load])
  );

  const buy = async (productId) => {
    if (await add(productId)) router.dismissTo('/cart');
    else load();
  };

  if (!items) {
    if (!error) return <ActivityIndicator testID="flash-loading" size="large" color={colors.primary} style={styles.center} />;
    return (
      <View testID="flash-sales-screen" style={[styles.center, styles.state]}>
        <Message testID="flash-error">{errorText(error)}</Message>
        <Button testID="flash-retry" title="Thử lại" disabled={refreshing} onPress={() => refresh(load)} />
      </View>
    );
  }
  return (
    <View testID="flash-sales-screen" style={styles.screen}>
      <FlatList
        key={columns} // FlatList không đổi được số cột khi đang hiển thị
        testID="flash-list"
        data={items}
        keyExtractor={(f) => String(f.id)}
        renderItem={({ item }) => <FlashCard flash={item} width={cardWidth} onBuy={buy} onChanged={load} />}
        contentContainerStyle={[styles.list, { paddingBottom: GRID_GAP + bottom }]}
        refreshing={refreshing}
        onRefresh={() => refresh(load)}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.muted}>Số suất có hạn, mỗi khách chỉ mua được một số lượng nhất định. Giá flash sale chỉ áp dụng trong khung giờ của chương trình.</Text>
            <Message testID="flash-error">{error && errorText(error)}</Message>
          </View>
        }
        ListEmptyComponent={<EmptyText testID="flash-empty">Hiện chưa có chương trình flash sale nào</EmptyText>}
        {...listProps}
      />
    </View>
  );
}

function FlashCard({ flash, width, onBuy, onChanged }) {
  const { busy, submit } = useSubmit();
  const { name, product, flashPrice, discountPercent, perUserLimit } = flash;
  const { state, now } = useFlash(flash, onChanged); // đếm ngược về 0: lấy trạng thái mới từ máy chủ

  return (
    <CardShell testID="flash-card" product={product} width={width} nameTestID="flash-product-name" badges={<SaleBadge testID="flash-discount" percent={discountPercent} />}>
      <Text testID="flash-name" style={styles.muted}>{`${name} · tối đa ${perUserLimit} sản phẩm/khách`}</Text>
      <Price ids={PRICE_IDS} pricing={{ currentPrice: { amount: flashPrice }, listPrice: { amount: product.effectivePrice } }} />
      <FlashInfo flash={flash} state={state} now={now} />
      <CardAction>
        <Button testID="flash-buy" title={BUY_TITLES[state] ?? 'Đã kết thúc'} small disabled={state !== 'LIVE' || busy} onPress={() => submit(() => onBuy(product.id))} />
      </CardAction>
    </CardShell>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, justifyContent: 'center', backgroundColor: colors.bg },
  state: { padding: 24, gap: 16 },
  list: { padding: GRID_GAP, gap: GRID_GAP },
  header: { gap: 12 },
  muted: { fontSize: 13, color: colors.muted },
});
