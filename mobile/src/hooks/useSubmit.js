import { useCallback, useRef, useState } from 'react';

/** Chạy một thao tác gửi dữ liệu. Bấm nhiều lần trong lúc chờ chỉ chạy một lần (state cập nhật chậm hơn cú bấm đúp) */
export function useSubmit() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);

  const submit = useCallback(async (action) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await action();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);

  return { busy, submit };
}
