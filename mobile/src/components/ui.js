import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../theme';

export function Card({ style, ...props }) {
  return <View style={[styles.card, style]} {...props} />;
}

export function Row({ label, value, testID }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text testID={testID} style={styles.value}>{value}</Text>
    </View>
  );
}

/** Dòng tiền: nhãn bên trái, số tiền bên phải */
export function SummaryRow({ label, value, testID }) {
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text testID={testID} style={styles.value}>{value}</Text>
    </View>
  );
}

export function Button({ title, onPress, disabled = false, variant = 'primary', small = false, testID }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, styles[variant], small && styles.buttonSmall, pressed && styles.buttonPressed, disabled && styles.buttonDisabled]}
    >
      <Text style={[styles.buttonText, small && styles.buttonTextSmall]}>{title}</Text>
    </Pressable>
  );
}

/** Nội dung tạm cho màn hình chưa làm */
export function ComingSoon({ testID, title }) {
  return (
    <View testID={testID} style={styles.empty}>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.muted}>Chức năng đang được phát triển</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: radius, padding: 16, gap: 12 },
  button: { minHeight: 48, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  buttonSmall: { minHeight: 44, paddingHorizontal: 8 },
  primary: { backgroundColor: colors.primary },
  danger: { backgroundColor: colors.danger },
  buttonPressed: { opacity: 0.8 },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  buttonTextSmall: { fontSize: 15, textAlign: 'center' },
  row: { gap: 2 },
  label: { fontSize: 13, color: colors.muted },
  value: { fontSize: 15, color: colors.text },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  summaryLabel: { flexShrink: 1, fontSize: 15, color: colors.text },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8, backgroundColor: colors.bg },
  emptyTitle: { fontSize: 20, fontWeight: '600', color: colors.text },
  muted: { color: colors.muted, fontSize: 15, textAlign: 'center' },
});
