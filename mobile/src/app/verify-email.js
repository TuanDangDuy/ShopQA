import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { apiV1 } from '../api';
import { Message } from '../components/form';
import { Button } from '../components/ui';
import { loadProfile, useAuth } from '../context/AuthContext';
import { colors } from '../theme';

/** Mở từ link trong email xác thực (REQ-MOB-48) */
export default function VerifyEmail() {
  const { token = '' } = useLocalSearchParams();
  return <Verify key={token} token={String(token)} />;
}

function Verify({ token }) {
  const router = useRouter();
  const { user } = useAuth();
  const [result, setResult] = useState(null); // { type, text, retry }
  const started = useRef(false);

  const verify = useCallback(async () => {
    setResult(null);
    if (!token) return setResult({ type: 'error', text: 'Liên kết xác thực không hợp lệ hoặc đã hết hạn' });
    try {
      const { message } = await apiV1('/auth/verify-email', { method: 'POST', body: { token } });
      setResult({ type: 'success', text: message });
    } catch (err) {
      setResult({ type: 'error', text: err.message, retry: err.status === 0 || err.status === 429 || err.status >= 500 });
    }
  }, [token]);

  useEffect(() => {
    if (started.current) return; // token chỉ dùng được một lần
    started.current = true;
    verify();
  }, [verify]);

  // Email được xác thực có thể là của tài khoản khác, nên hỏi lại máy chủ thay vì tự đánh dấu
  useEffect(() => {
    if (result?.type === 'success' && user) loadProfile().catch(() => {});
  }, [result, user?.id]);

  return (
    <View testID="verify-result" style={styles.screen}>
      {!result && <ActivityIndicator testID="verify-loading" size="large" color={colors.primary} />}
      {!result && <Text style={styles.text}>Đang xác thực...</Text>}
      <Message testID="verify-message" type={result?.type}>{result?.text}</Message>
      {result?.retry && <Button testID="verify-retry" title="Thử lại" onPress={verify} />}
      {result && !result.retry && (user ? (
        <Button testID="verify-home" title="Về trang chủ" onPress={() => router.dismissTo('/')} />
      ) : (
        <Button testID="verify-login" title="Đăng nhập" onPress={() => router.dismissTo('/login')} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.bg },
  text: { fontSize: 16, color: colors.muted, textAlign: 'center' },
});
