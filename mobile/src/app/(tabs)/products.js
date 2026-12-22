import { useMemo, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { CursorList, EmptyText } from '../../components/CursorList';
import { LinkButton } from '../../components/form';
import { ProductCard } from '../../components/product';
import { ProductFilters } from '../../components/ProductFilters';
import { useAddToCart } from '../../context/CartContext';
import { useCursorList } from '../../hooks/useCursorList';
import { countFilters, DEFAULT_FILTERS, fetchProducts } from '../../products';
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
            onSubmitEditing={(e) => search(e.nativeEvent.text)} // khi gõ nhanh, state text có thể còn thiếu ký tự cuối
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
  const list = useCursorList(fetchProducts, query);
  const addToCart = useAddToCart();
  const { width } = useWindowDimensions();
  const [listWidth, setListWidth] = useState(width);
  const columns = Math.max(2, Math.floor((listWidth - GAP) / (MIN_CARD_WIDTH + GAP)));
  const cardWidth = Math.floor((listWidth - GAP * (columns + 1)) / columns);

  return (
    <CursorList
      name="products"
      testID="product-list"
      list={list}
      key={columns} // FlatList không đổi được số cột khi đang hiển thị
      keyExtractor={(p) => String(p.id)}
      numColumns={columns}
      renderItem={({ item }) => <ProductCard product={item} width={cardWidth} onAdd={addToCart} />}
      onLayout={(e) => setListWidth(e.nativeEvent.layout.width)}
      columnWrapperStyle={styles.columns}
      endText={(count) => `Đã hiện hết ${count} sản phẩm`}
      empty={
        <>
          <EmptyText testID="empty-result">Không tìm thấy sản phẩm phù hợp</EmptyText>
          <LinkButton testID="empty-clear" title="Xóa tìm kiếm và bộ lọc" onPress={onReset} />
        </>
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
  columns: { gap: GAP },
});
