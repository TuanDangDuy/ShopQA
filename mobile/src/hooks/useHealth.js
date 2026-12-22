import { useCallback, useEffect, useRef, useState } from 'react';
import { apiV1 } from '../api';

/** Kiểm tra kết nối tới backend. state: loading | ok | error */
export function useHealth() {
  const [result, setResult] = useState({ state: 'loading' });
  const latest = useRef(0);

  const check = useCallback(async () => {
    const seq = ++latest.current;
    let next;
    try {
      next = { state: 'ok', data: await apiV1('/health') };
    } catch (error) {
      next = { state: 'error', error };
    }
    // Bỏ kết quả cũ nếu đã có lần kiểm tra mới hơn, hoặc màn hình đã đóng
    if (seq === latest.current) setResult(next);
  }, []);

  useEffect(() => {
    check();
    return () => {
      latest.current++;
    };
  }, [check]);

  const retry = useCallback(() => {
    setResult({ state: 'loading' });
    return check();
  }, [check]);

  return { ...result, retry };
}
