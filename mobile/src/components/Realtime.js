import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { connectRealtime, onRealtime } from '../realtime';

const FAILED = /_FAILED$/;

/** Giữ kết nối realtime khi đã đăng nhập và app đang mở, hiện thông báo của shop (REQ-MOB-65, 66) */
export function Realtime() {
  const userId = useAuth().user?.id;
  const toast = useToast();

  useEffect(() => {
    if (!userId) return undefined;
    let disconnect = connectRealtime(false);
    const subscription = AppState.addEventListener('change', (state) => {
      // Trạng thái inactive của iOS (kéo trung tâm thông báo, hộp thoại hệ thống) không ngắt kết nối
      if (state === 'background') {
        disconnect?.();
        disconnect = null;
      } else if (state === 'active') {
        disconnect ??= connectRealtime(true);
      }
    });
    return () => {
      subscription.remove();
      disconnect?.();
    };
  }, [userId]);

  useEffect(
    () =>
      onRealtime(({ type, data }) => {
        // Khách vừa tự đặt hàng nên không cần nhắc lại
        if (type !== 'notification' || data.type === 'ORDER_PLACED') return;
        toast(data.title, FAILED.test(data.type) || FAILED.test(data.data?.status) ? 'error' : 'info', { wait: true });
      }),
    [toast]
  );

  return null;
}
