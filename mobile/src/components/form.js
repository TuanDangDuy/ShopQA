import { useHeaderHeight } from 'expo-router/react-navigation';
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme';

/** Màn hình có form: cuộn được và không để bàn phím che ô nhập */
export function FormScreen({ testID, children }) {
  const headerHeight = useHeaderHeight();
  const { bottom } = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} style={styles.flex}>
      <ScrollView testID={testID} style={styles.flex} contentContainerStyle={[styles.content, { paddingBottom: 16 + bottom }]} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** onSubmitText(text): bấm phím gửi trên bàn phím. Lấy nội dung từ sự kiện vì khi gõ nhanh, state có thể còn thiếu ký tự cuối */
export function TextField({ label, error, hint, required = false, testID, right, onSubmitText, ...input }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>
        {label}
        {required && <Text style={styles.error}> *</Text>}
      </Text>
      <View style={[styles.inputRow, error && styles.inputError]}>
        <TextInput testID={testID} accessibilityLabel={label} style={[styles.input, input.multiline && styles.multiline]} autoCapitalize="none" autoCorrect={false} {...(onSubmitText && { onSubmitEditing: (e) => onSubmitText(e.nativeEvent.text) })} {...input} />
        {right}
      </View>
      {hint && !error && <Text style={styles.hint}>{hint}</Text>}
      {error && <Text testID={`${testID}-error`} style={styles.error}>{error}</Text>}
    </View>
  );
}

export function PasswordField({ testID, ...props }) {
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      testID={testID}
      secureTextEntry={!visible}
      right={
        <Pressable
          testID={`${testID}-toggle`}
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          hitSlop={8}
          onPress={() => setVisible(!visible)}
          style={styles.toggle}
        >
          <Text style={styles.link}>{visible ? 'Ẩn' : 'Hiện'}</Text>
        </Pressable>
      }
      {...props}
    />
  );
}

export function Checkbox({ testID, label, checked, onChange }) {
  return (
    <Pressable testID={testID} accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked }} onPress={() => onChange(!checked)} style={styles.checkRow}>
      <View style={[styles.checkBox, checked && styles.checkBoxOn]}>{checked && <Text style={styles.checkMark}>✓</Text>}</View>
      <Text style={styles.checkLabel}>{label}</Text>
    </Pressable>
  );
}

/** Một lựa chọn trong nhóm chọn một. children thay cho nhãn khi cần hiện nhiều dòng */
export function RadioOption({ testID, label, selected, disabled = false, onPress, children }) {
  return (
    <Pressable testID={testID} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={onPress} style={[styles.radioRow, disabled && styles.disabled]}>
      <View style={[styles.radio, selected && styles.radioOn]}>{selected && <View style={styles.radioDot} />}</View>
      <View style={styles.radioBody}>{children ?? <Text style={styles.radioLabel}>{label}</Text>}</View>
    </Pressable>
  );
}

/** Dải thông báo trong màn hình. type: error | success | warning | info */
export function Message({ testID, type = 'error', children }) {
  if (!children) return null;
  return (
    <View style={[styles.message, styles[`${type}Box`]]}>
      <Text testID={testID} accessibilityRole="alert" style={styles[`${type}Text`]}>{children}</Text>
    </View>
  );
}

export function LinkButton({ testID, title, onPress, disabled }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} style={[styles.linkButton, disabled && styles.disabled]}>
      <Text style={styles.link}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 16 },
  field: { gap: 6 },
  label: { fontSize: 15, fontWeight: '500', color: colors.text },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.card },
  inputError: { borderColor: colors.danger },
  input: { flex: 1, minHeight: 48, paddingHorizontal: 12, fontSize: 16, color: colors.text },
  multiline: { minHeight: 88, paddingVertical: 12, textAlignVertical: 'top' },
  hint: { fontSize: 13, color: colors.muted },
  error: { fontSize: 14, color: colors.danger },
  toggle: { paddingHorizontal: 12, minHeight: 48, justifyContent: 'center' },
  link: { fontSize: 15, fontWeight: '500', color: colors.primary },
  linkButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.5 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  checkBox: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  checkBoxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  checkMark: { color: '#fff', fontSize: 15, fontWeight: '700', lineHeight: 18 },
  checkLabel: { flex: 1, fontSize: 15, color: colors.text },
  radioRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  radioBody: { flex: 1, gap: 2 },
  radioLabel: { fontSize: 15, color: colors.text },
  message: { borderRadius: 8, borderWidth: 1, padding: 12 },
  errorBox: { backgroundColor: '#fef2f2', borderColor: '#fecaca' },
  errorText: { color: colors.danger, fontSize: 15 },
  successBox: { backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' },
  successText: { color: '#166534', fontSize: 15 },
  infoBox: { backgroundColor: '#eff6ff', borderColor: '#bfdbfe' },
  infoText: { color: '#1e40af', fontSize: 15 },
  warningBox: { backgroundColor: '#fffbeb', borderColor: '#fde68a' },
  warningText: { color: '#92400e', fontSize: 15 },
});
