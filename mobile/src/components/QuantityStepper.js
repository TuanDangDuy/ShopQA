import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';

/** ids: testID của nút giảm, số lượng và nút tăng */
export function QuantityStepper({ value, min = 1, max, disabled = false, onChange, ids, name = '' }) {
  return (
    <View style={styles.row}>
      <StepButton testID={ids.decrease} label={`Giảm số lượng ${name}`} sign="−" disabled={disabled || value <= min} onPress={() => onChange(value - 1)} />
      <Text testID={ids.value} accessibilityLabel={`Số lượng ${value}`} style={styles.value}>{value}</Text>
      <StepButton testID={ids.increase} label={`Tăng số lượng ${name}`} sign="+" disabled={disabled || value >= max} onPress={() => onChange(value + 1)} />
    </View>
  );
}

function StepButton({ testID, label, sign, disabled, onPress }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label.trim()} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.button, (pressed || disabled) && styles.dim]}>
      <Text style={styles.sign}>{sign}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.card },
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.35 },
  sign: { fontSize: 22, color: colors.primary, lineHeight: 26 },
  value: { minWidth: 32, textAlign: 'center', fontSize: 16, fontWeight: '600', color: colors.text },
});
