import { useCallback, useEffect, useRef, useState } from 'react';

const INITIAL = { status: 'loading', items: [], cursor: null, error: null, refreshing: false, loadingMore: false, moreError: null };

/**
 * Danh sách cuộn vô hạn theo cursor của API v2. status: loading | ready | error
 * fetchPage(query, cursor) phải là hàm cố định (khai báo ngoài component)
 */
export function useCursorList(fetchPage, query) {
  const [state, setState] = useState(INITIAL);
  const current = useRef(state);
  current.current = state;
  const latest = useRef(0); // chỉ nhận kết quả của lần tải mới nhất (REQ-MOB-17, 37)
  const loadingMore = useRef(false); // onEndReached có thể gọi nhiều lần liên tiếp
  const starting = useRef(false);
  const moreWanted = useRef(false); // đã cuộn tới cuối trong lúc tải lại; FlatList không tự gọi onEndReached lần nữa

  const start = useCallback(async (action) => {
    const seq = ++latest.current;
    if (loadingMore.current) moreWanted.current = true;
    loadingMore.current = false;
    starting.current = true;
    let next;
    try {
      const { items, cursor } = await action();
      next = { ...INITIAL, status: 'ready', items, cursor };
    } catch (error) {
      next = (s) => ({ ...s, refreshing: false, loadingMore: false, error, status: s.status === 'ready' ? 'ready' : 'error' });
    }
    if (seq !== latest.current) return;
    starting.current = false;
    setState(next);
  }, []);

  const load = useCallback(
    (refresh = false) => {
      setState((s) => (refresh ? { ...s, refreshing: true, loadingMore: false } : INITIAL));
      return start(async () => {
        const page = await fetchPage(query);
        return { items: page.data, cursor: page.pagination.nextCursor };
      });
    },
    [fetchPage, query, start]
  );

  /** Tải lại đúng số phần tử đang hiện mà không về đầu danh sách (REQ-MOB-36) */
  const sync = useCallback(() => {
    const { status, items: shown } = current.current;
    if (status === 'loading') return undefined;
    if (status === 'error') return load();
    return start(async () => {
      let items = [];
      let cursor;
      do {
        const page = await fetchPage(query, cursor);
        items = [...items, ...page.data];
        cursor = page.pagination.nextCursor;
      } while (cursor && items.length < shown.length);
      return { items, cursor };
    });
  }, [fetchPage, query, load, start]);

  useEffect(() => {
    load();
    return () => {
      latest.current++;
    };
  }, [load]);

  const { cursor } = state;
  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore.current) return;
    // cursor đang giữ sắp cũ: chờ tải lại xong mới tải trang sau, nếu không sẽ sót hoặc trùng phần tử (REQ-MOB-15)
    if (starting.current) {
      moreWanted.current = true;
      return;
    }
    loadingMore.current = true;
    const seq = latest.current;
    setState((s) => ({ ...s, loadingMore: true, moreError: null }));
    try {
      const page = await fetchPage(query, cursor);
      if (seq === latest.current) setState((s) => ({ ...s, loadingMore: false, items: [...s.items, ...page.data], cursor: page.pagination.nextCursor }));
    } catch (moreError) {
      if (seq === latest.current) setState((s) => ({ ...s, loadingMore: false, moreError }));
    } finally {
      if (seq === latest.current) loadingMore.current = false;
    }
  }, [fetchPage, query, cursor]);

  useEffect(() => {
    if (state.status !== 'ready' || starting.current || !moreWanted.current) return;
    moreWanted.current = false;
    loadMore();
  }, [state, loadMore]);

  return { ...state, reload: load, sync, loadMore };
}
