import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchProducts } from '../products';

const INITIAL = { status: 'loading', items: [], cursor: null, error: null, refreshing: false, loadingMore: false, moreError: null };

/** Danh sách cuộn vô hạn theo cursor. status: loading | ready | error */
export function useProductList(query) {
  const [state, setState] = useState(INITIAL);
  const latest = useRef(0); // chỉ nhận kết quả của lần tải mới nhất (REQ-MOB-17)
  const loadingMore = useRef(false); // onEndReached có thể gọi nhiều lần liên tiếp

  const load = useCallback(
    async (refresh = false) => {
      const seq = ++latest.current;
      loadingMore.current = false;
      setState((s) => (refresh ? { ...s, refreshing: true, loadingMore: false } : INITIAL));
      try {
        const page = await fetchProducts(query);
        if (seq === latest.current) setState({ ...INITIAL, status: 'ready', items: page.data, cursor: page.pagination.nextCursor });
      } catch (error) {
        if (seq === latest.current) setState((s) => ({ ...s, refreshing: false, error, status: s.status === 'ready' ? 'ready' : 'error' }));
      }
    },
    [query]
  );

  useEffect(() => {
    load();
    return () => {
      latest.current++;
    };
  }, [load]);

  const { cursor } = state;
  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore.current) return;
    loadingMore.current = true;
    const seq = latest.current;
    setState((s) => ({ ...s, loadingMore: true, moreError: null }));
    try {
      const page = await fetchProducts(query, cursor);
      if (seq === latest.current) setState((s) => ({ ...s, loadingMore: false, items: [...s.items, ...page.data], cursor: page.pagination.nextCursor }));
    } catch (moreError) {
      if (seq === latest.current) setState((s) => ({ ...s, loadingMore: false, moreError }));
    } finally {
      if (seq === latest.current) loadingMore.current = false;
    }
  }, [query, cursor]);

  return { ...state, reload: load, loadMore };
}
