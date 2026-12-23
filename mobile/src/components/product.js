import { useRouter } from 'expo-router';
import { memo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { config } from '../config';
import { currentPricing } from '../flash';
import { useFlash } from '../hooks/useFlash';
import { useSubmit } from '../hooks/useSubmit';
import { colors, radius } from '../theme';
import { formatVnd } from '../utils/format';
import { FlashInfo } from './FlashInfo';
import { Button } from './ui';

// Cùng màu và biểu tượng thay ảnh với website (frontend/src/components/ui.jsx)
const PALETTE = ['#2563eb', '#7c3aed', '#db2777', '#ea580c', '#16a34a', '#0891b2', '#4f46e5', '#b45309'];
const ICONS = { 2: '📱', 3: '💻', 4: '🎧', 6: '👕', 7: '👗', 9: '🍳', 10: '🖼️', 12: '📘', 13: '📗' };

export function ProductImage({ product, height }) {
  const { imageUrl, name, id, category } = product;
  if (imageUrl) {
    const uri = imageUrl.startsWith('/') ? config.apiUrl + imageUrl : imageUrl;
    return <Image source={{ uri }} accessibilityLabel={name} resizeMode="cover" style={[styles.image, { height }]} />;
  }
  return (
    <View style={[styles.image, { height, backgroundColor: PALETTE[id % PALETTE.length] }]}>
      <Text allowFontScaling={false} accessible={false} style={{ fontSize: height * 0.4 }}>{ICONS[category?.id] ?? '🛍️'}</Text>
    </View>
  );
}

export function Stars({ value }) {
  const full = Math.round(value);
  return (
    <Text accessibilityLabel={`${value} sao`} style={styles.stars}>
      {'★'.repeat(full)}
      <Text style={styles.starsEmpty}>{'★'.repeat(5 - full)}</Text>
    </Text>
  );
}

/** ids: testID của giá bán, giá gốc và nhãn giảm giá */
export function Price({ pricing, ids, large = false }) {
  const { currentPrice, listPrice, discountPercent } = pricing;
  const reduced = currentPrice.amount < listPrice.amount;
  return (
    <View style={styles.priceRow}>
      <Text testID={ids.price} style={[styles.price, large && styles.priceLarge]}>{formatVnd(currentPrice.amount)}</Text>
      {reduced && <Text testID={ids.original} accessibilityLabel={`Giá gốc ${formatVnd(listPrice.amount)}`} style={styles.original}>{formatVnd(listPrice.amount)}</Text>}
      {reduced && large && <SaleBadge testID={ids.discount} percent={discountPercent} />}
    </View>
  );
}

export const SaleBadge = ({ testID, percent }) => <Text testID={testID} style={[styles.badge, styles.sale]}>{`-${percent}%`}</Text>;

/** Trạng thái nút Thêm vào giỏ (REQ-MOB-22). flash: kết quả của flashState */
export function addToCartState({ inventory }, flash) {
  const flashSoldOut = flash === 'SOLD_OUT';
  return { title: flashSoldOut ? 'Hết suất flash sale' : 'Thêm vào giỏ', disabled: flashSoldOut || inventory.quantity === 0 };
}

/** Khung thẻ trong lưới: ảnh, nhãn trên ảnh, tên; chạm để mở chi tiết sản phẩm */
export function CardShell({ testID, nameTestID, product, width, badges, children }) {
  const router = useRouter();
  const open = () => router.navigate(`/products/${product.id}`);
  // accessible={false}: trên iOS nếu gộp cả thẻ thành một phần tử thì công cụ kiểm thử không thấy tên và giá bên trong
  return (
    <Pressable testID={testID} accessible={false} onPress={open} style={({ pressed }) => [styles.card, { width }, pressed && styles.pressed]}>
      <ProductImage product={product} height={120} />
      <View style={styles.badges}>{badges}</View>
      <View style={styles.body}>
        <Text testID={nameTestID} accessibilityRole="link" onPress={open} numberOfLines={2} style={styles.name}>{product.name}</Text>
        {children}
      </View>
    </Pressable>
  );
}

/** Nút ở đáy thẻ. Nhận cú chạm cả khi nút đang khóa, để không lọt xuống thẻ và mở trang chi tiết */
export const CardAction = ({ children }) => <View style={styles.action} onStartShouldSetResponder={() => true}>{children}</View>;

const CARD_IDS = { price: 'product-price', original: 'product-original-price' };

export const ProductCard = memo(function ProductCard({ product, width, onAdd }) {
  const { busy, submit } = useSubmit();
  const { id, inventory, rating, flashSale } = product;
  const { state, now } = useFlash(flashSale);
  const pricing = currentPricing(product, state);
  const { title, disabled } = addToCartState(product, state);
  const badges = (
    <>
      {pricing.currentPrice.amount < pricing.listPrice.amount && <SaleBadge testID="product-discount" percent={pricing.discountPercent} />}
      {inventory.quantity === 0 && <Text testID="product-out-of-stock" style={[styles.badge, styles.out]}>Hết hàng</Text>}
    </>
  );
  return (
    <CardShell testID="product-card" nameTestID="product-name" product={product} width={width} badges={badges}>
      <Text testID="product-rating" style={styles.muted}>{rating.count ? `★ ${rating.average.toFixed(1)} (${rating.count})` : 'Chưa có đánh giá'}</Text>
      <Price pricing={pricing} ids={CARD_IDS} />
      <FlashInfo flash={flashSale} state={state} now={now} />
      <CardAction>
        <Button testID="add-to-cart" title={title} small disabled={disabled || busy} onPress={() => submit(() => onAdd(id))} />
      </CardAction>
    </CardShell>
  );
});

const styles = StyleSheet.create({
  image: { width: '100%', alignItems: 'center', justifyContent: 'center' },
  stars: { color: '#f59e0b', fontSize: 15 },
  starsEmpty: { color: colors.border },
  priceRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 2 },
  price: { fontSize: 16, fontWeight: '700', color: colors.danger },
  priceLarge: { fontSize: 24 },
  original: { fontSize: 13, color: colors.muted, textDecorationLine: 'line-through' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: 'hidden', fontSize: 12, fontWeight: '700', color: '#fff' },
  sale: { backgroundColor: colors.danger },
  out: { backgroundColor: '#4b5563' },
  badges: { position: 'absolute', top: 8, left: 8, right: 8, flexDirection: 'row', justifyContent: 'space-between' },
  card: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: radius, overflow: 'hidden' },
  pressed: { opacity: 0.7 },
  body: { flex: 1, padding: 10, gap: 4 },
  action: { flex: 1, justifyContent: 'flex-end', marginTop: 4 },
  name: { fontSize: 15, fontWeight: '500', color: colors.text, minHeight: 40, lineHeight: 20 },
  muted: { fontSize: 13, color: colors.muted },
});
