import { useRouter } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { apiV1, errorText } from '../api';
import { getSession } from '../session';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

const CartCtx = createContext(null);

/** { cart, refresh, change }. cart là null khi chưa đăng nhập hoặc chưa tải xong */
export const useCart = () => useContext(CartCtx);

const currentUserId = () => getSession()?.user.id;

export function CartProvider({ children }) {
  const { user } = useAuth();
  const [state, setState] = useState({ ownerId: null, cart: null });
  const queue = useRef(Promise.resolve());

  // Máy chủ trả cả giỏ sau mỗi thao tác. Chạy lần lượt để phản hồi cũ không đè lên phản hồi mới
  const run = useCallback((path, options) => {
    const ownerId = currentUserId();
    const result = queue.current.then(async () => {
      if (!ownerId || ownerId !== currentUserId()) return null; // đã đăng xuất hoặc đổi tài khoản trong lúc chờ
      const cart = await apiV1(path, options);
      if (ownerId === currentUserId()) setState({ ownerId, cart });
      return cart;
    });
    queue.current = result.catch(() => {});
    return result;
  }, []);

  const refresh = useCallback(() => run('/cart'), [run]);

  /** Sửa giỏ. Thất bại thì tải lại, vì giỏ trên máy chủ có thể đã khác (hết hàng, hoặc mất mạng sau khi đã ghi) */
  const change = useCallback(
    async (method, path, body) => {
      try {
        return await run(`/cart${path}`, { method, body });
      } catch (err) {
        refresh().catch(() => {});
        throw err;
      }
    },
    [run, refresh]
  );

  const userId = user?.id;
  useEffect(() => {
    if (userId) refresh().catch(() => {});
  }, [userId, refresh]);

  const cart = userId && state.ownerId === userId ? state.cart : null;
  const value = useMemo(() => ({ cart, refresh, change }), [cart, refresh, change]);
  return <CartCtx.Provider value={value}>{children}</CartCtx.Provider>;
}

/** Trả hàm add(productId, quantity) → true khi đã thêm. Khách chưa đăng nhập được đưa tới màn hình Đăng nhập */
export function useAddToCart() {
  const router = useRouter();
  const toast = useToast();
  const { change } = useCart();
  return useCallback(
    async (productId, quantity = 1) => {
      if (!currentUserId()) {
        router.navigate('/login');
        return false;
      }
      try {
        const cart = await change('POST', '/items', { productId, quantity });
        if (cart) toast('Đã thêm vào giỏ hàng');
        return !!cart;
      } catch (err) {
        if (currentUserId()) toast(errorText(err), 'error'); // hết phiên thì màn hình Đăng nhập đã có thông báo
        return false;
      }
    },
    [change, router, toast]
  );
}
