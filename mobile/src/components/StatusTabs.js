import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { colors } from '../theme';

/** Hàng nút lọc theo trạng thái, cuộn ngang. labels: { mã: nhãn }, giá trị rỗng là tất cả */
export function StatusTabs({ testID, itemTestID, labels, value, onChange }) {
  return (
    <ScrollView testID={testID} accessibilityRole="tablist" horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
      {[['', 'Tất cả'], ...Object.entries(labels)].map(([status, label]) => {
        const selected = value === status;
        return (
          <Pressable key={status} testID={itemTestID(status)} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => onChange(status)} style={[styles.tab, selected && styles.tabOn]}>
            <Text style={[styles.tabText, selected && styles.tabTextOn]}>{label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  tabs: { paddingHorizontal: 12, gap: 8 },
  tab: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
  tabOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: { fontSize: 14, fontWeight: '500', color: colors.text },
  tabTextOn: { color: '#fff' },
});
