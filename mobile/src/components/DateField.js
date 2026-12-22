import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import { formatDay } from '../utils/format';
import { Dialog } from './Dialog';
import { LinkButton } from './form';
import { Button } from './ui';

const pad = (n) => String(n).padStart(2, '0');
const toDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Lấy 12 giờ trưa để đổi múi giờ hay giờ mùa hè không làm lệch ngày */
const toDate = (day) => {
  const [y, m, d] = (day || toDay(new Date())).split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

/** Ô chọn ngày bằng bộ chọn của hệ điều hành. value: "yyyy-MM-dd" hoặc "" */
export function DateField({ testID, label, value, onChange }) {
  const [draft, setDraft] = useState(null); // chỉ dùng trên iOS, null: đang đóng

  const open = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value: toDate(value), onValueChange: (_, date) => onChange(toDay(date)), positiveButton: { label: 'Chọn' }, negativeButton: { label: 'Hủy' } });
    } else {
      setDraft(toDate(value));
    }
  };

  return (
    <>
      <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={`${label}: ${value ? formatDay(value) : 'chưa chọn'}`} onPress={open} style={({ pressed }) => [styles.field, pressed && styles.pressed]}>
        <Text style={styles.label}>{label}</Text>
        <Text testID={`${testID}-value`} style={[styles.value, !value && styles.empty]}>{value ? formatDay(value) : 'Chọn ngày'}</Text>
      </Pressable>
      {draft && (
        <Dialog visible testID="date-dialog" title={label} onClose={() => setDraft(null)}>
          <DateTimePicker testID="date-picker" value={draft} mode="date" display="inline" locale="vi-VN" themeVariant="light" accentColor={colors.primary} onValueChange={(_, date) => setDraft(date)} />
          <View style={styles.actions}>
            <LinkButton testID="date-cancel" title="Hủy" onPress={() => setDraft(null)} />
            <Button
              testID="date-confirm"
              title="Chọn"
              onPress={() => {
                onChange(toDay(draft));
                setDraft(null);
              }}
            />
          </View>
        </Dialog>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  field: { flex: 1, minHeight: 48, justifyContent: 'center', paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.bg },
  pressed: { opacity: 0.6 },
  label: { fontSize: 12, color: colors.muted },
  value: { fontSize: 15, color: colors.text },
  empty: { color: colors.muted },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 24 },
});
