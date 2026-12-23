import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText } from '../../api';
import { FlashInfo } from '../../components/FlashInfo';
import { LinkButton, Message } from '../../components/form';
import { addToCartState, Price, ProductImage, Stars } from '../../components/product';
import { QuantityStepper } from '../../components/QuantityStepper';
import { Button, Card, Row } from '../../components/ui';
import { useAddToCart } from '../../context/CartContext';
import { currentPricing, inFlashWindow } from '../../flash';
import { useFlash } from '../../hooks/useFlash';
import { useSubmit } from '../../hooks/useSubmit';
import { fetchProduct, fetchReviews } from '../../products';
import { colors } from '../../theme';
import { formatDate } from '../../utils/format';

const PRICE_IDS = { price: 'detail-price', original: 'detail-original-price', discount: 'detail-discount' };
const QUANTITY_IDS = { decrease: 'qty-decrease', value: 'qty-input', increase: 'qty-increase' };
const MAX_QUANTITY = 10;

export default function ProductDetail() {
  const { id } = useLocalSearchParams();
  return <Detail key={id} id={id} />;
}

function Detail({ id }) {
  const router = useRouter();
  const [product, setProduct] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0); // đổi thì danh sách đánh giá tải lại

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setProduct(await fetchProduct(id));
      setError(null);
    } catch (err) {
      if (err.status === 404) setProduct(null); // vừa ngừng bán hoặc bị xóa
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  const flash = product?.flashSale;
  const { state, now } = useFlash(flash, load); // đếm ngược về 0: lấy giá và số suất mới từ máy chủ

  if (!product && loading) return <ActivityIndicator testID="product-loading" size="large" color={colors.primary} style={styles.center} />;
  if (!product) {
    const notFound = error.status === 404;
    return (
      <View testID={notFound ? 'not-found-page' : 'product-error-page'} style={[styles.center, styles.state]}>
        {notFound ? <Text style={styles.name}>Không tìm thấy sản phẩm</Text> : <Message testID="product-error">{errorText(error)}</Message>}
        {notFound ? (
          <Button testID="not-found-products" title="Xem sản phẩm khác" onPress={() => router.dismissTo('/products')} />
        ) : (
          <Button testID="product-retry" title="Thử lại" onPress={load} />
        )}
      </View>
    );
  }

  const { name, sku, category, rating, inventory, description } = product;
  const refresh = () => {
    load();
    setVersion((v) => v + 1);
  };
  return (
    <View style={styles.screen}>
      <ScrollView testID="product-screen" style={styles.screen} refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}>
        <ProductImage product={product} height={220} />
        <View style={styles.content}>
          <Message testID="product-error">{error && errorText(error)}</Message>
          <Card>
            <Text testID="product-title" accessibilityRole="header" style={styles.name}>{name}</Text>
            <Price pricing={currentPricing(product, state)} ids={PRICE_IDS} large />
            <FlashInfo flash={flash} state={state} now={now} />
            {inFlashWindow(state) && flash.perUserLimit && (
              <Text testID="flash-limit" style={styles.muted}>{`Giới hạn ${flash.perUserLimit} sản phẩm cho mỗi khách trong chương trình "${flash.name}"`}</Text>
            )}
            <View style={styles.rating}>
              <Stars value={rating.average} />
              <Text testID="rating-avg" style={styles.bold}>{rating.average.toFixed(1)}</Text>
              <Text testID="rating-count" style={styles.muted}>{`${rating.count} đánh giá`}</Text>
            </View>
            <Text testID="stock-status" style={[styles.bold, inventory.quantity ? styles.inStock : styles.outStock]}>
              {inventory.quantity ? `Còn ${inventory.quantity} sản phẩm` : 'Hết hàng'}
            </Text>
          </Card>
          <Card>
            <Row label="SKU" value={sku} testID="product-sku" />
            <Row label="Danh mục" value={category.name} testID="product-category" />
            <Row label="Mô tả" value={description} testID="product-description" />
          </Card>
          <Reviews key={version} productId={id} />
        </View>
      </ScrollView>
      <AddToCartBar product={product} flash={state} onFailed={load} />
    </View>
  );
}

function AddToCartBar({ product, flash, onFailed }) {
  const { bottom } = useSafeAreaInsets();
  const add = useAddToCart();
  const { busy, submit } = useSubmit();
  const [wanted, setWanted] = useState(1);
  const { title, disabled } = addToCartState(product, flash);
  const max = Math.max(1, Math.min(MAX_QUANTITY, product.inventory.quantity));
  const quantity = Math.min(wanted, max); // tồn kho có thể giảm sau khi tải lại

  const onAdd = () =>
    submit(async () => {
      if (!(await add(product.id, quantity))) onFailed();
    });

  return (
    <View style={[styles.bar, { paddingBottom: 12 + bottom }]}>
      <QuantityStepper ids={QUANTITY_IDS} value={quantity} max={max} disabled={disabled || busy} onChange={setWanted} />
      <View style={styles.barButton}>
        <Button testID="detail-add-to-cart" title={title} disabled={disabled || busy} onPress={onAdd} />
      </View>
    </View>
  );
}

function Reviews({ productId }) {
  const [state, setState] = useState({ items: [], page: 0, hasMore: true, loading: false, error: null });
  const running = useRef(false);

  const loadPage = useCallback(
    async (page) => {
      if (running.current) return;
      running.current = true;
      setState((s) => ({ ...s, loading: true, error: null }));
      try {
        const { items, meta } = await fetchReviews(productId, page);
        // Có đánh giá mới xen vào giữa hai lần tải thì trang sau lặp lại phần tử cũ
        setState((s) => ({ items: [...s.items, ...items.filter((r) => !s.items.some((x) => x.id === r.id))], page, hasMore: page < meta.totalPages, loading: false, error: null }));
      } catch (error) {
        setState((s) => ({ ...s, loading: false, error }));
      } finally {
        running.current = false;
      }
    },
    [productId]
  );
  useEffect(() => {
    loadPage(1);
  }, [loadPage]);

  const { items, page, hasMore, loading, error } = state;
  const next = () => loadPage(page + 1);
  return (
    <Card testID="reviews">
      <Text accessibilityRole="header" style={styles.heading}>Đánh giá sản phẩm</Text>
      {items.map((r) => (
        <View key={r.id} testID="review-item" style={styles.review}>
          <View style={styles.rating}>
            <Text testID="review-author" style={styles.bold}>{r.reviewerName}</Text>
            <Stars value={r.rating} />
          </View>
          <Text testID="review-date" style={styles.muted}>{formatDate(r.createdAt)}</Text>
          <Text testID="review-comment" style={styles.text}>{r.comment}</Text>
        </View>
      ))}
      {page > 0 && items.length === 0 && <Text testID="no-reviews" style={styles.muted}>Chưa có đánh giá nào</Text>}
      {loading && <ActivityIndicator testID="reviews-loading" color={colors.primary} />}
      <Message testID="reviews-error">{error && errorText(error)}</Message>
      {error && <LinkButton testID="reviews-retry" title="Thử lại" onPress={next} />}
      {!error && !loading && page > 0 && hasMore && <LinkButton testID="reviews-more" title="Xem thêm đánh giá" onPress={next} />}
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, justifyContent: 'center', backgroundColor: colors.bg },
  state: { padding: 24, gap: 16 },
  content: { padding: 16, gap: 16 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 12, backgroundColor: colors.card, borderTopWidth: 1, borderColor: colors.border },
  barButton: { flex: 1 },
  name: { fontSize: 20, fontWeight: '600', color: colors.text },
  heading: { fontSize: 17, fontWeight: '600', color: colors.text },
  rating: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  bold: { fontSize: 15, fontWeight: '600', color: colors.text },
  muted: { fontSize: 14, color: colors.muted },
  text: { fontSize: 15, color: colors.text },
  inStock: { color: colors.success },
  outStock: { color: colors.danger },
  review: { gap: 4, paddingTop: 12, borderTopWidth: 1, borderColor: colors.border },
});
