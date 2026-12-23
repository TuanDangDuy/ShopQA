import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

/**
 * Dữ liệu của một màn hình chi tiết, tải lại mỗi lần mở màn hình.
 * fetchData phải cố định giữa các lần vẽ (useCallback). show(data): hiện kết quả của một thao tác vừa làm
 */
export function useDetail(fetchData) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(0); // lần tải cũ về muộn không được ghi đè kết quả mới

  const show = useCallback((next) => {
    latest.current++;
    setData(next);
    setError(null);
  }, []);

  const load = useCallback(async () => {
    const seq = ++latest.current;
    try {
      const next = await fetchData();
      if (seq === latest.current) show(next);
      return next;
    } catch (err) {
      if (seq === latest.current) {
        if (err.status === 404) setData(null);
        setError(err);
      }
      return null;
    }
  }, [fetchData, show]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const reload = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  return { data, error, refreshing, show, load, reload };
}
