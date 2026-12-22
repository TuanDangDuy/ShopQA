import { useFocusEffect, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { errorText } from '../../api';
import { LinkButton, Message, TextField } from '../../components/form';
import { ProductImage } from '../../components/product';
import { QuantityStepper } from '../../components/QuantityStepper';
import { Button, Card } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { useSubmit } from '../../hooks/useSubmit';
import { colors } from '../../theme';
import { formatVnd } from '../../utils/format';

const MAX_QUANTITY = 10;
const FREE_SHIPPING_FROM = 500000; // chỉ để gợi ý mua thêm, phí do máy chủ tính
const QUANTITY_IDS = { decrease: 'cart-qty-decrease', value: 'cart-qty-input', increase: 'cart-qty-increase' };

export default function Cart() {
  const { user } = useAuth();
  return user ? <UserCart key={user.id} /> : <Guest />;
}

function Guest() {
  const router = useRouter();
  return (
    <View testID="cart-guest" style={styles.center}>
      <Text style={styles.title}>Bạn chưa đăng nhập</Text>
      <Text style={styles.centerText}>Đăng nhập để xem giỏ hàng của bạn</Text>
      <Button testID="cart-login" title="Đăng nhập" onPress={() => router.navigate('/login')} />
    </View>
  );
}

function UserCart() {
  const router = useRouter();
  const headerHeight = useHeaderHeight();
  const toast = useToast();
  const { cart, refresh, change } = useCart();
  const { busy, submit } = useSubmit();
  const { busy: refreshing, submit: submitRefresh } = useSubmit();
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      await refresh();
      setError('');
    } catch (err) {
      setError(errorText(err));
    }
  }, [refresh]);

  // Giá, tồn kho, mã giảm giá có thể đã đổi: tải lại mỗi lần mở tab
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );
  const reload = () => submitRefresh(load);

  const edit = (method, path, body) =>
    submit(async () => {
      try {
        await change(method, path, body);
        setError('');
      } catch (err) {
        toast(errorText(err), 'error');
      }
    });

  const confirmClear = () =>
    Alert.alert('Xóa tất cả', 'Bạn chắc chắn muốn xóa tất cả sản phẩm trong giỏ hàng?', [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Xóa tất cả', style: 'destructive', onPress: () => edit('DELETE', '') },
    ]);

  if (!cart) {
    return (
      <View testID="cart-screen" style={styles.center}>
        {error && !refreshing ? (
          <>
            <Message testID="cart-error">{error}</Message>
            <Button testID="cart-retry" title="Thử lại" onPress={reload} />
          </>
        ) : (
          <ActivityIndicator testID="cart-loading" size="large" color={colors.primary} />
        )}
      </View>
    );
  }

  const refreshControl = <RefreshControl refreshing={refreshing} onRefresh={reload} />;
  if (!cart.items.length) {
    return (
      <ScrollView testID="cart-screen" style={styles.flex} contentContainerStyle={styles.centerContent} refreshControl={refreshControl}>
        <Message testID="cart-error">{error}</Message>
        <Text testID="cart-empty" style={styles.title}>Giỏ hàng của bạn đang trống</Text>
        <Button testID="continue-shopping" title="Tiếp tục mua sắm" onPress={() => router.navigate('/products')} />
      </ScrollView>
    );
  }

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} style={styles.flex}>
      <ScrollView testID="cart-screen" style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" refreshControl={refreshControl}>
        <Message testID="cart-error">{error}</Message>
        {cart.items.map((item) => (
          <CartItem
            key={item.productId}
            item={item}
            busy={busy}
            onOpen={() => router.navigate(`/products/${item.productId}`)}
            onQuantity={(quantity) => edit('PATCH', `/items/${item.productId}`, { quantity })}
            onRemove={() => edit('DELETE', `/items/${item.productId}`)}
          />
        ))}
        <LinkButton testID="cart-clear" title="Xóa tất cả" onPress={confirmClear} disabled={busy} />
        <Coupon coupon={cart.coupon} busy={busy} submit={submit} onRemove={() => edit('DELETE', '/coupon')} />
        <Summary summary={cart.summary} couponCode={cart.coupon?.valid ? cart.coupon.code : ''} />
      </ScrollView>
      <View style={styles.footer}>
        <Message testID="checkout-blocked" type="warning">{cart.checkoutBlockedReason}</Message>
        <View style={styles.footerRow}>
          <View style={styles.flexShrink}>
            <Text style={styles.muted}>Tổng thanh toán</Text>
            <Text testID="summary-total" style={styles.total}>{formatVnd(cart.summary.total)}</Text>
          </View>
          <View style={styles.checkout}>
            <Button testID="checkout-button" title="Thanh toán" disabled={!cart.canCheckout || busy} onPress={() => router.navigate('/checkout')} />
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function CartItem({ item, busy, onOpen, onQuantity, onRemove }) {
  const { name, sku, unitPrice, lineTotal, quantity, stock, flash, issue } = item;
  const discontinued = issue?.code === 'PRODUCT_UNAVAILABLE';
  return (
    <Card testID="cart-item" style={issue && styles.itemIssue}>
      <View style={styles.itemTop}>
        <View style={styles.thumb}>
          <ProductImage product={{ ...item, id: item.productId }} height={64} />
        </View>
        <View style={styles.itemInfo}>
          <Text testID="cart-item-name" accessibilityRole="link" onPress={onOpen} numberOfLines={2} style={styles.itemName}>{name}</Text>
          <Text testID="cart-item-sku" style={styles.muted}>{`SKU: ${sku}`}</Text>
          <Text testID="cart-item-price" style={styles.text}>{formatVnd(unitPrice)}</Text>
        </View>
      </View>
      {flash && <Text testID="cart-item-flash" style={styles.flash}>{`⚡ Flash sale · còn ${flash.remaining} suất · tối đa ${flash.perUserLimit}/khách`}</Text>}
      {issue && <Text testID="cart-item-issue" style={styles.issue}>{issue.code === 'INSUFFICIENT_STOCK' ? `${issue.message} (còn ${stock})` : issue.message}</Text>}
      <View style={styles.itemBottom}>
        <QuantityStepper ids={QUANTITY_IDS} name={name} value={quantity} max={Math.min(MAX_QUANTITY, stock)} disabled={busy || discontinued} onChange={onQuantity} />
        <Text testID="cart-item-total" style={styles.lineTotal}>{formatVnd(lineTotal)}</Text>
        <LinkButton testID="cart-item-remove" title="Xóa" onPress={onRemove} disabled={busy} />
      </View>
    </Card>
  );
}

function Coupon({ coupon, busy, submit, onRemove }) {
  const toast = useToast();
  const { change } = useCart();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  const apply = () =>
    submit(async () => {
      setError('');
      if (!code.trim()) return setError('Vui lòng nhập mã giảm giá');
      try {
        await change('POST', '/coupon', { code });
        setCode('');
        toast('Áp dụng mã giảm giá thành công');
      } catch (err) {
        setError(errorText(err));
      }
    });

  if (coupon) {
    return (
      <Card testID="applied-coupon">
        <Text style={styles.heading}>Mã giảm giá</Text>
        <Text testID="applied-coupon-code" style={styles.couponCode}>{coupon.code}</Text>
        {coupon.valid ? (
          <Text testID="applied-coupon-description" style={styles.muted}>{coupon.description}</Text>
        ) : (
          <Text testID="coupon-invalid" style={styles.issue}>{coupon.message}</Text>
        )}
        <LinkButton testID="coupon-remove" title="Gỡ mã" onPress={onRemove} disabled={busy} />
      </Card>
    );
  }
  return (
    <Card>
      <TextField
        label="Mã giảm giá"
        testID="coupon-input"
        value={code}
        onChangeText={(v) => {
          setCode(v);
          setError('');
        }}
        placeholder="VD: WELCOME10"
        placeholderTextColor={colors.muted}
        autoCapitalize="characters"
        maxLength={30}
        returnKeyType="done"
        onSubmitEditing={apply}
        right={
          <View style={styles.couponApply}>
            <LinkButton testID="coupon-apply" title="Áp dụng" onPress={apply} disabled={busy} />
          </View>
        }
      />
      <Message testID="coupon-error">{error}</Message>
    </Card>
  );
}

function Summary({ summary, couponCode }) {
  const { subtotal, discount, shippingFee } = summary;
  const gap = FREE_SHIPPING_FROM - (subtotal - discount);
  return (
    <Card testID="order-summary">
      <SummaryRow label="Tạm tính" testID="summary-subtotal" value={formatVnd(subtotal)} />
      <SummaryRow label={couponCode ? `Giảm giá (${couponCode})` : 'Giảm giá'} testID="summary-discount" value={discount > 0 ? `-${formatVnd(discount)}` : formatVnd(0)} />
      <SummaryRow label="Phí vận chuyển" testID="summary-shipping" value={shippingFee === 0 ? 'Miễn phí' : formatVnd(shippingFee)} />
      {shippingFee > 0 && gap > 0 && <Text testID="free-ship-hint" style={styles.muted}>{`Mua thêm ${formatVnd(gap)} để được miễn phí vận chuyển`}</Text>}
    </Card>
  );
}

function SummaryRow({ label, value, testID }) {
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.text}>{label}</Text>
      <Text testID={testID} style={styles.text}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  flexShrink: { flexShrink: 1 },
  center: { flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.bg },
  centerContent: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 16 },
  centerText: { fontSize: 15, color: colors.muted, textAlign: 'center' },
  title: { fontSize: 20, fontWeight: '600', color: colors.text, textAlign: 'center' },
  content: { padding: 16, gap: 12 },
  heading: { fontSize: 15, fontWeight: '500', color: colors.text },
  text: { fontSize: 15, color: colors.text },
  muted: { fontSize: 13, color: colors.muted },
  itemIssue: { borderColor: colors.danger },
  itemTop: { flexDirection: 'row', gap: 12 },
  thumb: { width: 64, height: 64, borderRadius: 8, overflow: 'hidden' },
  itemInfo: { flex: 1, gap: 2 },
  itemName: { fontSize: 15, fontWeight: '500', color: colors.text },
  itemBottom: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  lineTotal: { flex: 1, textAlign: 'right', fontSize: 16, fontWeight: '700', color: colors.text },
  flash: { fontSize: 13, fontWeight: '600', color: '#b45309' },
  issue: { fontSize: 14, color: colors.danger },
  couponApply: { paddingHorizontal: 12 },
  couponCode: { fontSize: 16, fontWeight: '700', color: colors.success },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  footer: { padding: 12, gap: 8, backgroundColor: colors.card, borderTopWidth: 1, borderColor: colors.border },
  footerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  total: { fontSize: 19, fontWeight: '700', color: colors.danger },
  checkout: { minWidth: 140 },
});
