import { useRouter } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { apiV1 } from '../api';
import { onApiHost } from '../config';
import { getSession, loadSession, onSessionChange, onSessionExpired, setSession, updateUser } from '../session';
import { colors } from '../theme';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

/** Trả user khi đăng nhập xong, hoặc { twoFactorRequired, challengeToken } khi cần mã bước hai (REQ-MFA-04) */
async function finishLogin(data) {
  if (data.twoFactorRequired) return { twoFactorRequired: true, challengeToken: data.challengeToken };
  await setSession({ accessToken: data.accessToken, refreshToken: data.refreshToken, user: data.user });
  return data.user;
}

const login = async (email, password) => finishLogin(await apiV1('/auth/login', { method: 'POST', body: { email, password } }));

/** Địa chỉ trang đồng ý của MockGoogle (REQ-MFA-09) */
const googleUrl = async () => onApiHost((await apiV1('/auth/oauth/google/url')).url);

const loginWithGoogle = async ({ code, state }) => finishLogin(await apiV1('/auth/oauth/google/callback', { method: 'POST', body: { code, state } }));

const verifyTwoFactor = async (challengeToken, input) =>
  finishLogin(await apiV1('/auth/2fa/verify', { method: 'POST', body: { challengeToken, ...input } }));

/** Tải lại hồ sơ của tài khoản đang đăng nhập */
export const loadProfile = async () => updateUser(await apiV1('/users/me'));

async function logout() {
  const refreshToken = getSession()?.refreshToken;
  await setSession(null);
  // Mất mạng vẫn đăng xuất được trên máy (REQ-MOB-13)
  if (refreshToken) apiV1('/auth/logout', { method: 'POST', body: { refreshToken } }).catch(() => {});
}

export function AuthProvider({ children }) {
  const router = useRouter();
  const user = useSyncExternalStore(onSessionChange, getSession)?.user ?? null;
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState(null); // { type, text }: thông báo cho màn hình Đăng nhập
  const clearNotice = useCallback(() => setNotice(null), []);

  useEffect(() => {
    loadSession().finally(() => setReady(true));
  }, []);

  useEffect(
    () =>
      onSessionExpired((text) => {
        setNotice({ type: 'error', text });
        router.navigate('/login');
      }),
    [router]
  );

  const value = useMemo(() => ({ user, notice, setNotice, clearNotice, login, googleUrl, loginWithGoogle, verifyTwoFactor, logout }), [user, notice, clearNotice]);

  if (!ready) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator testID="app-loading" color={colors.primary} size="large" />
      </View>
    );
  }
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

const styles = StyleSheet.create({ loading: { flex: 1, justifyContent: 'center', backgroundColor: colors.bg } });
