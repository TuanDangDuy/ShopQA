import { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { DEFAULT_FILTERS, fetchCategories, SORTS } from '../products';
import { colors } from '../theme';
import { MODAL_ORIENTATIONS } from './Dialog';
import { Checkbox, LinkButton, Message, TextField } from './form';
import { Button } from './ui';

/** Màn hình lọc và sắp xếp (REQ-MOB-18). Lựa chọn chỉ được trả về qua onApply */
export function ProductFilters({ visible, filters, onApply, onClose }) {
  return (
    // translucent: để Android vẽ dưới thanh hệ thống như iOS, khoảng trống do insets lo
    <Modal visible={visible} animationType="slide" supportedOrientations={MODAL_ORIENTATIONS} statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {/* Modal là cửa sổ riêng nên phải tự đo vùng an toàn */}
      <SafeAreaProvider>{visible && <FilterForm filters={filters} onApply={onApply} onClose={onClose} />}</SafeAreaProvider>
    </Modal>
  );
}

function FilterForm({ filters, onApply, onClose }) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(filters);
  const [error, setError] = useState('');
  const [categories, setCategories] = useState({ items: [], error: '' });
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const setPrice = (field) => (v) => {
    setError('');
    set({ [field]: v.replace(/\D/g, '') });
  };

  const loadCategories = useCallback(async () => {
    try {
      setCategories({ items: await fetchCategories(), error: '' });
    } catch (err) {
      setCategories({ items: [], error: err.message });
    }
  }, []);
  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  const apply = () => {
    const { minPrice, maxPrice } = draft;
    if (minPrice && maxPrice && Number(minPrice) > Number(maxPrice)) return setError('Giá tối thiểu không được lớn hơn giá tối đa');
    onApply(draft);
  };

  return (
    <KeyboardAvoidingView testID="filters" behavior="padding" style={[styles.screen, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>Bộ lọc</Text>
        <LinkButton testID="filter-close" title="Đóng" onPress={onClose} />
      </View>
      <ScrollView testID="filters-scroll" keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <Section title="Sắp xếp">
          {SORTS.map((s) => (
            <Option key={s.key} testID={`sort-${s.key}`} label={s.label} selected={draft.sort === s.value} onPress={() => set({ sort: s.value })} />
          ))}
        </Section>
        <Section title="Khoảng giá (₫)">
          <View style={styles.prices}>
            <View style={styles.flex}>
              <TextField label="Từ" testID="filter-min-price" value={draft.minPrice} onChangeText={setPrice('minPrice')} keyboardType="number-pad" maxLength={9} />
            </View>
            <View style={styles.flex}>
              <TextField label="Đến" testID="filter-max-price" value={draft.maxPrice} onChangeText={setPrice('maxPrice')} keyboardType="number-pad" maxLength={9} />
            </View>
          </View>
          <Message testID="filter-error">{error}</Message>
        </Section>
        <Checkbox testID="filter-in-stock" label="Chỉ hiện sản phẩm còn hàng" checked={draft.inStock} onChange={(inStock) => set({ inStock })} />
        <Section title="Danh mục">
          <Option testID="category-all" label="Tất cả" selected={!draft.category} onPress={() => set({ category: '' })} />
          {categories.items.flatMap((c) => [c, ...c.children]).map((c) => (
            <Option
              key={c.id}
              testID={`category-${c.slug}`}
              label={`${c.name} (${c.productCount})`}
              indent={c.parentId !== null}
              selected={draft.category === c.slug}
              onPress={() => set({ category: c.slug })}
            />
          ))}
          <Message testID="category-error">{categories.error}</Message>
          {!!categories.error && <LinkButton testID="category-retry" title="Tải lại danh mục" onPress={loadCategories} />}
        </Section>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <LinkButton
          testID="filter-clear"
          title="Xóa bộ lọc"
          onPress={() => {
            setDraft(DEFAULT_FILTERS);
            setError('');
          }}
        />
        <View style={styles.flex}>
          <Button testID="filter-apply" title="Áp dụng" onPress={apply} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function Section({ title, children }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>{title}</Text>
      {children}
    </View>
  );
}

function Option({ testID, label, selected, indent = false, onPress }) {
  return (
    <Pressable testID={testID} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: selected }} onPress={onPress} style={[styles.option, indent && styles.indent]}>
      <View style={[styles.radio, selected && styles.radioOn]}>{selected && <View style={styles.dot} />}</View>
      <Text style={styles.optionText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, minHeight: 52, backgroundColor: colors.card, borderBottomWidth: 1, borderColor: colors.border },
  title: { fontSize: 18, fontWeight: '600', color: colors.text },
  content: { padding: 16, gap: 20 },
  section: { gap: 4 },
  heading: { fontSize: 16, fontWeight: '600', color: colors.text, marginBottom: 4 },
  prices: { flexDirection: 'row', gap: 12 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  indent: { paddingLeft: 28 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  radioOn: { borderColor: colors.primary },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  optionText: { flex: 1, fontSize: 15, color: colors.text },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, paddingTop: 12, backgroundColor: colors.card, borderTopWidth: 1, borderColor: colors.border },
});
