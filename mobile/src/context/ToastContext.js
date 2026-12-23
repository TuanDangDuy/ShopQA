import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme';

const DURATION_MS = 4000;
const ToastCtx = createContext(null);

/**
 * toast(message, type, { wait }): thông báo nhanh ở đầu màn hình (REQ-MOB-23). type: success | error | info
 * wait: chờ thông báo đang hiện tắt rồi mới hiện, chỉ giữ một thông báo chờ mới nhất (REQ-MOB-66)
 */
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const { top } = useSafeAreaInsets();
  const [{ current, waiting }, setState] = useState({ current: null, waiting: null });

  const toast = useCallback((message, type = 'success', { wait = false } = {}) => {
    const next = { message, type }; // object mới nên thông báo trùng nội dung vẫn tính lại 4 giây
    setState((s) => (wait && s.current ? { ...s, waiting: next } : { ...s, current: next }));
  }, []);

  useEffect(() => {
    if (!current) return undefined;
    AccessibilityInfo.announceForAccessibility(current.message);
    const timer = setTimeout(() => setState((s) => ({ current: s.waiting, waiting: null })), DURATION_MS);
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
  info: { backgroundColor: '#1e40af' },
});
