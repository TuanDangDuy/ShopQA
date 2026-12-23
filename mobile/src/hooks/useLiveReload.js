import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { onRealtime } from '../realtime';

const BURST_MS = 300; // một lần đổi trạng thái có thể kèm vài sự kiện, chỉ tải lại một lần

/**
 * Gọi reload khi có sự kiện liên quan hoặc vừa nối lại, chỉ lúc màn hình đang hiện (REQ-MOB-67).
 * Màn hình đang bị che tự tải lại khi được mở lại
 */
export function useLiveReload(matches, reload) {
  const latest = useRef();
  useEffect(() => {
    latest.current = { matches, reload };
  });

  useFocusEffect(
    useCallback(() => {
      let timer;
      const off = onRealtime((message) => {
        if (message.type !== 'resync' && !latest.current.matches(message)) return;
        clearTimeout(timer);
        timer = setTimeout(() => latest.current.reload(), BURST_MS);
      });
      return () => {
        off();
        clearTimeout(timer);
      };
    }, [])
  );
}
