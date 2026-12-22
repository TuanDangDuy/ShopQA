import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, getSession, onSessionChange, setSession } from '../api.js';

const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

let toastSeq = 0;

export function AppProvider({ children }) {
  const [user, setUser] = useState(getSession()?.user ?? null);
  const [config, setConfig] = useState({ uiFlags: [], bugMode: false });
  const [cart, setCart] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [notifications, setNotifications] = useState({ items: [], unreadCount: 0 });
  const wsRef = useRef(null);

  const flag = useCallback((id) => config.uiFlags?.includes(id), [config]);

  // ---------- Toast ----------
  const toast = useCallback((message, type = 'success', timeout = 4000) => {
    const id = ++toastSeq;
    setToasts((t) => [...t, { id, message, type }]);
    if (timeout) setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), timeout);
  }, []);
  const dismissToast = (id) => setToasts((t) => t.filter((x) => x.id !== id));

  // ---------- Config ----------
  const loadConfig = useCallback(() => api('/config').then(setConfig).catch(() => {}), []);
  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  // ---------- Auth ----------
  useEffect(() => onSessionChange((s) => setUser(s?.user ?? null)), []);
  useEffect(() => {
    const onExpired = () => {
      toast('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại', 'error');
    };
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, [toast]);

  const login = async (email, password) => {
    const data = await api('/auth/login', { method: 'POST', body: { email, password } });
    return finishLogin(data);
  };
  // Trả user khi đăng nhập xong, hoặc { twoFactorRequired, challengeToken } khi cần mã bước hai (REQ-MFA-04)
  const finishLogin = (data) => {
    if (data.twoFactorRequired) return { twoFactorRequired: true, challengeToken: data.challengeToken };
    setSession({ accessToken: data.accessToken, refreshToken: data.refreshToken, user: data.user });
    return data.user;
  };
  const verifyTwoFactor = async (challengeToken, input) => finishLogin(await api('/auth/2fa/verify', { method: 'POST', body: { challengeToken, ...input } }));
  const logout = async () => {
    const s = getSession();
    try {
      if (s?.refreshToken) await api('/auth/logout', { method: 'POST', body: { refreshToken: s.refreshToken } });
    } catch {
      /* bỏ qua */
    }
    setSession(null);
    setCart(null);
    setNotifications({ items: [], unreadCount: 0 });
  };
  const updateUser = (u) => {
    const s = getSession();
    if (s) setSession({ ...s, user: { ...s.user, ...u } });
  };

  // ---------- Cart ----------
  const refreshCart = useCallback(async () => {
    if (!getSession()) return setCart(null);
    try {
      const c = await api('/cart');
      setCart(c);
      return c;
    } catch {
      return null;
    }
  }, []);
  useEffect(() => {
    refreshCart();
  }, [user?.id, refreshCart]);

  // ---------- Notifications + WebSocket (REQ-NTF-02..04) ----------
  const loadNotifications = useCallback(async () => {
    if (!getSession()) return;
    try {
      setNotifications(await api('/notifications?limit=20'));
    } catch {
      /* bỏ qua */
    }
  }, []);

  useEffect(() => {
    if (!user) return undefined;
    loadNotifications();
    let closedByUs = false;
    let retryTimer;
    const connect = () => {
      const token = getSession()?.accessToken;
      if (!token) return;
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${location.host}/ws?token=${encodeURIComponent(token)}`);
      wsRef.current = ws;
      ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'notification') {
          setNotifications((n) => ({ items: [msg.data, ...n.items].slice(0, 20), unreadCount: n.unreadCount + 1 }));
          toast(msg.data.title, 'info');
        } else if (msg.type === 'order.updated') {
          window.dispatchEvent(new CustomEvent('order:updated', { detail: msg.data }));
        } else if (msg.type === 'return.updated') {
          window.dispatchEvent(new CustomEvent('return:updated', { detail: msg.data }));
        } else if (msg.type === 'admin.return.updated') {
          window.dispatchEvent(new CustomEvent('admin:return-changed', { detail: msg.data }));
        } else if (msg.type === 'admin.return.created') {
          window.dispatchEvent(new CustomEvent('admin:return-changed', { detail: msg.data }));
          toast(`Có yêu cầu trả hàng mới ${msg.data.returnCode}`, 'info');
        } else if (msg.type === 'admin.refund.failed') {
          window.dispatchEvent(new CustomEvent('admin:return-changed', { detail: msg.data }));
          toast(`Hoàn tiền thất bại ${msg.data.returnCode}`, 'error');
        } else if (msg.type === 'admin.order.created') {
          window.dispatchEvent(new CustomEvent('admin:order-created', { detail: msg.data }));
          toast(`Có đơn hàng mới ${msg.data.orderCode}`, 'info');
        }
      };
      ws.onclose = (ev) => {
        if (closedByUs) return;
        // 4401: token hết hạn -> refresh rồi kết nối lại
        if (ev.code === 4401) api('/users/me').catch(() => {});
        retryTimer = setTimeout(connect, 3000);
      };
    };
    connect();
    return () => {
      closedByUs = true;
      clearTimeout(retryTimer);
      wsRef.current?.close();
    };
  }, [user?.id, loadNotifications, toast]);

  const markRead = async (id) => {
    await api(`/notifications/${id}/read`, { method: 'POST' });
    setNotifications((n) => ({
      items: n.items.map((x) => (x.id === id ? { ...x, read: true } : x)),
      unreadCount: Math.max(0, n.unreadCount - (n.items.find((x) => x.id === id && !x.read) ? 1 : 0)),
    }));
  };
  const markAllRead = async () => {
    await api('/notifications/read-all', { method: 'POST' });
    setNotifications((n) => ({ items: n.items.map((x) => ({ ...x, read: true })), unreadCount: 0 }));
  };

  const value = useMemo(
    () => ({ user, config, flag, loadConfig, login, verifyTwoFactor, finishLogin, logout, updateUser, cart, setCart, refreshCart, toast, toasts, dismissToast, notifications, loadNotifications, markRead, markAllRead }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, config, cart, toasts, notifications, flag, refreshCart, toast, loadNotifications]
  );
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
