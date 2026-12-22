import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { errorText } from '../../api';
import { LinkButton, Message } from '../../components/form';
import { ProductCard } from '../../components/product';
import { ProductFilters } from '../../components/ProductFilters';
import { Button } from '../../components/ui';
import { useAddToCart } from '../../context/CartContext';
import { useProductList } from '../../hooks/useProductList';
import { countFilters, DEFAULT_FILTERS } from '../../products';
import { colors } from '../../theme';

const GAP = 12;
const MIN_CARD_WIDTH = 220; // màn hình rộng mới thêm cột thứ ba

export default function Products() {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const query = useMemo(() => ({ ...filters, q }), [filters, q]);
  const activeFilters = countFilters(filters);

  const search = (value) => {
    Keyboard.dismiss();
    setText(value);
    setQ(value.trim());
  };

  return (
    <View testID="products-screen" style={styles.screen}>
      <View style={styles.toolbar}>
        <View style={styles.searchBox}>
          <TextInput
            testID="header-search-input"
            accessibilityLabel="Tìm kiếm sản phẩm"
            placeholder="Tìm sản phẩm, SKU..."
            placeholderTextColor={colors.muted}
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => search(text)}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={150}
            style={styles.input}
          />
          {!!text && <ToolButton testID="search-clear" title="Xóa" onPress={() => search('')} />}
          <ToolButton testID="header-search-button" title="Tìm" onPress={() => search(text)} />
        </View>
        <ToolButton testID="filter-toggle" title={activeFilters ? `Bộ lọc (${activeFilters})` : 'Bộ lọc'} onPress={() => setShowFilters(true)} />
      </View>
      {/* key: đổi từ khóa hoặc bộ lọc thì dựng danh sách mới, bắt đầu từ đầu */}
      <ProductList
        key={JSON.stringify(query)}
        query={query}
        onReset={() => {
          search('');
          setFilters(DEFAULT_FILTERS);
        }}
      />
      <ProductFilters
        visible={showFilters}
        filters={filters}
        onClose={() => setShowFilters(false)}
        onApply={(next) => {
          setFilters(next);
          setShowFilters(false);
        }}
      />
    </View>
  );
}

function ProductList({ query, onReset }) {
  const { status, items, cursor, error, refreshing, loadingMore, moreError, reload, loadMore } = useProductList(query);
  const addToCart = useAddToCart();
  const { width } = useWindowDimensions();
  const [listWidth, setListWidth] = useState(width);
  const columns = Math.max(2, Math.floor((listWidth - GAP) / (MIN_CARD_WIDTH + GAP)));
  const cardWidth = Math.floor((listWidth - GAP * (columns + 1)) / columns);
  const moreFailed = useRef(false);
  moreFailed.current = !!moreError;

  if (status === 'loading') return <ActivityIndicator testID="products-loading" size="large" color={colors.primary} style={styles.center} />;
  if (status === 'error') {
    return (
      <View style={styles.state}>
        <Message testID="products-error">{errorText(error)}</Message>
        <Button testID="products-retry" title="Thử lại" onPress={() => reload()} />
      </View>
    );
  }

  return (
    <FlatList
      testID="product-list"
      key={columns} // FlatList không đổi được số cột khi đang hiển thị
      data={items}
      keyExtractor={(p) => String(p.id)}
      numColumns={columns}
      renderItem={({ item }) => <ProductCard product={item} width={cardWidth} onAdd={addToCart} />}
      onLayout={(e) => setListWidth(e.nativeEvent.layout.width)}
      columnWrapperStyle={styles.columns}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshing={refreshing}
      onRefresh={() => reload(true)}
      onEndReachedThreshold={0.5}
      onEndReached={() => !moreFailed.current && loadMore()} // lỗi thì chờ người dùng bấm Thử lại
      ListHeaderComponent={error && <Message testID="products-error">{errorText(error)}</Message>}
      ListEmptyComponent={
        <View style={styles.state}>
          <Text testID="empty-result" style={styles.empty}>Không tìm thấy sản phẩm phù hợp</Text>
          <LinkButton testID="empty-clear" title="Xóa tìm kiếm và bộ lọc" onPress={onReset} />
        </View>
      }
      ListFooterComponent={
        <View style={styles.footer}>
          {loadingMore && <ActivityIndicator testID="products-loading-more" color={colors.primary} />}
          {moreError && <Message testID="products-more-error">{errorText(moreError)}</Message>}
          {moreError && <LinkButton testID="products-more-retry" title="Thử lại" onPress={loadMore} />}
          {!cursor && items.length > 0 && <Text testID="products-end" style={styles.end}>{`Đã hiện hết ${items.length} sản phẩm`}</Text>}
        </View>
      }
    />
  );
}

function ToolButton({ testID, title, onPress }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.toolButton, pressed && styles.pressed]}>
      <Text style={styles.toolText}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: GAP, paddingVertical: 8, backgroundColor: colors.card, borderBottomWidth: 1, borderColor: colors.border },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.bg },
  input: { flex: 1, minHeight: 44, paddingHorizontal: 12, fontSize: 16, color: colors.text },
  toolButton: { minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' },
  toolText: { fontSize: 15, fontWeight: '500', color: colors.primary },
  pressed: { opacity: 0.6 },
  center: { flex: 1 },
  state: { padding: 16, gap: 12 },
  empty: { fontSize: 16, color: colors.muted, textAlign: 'center', marginTop: 32 },
  list: { padding: GAP, gap: GAP },
  columns: { gap: GAP },
  footer: { minHeight: 48, justifyContent: 'center' },
  end: { textAlign: 'center', color: colors.muted, fontSize: 14 },
});
