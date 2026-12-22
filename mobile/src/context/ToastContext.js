import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme';

const DURATION_MS = 4000;
const ToastCtx = createContext(null);

/** toast(message, type): thông báo nhanh ở đầu màn hình (REQ-MOB-23). type: success | error */
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const { top } = useSafeAreaInsets();
  const [current, setCurrent] = useState(null);

  const toast = useCallback((message, type = 'success') => {
    setCurrent({ message, type }); // object mới nên thông báo trùng nội dung vẫn tính lại 4 giây
    AccessibilityInfo.announceForAccessibility(message);
  }, []);

  useEffect(() => {
    if (!current) return undefined;
    const timer = setTimeout(() => setCurrent(null), DURATION_MS);
    return () => clearTimeout(timer);
  }, [current]);

  return (
    <ToastCtx.Provider value={toast}>
      {children}
      {current && (
        <View pointerEvents="none" style={[styles.wrapper, { top: top + 56 }]}>
          <Text testID="toast" style={[styles.toast, styles[current.type]]}>{current.message}</Text>
        </View>
      )}
    </ToastCtx.Provider>
  );
}

const styles = StyleSheet.create({
  wrapper: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  toast: { maxWidth: 480, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 8, overflow: 'hidden', color: '#fff', fontSize: 15, fontWeight: '500', textAlign: 'center' },
  success: { backgroundColor: '#166534' },
  error: { backgroundColor: colors.danger },
});
